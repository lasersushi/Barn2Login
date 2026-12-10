import { createHmac } from "node:crypto";
import jsQR from "jsqr";
import { PNG } from "pngjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as scanRoute } from "@/app/api/scan/route";
import { issueBadge } from "@/db/badges";
import { issuePhoneQr, PHONE_QR_PREFIX, QrNotDelivered } from "@/db/phone-qr";
import { scanMemberToken } from "@/db/sessions";
import { ALREADY_REPLIED, handleCommand } from "@/discord/commands";
import { commandReply } from "./command-reply";
import { sql } from "./db-client";

async function addMember(fields: { discordId?: string; active?: boolean } = {}) {
  const [m] = await sql<{ id: string }[]>`
    insert into members (first_name, last_name, grad_year, discord_id, active)
    values ('Ada', 'Lovelace', 2028, ${fields.discordId ?? null}, ${fields.active ?? true})
    returning id
  `;
  return m.id;
}

// The full QR text, prefix included, as the kiosk would read it.
async function phoneQrFor(memberId: string): Promise<string> {
  let qrText = "";
  const ok = await issuePhoneQr(memberId, async (text) => {
    qrText = text;
  });
  if (!ok) throw new Error("issuing a phone QR failed");
  return qrText;
}

const scanPhone = (qrText: string) => scanMemberToken("phone", qrText.slice(PHONE_QR_PREFIX.length));

const qrHashOf = async (memberId: string) =>
  (await sql<{ qr_token_hash: string | null }[]>`select qr_token_hash from members where id = ${memberId}`)[0]
    .qr_token_hash;

// Moves the member's sessions back in time, as if the scan was a while ago.
async function age(memberId: string, by: string) {
  await sql`
    update sessions
    set check_in_at = check_in_at - ${by}::interval,
        check_out_at = check_out_at - ${by}::interval
    where member_id = ${memberId}
  `;
}

describe("issuePhoneQr", () => {
  it("delivers a prefixed QR, storing only its hash", async () => {
    const memberId = await addMember();
    const qr = await phoneQrFor(memberId);
    expect(qr.startsWith(PHONE_QR_PREFIX)).toBe(true);

    // Invariant #5: the raw token never touches the database.
    const hash = await qrHashOf(memberId);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(qr.slice(PHONE_QR_PREFIX.length));
    expect((await scanPhone(qr)).ok).toBe(true);
  });

  it("turns off the member's previous QR", async () => {
    const memberId = await addMember();
    const old = await phoneQrFor(memberId);
    const current = await phoneQrFor(memberId);
    expect(await scanPhone(old)).toEqual({ ok: false, reason: "invalid_phone_qr" });
    expect((await scanPhone(current)).ok).toBe(true);
  });

  it("changes nothing when delivery fails, so the old QR keeps working", async () => {
    const memberId = await addMember();
    const old = await phoneQrFor(memberId);
    const hash = await qrHashOf(memberId);
    const ok = await issuePhoneQr(memberId, async () => {
      throw new QrNotDelivered();
    });
    expect(ok).toBe(false);
    expect(await qrHashOf(memberId)).toBe(hash);
    expect((await scanPhone(old)).ok).toBe(true);
  });

  it("refuses a deactivated member without delivering anything", async () => {
    const memberId = await addMember({ active: false });
    const deliver = vi.fn(async () => {});
    expect(await issuePhoneQr(memberId, deliver)).toBe(false);
    expect(deliver).not.toHaveBeenCalled();
    expect(await qrHashOf(memberId)).toBeNull();
  });

  it("leaves the member's printed badge working", async () => {
    const memberId = await addMember();
    const badge = await issueBadge(memberId);
    await phoneQrFor(memberId);
    expect((await scanMemberToken("badge", badge!.qrText.slice("b2badge:".length))).ok).toBe(true);
  });
});

describe("kiosk scan", () => {
  it("checks in, then checks out with the same QR, unflagged", async () => {
    const memberId = await addMember();
    const qr = await phoneQrFor(memberId);

    expect(await scanPhone(qr)).toMatchObject({ ok: true, action: "check_in" });
    await age(memberId, "2 hours");
    expect(await scanPhone(qr)).toMatchObject({ ok: true, action: "check_out" });

    const sessions = await sql`select source, closed_by, check_out_at, flags, ip_status from sessions`;
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ source: "qr", closed_by: "tap", flags: [], ip_status: null });
    expect(sessions[0].check_out_at).not.toBeNull();
  });

  it("ignores the same QR again within a minute", async () => {
    const memberId = await addMember();
    const qr = await phoneQrFor(memberId);
    await scanPhone(qr);
    expect(await scanPhone(qr)).toEqual({ ok: false, reason: "repeat" });
    const [s] = await sql`select check_out_at from sessions`;
    expect(s.check_out_at).toBeNull();
  });

  it("stops accepting the old QR once the member gets a new one", async () => {
    const memberId = await addMember();
    const old = await phoneQrFor(memberId);
    const current = await phoneQrFor(memberId);
    expect(await scanPhone(old)).toEqual({ ok: false, reason: "invalid_phone_qr" });
    expect((await scanPhone(current)).ok).toBe(true);
  });

  it("rejects an unknown token", async () => {
    expect(await scanMemberToken("phone", "not-a-real-token")).toEqual({ ok: false, reason: "invalid_phone_qr" });
  });

  it("rejects a member who lost the member role", async () => {
    const memberId = await addMember();
    const qr = await phoneQrFor(memberId);
    await sql`update members set active = false where id = ${memberId}`;
    expect(await scanPhone(qr)).toEqual({ ok: false, reason: "inactive" });
  });

  it("attaches the check-in to the meeting happening now", async () => {
    const [meeting] = await sql<{ id: string }[]>`
      insert into meetings (starts_at, ends_at)
      values (now() - interval '30 minutes', now() + interval '2 hours')
      returning id
    `;
    await scanPhone(await phoneQrFor(await addMember()));
    const [session] = await sql`select meeting_id from sessions`;
    expect(session.meeting_id).toBe(meeting.id);
  });

  it("counts hours through member_hours once the session closes", async () => {
    const memberId = await addMember();
    const qr = await phoneQrFor(memberId);
    await scanPhone(qr);
    await age(memberId, "90 minutes");
    await scanPhone(qr);
    const [hours] = await sql`select round(total_minutes) as m from member_hours where member_id = ${memberId}`;
    expect(Number(hours.m)).toBe(90);
  });
});

describe("POST /api/scan", () => {
  function scanRequest(token: string, cookie?: string) {
    return new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ token }),
    });
  }
  const kioskCookie = `b2_kiosk=${createHmac("sha256", "test-session-secret")
    .update("kiosk:test-kiosk-secret")
    .digest("base64url")}`;

  it("rejects a device without the kiosk cookie", async () => {
    const qr = await phoneQrFor(await addMember());
    expect((await scanRoute(scanRequest(qr))).status).toBe(401);
    expect((await scanRoute(scanRequest(qr, "b2_kiosk=forged"))).status).toBe(401);
    // The rejected attempts didn't sign anyone in.
    expect(await sql`select id from sessions`).toEqual([]);
  });

  it("returns the member's name, and first name to say out loud", async () => {
    const qr = await phoneQrFor(await addMember());
    const res = await scanRoute(scanRequest(qr, kioskCookie));
    expect(await res.json()).toMatchObject({
      ok: true,
      action: "check_in",
      name: "Ada Lovelace",
      firstName: "Ada",
    });
  });

  it("points an old one-time QR at /my-qr", async () => {
    const body = await (await scanRoute(scanRequest("an-old-unprefixed-token", kioskCookie))).json();
    expect(body).toMatchObject({ ok: false, message: expect.stringContaining("/my-qr") });
  });
});

describe("/my-qr command", () => {
  const interaction = (discordId: string, roles: string[] | undefined, nick: string | null = "Ada Lovelace") => ({
    id: "interaction-1",
    type: 2,
    token: "interaction-token",
    data: { name: "my-qr" },
    member: { user: { id: discordId, username: "ada", global_name: null }, roles, nick },
  });
  const withReset = (i: ReturnType<typeof interaction>) => ({
    ...i,
    data: { name: "my-qr", options: [{ name: "reset", type: 5, value: true }] },
  });

  const rowFor = async (discordId: string) =>
    (await sql`select id, first_name, last_name, active from members where discord_id = ${discordId}`)[0];

  // Stands in for Discord's callback endpoint and records what was sent.
  type Sent = {
    url: string;
    payload: { type: number; data: { content: string; flags: number; attachments: unknown[] } };
    file: { name: string; type: string; bytes: Buffer };
  };
  function fakeDiscord(status = 204): Sent[] {
    const sent: Sent[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const form = init!.body as FormData;
      const file = form.get("files[0]") as File;
      sent.push({
        url: String(input),
        payload: JSON.parse(form.get("payload_json") as string),
        file: { name: file.name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()) },
      });
      return new Response(null, { status });
    });
    return sent;
  }
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Reads the QR out of the image, as the kiosk camera would.
  function decodeQr(png: Buffer): string {
    const image = PNG.sync.read(png);
    const code = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
    if (!code) throw new Error("no QR code found in the image");
    return code.data;
  }

  it("refuses people without the member role, and doesn't add them", async () => {
    for (const roles of [undefined, [], ["role-other"]]) {
      const res = await commandReply(interaction("nobody", roles));
      expect(res.data?.content).toMatch(/need the member role/);
    }
    expect(await rowFor("nobody")).toBeUndefined();
  });

  it("refuses in a DM, where there are no roles", async () => {
    const res = await commandReply({
      id: "1",
      type: 2,
      token: "t",
      data: { name: "my-qr" },
      user: { id: "ada-discord", username: "ada" },
    });
    expect(res.data?.content).toMatch(/in the Barn 2 server/);
  });

  it("adds a member to the roster and sends their QR as a private image, no link", async () => {
    const sent = fakeDiscord();
    expect(await handleCommand(interaction("ada-discord", ["role-member"]))).toBe(ALREADY_REPLIED);

    expect(sent).toHaveLength(1);
    const [{ url, payload, file }] = sent;
    expect(url).toBe("https://discord.com/api/v10/interactions/interaction-1/interaction-token/callback");
    expect(payload.type).toBe(4);
    expect(payload.data.flags).toBe(64); // ephemeral
    expect(payload.data.attachments).toEqual([{ id: 0, filename: file.name }]);
    expect(payload.data.content).toMatch(/save it to Photos/);
    expect(payload.data.content).not.toMatch(/https?:\/\//);
    expect(file).toMatchObject({ name: "barn2-sign-in.png", type: "image/png" });

    const member = await rowFor("ada-discord");
    expect(member).toMatchObject({ first_name: "Ada", last_name: "Lovelace", active: true });
    // The image the member saves signs them in at the kiosk.
    const qr = decodeQr(file.bytes);
    expect(qr.startsWith(PHONE_QR_PREFIX)).toBe(true);
    expect(await scanPhone(qr)).toMatchObject({ ok: true, member: { first_name: "Ada" } });
  });

  it("lets leadership get a QR without the member role", async () => {
    const sent = fakeDiscord();
    expect(await handleCommand(interaction("captain-discord", ["role-captain"]))).toBe(ALREADY_REPLIED);
    expect(sent).toHaveLength(1);
  });

  it("sends nothing new to a member who already has a QR, so their saved one keeps working", async () => {
    const sent = fakeDiscord();
    const id = await addMember({ discordId: "ada-discord" });
    const qr = await phoneQrFor(id);
    const res = await commandReply(interaction("ada-discord", ["role-member"]));
    expect(res.data?.content).toMatch(/already have/);
    expect(sent).toHaveLength(0);
    expect(await scanPhone(qr)).toMatchObject({ ok: true });
  });

  it("with reset, sends a new QR and turns the old one off", async () => {
    const sent = fakeDiscord();
    const id = await addMember({ discordId: "ada-discord" });
    const old = await phoneQrFor(id);
    expect(await handleCommand(withReset(interaction("ada-discord", ["role-member"])))).toBe(ALREADY_REPLIED);
    expect(sent[0].payload.data.content).toMatch(/old code no longer works/);
    expect(await scanPhone(old)).toEqual({ ok: false, reason: "invalid_phone_qr" });
    expect((await scanPhone(decodeQr(sent[0].file.bytes))).ok).toBe(true);
  });

  it("keeps the old QR working and says so when Discord won't take the reply", async () => {
    fakeDiscord(500);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const id = await addMember({ discordId: "ada-discord" });
    const old = await phoneQrFor(id);
    const res = await commandReply(withReset(interaction("ada-discord", ["role-member"])));
    expect(res.data?.content).toMatch(/Couldn't send your QR code/);
    expect(res.data?.flags).toBe(64);
    expect((await scanPhone(old)).ok).toBe(true);
  });

  it("reuses the same row, picking up a new nickname and reactivating", async () => {
    fakeDiscord();
    const id = await addMember({ discordId: "ada-discord", active: false });
    await handleCommand(interaction("ada-discord", ["role-member"], "Ada King"));
    expect(await rowFor("ada-discord")).toEqual({ id, first_name: "Ada", last_name: "King", active: true });
    expect(await sql`select id from members`).toEqual([{ id }]);
  });
});

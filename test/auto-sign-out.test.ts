import { describe, expect, it } from "vitest";
import { GET as nightly } from "@/app/api/cron/nightly/route";
import { overrideSignIn } from "@/db/overrides";
import { autoSignOut, listFlaggedSessions, scanMemberToken, signOutAll, signOutMember } from "@/db/sessions";
import { getAutoSignOutTime, setAutoSignOutTime } from "@/db/settings";
import { sha256Hex } from "@/lib/crypto";
import { sql } from "./db-client";

// The badge token is the first name, so scanBadge(firstName) scans them.
async function addMember(firstName = "Ada", lastName = "Lovelace") {
  const [m] = await sql<{ id: string }[]>`
    insert into members (first_name, last_name, grad_year, token_hash)
    values (${firstName}, ${lastName}, 2028, ${sha256Hex(firstName)}) returning id
  `;
  return m.id;
}

const scanBadge = (firstName: string) => scanMemberToken("badge", firstName);

async function openSession(memberId: string, checkedInAgo: string) {
  const [s] = await sql<{ id: string }[]>`
    insert into sessions (member_id, check_in_at, source)
    values (${memberId}, now() - ${checkedInAgo}::interval, 'qr')
    returning id
  `;
  return s.id;
}

async function session(id: string) {
  const [s] = await sql<{ closed_by: string | null; flags: string[]; minutes: number | null }[]>`
    select closed_by, flags,
      round(extract(epoch from check_out_at - check_in_at) / 60)::int as minutes
    from sessions where id = ${id}
  `;
  return s;
}

// Sets the auto sign-out time to the Pacific clock time `ago` before now, so
// tests don't depend on what time of day they run.
async function cutoffWas(ago: string) {
  await sql`
    update settings
    set auto_sign_out_at = ((now() - ${ago}::interval) at time zone 'America/Los_Angeles')::time
  `;
}

describe("auto sign-out setting", () => {
  it("defaults to 9 PM and can be changed or turned off", async () => {
    // setup.ts turns it off; the migration's default is 21:00.
    const [{ d }] = await sql`
      select column_default as d from information_schema.columns
      where table_name = 'settings' and column_name = 'auto_sign_out_at'
    `;
    expect(d).toMatch(/21:00/);

    await setAutoSignOutTime("20:30");
    expect(await getAutoSignOutTime()).toBe("20:30");
    await setAutoSignOutTime(null);
    expect(await getAutoSignOutTime()).toBeNull();
  });
});

describe("autoSignOut", () => {
  it("signs out at the cutoff time, not now, as closed_by auto with no flag", async () => {
    const id = await openSession(await addMember(), "3 hours");
    await cutoffWas("2 hours");

    expect(await autoSignOut()).toEqual([{ first_name: "Ada", last_name: "Lovelace" }]);
    expect(await session(id)).toEqual({ closed_by: "auto", flags: [], minutes: 60 });
  });

  it("leaves sessions that started after the cutoff open", async () => {
    const id = await openSession(await addMember(), "1 hour");
    await cutoffWas("2 hours");
    expect(await autoSignOut()).toEqual([]);
    expect((await session(id)).closed_by).toBeNull();
  });

  it("uses the first cutoff after check-in, even days later", async () => {
    // Signed in 3 days ago, an hour before that day's cutoff.
    const id = await openSession(await addMember(), "3 days");
    await sql`
      update settings set auto_sign_out_at = (
        select ((check_in_at + interval '1 hour') at time zone 'America/Los_Angeles')::time
        from sessions where id = ${id}
      )
    `;
    await autoSignOut();
    expect(await session(id)).toMatchObject({ closed_by: "auto", minutes: 60 });
  });

  it("does nothing when turned off", async () => {
    const id = await openSession(await addMember(), "3 days");
    expect(await autoSignOut()).toEqual([]);
    expect((await session(id)).closed_by).toBeNull();
  });

  it("flags it when the session ran past 7 hours before the cutoff", async () => {
    const id = await openSession(await addMember(), "10 hours");
    await cutoffWas("2 hours");
    await autoSignOut();
    expect(await session(id)).toEqual({ closed_by: "auto", flags: ["long_session"], minutes: 480 });
  });

  it("runs from the nightly cron", async () => {
    const id = await openSession(await addMember(), "3 hours");
    await cutoffWas("2 hours");
    const res = await nightly(
      new Request("https://barn2.test/api/cron/nightly", { headers: { authorization: "Bearer test-cron-secret" } }),
    );
    expect((await res.json()).autoSignOut).toBe(1);
    expect((await session(id)).closed_by).toBe("auto");
  });
});

describe("before other sign-in paths", () => {
  it("a scan the next day ends yesterday's session at the cutoff and checks in fresh", async () => {
    const memberId = await addMember();
    const id = await openSession(memberId, "20 hours");
    await cutoffWas("16 hours");

    expect(await scanBadge("Ada")).toMatchObject({ ok: true, action: "check_in" });

    expect(await session(id)).toMatchObject({ closed_by: "auto", minutes: 240 });
    const [{ open }] = await sql`select count(*)::int as open from sessions where check_out_at is null`;
    expect(open).toBe(1);
  });

  it("a mentor's sign-out the next morning doesn't credit the night", async () => {
    const a = await openSession(await addMember("Ada", "Lovelace"), "20 hours");
    const b = await openSession(await addMember("Grace", "Hopper"), "20 hours");
    await cutoffWas("16 hours");

    expect(await signOutAll()).toEqual([]);
    await signOutMember("00000000-0000-0000-0000-000000000000");
    for (const id of [a, b]) expect(await session(id)).toMatchObject({ closed_by: "auto", minutes: 240 });
  });

  it("override sign-in works when the old session is past the cutoff", async () => {
    const memberId = await addMember();
    const mentorId = await addMember("Mentor", "Person");
    await openSession(memberId, "20 hours");
    await cutoffWas("16 hours");
    expect(await overrideSignIn({ memberId, mentorId, note: null })).toEqual({ ok: true });
  });
});

describe("long-session flag", () => {
  it("flags a tap-out over 7 hours, and not one under", async () => {
    const long = await openSession(await addMember(), "7 hours 5 minutes");
    expect(await scanBadge("Ada")).toMatchObject({ action: "check_out" });
    expect((await session(long)).flags).toEqual(["long_session"]);

    const other = await addMember("Grace", "Hopper");
    const short = await openSession(other, "6 hours 55 minutes");
    await signOutMember(other);
    expect((await session(short)).flags).toEqual([]);
  });

  it("flags a mentor sign-out over 7 hours, keeping existing flags", async () => {
    const id = await openSession(await addMember(), "9 hours");
    await sql`update sessions set flags = '{admin_override}' where id = ${id}`;
    await signOutAll();
    expect((await session(id)).flags).toEqual(["admin_override", "long_session"]);
  });

  it("shows up in the review list, most flags first", async () => {
    const a = await openSession(await addMember("Ada", "Lovelace"), "8 hours");
    const b = await openSession(await addMember("Grace", "Hopper"), "9 hours");
    await openSession(await addMember("Alan", "Turing"), "1 hour");
    await sql`update sessions set flags = '{admin_override}' where id = ${b}`;
    await signOutAll();

    const list = await listFlaggedSessions();
    expect(list.map((f) => [f.first_name, f.flags])).toEqual([
      ["Grace", ["admin_override", "long_session"]],
      ["Ada", ["long_session"]],
    ]);
    expect(list.map((f) => f.id)).toEqual([b, a]);
  });
});

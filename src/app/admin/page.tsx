import type { Metadata } from "next";
import { fetchGuildMembers, type GuildMember } from "@/discord/api";
import { listMembers, syncRoster, type Member } from "@/db/members";
import { autoSignOut, listFlaggedSessions, listOpenSessions, LONG_SESSION_FLAG } from "@/db/sessions";
import { getAutoSignOutTime } from "@/db/settings";
import { belongsOnRoster, requireAdmin } from "@/lib/auth";
import { formatClockTime, formatDate, formatDuration, formatTime } from "@/lib/time";
import { Button } from "@/components/button";
import { Field, inputClass } from "@/components/field";
import { Notice } from "@/components/notice";
import { Empty, Section } from "@/components/section";
import { Table, Td, Th, Tr } from "@/components/table";
import { Tag } from "@/components/tag";
import {
  overrideSignInAction,
  setAutoSignOutAction,
  signOutAllAction,
  signOutMemberAction,
} from "./actions";
import { AdminHeader, AdminMain, PageTitle } from "./admin-header";

export const metadata: Metadata = { title: "Roster" };

const ERRORS: Record<string, string> = {
  "mentor-not-on-roster": "You're not on the roster yet. Reload this page to sync it with Discord, then try again.",
  inactive: "They're inactive because they don't have the member role in Discord.",
  already_signed_in: "They're already signed in.",
  "invalid-time": "That isn't a valid time.",
};

const FLAG_LABELS: Record<string, string> = {
  [LONG_SESSION_FLAG]: "Over 7 hours",
  admin_override: "Mentor override",
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  await requireAdmin();
  const { error, saved } = await searchParams;

  // The roster follows Discord roles, re-synced on every visit. If Discord
  // can't be reached, the roster is shown as of the last successful sync.
  let guild: GuildMember[] = [];
  let syncError: string | null = null;
  try {
    guild = await fetchGuildMembers();
    await syncRoster(
      guild.filter((g) => belongsOnRoster(g.roles)).map((g) => ({ discordId: g.id, displayName: g.displayName })),
    );
  } catch (e) {
    syncError = e instanceof Error ? e.message : String(e);
  }

  // The cron only runs at night, so close anything already past the auto
  // sign-out time before showing who's signed in.
  await autoSignOut();
  const [members, open, autoTime, flagged] = await Promise.all([
    listMembers(),
    listOpenSessions(),
    getAutoSignOutTime(),
    listFlaggedSessions(),
  ]);
  const guildById = new Map(guild.map((g) => [g.id, g]));
  const signedIn = new Set(open.map((s) => s.member_id));

  return (
    <>
      <AdminHeader current="roster" />
      <AdminMain>
        <div className="flex flex-col gap-4">
          <PageTitle title="Roster" />
          {error && ERRORS[error] && <Notice tone="error">{ERRORS[error]}</Notice>}
          {/* Built from the time just read back from the database, so it shows what was actually saved. */}
          {saved === "auto-sign-out" && (
            <Notice tone="success">
              {autoTime ? `Saved. Auto sign-out is now ${formatClockTime(autoTime)}.` : "Saved. Auto sign-out is off."}
            </Notice>
          )}
          {syncError && (
            <Notice tone="warning">
              Couldn&apos;t sync the roster with Discord ({syncError}). This is the roster as of the last sync. Check
              that &quot;Server Members Intent&quot; is on in the Developer Portal&apos;s Bot tab.
            </Notice>
          )}
        </div>

        <div className="grid gap-12 lg:grid-cols-[1fr_320px] lg:gap-14">
          <Section
            title="Signed in now"
            count={open.length}
            action={
              open.length > 0 && (
                <form action={signOutAllAction}>
                  <Button variant="danger" size="sm">
                    Sign out everyone
                  </Button>
                </form>
              )
            }
          >
            {open.length === 0 && <Empty>Nobody is signed in.</Empty>}
            {open.length > 0 && (
              <ul className="border-t border-ink">
                {open.map((s) => (
                  <li key={s.member_id} className="border-b border-rule">
                    <form action={signOutMemberAction} className="flex min-h-12 items-center gap-4 py-2">
                      <input type="hidden" name="memberId" value={s.member_id} />
                      <span aria-hidden className="size-2.5 shrink-0 bg-blue" />
                      <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-4">
                        <span className="font-medium">
                          {s.first_name} {s.last_name}
                        </span>
                        <span className="text-sm text-muted">
                          since {formatDate(s.check_in_at)}, {formatTime(s.check_in_at)}
                        </span>
                      </span>
                      <Button size="sm">Sign out</Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Auto sign-out"
            className="lg:border-l lg:border-ink lg:pl-10"
            description={
              autoTime
                ? `Anyone still signed in at ${formatClockTime(autoTime)} (Pacific) is signed out as of ${formatClockTime(autoTime)}.`
                : "Off. Forgotten sign-outs stay open until someone signs them out or the member scans again."
            }
          >
            <form action={setAutoSignOutAction} className="flex items-end gap-2">
              <Field label="Time" className="flex-1">
                <input type="time" name="time" required defaultValue={autoTime ?? "21:00"} className={inputClass} />
              </Field>
              <Button variant="primary">{autoTime ? "Save" : "Turn on"}</Button>
            </form>
            {autoTime && (
              <form action={setAutoSignOutAction}>
                <input type="hidden" name="time" value="" />
                <Button variant="quiet" size="sm" className="-ml-3">
                  Turn off
                </Button>
              </form>
            )}
          </Section>
        </div>

        <Section
          title="Flagged sessions"
          count={flagged.length}
          description="Last 14 days. Fix wrong hours on the Hours page."
        >
          {flagged.length === 0 && <Empty>Nothing flagged.</Empty>}
          {flagged.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th>When</Th>
                  <Th numeric>Length</Th>
                  <Th>Flags</Th>
                </tr>
              </thead>
              <tbody>
                {flagged.map((f) => (
                  <Tr key={f.id}>
                    <Td className="font-medium">
                      {f.first_name} {f.last_name}
                    </Td>
                    <Td className="whitespace-nowrap text-muted">
                      {formatDate(f.check_in_at)}, {formatTime(f.check_in_at)}–
                      {f.check_out_at ? formatTime(f.check_out_at) : "now"}
                    </Td>
                    <Td numeric>{f.check_out_at ? formatDuration(f.check_in_at, f.check_out_at) : "open"}</Td>
                    <Td>
                      <span className="flex flex-wrap gap-1.5">
                        {f.flags.map((flag) => (
                          <Tag key={flag}>{FLAG_LABELS[flag] ?? flag}</Tag>
                        ))}
                      </span>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>

        <Section
          title="All members"
          count={members.length}
          description="Everyone with the member role in Discord, using their server nickname. To add someone, give them the role; to remove them, take it away. Their hours stay either way."
        >
          <Table>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Discord</Th>
                <Th>Status</Th>
                <Th numeric>Sign-in</Th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <Tr key={m.id} className={m.active ? undefined : "text-faint"}>
                  <Td className="font-medium">{fullName(m)}</Td>
                  <Td className={m.active ? "text-muted" : undefined}>
                    {m.discord_id ? discordLabel(m.discord_id, guildById) : "—"}
                  </Td>
                  <Td>{m.active ? "Active" : "Inactive (no member role)"}</Td>
                  <Td numeric>
                    {signedIn.has(m.id) ? (
                      <Tag tone="live">Signed in</Tag>
                    ) : m.active ? (
                      // Override for a dead phone. Signs out the normal way.
                      <form action={overrideSignInAction}>
                        <input type="hidden" name="memberId" value={m.id} />
                        <Button size="sm">Sign in now</Button>
                      </form>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Section>
      </AdminMain>
    </>
  );
}

function fullName(m: Member): string {
  return `${m.first_name} ${m.last_name}`.trim();
}

function discordLabel(discordId: string, guildById: Map<string, GuildMember>): string {
  // Empty when Discord couldn't be reached, which says nothing about this person.
  if (guildById.size === 0) return "—";
  const g = guildById.get(discordId);
  return g ? `@${g.username}` : "(not in server)";
}

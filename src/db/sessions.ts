import "server-only";
import type postgres from "postgres";
import { db } from "@/db/client";
import { sha256Hex } from "@/lib/crypto";

// A check-in matches the meeting it falls in. Members who arrive up to an
// hour early still count toward that meeting. Not in the spec; adjust here.
const EARLY_ARRIVAL = "1 hour";

// Not in the spec. Long enough to step away from the camera, short enough
// that nobody signs in and wants to leave within it.
const REPEAT_IGNORE = "1 minute";

// Sessions longer than this are flagged for review when they close (Design.md
// §9), however they close. Longer than any real day in the shop, so it's
// almost always a forgotten sign-out.
export const LONG_SESSION = "7 hours";
export const LONG_SESSION_FLAG = "long_session";

type Sql = postgres.Sql | postgres.TransactionSql;

// The new flags for a session being closed. Only valid inside an
// `update sessions s ... from (...) c` whose new check_out_at is `c.at`:
// SET expressions see the old row, so this can't read the new check_out_at.
function flagsOnClose(sql: Sql) {
  return sql`
    case when c.at - s.check_in_at > ${LONG_SESSION}::interval
      then array_append(s.flags, ${LONG_SESSION_FLAG})
      else s.flags
    end
  `;
}

// Signs out anyone still signed in when the mentor-set auto sign-out time
// (settings.auto_sign_out_at, Pacific) passed, as of that time, with
// closed_by = 'auto'. The cutoff is the first one after the session started,
// so someone who signs in after it is signed out at the next day's.
//
// Vercel only runs the cron once a night, so this also runs just before
// anything that reads or closes an open session (a scan, a mentor sign-out
// or override, /admin). Pass memberId to do it for one person only.
export async function autoSignOut(
  sql: Sql = db(),
  memberId?: string,
): Promise<{ first_name: string; last_name: string }[]> {
  return sql<{ first_name: string; last_name: string }[]>`
    with due as (
      select s.id, cutoff.at
      from sessions s
      cross join settings st
      cross join lateral (
        select (s.check_in_at at time zone 'America/Los_Angeles') as local_in
      ) i
      cross join lateral (
        select (
          i.local_in::date + st.auto_sign_out_at
          + case when i.local_in::date + st.auto_sign_out_at > i.local_in
              then interval '0' else interval '1 day' end
        ) at time zone 'America/Los_Angeles' as at
      ) cutoff
      where s.check_out_at is null
        and st.auto_sign_out_at is not null
        and cutoff.at <= now()
        ${memberId ? sql`and s.member_id = ${memberId}` : sql``}
    ),
    closed as (
      update sessions s
      set check_out_at = c.at, closed_by = 'auto', flags = ${flagsOnClose(sql)}
      from due c
      where s.id = c.id
      returning s.member_id
    )
    select m.first_name, m.last_name
    from closed
    join members m on m.id = closed.member_id
    order by m.last_name, m.first_name
  `;
}

export type ScannedMember = {
  first_name: string;
  last_name: string;
  photo_url: string | null;
};

export type ScanResult =
  | { ok: true; action: "check_in"; member: ScannedMember; checkInAt: Date }
  | {
      ok: true;
      action: "check_out";
      member: ScannedMember;
      checkInAt: Date;
      checkOutAt: Date;
    }
  | { ok: false; reason: "invalid_badge" | "invalid_phone_qr" | "inactive" | "repeat" };

// The kiosk scanned a phone QR (Design.md §5a) or a printed badge (§5d).
// Whether this is a check-in or a check-out depends only on whether the
// member has an open session. Both keep working, so one held in front of
// the camera would sign in and straight back out: ignore it for a minute
// after the member's last scan. Nothing is flagged; the kiosk saying the
// name out loud in the middle of the shop is the check.
export async function scanMemberToken(kind: "badge" | "phone", token: string): Promise<ScanResult> {
  const hash = sha256Hex(token);
  return db().begin(async (tx) => {
    const [member] = await (kind === "badge"
      ? tx<{ id: string }[]>`select id from members where token_hash = ${hash}`
      : tx<{ id: string }[]>`select id from members where qr_token_hash = ${hash}`);
    if (!member) {
      return { ok: false, reason: kind === "badge" ? "invalid_badge" : "invalid_phone_qr" } as const;
    }
    return toggleSession(tx, member.id);
  });
}

async function toggleSession(tx: postgres.TransactionSql, memberId: string): Promise<ScanResult> {
  // Locking the member row serializes two scans for the same person, so
  // they can't both see "no open session" and both check in.
  const [member] = await tx<(ScannedMember & { active: boolean })[]>`
    select first_name, last_name, photo_url, active
    from members where id = ${memberId}
    for update
  `;
  if (!member.active) return { ok: false, reason: "inactive" } as const;

  // A session forgotten past the auto sign-out time ends then, so this scan
  // is a fresh check-in rather than a check-out crediting the whole night.
  await autoSignOut(tx, memberId);

  const scanned = {
    first_name: member.first_name,
    last_name: member.last_name,
    photo_url: member.photo_url,
  };

  const [recent] = await tx`
    select 1 from sessions
    where member_id = ${memberId}
      and greatest(check_in_at, check_out_at) > now() - ${REPEAT_IGNORE}::interval
  `;
  if (recent) return { ok: false, reason: "repeat" } as const;

  // The only UPDATE sessions ever gets from a tap (CLAUDE.md invariant #2).
  const [closed] = await tx<{ check_in_at: Date; check_out_at: Date }[]>`
    update sessions s
    set check_out_at = c.at, closed_by = 'tap', flags = ${flagsOnClose(tx)}
    from (select now() as at) c
    where s.member_id = ${memberId} and s.check_out_at is null
    returning s.check_in_at, s.check_out_at
  `;
  if (closed) {
    return {
      ok: true,
      action: "check_out",
      member: scanned,
      checkInAt: closed.check_in_at,
      checkOutAt: closed.check_out_at,
    } as const;
  }

  const [opened] = await tx<{ check_in_at: Date }[]>`
    insert into sessions (member_id, meeting_id, check_in_at, source)
    values (
      ${memberId},
      (
        select id from meetings
        where now() >= starts_at - ${EARLY_ARRIVAL}::interval and now() < ends_at
        order by starts_at
        limit 1
      ),
      now(),
      'qr'
    )
    returning check_in_at
  `;
  return { ok: true, action: "check_in", member: scanned, checkInAt: opened.check_in_at } as const;
}

// ---------------------------------------------------------------------------
// Closing sessions without a tap. These, and the tap above, are the only
// UPDATEs sessions ever gets: check_out_at and closed_by, and only on open
// sessions (CLAUDE.md invariant #2).
// ---------------------------------------------------------------------------

export type OpenSession = {
  member_id: string;
  first_name: string;
  last_name: string;
  check_in_at: Date;
};

export async function listOpenSessions(): Promise<OpenSession[]> {
  return db()<OpenSession[]>`
    select s.member_id, m.first_name, m.last_name, s.check_in_at
    from sessions s
    join members m on m.id = s.member_id
    where s.check_out_at is null
    order by m.last_name, m.first_name
  `;
}

// Leadership's end-of-day sign-out (/sign-out-all in Discord, or the button
// on /admin), and the per-person version. Credits time up to now, the same
// as if each member had tapped out themselves. Returns who was signed out.
// Sessions already past the auto sign-out time end at that time instead,
// and aren't in the list.
export async function signOutAll(): Promise<{ first_name: string; last_name: string }[]> {
  await autoSignOut();
  return db()<{ first_name: string; last_name: string }[]>`
    with closed as (
      update sessions s
      set check_out_at = c.at, closed_by = 'admin', flags = ${flagsOnClose(db())}
      from (select now() as at) c
      where s.check_out_at is null
      returning s.member_id
    )
    select m.first_name, m.last_name
    from closed c
    join members m on m.id = c.member_id
    order by m.last_name, m.first_name
  `;
}

export async function signOutMember(memberId: string): Promise<void> {
  await autoSignOut(db(), memberId);
  await db()`
    update sessions s
    set check_out_at = c.at, closed_by = 'admin', flags = ${flagsOnClose(db())}
    from (select now() as at) c
    where s.member_id = ${memberId} and s.check_out_at is null
  `;
}

export type FlaggedSession = {
  id: string;
  first_name: string;
  last_name: string;
  check_in_at: Date;
  check_out_at: Date | null;
  flags: string[];
};

// The mentor review list (Design.md §9): recent flagged sessions, most
// flags first.
export async function listFlaggedSessions(days = 14): Promise<FlaggedSession[]> {
  return db()<FlaggedSession[]>`
    select s.id, m.first_name, m.last_name, s.check_in_at, s.check_out_at, s.flags
    from sessions s
    join members m on m.id = s.member_id
    where cardinality(s.flags) > 0
      and s.check_in_at > now() - make_interval(days => ${days})
    order by cardinality(s.flags) desc, s.check_in_at desc
  `;
}

export type ExportSession = {
  first_name: string;
  last_name: string;
  day: string; // YYYY-MM-DD, Pacific, the day the session started
  weekday: string; // "Mon"
  check_in_at: Date;
  check_out_at: Date | null;
  minutes: number | null; // null while open: time counts once they sign out
  meal: "Lunch" | "Dinner" | null;
};

// Every session for the Sessions sheet of the .xlsx export, newest first.
//
// Meal is for the mentor's dining hall record (not in the spec): Dinner if
// the session overlaps 6:00-7:00 PM on a weekday, Lunch if it overlaps
// 12:30-1:30 PM on a Saturday, judged on the Pacific day it started. Any
// overlap counts; ending at exactly 6:00 doesn't. An open session counts as
// present until now. The windows are built in Pacific wall-clock time and
// converted to timestamptz here, so they stay right across DST changes.
export async function listSessionsForExport(): Promise<ExportSession[]> {
  return db()<ExportSession[]>`
    with s as (
      select
        s.*,
        (s.check_in_at at time zone 'America/Los_Angeles')::date as d
      from sessions s
    ),
    w as (
      select
        s.*,
        case
          when extract(isodow from d) between 1 and 5 then 'Dinner'
          when extract(isodow from d) = 6 then 'Lunch'
        end as label,
        case
          when extract(isodow from d) between 1 and 5 then (d + time '18:00') at time zone 'America/Los_Angeles'
          when extract(isodow from d) = 6 then (d + time '12:30') at time zone 'America/Los_Angeles'
        end as lo,
        case
          when extract(isodow from d) between 1 and 5 then (d + time '19:00') at time zone 'America/Los_Angeles'
          when extract(isodow from d) = 6 then (d + time '13:30') at time zone 'America/Los_Angeles'
        end as hi
      from s
    )
    select
      m.first_name, m.last_name,
      to_char(w.d, 'YYYY-MM-DD') as day,
      to_char(w.d, 'Dy') as weekday,
      w.check_in_at, w.check_out_at,
      round(extract(epoch from (w.check_out_at - w.check_in_at)) / 60)::int as minutes,
      case
        when w.check_in_at < w.hi and coalesce(w.check_out_at, now()) > w.lo then w.label
      end as meal
    from w
    join members m on m.id = w.member_id
    order by w.check_in_at desc, m.last_name, m.first_name
  `;
}

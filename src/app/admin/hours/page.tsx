import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { listAdjustments } from "@/db/adjustments";
import { hoursByMember, listPeriods } from "@/db/hours";
import { buttonClass, Button } from "@/components/button";
import { Field, inputClass } from "@/components/field";
import { HoursBar, hoursPerSlat, slatOffset } from "@/components/hours-bar";
import { Notice } from "@/components/notice";
import { Empty, Section } from "@/components/section";
import { Table, Td, Th, Tr } from "@/components/table";
import { requireAdmin } from "@/lib/auth";
import { compRequirement, type CompRequirement } from "@/lib/comp";
import { cx } from "@/lib/cx";
import { formatCalendarDate, formatDate, formatHours } from "@/lib/time";
import {
  createPeriodAction,
  deletePeriodAction,
  overrideRecordSessionAction,
  removeHoursAction,
} from "../actions";
import { AdminHeader, AdminMain, PageTitle } from "../admin-header";

// The widest any hours bar gets; the scale is picked so the top total fits.
const BAR_PX = 300;

export const metadata: Metadata = { title: "Hours" };

const ERRORS: Record<string, string> = {
  "invalid-period": "A period needs a name, a start date, and an end date.",
  "period-end-before-start": "The period has to end on or after the day it starts.",
  "mentor-not-on-roster": "You're not on the roster yet. Open the roster page once to sync it with Discord, then try again.",
  "invalid-removal": "Pick a member, a number of hours above zero, and a reason.",
  not_found: "That member isn't on the roster.",
  inactive: "They're inactive because they don't have the member role in Discord.",
  "invalid-session": "Pick a member, a date, a start time, and an end time.",
  end_before_start: "The session has to end after it starts.",
  in_future: "That session hasn't ended yet. Use Sign in now on the roster instead.",
  overlap: "That overlaps a session they already have, which would count the time twice.",
  more_than_total: "That's more hours than they have in total.",
};

export default async function HoursPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; error?: string }>;
}) {
  await requireAdmin();
  const { period, error } = await searchParams;

  const periods = await listPeriods();
  // Chosen from the list rather than queried, so a stale or edited link
  // falls back to all time instead of erroring.
  const selected = periods.find((p) => p.id === period) ?? null;
  const [rows, adjustments] = await Promise.all([
    hoursByMember(selected && { startsOn: selected.starts_on, endsOn: selected.ends_on }),
    listAdjustments(),
  ]);
  // The removal picker shows all-time totals, since that's the most anyone can lose.
  const allTime = selected ? await hoursByMember(null) : rows;
  // The member pickers below are easier to use in name order.
  const byName = allTime.toSorted(
    (a, b) => a.last_name.localeCompare(b.last_name) || a.first_name.localeCompare(b.first_name),
  );

  // The requirement line only means something when the table covers the
  // range the requirement counts: all time, or exactly its own date range.
  // A misconfigured requirement hides the line rather than breaking the page.
  let comp: CompRequirement | null = null;
  try {
    comp = compRequirement();
  } catch {
    comp = null;
  }
  const requirement =
    comp &&
    (selected
      ? comp.countFrom === selected.starts_on && comp.date === selected.ends_on
      : comp.countFrom === null)
      ? comp.requiredMinutes
      : null;
  const perSlat = hoursPerSlat(Math.max(requirement ?? 0, ...rows.map((m) => m.minutes)), BAR_PX);

  return (
    <>
      <AdminHeader current="hours" />
      <AdminMain>
        <div className="flex flex-col gap-4">
          <PageTitle
            title="Hours"
            action={
              // A plain <a>: it's a file download, not a page to navigate to.
              <a href="/admin/hours/export" download className={buttonClass()}>
                Export .xlsx
              </a>
            }
          />
          {error && ERRORS[error] && <Notice tone="error">{ERRORS[error]}</Notice>}
        </div>

        <div className="grid gap-12 lg:grid-cols-[1fr_340px] lg:gap-14">
          <section className="flex min-w-0 flex-col gap-4">
            <nav className="flex flex-wrap gap-x-6 border-b border-rule" aria-label="Period">
              <PeriodLink href="/admin/hours" current={!selected}>
                All time
              </PeriodLink>
              {periods.map((p) => (
                <PeriodLink key={p.id} href={`/admin/hours?period=${p.id}`} current={selected?.id === p.id}>
                  {p.name}
                </PeriodLink>
              ))}
            </nav>
            <p className="text-sm leading-relaxed text-muted">
              {selected
                ? `${formatCalendarDate(selected.starts_on)} – ${formatCalendarDate(selected.ends_on)}. `
                : ""}
              Time counts once someone signs out. Adjustments count on the day they were entered.
              {requirement !== null && (
                <>
                  {" "}
                  {comp?.name ?? "The next competition"} needs {formatHours(requirement)} h; the line marks it.
                </>
              )}
            </p>

            <Table>
              <thead>
                <tr>
                  <Th>Name</Th>
                  <Th numeric>Sessions</Th>
                  <Th className="relative hidden pl-6 sm:table-cell">
                    1 slat = {perSlat} h
                    {requirement !== null && (
                      // Sits just right of the line, where the "short" notes below it start.
                      <span
                        className="absolute bottom-2 font-semibold text-ink"
                        style={{ left: 24 + slatOffset(requirement, perSlat) + 10 }}
                      >
                        {formatHours(requirement)} h needed
                      </span>
                    )}
                  </Th>
                  <Th numeric>Hours</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => {
                  const short = requirement !== null && m.active && m.minutes < requirement;
                  return (
                    <Tr key={m.id} className={m.active ? undefined : "text-faint"}>
                      <Td className="font-medium">
                        {m.first_name} {m.last_name}
                        {!m.active && <span className="font-normal"> (inactive)</span>}
                      </Td>
                      <Td numeric className={m.active ? "text-muted" : undefined}>
                        {m.sessions}
                      </Td>
                      <Td className="relative hidden pl-6 sm:table-cell" style={{ width: BAR_PX + 48 }}>
                        <HoursBar minutes={m.minutes} perSlat={perSlat} muted={!m.active} />
                        {requirement !== null && (
                          <>
                            <span
                              aria-hidden
                              className="absolute inset-y-0 border-l border-ink"
                              style={{ left: 24 + slatOffset(requirement, perSlat) }}
                            />
                            {short && (
                              <span
                                className="absolute top-1/2 -translate-y-1/2 text-[13px] whitespace-nowrap text-muted"
                                style={{ left: 24 + slatOffset(requirement, perSlat) + 10 }}
                              >
                                {formatHours(requirement - m.minutes)} h short
                              </span>
                            )}
                          </>
                        )}
                      </Td>
                      <Td numeric className="w-16 font-semibold">
                        {formatHours(m.minutes)}
                      </Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </section>

          <aside className="flex flex-col gap-12 lg:border-l lg:border-ink lg:pl-10">
            <Section
              title="Record a past session"
              description={
                <>
                  For when someone was there but couldn&apos;t scan (kiosk or Wi-Fi down). Times are Pacific. It&apos;s
                  recorded under your name and flagged for review.
                </>
              }
            >
              <form action={overrideRecordSessionAction} className="grid grid-cols-3 gap-3">
                <Field label="Member" className="col-span-3">
                  <select name="memberId" required defaultValue="" className={inputClass}>
                    <option value="" disabled>
                      Choose a member
                    </option>
                    {byName
                      .filter((m) => m.active)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.first_name} {m.last_name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Date" className="col-span-3">
                  <input name="date" type="date" required className={inputClass} />
                </Field>
                <Field label="Start" className="col-span-3 sm:col-span-1 lg:col-span-3 xl:col-span-1">
                  <input name="start" type="time" required className={inputClass} />
                </Field>
                <Field label="End" className="col-span-3 sm:col-span-1 lg:col-span-3 xl:col-span-1">
                  <input name="end" type="time" required className={inputClass} />
                </Field>
                <Field label="Note" className="col-span-3">
                  <input name="note" placeholder="Why (optional)" className={inputClass} />
                </Field>
                <div className="col-span-3">
                  <Button variant="primary">Record session</Button>
                </div>
              </form>
            </Section>

            <Section
              title="Remove hours"
              description={
                <>
                  Recorded under your name with the reason, and listed below. Sessions aren&apos;t changed: the hours
                  come off the total today, so they count against the period that includes today.
                </>
              }
            >
              <form action={removeHoursAction} className="grid grid-cols-[96px_1fr] gap-3">
                <Field label="Member" className="col-span-2">
                  <select name="memberId" required defaultValue="" className={inputClass}>
                    <option value="" disabled>
                      Choose a member
                    </option>
                    {byName
                      .filter((m) => m.minutes > 0)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.first_name} {m.last_name} ({formatHours(m.minutes)} h)
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Hours">
                  <input name="hours" type="number" min="0.01" step="any" required className={inputClass} />
                </Field>
                <Field label="Reason">
                  <input name="reason" required placeholder="e.g. left early on Oct 20" className={inputClass} />
                </Field>
                <div className="col-span-2">
                  <Button variant="danger">Remove hours</Button>
                </div>
              </form>
            </Section>
          </aside>
        </div>

        <Section title="Adjustments" count={adjustments.length}>
          {adjustments.length === 0 && <Empty>No adjustments yet.</Empty>}
          {adjustments.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <Th>When</Th>
                  <Th>Member</Th>
                  <Th numeric>Hours</Th>
                  <Th className="pl-4">Reason</Th>
                  <Th>By</Th>
                </tr>
              </thead>
              <tbody>
                {adjustments.map((a) => (
                  <Tr key={a.id}>
                    <Td className="whitespace-nowrap text-muted">{formatDate(a.created_at)}</Td>
                    <Td className="font-medium">{a.member_name}</Td>
                    <Td numeric className={a.delta_min < 0 ? "font-semibold text-red" : "font-semibold text-blue"}>
                      {a.delta_min < 0 ? "−" : "+"}
                      {formatHours(Math.abs(a.delta_min))}
                    </Td>
                    <Td className="pl-4">{a.reason}</Td>
                    <Td className="text-muted">{a.mentor_name}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Section>

        <Section
          title="Periods"
          count={periods.length}
          description={
            <>
              A period is just a name and a date range (Pacific, both days included). Deleting one doesn&apos;t touch
              anyone&apos;s hours.
            </>
          }
        >
          {periods.length === 0 && <Empty>No periods yet. Make one below to see hours for a season.</Empty>}
          {periods.length > 0 && (
            <ul className="border-t border-ink">
              {periods.map((p) => (
                <li key={p.id} className="border-b border-rule">
                  <form action={deletePeriodAction} className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 py-2">
                    <input type="hidden" name="periodId" value={p.id} />
                    <span className="min-w-48 font-medium">{p.name}</span>
                    <span className="flex-1 text-sm text-muted">
                      {formatCalendarDate(p.starts_on)} – {formatCalendarDate(p.ends_on)}
                    </span>
                    <Button variant="danger" size="sm">
                      Delete
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <form action={createPeriodAction} className="grid gap-3 sm:grid-cols-[1fr_180px_180px_auto] sm:items-end">
            <Field label="Name">
              <input name="name" placeholder="e.g. Build season 2027" required className={inputClass} />
            </Field>
            <Field label="Starts">
              <input name="startsOn" type="date" required className={inputClass} />
            </Field>
            <Field label="Ends">
              <input name="endsOn" type="date" required className={inputClass} />
            </Field>
            <Button variant="primary">Create period</Button>
          </form>
        </Section>
      </AdminMain>
    </>
  );
}

function PeriodLink({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cx(
        "-mb-px border-b-2 py-2.5 text-[15px] transition-colors duration-150",
        current ? "border-blue font-semibold text-blue" : "border-transparent font-medium text-muted hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}

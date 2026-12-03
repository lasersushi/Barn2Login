import ExcelJS from "exceljs";
import { periodColumn, type HoursSummary } from "@/db/hours";
import type { ExportSession } from "@/db/sessions";
import { formatTime } from "@/lib/time";

// Two sheets:
//   - Hours: the same table as the nightly hours.csv, but hours are stored as
//     numbers (shown to one decimal, like the site) so mentors can sum and sort.
//   - Sessions: every sign-in and sign-out, in Pacific time, with a Meal column
//     for the dining hall record (rule in listSessionsForExport).
export async function hoursWorkbook({ periods, rows }: HoursSummary, sessions: ExportSession[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const hours = { style: { numFmt: "0.0" } };

  const sheet = workbook.addWorksheet("Hours", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    { header: "First name", key: "first", width: 16 },
    { header: "Last name", key: "last", width: 18 },
    { header: "Status", key: "status", width: 10 },
    { header: "All time (hours)", key: "all", width: 16, ...hours },
    ...periods.map((p, i) => ({ header: periodColumn(p), key: `p${i}`, width: 22, ...hours })),
  ];
  for (const { member: m, periodMinutes } of rows) {
    sheet.addRow({
      first: m.first_name,
      last: m.last_name,
      status: m.active ? "Active" : "Inactive",
      all: m.minutes / 60,
      ...Object.fromEntries(periodMinutes.map((min, i) => [`p${i}`, min / 60])),
    });
  }
  styleHeader(sheet);

  // Times are written as text, already in Pacific time. An Excel date has no
  // time zone and exceljs writes Dates as UTC, which would show 7-8 hours off.
  const log = workbook.addWorksheet("Sessions", { views: [{ state: "frozen", ySplit: 1 }] });
  log.columns = [
    { header: "First name", key: "first", width: 16 },
    { header: "Last name", key: "last", width: 18 },
    { header: "Date", key: "day", width: 12 },
    { header: "Day", key: "weekday", width: 6 },
    { header: "Signed in", key: "in", width: 11 },
    { header: "Signed out", key: "out", width: 15 },
    { header: "Hours", key: "hours", width: 8, ...hours },
    { header: "Meal", key: "meal", width: 8 },
  ];
  for (const s of sessions) {
    log.addRow({
      first: s.first_name,
      last: s.last_name,
      day: s.day,
      weekday: s.weekday,
      in: formatTime(s.check_in_at),
      out: s.check_out_at ? formatTime(s.check_out_at) : "Still signed in",
      hours: s.minutes === null ? null : s.minutes / 60,
      meal: s.meal ?? "",
    });
  }
  styleHeader(log);

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function styleHeader(sheet: ExcelJS.Worksheet) {
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.alignment = { wrapText: true, vertical: "top" };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } };
}

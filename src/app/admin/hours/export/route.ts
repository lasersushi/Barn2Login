import { hoursSummary, pacificToday } from "@/db/hours";
import { listSessionsForExport } from "@/db/sessions";
import { requireAdmin } from "@/lib/auth";
import { hoursWorkbook } from "@/lib/xlsx";

// The "Export .xlsx" link on /admin/hours. Everyone, all time plus one
// column per period, regardless of which period tab is open; and a second
// sheet listing every session with its times and meal.
export async function GET() {
  await requireAdmin();
  const [summary, sessions, day] = await Promise.all([hoursSummary(), listSessionsForExport(), pacificToday()]);
  const file = await hoursWorkbook(summary, sessions);
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="barn2-hours-${day}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}

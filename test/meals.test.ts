import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { hoursSummary } from "@/db/hours";
import { listSessionsForExport } from "@/db/sessions";
import { hoursWorkbook } from "@/lib/xlsx";
import { sql } from "./db-client";

// The Sessions sheet of the .xlsx export, and its Meal column (the mentor's
// dining hall record).

async function addMember(first = "Ada") {
  const [m] = await sql<{ id: string }[]>`
    insert into members (first_name, last_name) values (${first}, 'Lovelace') returning id
  `;
  return m.id;
}

async function addSession(memberId: string, checkIn: string, checkOut: string | null) {
  await sql`
    insert into sessions (member_id, check_in_at, check_out_at, source, closed_by)
    values (${memberId}, ${checkIn}, ${checkOut}, 'qr', ${checkOut ? "tap" : null})
  `;
}

describe("listSessionsForExport meal", () => {
  // Dates in 2026: Oct 1 is a Thursday, Oct 3 a Saturday, Oct 4 a Sunday.
  // Nov 5 (a Thursday) is after DST ends on Nov 1, so it's PST (-08).
  async function mealOf(checkIn: string, checkOut: string | null) {
    await sql`truncate sessions`;
    await addSession(await addMember(), checkIn, checkOut);
    const [row] = await listSessionsForExport();
    return row.meal;
  }

  it("marks Dinner for any overlap with 6-7 PM on a weekday", async () => {
    expect(await mealOf("2026-10-01 17:00-07", "2026-10-01 18:15-07")).toBe("Dinner");
    expect(await mealOf("2026-10-01 18:30-07", "2026-10-01 18:45-07")).toBe("Dinner");
    expect(await mealOf("2026-10-01 18:55-07", "2026-10-01 21:00-07")).toBe("Dinner");
    expect(await mealOf("2026-10-02 15:00-07", "2026-10-02 20:00-07")).toBe("Dinner"); // Friday
  });

  it("leaves weekday sessions outside 6-7 PM blank, including ones that only touch it", async () => {
    expect(await mealOf("2026-10-01 16:00-07", "2026-10-01 18:00-07")).toBeNull();
    expect(await mealOf("2026-10-01 19:00-07", "2026-10-01 20:00-07")).toBeNull();
    expect(await mealOf("2026-10-01 12:00-07", "2026-10-01 14:00-07")).toBeNull();
  });

  it("marks Lunch for 12:30-1:30 PM on Saturday, and no Dinner on Saturday", async () => {
    expect(await mealOf("2026-10-03 12:00-07", "2026-10-03 12:45-07")).toBe("Lunch");
    expect(await mealOf("2026-10-03 09:00-07", "2026-10-03 17:00-07")).toBe("Lunch");
    expect(await mealOf("2026-10-03 13:30-07", "2026-10-03 15:00-07")).toBeNull();
    expect(await mealOf("2026-10-03 18:00-07", "2026-10-03 19:00-07")).toBeNull();
  });

  it("never marks a meal on Sunday", async () => {
    expect(await mealOf("2026-10-04 12:00-07", "2026-10-04 19:30-07")).toBeNull();
  });

  it("follows Pacific wall-clock time after DST ends", async () => {
    expect(await mealOf("2026-11-05 17:30-08", "2026-11-05 18:30-08")).toBe("Dinner");
    // 5:00-5:59 PM PST would be 6:00-6:59 PM in PDT; it must not count.
    expect(await mealOf("2026-11-05 17:00-08", "2026-11-05 17:59-08")).toBeNull();
  });

  it("counts an open session as present until now, with no hours yet", async () => {
    await addSession(await addMember(), "2026-10-01 17:00-07", null);
    const [row] = await listSessionsForExport();
    expect(row.meal).toBe("Dinner");
    expect(row.minutes).toBeNull();
    expect(row.check_out_at).toBeNull();
  });
});

describe("hoursWorkbook Sessions sheet", () => {
  it("lists sessions newest first with Pacific times, hours and meal", async () => {
    const ada = await addMember("Ada");
    await addSession(ada, "2026-10-01 16:00-07", "2026-10-01 19:30-07");
    await addSession(ada, "2026-10-03 09:00-07", "2026-10-03 11:00-07");
    await addSession(ada, "2026-11-05 16:00-08", null);

    const workbook = new ExcelJS.Workbook();
    const file = await hoursWorkbook(await hoursSummary(), await listSessionsForExport());
    await workbook.xlsx.load(file as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const sheet = workbook.getWorksheet("Sessions")!;

    expect(sheet.getRow(1).values).toEqual([
      undefined,
      "First name",
      "Last name",
      "Date",
      "Day",
      "Signed in",
      "Signed out",
      "Hours",
      "Meal",
    ]);
    expect(sheet.rowCount).toBe(4);

    const open = sheet.getRow(2);
    expect(open.getCell(3).value).toBe("2026-11-05");
    expect(open.getCell(5).value).toBe("4:00 PM");
    expect(open.getCell(6).value).toBe("Still signed in");
    expect(open.getCell(7).value).toBeNull();

    const saturday = sheet.getRow(3);
    expect(saturday.getCell(4).value).toBe("Sat");
    expect(saturday.getCell(8).value).toBe("");

    const dinner = sheet.getRow(4);
    expect(dinner.getCell(1).value).toBe("Ada");
    expect(dinner.getCell(3).value).toBe("2026-10-01");
    expect(dinner.getCell(4).value).toBe("Thu");
    expect(dinner.getCell(5).value).toBe("4:00 PM");
    expect(dinner.getCell(6).value).toBe("7:30 PM");
    expect(dinner.getCell(7).value).toBeCloseTo(3.5);
    expect(dinner.getCell(7).numFmt).toBe("0.0");
    expect(dinner.getCell(8).value).toBe("Dinner");
  });
});

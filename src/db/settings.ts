import "server-only";
import { db } from "@/db/client";

// The settings table has exactly one row (see its migration).

// "HH:MM" on a 24-hour Pacific clock, or null when auto sign-out is off.
export async function getAutoSignOutTime(): Promise<string | null> {
  const [row] = await db()<{ time: string | null }[]>`
    select left(auto_sign_out_at::text, 5) as time from settings
  `;
  return row?.time ?? null;
}

export async function setAutoSignOutTime(time: string | null): Promise<void> {
  await db()`update settings set auto_sign_out_at = ${time}::time, updated_at = now()`;
}

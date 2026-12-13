import { cx } from "@/lib/cx";

// Each slat is this many pixels wide, gap included.
export const SLAT_PX = 6;
const STEPS = [1, 2, 5, 10, 20, 50, 100];

/**
 * How many hours one slat stands for, so the longest bar fits in `widthPx`.
 * It is one fixed scale for the whole table, never per row, so bars compare
 * honestly; the table says the scale out loud.
 */
export function hoursPerSlat(maxMinutes: number, widthPx: number): number {
  const fits = Math.floor(widthPx / SLAT_PX);
  return STEPS.find((h) => Math.ceil(maxMinutes / 60 / h) <= fits) ?? STEPS[STEPS.length - 1];
}

/** Pixels from the bar's start to where `minutes` falls on the scale. */
export function slatOffset(minutes: number, perSlat: number): number {
  return (minutes / 60 / perSlat) * SLAT_PX;
}

/**
 * Hours drawn as slats, cut like the 2 in the team logo. Partial hours round
 * to the nearest slat; the exact figure always sits beside the bar.
 */
export function HoursBar({ minutes, perSlat, muted }: { minutes: number; perSlat: number; muted?: boolean }) {
  const slats = Math.round(Math.max(0, minutes) / 60 / perSlat);
  if (slats === 0) return null;
  return (
    <span
      aria-hidden
      className={cx("slats block h-3.5", muted ? "text-[#9db4cc]" : "text-blue")}
      style={{ width: slats * SLAT_PX }}
    />
  );
}

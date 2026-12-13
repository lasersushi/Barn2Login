import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

// Native controls stay native, so time and date pickers and `required`
// behave as the browser intends; only the look is shared.
export const inputClass =
  "h-10 w-full rounded-sm border border-faint bg-paper px-3 text-[15px] text-ink placeholder:text-faint hover:border-ink focus:border-blue focus:outline-none focus-visible:outline-none focus:ring-1 focus:ring-blue";

/** A label above its control. */
export function Field({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={cx("flex flex-col gap-1.5", className)}>
      <span className="text-[13px] font-medium text-ink">{label}</span>
      {children}
    </label>
  );
}

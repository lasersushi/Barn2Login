import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

type Tone = "error" | "success" | "warning";

const TONES: Record<Tone, string> = {
  error: "border-red bg-red-wash",
  success: "border-blue bg-blue-wash",
  warning: "border-ink bg-paper",
};

/** A message above the page's content: what happened, and what to do. */
export function Notice({ tone, className, children }: { tone: Tone; className?: string; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cx("rounded-sm border px-4 py-3 text-[15px] leading-snug text-ink", TONES[tone], className)}
    >
      {children}
    </p>
  );
}

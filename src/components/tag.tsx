import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

type Tone = "live" | "plain" | "faint";

const TONES: Record<Tone, string> = {
  // Blue is for what's live right now: someone signed in.
  live: "border-blue bg-blue text-paper",
  plain: "border-ink text-ink",
  faint: "border-rule text-muted",
};

/** A small outlined label: a status or a flag on a row. */
export function Tag({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex h-6 items-center rounded-sm border px-2 text-[13px] font-medium whitespace-nowrap",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

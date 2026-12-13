import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

type Variant = "primary" | "secondary" | "quiet" | "danger";
type Size = "sm" | "md" | "xl";

const VARIANTS: Record<Variant, string> = {
  primary: "border border-blue bg-blue text-paper hover:border-blue-dark hover:bg-blue-dark",
  secondary: "border border-ink bg-paper text-ink hover:bg-ink hover:text-paper",
  quiet: "border border-transparent text-muted underline-offset-4 hover:text-ink hover:underline",
  danger: "border border-red bg-paper text-red hover:bg-red hover:text-paper",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-[15px]",
  // The kiosk's Start button, tapped once a day from arm's length.
  xl: "h-20 px-16 text-3xl",
};

type Style = { variant?: Variant; size?: Size; className?: string };

/** The button look, for links and downloads that should read as buttons. */
export function buttonClass({ variant = "secondary", size = "md", className }: Style = {}): string {
  return cx(
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-sm font-semibold whitespace-nowrap transition-colors duration-150",
    "disabled:pointer-events-none disabled:border-rule disabled:bg-paper disabled:text-faint",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

/** A plain <button>, so inside a <form> it still submits the form. */
export function Button({ variant, size, className, ...props }: ComponentProps<"button"> & Style) {
  return <button className={buttonClass({ variant, size, className })} {...props} />;
}

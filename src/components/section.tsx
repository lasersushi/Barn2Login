import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** A titled block of a page: italic title, optional count and action, then its content. */
export function Section({
  title,
  count,
  description,
  action,
  className,
  children,
}: {
  title: string;
  count?: number;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cx("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="flex max-w-[65ch] flex-col gap-1">
          <h2 className="font-title text-[22px] leading-tight">
            {title}
            {count !== undefined && <span className="ml-2 text-base font-medium not-italic text-muted">{count}</span>}
          </h2>
          {description && <p className="text-sm leading-relaxed text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** What an empty list says instead of nothing. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="border-t border-ink py-4 text-[15px] text-muted">{children}</p>;
}

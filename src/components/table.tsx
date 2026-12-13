import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

/** A full-width table that scrolls sideways on a phone instead of squashing. */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <table className={cx("w-full border-collapse text-left text-[15px]", className)} {...props} />
    </div>
  );
}

// The header sits on a 1px ink rule, like the line under the logo bar.
export function Th({ numeric, className, ...props }: ComponentProps<"th"> & { numeric?: boolean }) {
  return (
    <th
      className={cx(
        "border-b border-ink py-2 pr-4 text-[13px] font-medium whitespace-nowrap text-muted last:pr-0",
        numeric && "text-right",
        className,
      )}
      {...props}
    />
  );
}

export function Tr({ className, ...props }: ComponentProps<"tr">) {
  return <tr className={cx("border-b border-rule", className)} {...props} />;
}

export function Td({ numeric, className, ...props }: ComponentProps<"td"> & { numeric?: boolean }) {
  return <td className={cx("h-12 py-2 pr-4 align-middle last:pr-0", numeric && "text-right", className)} {...props} />;
}

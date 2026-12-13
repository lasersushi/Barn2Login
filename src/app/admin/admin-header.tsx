import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { cx } from "@/lib/cx";
import { logoutAction } from "./actions";

const TABS = [
  { key: "roster", href: "/admin", label: "Roster" },
  { key: "hours", href: "/admin/hours", label: "Hours" },
  { key: "badges", href: "/admin/badges", label: "Badges" },
] as const;

type Tab = (typeof TABS)[number]["key"];

// Each mentor page passes its own tab rather than reading the URL, so this
// stays a server component. Not an admin layout.tsx: that would also wrap
// /admin/login.
export function AdminHeader({ current }: { current: Tab }) {
  return (
    <header className="border-b border-ink print:hidden">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-stretch gap-4 px-4 sm:gap-10 sm:px-8">
        <Link href="/admin" className="flex items-center" aria-label="Roster">
          <Logo height={34} priority />
        </Link>
        <nav className="flex items-stretch gap-3.5 sm:gap-7" aria-label="Mentor pages">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={t.key === current ? "page" : undefined}
              className={cx(
                "-mb-px flex items-center border-b-2 text-[15px] transition-colors duration-150",
                t.key === current
                  ? "border-blue font-semibold text-blue"
                  : "border-transparent font-medium text-muted hover:text-ink",
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        <form action={logoutAction} className="ml-auto flex items-center">
          <button className="text-[15px] whitespace-nowrap text-muted underline-offset-4 hover:text-ink hover:underline">Log out</button>
        </form>
      </div>
    </header>
  );
}

/** The page column under the header. */
export function AdminMain({ children }: { children: ReactNode }) {
  return <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-4 pt-8 pb-16 sm:px-8">{children}</main>;
}

/** The page's own title, italic like the wordmark, with an optional action at the right. */
export function PageTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <h1 className="font-title text-[44px] leading-none">{title}</h1>
      {action}
    </div>
  );
}

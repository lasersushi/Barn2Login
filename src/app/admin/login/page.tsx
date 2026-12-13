import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { buttonClass } from "@/components/button";
import { Logo } from "@/components/logo";
import { getAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Mentor login" };

export default async function AdminLoginPage() {
  if (await getAdmin()) redirect("/admin");

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-8 p-6">
      <Logo height={56} priority />
      <div className="flex flex-col gap-2 border-t border-ink pt-6">
        <h1 className="font-title text-3xl leading-tight">Mentor login</h1>
        <p className="text-[15px] leading-relaxed text-muted">Sign in with the Discord account on the mentor list.</p>
      </div>
      {/* A plain link, not next/link: this leaves the app for Discord. */}
      <a href="/api/auth/discord/login" className={buttonClass({ variant: "primary" })}>
        Sign in with Discord
      </a>
    </main>
  );
}

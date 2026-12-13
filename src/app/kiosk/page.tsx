import type { Metadata } from "next";
import { Button } from "@/components/button";
import { Field, inputClass } from "@/components/field";
import { Logo } from "@/components/logo";
import { Notice } from "@/components/notice";
import { isKioskPage } from "@/lib/auth";
import { setUpKiosk } from "./actions";
import { Kiosk } from "./kiosk";

export const metadata: Metadata = {
  title: "Barn 2 Kiosk",
  robots: { index: false, follow: false },
};

export default async function KioskPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (await isKioskPage()) return <Kiosk />;

  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center gap-8 p-6">
      <Logo height={56} priority />
      <div className="flex flex-col gap-2">
        <h1 className="font-title text-3xl leading-tight">Set up this device as the kiosk</h1>
        <p className="text-[15px] leading-relaxed text-muted">
          Enter the kiosk secret. You only need to do this once per iPad.
        </p>
      </div>
      <form action={setUpKiosk} className="flex flex-col gap-4 border-t border-ink pt-6">
        <Field label="Kiosk secret">
          <input name="secret" type="password" required autoComplete="off" className={inputClass} />
        </Field>
        {error && <Notice tone="error">That secret didn&apos;t match. Check it with a mentor and try again.</Notice>}
        <Button variant="primary">Set up kiosk</Button>
      </form>
    </main>
  );
}

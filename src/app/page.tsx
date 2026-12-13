import Link from "next/link";
import { buttonClass } from "@/components/button";
import { Logo } from "@/components/logo";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-10 p-6">
      <Logo height={88} priority />
      <div className="flex flex-col gap-6 border-t border-ink pt-8">
        <h1 className="font-title text-4xl leading-tight">Sign-in for Team 751</h1>
        <ol className="flex list-decimal flex-col gap-3 pl-6 text-lg leading-relaxed marker:font-semibold marker:text-blue">
          <li>
            Run <span className="font-semibold">/my-qr</span> in the team Discord once to get your QR code.
          </li>
          <li>Save it to your phone&apos;s Photos.</li>
          <li>Scan it at the kiosk every time you arrive and leave.</li>
        </ol>
      </div>
      <Link href="/admin" className={buttonClass({ className: "self-start" })}>
        Mentor login
      </Link>
    </main>
  );
}

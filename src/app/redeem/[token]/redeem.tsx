"use client";

import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/logo";
import { Notice } from "@/components/notice";

type Issued = { firstName: string; qrDataUrl: string };
type State = { status: "loading" } | { status: "error"; message: string } | ({ status: "ok" } & Issued);

export function Redeem({ token }: { token: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  // React's dev-mode Strict Mode runs effects twice. The link is single-use,
  // so a second POST would fail and replace the QR with an error.
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;

    fetch(`/api/redeem/${encodeURIComponent(token)}`, { method: "POST" })
      .then(async (res) => {
        const body = await res.json();
        setState(res.ok ? { status: "ok", ...body } : { status: "error", message: body.error });
      })
      .catch(() => setState({ status: "error", message: "Couldn't reach the server. Check your connection and try again." }));
  }, [token]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 p-6">
      <Logo height={44} priority />

      {state.status === "loading" && (
        <p className="border-t border-ink pt-6 text-lg" role="status">
          Getting your code…
        </p>
      )}

      {state.status === "error" && <Notice tone="error">{state.message}</Notice>}

      {state.status === "ok" && (
        <>
          <h1 className="border-t border-ink pt-6 font-title text-4xl leading-tight">Hi {state.firstName}</h1>
          {/* A plain <img> so it can be long-pressed and saved to Photos. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={state.qrDataUrl} alt="Your sign-in QR code" className="w-full border border-ink bg-white" />
          <p className="text-lg leading-relaxed">
            This is your permanent sign-in code. Scan it at the kiosk every time you arrive and leave.
          </p>
          <p className="rounded-sm border border-blue bg-blue-wash px-4 py-3 text-[15px] leading-snug">
            <strong>Long-press the code and save it to Photos now.</strong> This page can&apos;t show it again.
          </p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-muted">
            <li>Turn your screen brightness up when you scan.</li>
            <li>Lost it? Run /my-qr with reset set to True. That makes a new code and turns this one off.</li>
          </ul>
        </>
      )}
    </main>
  );
}

"use client";

import type QrScanner from "qr-scanner";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/button";
import { Logo } from "@/components/logo";
import { Notice } from "@/components/notice";

type ScanResponse =
  | {
      ok: true;
      action: "check_in" | "check_out";
      name: string;
      firstName: string;
      photoUrl: string | null;
      detail: string;
    }
  | { ok: false; message: string };

const RESULT_SHOWN_MS = 4000;
// The camera keeps seeing the same phone while the result is on screen.
const SAME_CODE_IGNORE_MS = 15_000;

export function Kiosk() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<QrScanner | null>(null);
  const armedRef = useRef(false);
  const busyRef = useRef(false);
  const lastRef = useRef<{ token: string; at: number } | null>(null);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);

  const [armed, setArmed] = useState(false);
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const onDecode = useCallback(async ({ data }: QrScanner.ScanResult) => {
    const now = Date.now();
    if (busyRef.current) return;
    if (lastRef.current?.token === data && now - lastRef.current.at < SAME_CODE_IGNORE_MS) return;
    busyRef.current = true;
    lastRef.current = { token: data, at: now };

    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: data }),
      });
      const body = await res.json();
      const scanned: ScanResponse = res.ok ? body : { ok: false, message: body.error ?? "Something went wrong." };
      setResult(scanned);
      // Saying the name out loud is the check that the person scanning is
      // the person signing in: everyone in the shop hears it.
      if (scanned.ok) {
        const greeting = scanned.action === "check_in" ? "Welcome" : "Bye";
        speak(`${greeting}, ${scanned.firstName}`, voiceRef.current);
      }
    } catch {
      setResult({ ok: false, message: "Couldn't reach the server. Check the iPad's Wi-Fi." });
    }

    setTimeout(() => {
      setResult(null);
      busyRef.current = false;
    }, RESULT_SHOWN_MS);
  }, []);

  // Safari only grants the camera from a user gesture, hence the Start button.
  // Speech needs one too, and only counts it before the first await. Saying
  // something here unlocks it, and checks the volume is up.
  const start = useCallback(async () => {
    speak("Sign-in ready", voiceRef.current);
    if (!videoRef.current) return;
    // Loaded on demand: the library touches browser-only APIs, and client
    // components are still rendered once on the server.
    const { default: QrScannerLib } = await import("qr-scanner");
    scannerRef.current ??= new QrScannerLib(videoRef.current, onDecode, {
      preferredCamera: "user",
      highlightScanRegion: true,
      returnDetailedScanResult: true,
      maxScansPerSecond: 10,
    });
    try {
      await scannerRef.current.start();
      armedRef.current = true;
      setArmed(true);
      setCameraError(null);
    } catch {
      setCameraError("Couldn't start the camera. Check Safari's camera permission for this site.");
    }
  }, [onDecode]);

  // Voices load asynchronously; getVoices() is often empty until this fires.
  useEffect(() => {
    if (typeof speechSynthesis === "undefined") return;
    function pick() {
      voiceRef.current = bestVoice(speechSynthesis.getVoices());
    }
    pick();
    speechSynthesis.addEventListener("voiceschanged", pick);
    return () => speechSynthesis.removeEventListener("voiceschanged", pick);
  }, []);

  // The camera stream dies when the tab is backgrounded. Stop cleanly and
  // re-arm on return; if Safari refuses without a gesture, show Start again.
  useEffect(() => {
    function onVisibilityChange() {
      const scanner = scannerRef.current;
      if (!scanner || !armedRef.current) return;
      if (document.hidden) {
        scanner.stop();
      } else {
        scanner.start().catch(() => {
          armedRef.current = false;
          setArmed(false);
        });
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      scannerRef.current?.destroy();
      scannerRef.current = null;
    };
  }, []);

  return (
    <main className="relative flex h-screen flex-col items-center justify-center gap-10 overflow-hidden bg-paper p-10 text-ink">
      {/*
        Never hide the video with display:none. qr-scanner treats a hidden
        video as a Safari playback hazard and permanently forces it to
        opacity 0 and zero size, so the live feed would never appear.
        Before Start it's only transparent and out of the layout.
        The wrapper is also where qr-scanner draws its scan-region box.
      */}
      <div className={armed ? "relative" : "pointer-events-none absolute opacity-0"}>
        <video ref={videoRef} className="max-h-[62vh] max-w-full border border-ink" muted playsInline />
      </div>

      {!armed && (
        <div className="flex flex-col items-center gap-14 text-center">
          <Logo height={168} priority />
          <Button variant="primary" size="xl" onClick={start}>
            Start
          </Button>
          {cameraError && (
            <Notice tone="error" className="max-w-md text-left">
              {cameraError}
            </Notice>
          )}
        </div>
      )}

      {armed && !result && (
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="font-title text-5xl leading-tight">Hold your QR code up to the camera</p>
          <p className="text-2xl text-muted">No code yet? Run /my-qr in Discord.</p>
        </div>
      )}

      {result && <ResultCard result={result} />}
    </main>
  );
}

function ResultCard({ result }: { result: ScanResponse }) {
  if (!result.ok) {
    return (
      <ResultScreen className="bg-red text-paper">
        <p className="text-3xl font-semibold">Not signed in</p>
        <p className="max-w-3xl font-title text-6xl leading-tight">{result.message}</p>
      </ResultScreen>
    );
  }

  const checkedIn = result.action === "check_in";
  return (
    <ResultScreen className={checkedIn ? "bg-blue text-paper" : "bg-paper text-ink"}>
      <p className="text-3xl font-semibold">{checkedIn ? "Signed in" : "Signed out"}</p>
      {result.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={result.photoUrl}
          alt=""
          className={`size-56 rounded-full object-cover ring-4 ${checkedIn ? "ring-paper" : "ring-ink"}`}
        />
      ) : (
        <div
          className={`flex size-56 items-center justify-center rounded-full border-4 font-title text-8xl ${
            checkedIn ? "border-paper" : "border-ink"
          }`}
        >
          {initials(result.name)}
        </div>
      )}
      <p className="font-title text-8xl leading-none">{result.name}</p>
      <p className="text-4xl">{checkedIn ? "Welcome!" : "See you next time!"}</p>
      <p className={`text-2xl ${checkedIn ? "text-paper/85" : "text-muted"}`}>{result.detail}</p>
    </ResultScreen>
  );
}

// The full-screen field every result uses. The slatted bar along the bottom,
// cut like the logo's 2, empties over the time the result stays up.
function ResultScreen({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={`absolute inset-0 flex flex-col items-center justify-center gap-7 p-12 text-center ${className}`}>
      {children}
      <div
        aria-hidden
        className="absolute inset-x-12 bottom-10 h-4 origin-left motion-reduce:[animation:none]"
        style={{ animation: `drain ${RESULT_SHOWN_MS}ms linear forwards` }}
      >
        <div className="slats h-full w-full opacity-60" />
      </div>
    </div>
  );
}

// Downloaded voices (Settings → Accessibility → Spoken Content → Voices)
// sound far less robotic than the default. Ava (Premium) first, as the
// clearest over shop noise; then any other downloaded voice. Null means
// the default voice.
function bestVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((v) => v.lang === "en-US");
  return (
    english.find((v) => /^Ava\b/.test(v.name) && /premium/i.test(v.name)) ??
    english.find((v) => /premium|enhanced/i.test(v.name)) ??
    null
  );
}

// Never lets speech break scanning: a browser without it just stays quiet.
function speak(text: string, voice: SpeechSynthesisVoice | null) {
  if (typeof speechSynthesis === "undefined") return;
  // Two quick scans shouldn't queue up and fall behind.
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-US";
  if (voice) utterance.voice = voice;
  speechSynthesis.speak(utterance);
}

function initials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

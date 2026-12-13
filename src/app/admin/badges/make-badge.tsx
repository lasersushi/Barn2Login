"use client";

import { useActionState } from "react";
import { Button } from "@/components/button";
import { Field, inputClass } from "@/components/field";
import { Logo } from "@/components/logo";
import { Notice } from "@/components/notice";
import { makeBadgeAction, type BadgeState } from "../actions";

type Option = { id: string; name: string; hasBadge: boolean };

export function MakeBadge({ members }: { members: Option[] }) {
  const [state, formAction, pending] = useActionState(makeBadgeAction, {} as BadgeState);

  return (
    <>
      <form action={formAction} className="flex flex-wrap items-end gap-3 print:hidden">
        <Field label="Member" className="min-w-64 flex-1">
          <select name="memberId" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              Choose a member
            </option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.hasBadge ? " (replaces their badge)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Button variant="primary" disabled={pending}>
          {pending ? "Making badge…" : "Make badge"}
        </Button>
      </form>

      {state.error && (
        <Notice tone="error" className="print:hidden">
          {state.error}
        </Notice>
      )}

      {state.badge && (
        <div className="flex flex-wrap items-end gap-4">
          {/* Sized to print about the width of an ID card, black on white. */}
          <div className="flex w-[3in] flex-col items-center gap-2 border border-ink bg-white px-4 pt-4 pb-3 text-black">
            <Logo height={36} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={state.badge.qrDataUrl} alt={`Sign-in badge for ${state.badge.name}`} className="w-full" />
            <p className="font-title text-xl leading-tight">{state.badge.name}</p>
            <p className="text-xs">Barn 2 sign-in · if lost, tell a mentor</p>
          </div>
          <Button onClick={() => window.print()} className="print:hidden">
            Print
          </Button>
        </div>
      )}
    </>
  );
}

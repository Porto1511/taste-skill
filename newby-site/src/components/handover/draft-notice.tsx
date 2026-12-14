"use client";

import { ArrowCounterClockwise } from "@phosphor-icons/react";

/** Shown when an unsent form was brought back from the phone. */
export function DraftNotice({ show, onStartAgain }: { show: boolean; onStartAgain: () => void }) {
  if (!show) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-info-soft px-4 py-3 text-[14px] text-[#123f8f]">
      <span><span className="font-semibold">Carried on where you left off.</span> Nothing&apos;s been sent yet.</span>
      <button type="button" onClick={() => { if (confirm("Throw this away and start again?")) onStartAgain(); }}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold hover:bg-white/60">
        <ArrowCounterClockwise className="size-4" /> Start again
      </button>
    </div>
  );
}

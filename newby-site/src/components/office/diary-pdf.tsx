"use client";

import { useState } from "react";
import { ShareCopy } from "@/components/handover/share-copy";

const PERIODS = [{ days: 7, label: "Last 7 days" }, { days: 30, label: "Last 30 days" }, { days: 0, label: "Whole diary" }] as const;

/** Pick how much of the diary, then send or open it as a branded PDF. */
export function DiaryPdf({ jobId, jobNumber, who = "client" }: { jobId: string; jobNumber: string; who?: string }) {
  const [days, setDays] = useState<number>(7);
  const url = `/api/jobs/${jobId}/diary/pdf${days ? `?days=${days}` : ""}`;
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="How much of the diary">
        {PERIODS.map((p) => (
          <button key={p.days} type="button" role="radio" aria-checked={days === p.days} onClick={() => setDays(p.days)}
            className={`h-11 rounded-xl border text-[14px] font-semibold ${days === p.days ? "border-brand bg-brand/10 text-brand" : "border-line-strong bg-card"}`}>
            {p.label}
          </button>
        ))}
      </div>
      <ShareCopy url={url} who={who} fileName={`Newby_diary_${jobNumber}${days ? `_last_${days}_days` : ""}.pdf`} title={`Newby site diary — ${jobNumber}`} />
    </div>
  );
}

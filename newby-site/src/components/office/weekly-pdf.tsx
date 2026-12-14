"use client";

import { useState } from "react";
import { ShareCopy } from "@/components/handover/share-copy";

const label = (mon: string, i: number) => {
  const d = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${mon}T12:00:00Z`));
  return i === 0 ? `This week (w/c ${d})` : i === 1 ? `Last week (w/c ${d})` : `Week commencing ${d}`;
};

/** Pick a week, then send or open the weekly pack: that week's diary plus every site report with photos. */
export function WeeklyPdf({ jobId, jobNumber, weeks, who = "client" }: { jobId: string; jobNumber: string; weeks: string[]; who?: string }) {
  const [week, setWeek] = useState(weeks[0]);
  return (
    <div className="grid gap-3">
      <label className="grid gap-1 text-[14px] font-semibold">
        Week
        <select value={week} onChange={(e) => setWeek(e.target.value)} className="h-12 rounded-xl border border-line-strong bg-card px-3 text-[15px] font-normal">
          {weeks.map((w, i) => <option key={w} value={w}>{label(w, i)}</option>)}
        </select>
      </label>
      <ShareCopy url={`/api/jobs/${jobId}/weekly/pdf?week=${week}`} who={who} fileName={`Newby_weekly_${jobNumber}_${week}.pdf`} title={`Newby weekly site report — ${jobNumber}, w/c ${week}`} />
    </div>
  );
}

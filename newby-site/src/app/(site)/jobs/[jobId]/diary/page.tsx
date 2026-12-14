import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { getSiteJob } from "@/server/queries/site";
import { listDiary, myDiaryDay } from "@/server/queries/diary";
import { londonToday } from "@/lib/week";
import { PageHeader } from "@/components/layout/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { DiaryForm } from "@/components/site/diary-form";
import { DiaryPdf } from "@/components/office/diary-pdf";
import { WeeklyPdf } from "@/components/office/weekly-pdf";
import { recentMondays } from "@/lib/week";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Site diary" };
const dayName = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** The gang's diary for this job: one entry per day, written on site and changeable later. */
export default async function SiteDiaryPage({ params, searchParams }: { params: Promise<{ jobId: string }>; searchParams: Promise<{ date?: string }> }) {
  const viewer = await requireViewer();
  const { jobId } = await params;
  const { date: asked } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) notFound();
  const data = await getSiteJob(viewer, jobId);
  if (!data) notFound();
  const today = londonToday();
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= today ? asked : today;
  const [entry, past] = await Promise.all([myDiaryDay(viewer, jobId, date), listDiary(viewer, jobId, 60)]);
  return (
    <div className="grid gap-6">
      <PageHeader back={{ href: `/jobs/${jobId}`, label: data.job.name }} title="Site diary"
        description="One entry a day for the job: what was done, who was on, and anything that held you up. The office sees it." />
      <Card className="p-4"><DiaryForm jobId={jobId} date={date} today={today} entry={entry} /></Card>
      {past.length > 0 && (
        <section>
          <SectionTitle>Earlier days</SectionTitle>
          <div className="grid gap-2">
            {past.map((d) => (
              <Link key={d.id} href={`/jobs/${jobId}/diary?date=${d.diary_date}`}
                className={cn("block rounded-[var(--radius-card)] bg-card p-4 ring-1 ring-line", d.diary_date === date && "ring-2 ring-ink")}>
                <p className="font-semibold">{dayName(d.diary_date)}</p>
                <p className="line-clamp-2 text-[14px] text-muted">{d.work_done}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
      {past.length > 0 && (
        <section>
          <SectionTitle>Send or print the diary</SectionTitle>
          <Card className="p-4"><DiaryPdf jobId={jobId} jobNumber={data.job.job_number} /></Card>
          <SectionTitle>Weekly report (diary and site reports)</SectionTitle>
          <Card className="p-4"><WeeklyPdf jobId={jobId} jobNumber={data.job.job_number} weeks={recentMondays(8)} /></Card>
        </section>
      )}
    </div>
  );
}

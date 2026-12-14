import type { Metadata } from "next";
import Link from "next/link";
import { CaretLeft, CaretRight, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { requireStaff } from "@/server/auth/viewer";
import { addDays, londonToday, officeTimesheetWeek, weekStart } from "@/server/queries/timesheets";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { TimesheetReview } from "@/components/office/timesheet-review";
import { TimesheetWeeks } from "@/components/office/timesheet-weeks";
import { PrintButton } from "@/components/office/print-button";
import { formatShortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Timesheets" };

/** The week's timesheets in full: every lad, every day, where they were, the times and all the notes. */
export default async function OfficeTimesheetsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const viewer = await requireStaff();
  const { week } = await searchParams;
  const monday = weekStart(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : londonToday());
  const people = await officeTimesheetWeek(viewer, monday);
  const filled = people.filter((p) => p.days.length);
  const none = people.filter((p) => !p.days.length);
  const pending = filled.flatMap((p) => p.days.filter((d) => d.status !== "approved").map((d) => d.id));
  const pendingDays = new Set(filled.flatMap((p) => p.days.filter((d) => d.status !== "approved").map((d) => `${p.user_id}${d.work_date}`))).size;
  return (
    <div className="print-landscape max-w-5xl print:max-w-none">
      <div className="print:hidden">
        <PageHeader title="Timesheets" description="Newby's own lads: every day of the week, where they were, their times and what they did. Hours only — no rates or pay."
          actions={<div className="flex flex-wrap gap-2"><PrintButton label="Print the week" />
            <ButtonLink href={`/api/timesheets/export?week=${monday}`} external><DownloadSimple className="size-5" /> Export CSV</ButtonLink></div>} />
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <Link href={`/office/timesheets?week=${addDays(monday, -7)}`} className="grid size-10 place-items-center rounded-xl border border-line bg-card" aria-label="Previous week"><CaretLeft className="size-5" /></Link>
          <p className="font-semibold">Week of {formatShortDate(monday)} – {formatShortDate(addDays(monday, 6))}</p>
          <Link href={`/office/timesheets?week=${addDays(monday, 7)}`} className="grid size-10 place-items-center rounded-xl border border-line bg-card" aria-label="Next week"><CaretRight className="size-5" /></Link>
          {pendingDays > 0 && <span className="ml-2 rounded-full bg-signal-soft px-3 py-1 text-[13px] font-semibold text-signal-ink">{pendingDays} day{pendingDays === 1 ? "" : "s"} waiting for approval</span>}
        </div>
      </div>
      {filled.length === 0 && <Card className="p-6 text-center text-muted">No timesheets filled in for this week yet.</Card>}
      <TimesheetWeeks people={filled} monday={monday} showNames />
      {none.length > 0 && <p className="mt-2 text-[14px] text-muted print:hidden">No timesheet this week: {none.map((p) => p.full_name).join(", ")}.</p>}
      {pending.length > 0 && filled.length > 1 && (
        <Card className="mt-6 max-w-xl p-4 print:hidden">
          <p className="mb-2 font-semibold">Approve everyone&apos;s week in one go</p>
          <TimesheetReview ids={pending} label={`Approve all ${pendingDays} days`} />
        </Card>
      )}
    </div>
  );
}

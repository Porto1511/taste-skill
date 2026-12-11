import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretLeft, CaretRight } from "@phosphor-icons/react/dist/ssr";
import { requireStaff } from "@/server/auth/viewer";
import { addDays, londonToday, officeTimesheetWeek, weekStart } from "@/server/queries/timesheets";
import { TimesheetWeeks } from "@/components/office/timesheet-weeks";
import { PageHeader } from "@/components/layout/page-header";
import { PrintButton } from "@/components/office/print-button";
import { formatShortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Timesheet week" };

/**
 * One operative's week (or everyone's, with userId "all"): every day, every
 * job, the times and all the notes on one page — printable, and approvable in one go.
 */
export default async function TimesheetWeekPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ week?: string }> }) {
  const viewer = await requireStaff();
  const { userId } = await params;
  const { week } = await searchParams;
  if (userId !== "all" && !/^[0-9a-f-]{36}$/i.test(userId)) notFound();
  const monday = weekStart(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : londonToday());
  const everyone = await officeTimesheetWeek(viewer, monday);
  const people = userId === "all" ? everyone.filter((p) => p.days.length) : everyone.filter((p) => p.user_id === userId);
  if (userId !== "all" && !people.length) notFound();
  const title = userId === "all" ? "Everyone's timesheets" : people[0].full_name;
  const base = `/office/timesheets/week/${userId}`;
  return (
    <div className="print-landscape max-w-5xl print:max-w-none">
      <div className="print:hidden">
        <PageHeader back={{ href: `/office/timesheets?week=${monday}`, label: "Timesheets" }} title={title}
          description={`Week of ${formatShortDate(monday)} – ${formatShortDate(addDays(monday, 6))}`} actions={<PrintButton />} />
        <div className="mb-4 flex items-center gap-2">
          <Link href={`${base}?week=${addDays(monday, -7)}`} className="grid size-10 place-items-center rounded-xl border border-line bg-card" aria-label="Previous week"><CaretLeft className="size-5" /></Link>
          <Link href={`${base}?week=${addDays(monday, 7)}`} className="grid size-10 place-items-center rounded-xl border border-line bg-card" aria-label="Next week"><CaretRight className="size-5" /></Link>
        </div>
      </div>
      {people.length === 0 && <p className="text-muted">Nobody has filled in a timesheet this week.</p>}
      <TimesheetWeeks people={people} monday={monday} showNames={userId === "all"} approve={userId !== "all"} />
    </div>
  );
}

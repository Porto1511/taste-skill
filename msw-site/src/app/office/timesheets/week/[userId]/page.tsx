import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretLeft, CaretRight } from "@phosphor-icons/react/dist/ssr";
import { requireStaff } from "@/server/auth/viewer";
import { addDays, londonToday, officeTimesheetWeek, weekStart, type TimesheetRow } from "@/server/queries/timesheets";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TimesheetReview } from "@/components/office/timesheet-review";
import { PrintButton } from "@/components/office/print-button";
import { fmtMinutes, formatShortDate } from "@/lib/format";
import { summariseDay, workLabel } from "@/lib/timesheet";

export const metadata: Metadata = { title: "Timesheet week" };

const dayName = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const span = (a: string | null, b: string | null) => (a ? `${a}${b ? `–${b}` : "–…"}` : "—");

function travel(t: TimesheetRow) {
  if (t.travel_mode === "passenger") return `Passenger${t.driven_by ? `, driven by ${t.driven_by}` : ""}`;
  if (t.travel_mode === "none") return "No travel";
  return `Drove${t.vehicle_reg ? ` ${t.vehicle_reg}` : ""}`;
}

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
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const title = userId === "all" ? "Everyone's timesheets" : people[0].full_name;
  const base = `/office/timesheets/week/${userId}`;
  return (
    <div className="max-w-5xl print:max-w-none">
      <div className="print:hidden">
        <PageHeader back={{ href: `/office/timesheets?week=${monday}`, label: "Timesheets" }} title={title}
          description={`Week of ${formatShortDate(monday)} – ${formatShortDate(addDays(monday, 6))}`} actions={<PrintButton />} />
        <div className="mb-4 flex items-center gap-2">
          <Link href={`${base}?week=${addDays(monday, -7)}`} className="grid size-10 place-items-center rounded-xl border border-line bg-card" aria-label="Previous week"><CaretLeft className="size-5" /></Link>
          <Link href={`${base}?week=${addDays(monday, 7)}`} className="grid size-10 place-items-center rounded-xl border border-line bg-card" aria-label="Next week"><CaretRight className="size-5" /></Link>
        </div>
      </div>
      {people.length === 0 && <p className="text-muted">Nobody has filled in a timesheet this week.</p>}
      {people.map((p) => {
        const all = summariseDay(p.days);
        const waiting = p.days.filter((d) => d.status !== "approved").map((d) => d.id);
        return (
          <section key={p.user_id} className="mb-10 break-after-page">
            <div className="mb-3 hidden print:block">
              <p className="text-[12px] font-bold uppercase tracking-[0.1em]">MSW UK Ltd · Timesheet</p>
              <h1 className="text-[22px] font-bold">{p.full_name}</h1>
              <p>Week of {formatShortDate(monday)} – {formatShortDate(addDays(monday, 6))}</p>
            </div>
            {userId === "all" && <h2 className="mb-2 text-[20px] font-semibold print:hidden">{p.full_name}</h2>}
            <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([["On site", fmtMinutes(all.site)], ["Driving", fmtMinutes(all.driving)], ["Travel", fmtMinutes(all.travel)],
                ["Premium days", String(new Set(p.days.filter((d) => d.premium).map((d) => d.work_date)).size)]] as const).map(([l, v]) => (
                <Card key={l} className="p-3 print:border print:shadow-none"><p className="text-[12px] text-muted">{l}</p><p className="tabular text-2xl font-semibold">{v}</p></Card>
              ))}
            </div>
            <Card className="overflow-x-auto print:overflow-visible print:border print:shadow-none">
              <table className="w-full min-w-[820px] text-[13px] print:min-w-0 print:text-[11px]">
                <thead className="border-b border-line bg-paper/60 text-left text-[12px] font-semibold uppercase tracking-[0.05em] text-muted">
                  <tr><th className="px-3 py-2">Day</th><th className="px-3 py-2">Job / where</th><th className="px-3 py-2">Work done &amp; notes</th>
                    <th className="px-3 py-2">Travel</th><th className="px-3 py-2">Out</th><th className="px-3 py-2">On site</th><th className="px-3 py-2">Back</th>
                    <th className="px-3 py-2 text-right">Site</th><th className="px-3 py-2 text-right">Drv</th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {days.map((d) => {
                    const es = p.days.filter((x) => x.work_date === d);
                    if (!es.length) return <tr key={d} className="text-subtle"><td className="px-3 py-2 font-medium">{dayName(d)}</td><td className="px-3 py-2" colSpan={8}>—</td></tr>;
                    return es.map((t, i) => (
                      <tr key={t.id} className="align-top">
                        {i === 0 && <td rowSpan={es.length} className="px-3 py-2 font-semibold">{dayName(d)}
                          <span className="mt-1 block"><Badge tone={t.status === "approved" ? "ok" : t.status === "query" ? "danger" : "neutral"}>{t.status === "approved" ? "Approved" : t.status === "query" ? "Queried" : "Waiting"}</Badge></span></td>}
                        <td className="px-3 py-2">{t.job_number ? <><span className="font-mono">{t.job_number}</span> {t.job_name}</> : t.location_note ?? "Other"}
                          {t.premium && <span className="ml-1 rounded bg-signal px-1 text-[11px] font-bold">Premium</span>}</td>
                        <td className="px-3 py-2">
                          {[t.work_done.map(workLabel).join(", "), t.work_description].filter(Boolean).join(" — ") || "—"}
                          {t.notes && <span className="mt-1 block text-muted">Notes: {t.notes}</span>}
                          {t.office_note && <span className="mt-1 block text-danger">Office: {t.office_note}</span>}
                        </td>
                        <td className="px-3 py-2">{travel(t)}{t.mileage ? `, ${t.mileage} mi` : ""}</td>
                        <td className="tabular px-3 py-2">{span(t.travel_out_start, t.travel_out_end)}</td>
                        <td className="tabular px-3 py-2">{span(t.travel_out_end, t.travel_back_start)}</td>
                        <td className="tabular px-3 py-2">{span(t.travel_back_start, t.travel_back_end)}</td>
                        <td className="tabular px-3 py-2 text-right font-semibold">{fmtMinutes(t.site_minutes)}</td>
                        <td className="tabular px-3 py-2 text-right">{fmtMinutes(t.driving_minutes)}</td>
                      </tr>
                    ));
                  })}
                </tbody>
                <tfoot className="border-t-2 border-line font-semibold">
                  <tr><td className="px-3 py-2" colSpan={7}>Week total</td><td className="tabular px-3 py-2 text-right">{fmtMinutes(all.site)}</td><td className="tabular px-3 py-2 text-right">{fmtMinutes(all.driving)}</td></tr>
                </tfoot>
              </table>
            </Card>
            <div className="mt-6 hidden grid-cols-2 gap-10 print:grid">
              <p className="border-t border-black pt-1 text-[11px]">Checked by (print name and sign)</p>
              <p className="border-t border-black pt-1 text-[11px]">Date</p>
            </div>
            {userId !== "all" && (
              <Card className="mt-4 max-w-xl p-4 print:hidden">
                <p className="mb-2 font-semibold">{waiting.length ? `Approve ${p.full_name.split(" ")[0]}'s week` : "Every day this week is approved"}</p>
                {waiting.length > 0 && <TimesheetReview ids={waiting} label="Approve whole week" />}
              </Card>
            )}
          </section>
        );
      })}
    </div>
  );
}

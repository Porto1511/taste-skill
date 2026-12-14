import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretRight, CheckCircle, WarningCircle, PenNib } from "@phosphor-icons/react/dist/ssr";
import { requireViewer } from "@/server/auth/viewer";
import { getSiteJob } from "@/server/queries/site";
import { listJobSessions, talksToSign } from "@/server/queries/toolbox";
import { londonToday, mondayOf } from "@/lib/week";
import { PageHeader } from "@/components/layout/page-header";
import { SectionTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";

export const metadata: Metadata = { title: "Toolbox talks" };
const day = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** A job's toolbox talks: ones to sign, give a new one, and the ones already given. */
export default async function SiteToolboxPage({ params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await requireViewer();
  const { jobId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) notFound();
  const data = await getSiteJob(viewer, jobId);
  if (!data) notFound();
  const [sessions, toSign] = await Promise.all([listJobSessions(viewer, jobId), talksToSign(viewer, jobId)]);
  const monday = mondayOf(londonToday());
  const thisWeek = sessions.filter((s) => s.given_on >= monday);
  return (
    <div className="grid gap-5">
      <PageHeader back={{ href: `/jobs/${jobId}`, label: data.job.name }} title="Toolbox talks"
        description="Pick a talk from the list or write your own, then everyone signs to say they've had it." />

      {toSign.length > 0 && (
        <section>
          <SectionTitle>To sign</SectionTitle>
          <div className="grid gap-2">
            {toSign.map((s) => (
              <Link key={s.id} href={`/jobs/${jobId}/toolbox/${s.id}`} className="flex items-center gap-3 rounded-2xl border border-signal/60 bg-signal-soft px-4 py-3">
                <PenNib className="size-6 shrink-0 text-signal-ink" weight="fill" />
                <span className="min-w-0 flex-1"><span className="block text-[15px] font-bold">{s.title}</span><span className="text-[12.5px] text-[#6b3a00]">Sent by {s.given_by_name} · {day(s.given_on)}</span></span>
                <CaretRight className="size-5 shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className={thisWeek.length ? "flex items-center gap-2 rounded-xl bg-ok-soft px-4 py-3 text-[15px] font-semibold text-ok" : "flex items-center gap-2 rounded-xl bg-danger-soft px-4 py-3 text-[15px] font-semibold text-danger"}>
        {thisWeek.length ? <CheckCircle className="size-5" weight="fill" /> : <WarningCircle className="size-5" weight="fill" />}
        {thisWeek.length ? `Toolbox talk done this week (${thisWeek.length})` : "No toolbox talk yet this week"}
      </div>

      <ButtonLink href={`/jobs/${jobId}/toolbox/new`} variant="primary" size="xl">Give a toolbox talk</ButtonLink>

      <section>
        <SectionTitle>Talks on this job</SectionTitle>
        {sessions.length ? (
          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {sessions.map((s) => (
              <Link key={s.id} href={`/jobs/${jobId}/toolbox/${s.id}`} className="flex items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold">{s.title}</span>
                  <span className="text-[12.5px] text-muted">{day(s.given_on)} · {s.given_by_name} · {s.signed} signed{s.mode === "sent" ? " · sent out" : ""}</span>
                </span>
                <CaretRight className="size-5 shrink-0 text-muted" />
              </Link>
            ))}
          </div>
        ) : <p className="text-[14px] text-muted">No talks given on this job yet.</p>}
      </section>
    </div>
  );
}

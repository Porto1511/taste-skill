import type { Metadata } from "next";
import Link from "next/link";
import { Binoculars, HardHat, Phone, Shield, Handshake, Receipt, Warning, ChatsCircle, Clock, GridFour, Package, Warehouse } from "@phosphor-icons/react/dist/ssr";
import { listPpe } from "@/server/queries/ppe";
import { requireViewer } from "@/server/auth/viewer";
import { listMyJobs } from "@/server/queries/site";
import { JobCard } from "@/components/site/job-card";
import { EmptyState } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { telHref } from "@/lib/format";
import { requestNow } from "@/lib/now";
import { PushToggle } from "@/components/layout/push-toggle";
import { config } from "@/server/config";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = { title: "Your jobs" };

const OFFICE_PHONE = COMPANY.phone;

export default async function MyJobsPage() {
  const viewer = await requireViewer();
  const [jobs, ppeWaiting] = await Promise.all([listMyJobs(viewer), viewer.isStaff ? Promise.resolve([]) : listPpe(viewer, { userId: viewer.id, awaitingOnly: true })]);
  const one = jobs.length === 1 ? jobs[0] : null;
  const now = new Date(requestNow());
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" }).format(now);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/London" }).format(now));
  const greeting = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  return (
    <div>
      <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-muted">{greeting} · {today}</p>
      <h1 className="mb-4 text-[28px] font-bold tracking-tight">Hi {viewer.fullName.split(" ")[0]}</h1>
      {!viewer.isStaff && (
        <section aria-label="Quick actions" className="mb-5">
          {ppeWaiting.length > 0 && (
            <Link href="/ppe" className="mb-3 flex min-h-14 items-center gap-3 rounded-xl border-l-4 border-accent bg-card px-4 py-3 ring-1 ring-line">
              <Shield className="size-7 shrink-0 text-accent" weight="fill" />
              <span className="flex-1 text-[15px] font-semibold">You&apos;ve got PPE to sign for ({ppeWaiting.length})</span>
              <span className="text-[14px] font-bold text-brand">Sign →</span>
            </Link>
          )}
          <div className="grid grid-cols-3 gap-2">
            {[
              ...(viewer.isMswEmployee ? [{ href: "/nets", label: "Nets", icon: GridFour }, { href: "/yard", label: "Yard stock", icon: Package }] : []),
              { href: "/ppe", label: "My PPE", icon: Shield },
              ...(one ? [
                { href: `/jobs/${one.id}/handover`, label: "Handover", icon: Handshake },
                { href: `/jobs/${one.id}/daywork`, label: "Daywork", icon: Receipt },
                { href: `/jobs/${one.id}/report`, label: "Report a problem", icon: Warning },
                { href: `/jobs/${one.id}/toolbox`, label: "Toolbox talk", icon: ChatsCircle },
              ] : []),
              ...(viewer.keepsTimesheet ? [{ href: "/timesheet", label: "Timesheet", icon: Clock }] : []),
            ].map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} data-quick className="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-xl bg-card px-2 text-center ring-1 ring-line transition-colors hover:ring-brand active:bg-brand-soft">
                <Icon className="size-8 text-brand" weight="duotone" />
                <span className="text-[13px] font-semibold leading-tight">{label}</span>
              </Link>
            ))}
          </div>
          {jobs.length > 1 && <p className="mt-2 text-[13px] text-muted">Handovers, daywork, problems and toolbox talks: tap the job first.</p>}
        </section>
      )}
      <div className="mb-4"><PushToggle publicKey={config.vapid.publicKey ?? null} compact /></div>
      <h2 className="text-[20px] font-bold tracking-tight">Your jobs</h2>
      <p className="mb-4 text-[15px] text-muted">{jobs.length ? `You're on ${jobs.length} live job${jobs.length === 1 ? "" : "s"}. Tap one for drawings, RAMS and sign-offs.` : "Nothing allocated to you yet."}</p>
      {viewer.runsYard && !viewer.isStaff && (
        <ButtonLink href="/office/stock" variant="dark" className="mb-4 w-full"><Warehouse className="size-5" /> Run the yard</ButtonLink>
      )}
      {viewer.canSiteVisit && !viewer.isStaff && (
        <ButtonLink href="/site-visits" variant="dark" className="mb-4 w-full"><Binoculars className="size-5" /> Site visits</ButtonLink>
      )}
      {viewer.isStaff && (
        <p className="mb-3 rounded-xl bg-info-soft px-3 py-2 text-[13px] text-[#123f8f]">Office view: every live job is listed. Operatives see only the jobs they&apos;re allocated to.</p>
      )}
      {jobs.length === 0 ? (
        <EmptyState icon={<HardHat />} title="No live jobs for you right now"
          action={<ButtonLink href={telHref(OFFICE_PHONE)} variant="dark" size="lg"><Phone className="size-5" weight="fill" /> Call the Newby office</ButtonLink>}>
          Jobs appear here when Newby allocates you and the job goes live.
        </EmptyState>
      ) : (
        <div className="stagger grid grid-cols-[minmax(0,1fr)] gap-3">
          {jobs.map((j) => <JobCard key={j.id} job={j} staffView={viewer.isStaff} />)}
        </div>
      )}
    </div>
  );
}

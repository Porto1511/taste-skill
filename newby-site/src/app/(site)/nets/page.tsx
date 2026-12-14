import type { Metadata } from "next";
import Link from "next/link";
import { requireViewer } from "@/server/auth/viewer";
import { listNets, movableJobs } from "@/server/queries/nets";
import { NetFinder } from "@/components/nets/net-finder";
import { ScanToJob } from "@/components/nets/scan-to-job";
import { SectionTitle } from "@/components/ui/card";
import { NetStatusBadge } from "@/components/nets/net-details";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Nets" };

export default async function SiteNetsPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const viewer = await requireViewer();
  if (!viewer.isMswEmployee) notFound();
  const sp = await searchParams;
  const jobs = await movableJobs(viewer);
  const ids = new Set(jobs.map((j) => j.id));
  const onMyJobs = (await listNets(viewer, { status: "on_job" })).filter((n) => n.job_id && ids.has(n.job_id));
  const byJob = jobs.map((j) => ({ job: j, nets: onMyJobs.filter((n) => n.job_id === j.id) })).filter((g) => g.nets.length);
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight">Nets</h1>
        <p className="text-[15px] text-muted">Scan a tag to see the net, its certificate and history, or to log an inspection.</p>
      </div>
      <NetFinder base="/nets" />
      <section>
        <SectionTitle>Load or return a batch</SectionTitle>
        <ScanToJob jobs={jobs} defaultJobId={sp.job && ids.has(sp.job) ? sp.job : undefined} />
      </section>
      <section>
        <SectionTitle>Nets on your jobs</SectionTitle>
        {byJob.length === 0 ? <p className="text-[14px] text-muted">No nets booked to your jobs yet.</p> : byJob.map(({ job, nets }) => (
          <div key={job.id} className="mb-4">
            <p className="mb-1.5 text-[14px] font-semibold">{job.job_number} · {job.name} <span className="font-normal text-muted">({nets.length})</span></p>
            <ul className="divide-y divide-line rounded-xl bg-card ring-1 ring-line">
              {nets.map((n) => (
                <li key={n.id}>
                  <Link href={`/nets/${n.id}`} className="flex min-h-12 items-center gap-3 px-4 py-2 text-[15px]">
                    <span className="font-mono">{n.scan_code}</span><span className="text-muted">{n.size}</span>
                    <span className="ml-auto">{n.last_inspection === "fail" ? <NetStatusBadge status="quarantine" /> : n.has_cert ? null : <span className="text-[12px] text-warn">No cert</span>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { requireYard } from "@/server/auth/viewer";
import { listNets, movableJobs, netCounts } from "@/server/queries/nets";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { NetFinder } from "@/components/nets/net-finder";
import { CertUpload, NetImport } from "@/components/nets/net-uploads";
import { NetStatusBadge } from "@/components/nets/net-details";
import { AddNetForm } from "@/components/nets/add-net";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Nets" };

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "Europe/London" }).format(new Date(iso));

export default async function OfficeNetsPage({ searchParams }: { searchParams: Promise<{ status?: string; job?: string; q?: string; nocert?: string; add?: string }> }) {
  const viewer = await requireYard();
  const sp = await searchParams;
  const [counts, nets, jobs] = await Promise.all([
    netCounts(viewer), listNets(viewer, { status: sp.status, jobId: sp.job, q: sp.q, noCert: sp.nocert === "1" }), movableJobs(viewer),
  ]);
  const tabs: [string, string, number][] = [
    ["All", "", counts.total], ["In the yard", "yard", counts.yard], ["On jobs", "on_job", counts.on_job], ["Out of use", "quarantine", counts.quarantine],
  ];
  const href = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ status: sp.status, job: sp.job, q: sp.q, nocert: sp.nocert, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/office/nets${p.size ? `?${p}` : ""}`;
  };
  return (
    <div className="grid gap-6">
      <PageHeader title="Nets" description="Every net, where it is, its certificate and its history. The lads scan tags on site and in the yard." />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {tabs.map(([label, v, n]) => (
              <Link key={label} href={href({ status: v || undefined, job: undefined })}
                className={cn("rounded-lg px-3 py-2 text-[14px] font-semibold ring-1", (sp.status ?? "") === v && !sp.job ? "bg-brand text-white ring-brand" : "bg-card ring-line hover:ring-brand")}>
                {label} <span className="opacity-70">{n}</span>
              </Link>
            ))}
            <Link href={href({ nocert: sp.nocert === "1" ? undefined : "1" })}
              className={cn("rounded-lg px-3 py-2 text-[14px] font-semibold ring-1", sp.nocert === "1" ? "bg-warn text-white ring-warn" : "bg-card ring-line hover:ring-warn")}>
              No certificate <span className="opacity-70">{counts.no_cert}</span>
            </Link>
          </div>
          <form className="flex flex-wrap gap-2" action="/office/nets">
            {sp.status && <input type="hidden" name="status" value={sp.status} />}
            <input name="q" defaultValue={sp.q} placeholder="Tag, serial, size or make" aria-label="Search nets"
              className="h-11 min-w-0 flex-1 rounded-lg border border-line-strong bg-card px-3 text-[15px] focus:border-brand focus:outline-none" />
            <select name="job" defaultValue={sp.job ?? ""} aria-label="Job" className="h-11 rounded-lg border border-line-strong bg-card px-3 text-[15px]">
              <option value="">Any job</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.job_number} · {j.name}</option>)}
            </select>
            <button className="h-11 rounded-lg bg-navy px-4 text-[15px] font-semibold text-white">Search</button>
          </form>
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[720px] text-left text-[14px]">
              <thead className="border-b border-line text-[12px] font-bold uppercase tracking-[0.06em] text-muted">
                <tr><th className="px-4 py-3">Tag</th><th className="px-3 py-3">Serial</th><th className="px-3 py-3">Size</th><th className="px-3 py-3">Make</th><th className="px-3 py-3">Where</th><th className="px-3 py-3">Inspected</th><th className="px-3 py-3">Cert</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {nets.map((n) => (
                  <tr key={n.id} className="hover:bg-brand-soft/50">
                    <td className="px-4 py-2.5"><Link href={`/office/nets/${n.id}`} className="font-mono font-semibold text-brand">{n.scan_code}</Link></td>
                    <td className="px-3 py-2.5 font-mono">{n.serial ?? "-"}</td>
                    <td className="px-3 py-2.5">{n.size ?? "-"}</td>
                    <td className="px-3 py-2.5 text-muted">{n.manufacturer ?? "-"}</td>
                    <td className="px-3 py-2.5">{n.status === "on_job" ? (viewer.isStaff ? <Link href={`/office/jobs/${n.job_id}`} className="font-semibold">{n.job_number}</Link> : <b>{n.job_number}</b>) : <NetStatusBadge status={n.status} />}</td>
                    <td className={cn("px-3 py-2.5", n.last_inspection === "fail" && "font-semibold text-danger")}>{n.last_inspected_at ? `${n.last_inspection === "fail" ? "Failed " : ""}${day(n.last_inspected_at)}` : <span className="text-subtle">-</span>}</td>
                    <td className="px-3 py-2.5">{n.has_cert ? <a href={`/api/nets/${n.id}/cert`} target="_blank" rel="noreferrer" className="font-semibold text-brand">PDF</a> : <span className="text-warn">None</span>}</td>
                  </tr>
                ))}
                {nets.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-muted">{counts.total ? "No nets match." : "No nets yet. Load them from the ON!Track spreadsheet on the right."}</td></tr>}
              </tbody>
            </table>
          </Card>
          {nets.length > 0 && <p className="text-[13px] text-muted">{nets.length} net{nets.length === 1 ? "" : "s"} shown.</p>}
        </div>
        <div className="grid gap-4 xl:sticky xl:top-20">
          <Card className="grid gap-3 p-4"><h2 className="text-[15px] font-bold">Find a net</h2><NetFinder base="/office/nets" /></Card>
          <Card id="add" className="grid gap-3 p-4"><h2 className="text-[15px] font-bold">Add a net</h2><AddNetForm tag={sp.add?.slice(0, 60)} /></Card>
          <Card className="grid gap-3 p-4"><h2 className="text-[15px] font-bold">Test certificates</h2><CertUpload /></Card>
          <Card className="grid gap-3 p-4"><h2 className="text-[15px] font-bold">Net list</h2><NetImport /></Card>
        </div>
      </div>
    </div>
  );
}

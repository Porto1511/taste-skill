import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { getNet, movableJobs, netHistory } from "@/server/queries/nets";
import { NetActions } from "@/components/nets/net-actions";
import { NetHistory, NetStatusBadge, NetSummary } from "@/components/nets/net-details";
import { SectionTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Net" };

export default async function SiteNetPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!viewer.isMswEmployee || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const net = await getNet(viewer, id);
  if (!net) notFound();
  const [jobs, events] = await Promise.all([movableJobs(viewer), netHistory(viewer, id)]);
  return (
    <div className="grid gap-5">
      <div>
        <Link href="/nets" className="text-[14px] font-semibold text-brand">← Nets</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-bold tracking-tight">Net {net.size ?? ""} <NetStatusBadge status={net.status} /></h1>
      </div>
      <NetSummary net={net} jobHref={(j) => `/jobs/${j}`} />
      <NetActions netId={net.id} status={net.status} jobId={net.job_id} jobs={jobs} />
      <section>
        <SectionTitle>History</SectionTitle>
        <NetHistory events={events} />
      </section>
    </div>
  );
}

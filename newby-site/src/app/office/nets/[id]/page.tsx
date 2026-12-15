import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/form";
import { requireYard } from "@/server/auth/viewer";
import { getNet, movableJobs, netHistory } from "@/server/queries/nets";
import { setNetStatusAction } from "@/server/actions/nets";
import { PageHeader } from "@/components/layout/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { NetActions } from "@/components/nets/net-actions";
import { NetHistory, NetStatusBadge, NetSummary } from "@/components/nets/net-details";
import { CertUpload } from "@/components/nets/net-uploads";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Net" };

export default async function OfficeNetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string }> }) {
  const viewer = await requireYard();
  const { id } = await params;
  const { added } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const net = await getNet(viewer, id);
  if (!net) notFound();
  const [jobs, events] = await Promise.all([movableJobs(viewer), netHistory(viewer, id)]);
  const statusForm = (status: string, label: string, variant: "secondary" | "ghost" = "secondary") => (
    <form action={setNetStatusAction}>
      <input type="hidden" name="id" value={net.id} /><input type="hidden" name="status" value={status} />
      <button className={buttonClass(variant, "sm", "w-full")}>{label}</button>
    </form>
  );
  return (
    <div className="grid max-w-5xl gap-6">
      <PageHeader title={`Net ${net.scan_code}`} back={{ href: "/office/nets", label: "Nets" }} actions={<NetStatusBadge status={net.status} />} />
      {added && <Alert tone="ok">Net added to the register, in the yard. Upload its certificate below.</Alert>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid gap-4">
          <NetSummary net={net} jobHref={viewer.isStaff ? (j) => `/office/jobs/${j}` : undefined} />
          <Card className="grid gap-3 p-4">
            <h2 className="text-[15px] font-bold">Certificate</h2>
            <CertUpload netId={net.id} />
          </Card>
          <Card className="grid gap-2 p-4">
            <h2 className="text-[15px] font-bold">Office</h2>
            {net.status === "quarantine" || net.status === "retired" ? statusForm("yard", "Back in use (to the yard)")
              : statusForm("quarantine", "Take out of use")}
            {net.status !== "retired" && statusForm("retired", "Retire (scrapped / lost)", "ghost")}
          </Card>
        </div>
        <div className="grid gap-4">
          <NetActions netId={net.id} status={net.status} jobId={net.job_id} jobs={jobs} />
          <section><SectionTitle>History</SectionTitle><NetHistory events={events} /></section>
        </div>
      </div>
    </div>
  );
}

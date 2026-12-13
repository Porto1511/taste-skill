import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { getSession } from "@/server/queries/toolbox";
import { PageHeader } from "@/components/layout/page-header";
import { SessionView } from "@/components/toolbox/session-view";

export const metadata: Metadata = { title: "Toolbox talk" };

export default async function SiteToolboxSessionPage({ params }: { params: Promise<{ jobId: string; sessionId: string }> }) {
  const viewer = await requireViewer();
  const { jobId, sessionId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId) || !/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();
  const data = await getSession(viewer, sessionId);
  if (!data || data.session.job_id !== jobId) notFound();
  return (
    <div className="grid gap-4">
      <PageHeader back={{ href: `/jobs/${jobId}/toolbox`, label: "Toolbox talks" }} title="Toolbox talk" description={`${data.job.job_number} · ${data.job.name}`} />
      <SessionView viewer={viewer} data={data} />
    </div>
  );
}

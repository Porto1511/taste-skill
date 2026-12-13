import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/viewer";
import { getSession } from "@/server/queries/toolbox";
import { PageHeader } from "@/components/layout/page-header";
import { SessionView } from "@/components/toolbox/session-view";

export const metadata: Metadata = { title: "Toolbox talk" };

export default async function OfficeToolboxSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const viewer = await requireStaff();
  const { sessionId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();
  const data = await getSession(viewer, sessionId);
  if (!data) notFound();
  return (
    <div className="grid max-w-3xl gap-4">
      <PageHeader back={{ href: `/office/jobs/${data.session.job_id}/toolbox`, label: `${data.job.job_number} toolbox talks` }} title="Toolbox talk" description={`${data.job.job_number} · ${data.job.name}`} />
      <SessionView viewer={viewer} data={data} />
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { getSiteJob } from "@/server/queries/site";
import { listTalks } from "@/server/queries/toolbox";
import { PageHeader } from "@/components/layout/page-header";
import { StartTalk } from "@/components/toolbox/start-talk";

export const metadata: Metadata = { title: "Give a toolbox talk" };

export default async function NewToolboxTalkPage({ params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await requireViewer();
  const { jobId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) notFound();
  const data = await getSiteJob(viewer, jobId);
  if (!data) notFound();
  const talks = (await listTalks(viewer)).filter((t) => t.active);
  return (
    <div className="grid gap-4">
      <PageHeader back={{ href: `/jobs/${jobId}/toolbox`, label: "Toolbox talks" }} title="Give a toolbox talk"
        description={viewer.isBoss ? "Read it out and pass your phone round, or send it to your lads' phones to sign." : "Pick one, read it out to the gang, then pass your phone round so everyone signs."} />
      <StartTalk jobId={jobId} talks={talks} canSend={viewer.isBoss || viewer.isStaff} />
    </div>
  );
}

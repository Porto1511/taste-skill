import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/viewer";
import { jobCompanies, listTalks, toolboxByJob } from "@/server/queries/toolbox";
import { londonToday, mondayOf } from "@/lib/week";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { StartTalk } from "@/components/toolbox/start-talk";

export const metadata: Metadata = { title: "Send a toolbox talk" };

export default async function OfficeNewToolboxPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const viewer = await requireStaff();
  const { job } = await searchParams;
  const jobs = await toolboxByJob(viewer, mondayOf(londonToday()));
  const chosen = jobs.find((j) => j.job_id === job);
  if (!chosen) {
    return (
      <div className="grid max-w-3xl gap-4">
        <PageHeader back={{ href: "/office/toolbox", label: "Toolbox talks" }} title="Send a toolbox talk" description="Which job is it for?" />
        <Card className="divide-y divide-line overflow-hidden p-0">
          {jobs.map((j) => <Link key={j.job_id} href={`/office/toolbox/new?job=${j.job_id}`} className="block px-4 py-3 text-[15px] font-semibold hover:bg-paper"><span className="font-mono text-[13px] text-muted">{j.job_number}</span> {j.name}</Link>)}
        </Card>
      </div>
    );
  }
  const [talks, companies] = await Promise.all([listTalks(viewer), jobCompanies(viewer, chosen.job_id)]);
  return (
    <div className="grid max-w-3xl gap-4">
      <PageHeader back={{ href: "/office/toolbox", label: "Toolbox talks" }} title="Send a toolbox talk" description={`${chosen.job_number} · ${chosen.name}`} />
      <StartTalk jobId={chosen.job_id} talks={talks.filter((t) => t.active)} canSend companies={companies} back="office" defaultMode="sent" />
    </div>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretRight } from "@phosphor-icons/react/dist/ssr";
import { requireStaff } from "@/server/auth/viewer";
import { listJobSessions } from "@/server/queries/toolbox";
import { Card, EmptyState } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";

const day = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** Every toolbox talk given on the job. */
export default async function OfficeJobToolboxPage({ params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await requireStaff();
  const { jobId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) notFound();
  const sessions = await listJobSessions(viewer, jobId, 500);
  return (
    <div className="grid gap-3">
      <div className="flex justify-end"><ButtonLink href={`/office/toolbox/new?job=${jobId}`} variant="primary">Send a talk to this job</ButtonLink></div>
      {sessions.length ? (
        <Card className="divide-y divide-line overflow-hidden p-0">
          {sessions.map((s) => (
            <Link key={s.id} href={`/office/toolbox/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{s.title}</span>
                <span className="text-[12.5px] text-muted">{day(s.given_on)} · {s.mode === "sent" ? "sent out" : "in person"} by {s.given_by_name} · {s.company_name ?? "everyone"} · {s.signed} signed</span>
              </span>
              <CaretRight className="size-5 shrink-0 text-muted" />
            </Link>
          ))}
        </Card>
      ) : <EmptyState title="No toolbox talks on this job yet">The lads give them from the job on their phones, or send one from here.</EmptyState>}
    </div>
  );
}

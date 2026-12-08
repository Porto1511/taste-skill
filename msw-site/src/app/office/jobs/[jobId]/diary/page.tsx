import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/viewer";
import { listDiary } from "@/server/queries/diary";
import { Card, EmptyState } from "@/components/ui/card";
import { PrintButton } from "@/components/office/print-button";
import { formatDateTime } from "@/lib/format";

const dayName = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** Every gang's site diary for the job, newest day first. */
export default async function OfficeJobDiaryPage({ params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await requireStaff();
  const { jobId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) notFound();
  const entries = await listDiary(viewer, jobId, 365);
  if (!entries.length) return <EmptyState title="No diary entries yet">The lads write one entry a day on their phones, from the job&apos;s Reports tab.</EmptyState>;
  return (
    <div className="grid gap-3">
      <div className="flex justify-end print:hidden"><PrintButton label="Print the diary" /></div>
      {entries.map((d) => (
        <Card key={d.id} className="break-inside-avoid p-4 print:border print:shadow-none">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[17px] font-semibold">{dayName(d.diary_date)}</p>
            <p className="text-[13px] text-muted">{d.company_name}</p>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-[15px]">{d.work_done}</p>
          {d.on_site && <p className="mt-2 text-[14px]"><span className="text-muted">On site: </span>{d.on_site}</p>}
          {d.held_up && <p className="mt-1 text-[14px]"><span className="text-muted">Held up by: </span>{d.held_up}</p>}
          <p className="mt-2 text-[12px] text-subtle">Written by {d.created_by_name ?? "—"}{d.updated_by_name && d.updated_at !== d.created_at ? ` · last changed by ${d.updated_by_name} ${formatDateTime(d.updated_at)}` : ` · ${formatDateTime(d.created_at)}`}</p>
        </Card>
      ))}
    </div>
  );
}

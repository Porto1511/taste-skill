import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/server/auth/viewer";
import { getReportDetail } from "@/server/queries/site";
import { PageHeader } from "@/components/layout/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { ReportThread } from "@/components/reports/report-thread";
import { ResponseForm } from "@/components/reports/response-form";
import { ReportControls } from "@/components/office/report-controls";
import { ShareCopy } from "@/components/handover/share-copy";

export const metadata: Metadata = { title: "Report" };

export default async function OfficeReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const viewer = await requireStaff();
  const { reportId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) notFound();
  const data = await getReportDetail(viewer, reportId);
  if (!data) notFound();
  return (
    <div>
      <PageHeader back={{ href: "/office/reports", label: "Site reports" }}
        eyebrow={<Link href={`/office/jobs/${data.job.id}/reports`} className="hover:underline"><span className="font-mono">{data.job.job_number}</span> · {data.job.name}</Link>}
        title={<span className="sr-only">{data.report.title}</span>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <ReportThread data={data}>
          <Card className="p-4">
            <ResponseForm reportId={reportId} canSetStatus currentStatus={data.report.status} isIssue={data.report.kind === "issue"} />
          </Card>
        </ReportThread>
        <aside className="grid content-start gap-6">
          <section>
            <SectionTitle>Send to the client</SectionTitle>
            <Card className="p-4"><ShareCopy url={`/api/reports/${reportId}/pdf`} fileName={`Newby_report_${data.job.job_number}_${data.report.created_at.slice(0, 10)}.pdf`} title={`Newby site report — ${data.job.job_number}: ${data.report.title}`} /><p className="mt-2 text-[12.5px] text-muted">A branded PDF with the details and photos. The office&apos;s replies aren&apos;t included.</p></Card>
          </section>
          <section>
          <SectionTitle>Manage</SectionTitle>
          <Card className="p-4"><ReportControls reportId={reportId} shared={data.report.shared_with_team} priority={data.report.priority} areaName={data.report.area_name} /></Card>
          </section>
        </aside>
      </div>
    </div>
  );
}

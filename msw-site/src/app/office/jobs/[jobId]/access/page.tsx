import { requireStaff } from "@/server/auth/viewer";
import { getJobAccess, getJobCompanies } from "@/server/queries/office";
import { JobCompanies } from "@/components/office/job-companies";
import { AccessManager, RevokedHistory } from "@/components/office/access-manager";
import { EditLock } from "@/components/ui/edit-lock";

export default async function JobAccessPage({ params }: { params: Promise<{ jobId: string }> }) {
  const viewer = await requireStaff();
  const { jobId } = await params;
  const [data, companies] = await Promise.all([getJobAccess(viewer, jobId), getJobCompanies(viewer, jobId)]);
  return (
    <div>
      {viewer.isAdmin ? (
        <EditLock label="Change who sees this job">
          <JobCompanies jobId={jobId} holding={companies.holding} others={companies.others} canEdit />
          <AccessManager jobId={jobId} areas={data.areas} assignments={data.assignments} companies={data.companies} canEdit />
        </EditLock>
      ) : (
        <>
          <JobCompanies jobId={jobId} holding={companies.holding} others={companies.others} canEdit={false} />
          <AccessManager jobId={jobId} areas={data.areas} assignments={data.assignments} companies={data.companies} canEdit={false} />
        </>
      )}
      <RevokedHistory items={data.revoked} />
    </div>
  );
}

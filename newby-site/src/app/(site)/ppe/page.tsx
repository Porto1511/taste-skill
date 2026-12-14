import type { Metadata } from "next";
import { requireViewer } from "@/server/auth/viewer";
import { listPpe } from "@/server/queries/ppe";
import { PageHeader } from "@/components/layout/page-header";
import { SectionTitle } from "@/components/ui/card";
import { PpeList } from "@/components/ppe/ppe-list";

export const metadata: Metadata = { title: "My PPE" };

export default async function MyPpePage() {
  const viewer = await requireViewer();
  const issues = await listPpe(viewer, { userId: viewer.id });
  const toSign = issues.filter((i) => i.status === "awaiting");
  const rest = issues.filter((i) => i.status !== "awaiting");
  return (
    <div className="grid gap-6">
      <PageHeader title="My PPE" description="Everything you've been issued. When the office issues you something, sign for it here once you've got it." />
      {toSign.length > 0 && (
        <section>
          <SectionTitle>To sign for</SectionTitle>
          <PpeList issues={toSign} linkTo={(id) => `/ppe/${id}`} />
        </section>
      )}
      <section>
        <SectionTitle>Your record</SectionTitle>
        <PpeList issues={rest} empty="Nothing signed for yet." />
      </section>
    </div>
  );
}

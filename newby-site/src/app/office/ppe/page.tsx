import type { Metadata } from "next";
import Link from "next/link";
import { requireYard } from "@/server/auth/viewer";
import { listPpe, ppePeople } from "@/server/queries/ppe";
import { cancelPpeAction } from "@/server/actions/ppe";
import { PageHeader } from "@/components/layout/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { IssuePpeForm } from "@/components/ppe/issue-form";
import { PpeList } from "@/components/ppe/ppe-list";

export const metadata: Metadata = { title: "PPE issue" };

export default async function OfficePpePage({ searchParams }: { searchParams: Promise<{ issued?: string; for?: string }> }) {
  const viewer = await requireYard();
  const sp = await searchParams;
  const [people, issues] = await Promise.all([ppePeople(viewer), listPpe(viewer)]);
  const awaiting = issues.filter((i) => i.status === "awaiting").length;
  const issuedTo = sp.issued ? issues.find((i) => i.id === sp.issued)?.full_name : null;
  return (
    <div className="grid max-w-5xl gap-6">
      <PageHeader title="PPE issue"
        description="Issue PPE to anyone. They get an alert and sign on their phone once they've got it. It all stays on record under their name." />
      {issuedTo && <Alert tone="ok">Issued to {issuedTo}. They&apos;ve been sent an alert to sign for it.</Alert>}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card className="p-5">
          <h2 className="mb-4 text-[17px] font-semibold">Issue PPE</h2>
          <IssuePpeForm people={people} defaultUserId={sp.for} />
        </Card>
        <section>
          <SectionTitle>Issued{awaiting ? ` · ${awaiting} waiting to be signed` : ""}</SectionTitle>
          <PpeList issues={issues} showPerson
            cancel={(id) => (
              <form action={cancelPpeAction}>
                <input type="hidden" name="id" value={id} />
                <button className={buttonClass("ghost", "sm")}>Cancel</button>
              </form>
            )} />
          {viewer.isStaff && <p className="mt-3 text-[13px] text-muted">Each person&apos;s full record is on their page in <Link href="/office/people" className="font-semibold text-brand">People &amp; access</Link>.</p>}
        </section>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { Plus, MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";
import { requireStaff } from "@/server/auth/viewer";
import { listPeople } from "@/server/queries/office";
import { PageHeader } from "@/components/layout/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { PeopleTable } from "@/components/office/people-table";
import { requestNow } from "@/lib/now";

export const metadata: Metadata = { title: "People" };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const viewer = await requireStaff();
  const { q = "" } = await searchParams;
  const people = await listPeople(viewer, { q: q.trim().slice(0, 80) });
  return (
    <div>
      <PageHeader title="People" description="Your office and your lads. Open someone to give them jobs, add their cards and tickets, or see their PPE."
        actions={viewer.isAdmin && <ButtonLink href="/office/people/new" variant="primary"><Plus className="size-5" weight="bold" /> Add person</ButtonLink>} />
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <SectionTitle className="mb-0">People · {people.length}</SectionTitle>
          <form className="relative w-full sm:w-72" role="search">
            <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-subtle" />
            <input name="q" defaultValue={q} placeholder="Search name or email" aria-label="Search people" className="h-11 w-full rounded-xl border border-line-strong bg-card pl-10 pr-3 focus:border-ink focus:outline-none" />
          </form>
        </div>
        <Card className="overflow-hidden"><PeopleTable people={people} now={requestNow()} /></Card>
      </section>
    </div>
  );
}

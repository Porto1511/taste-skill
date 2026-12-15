import { redirect } from "next/navigation";
import { requireYard } from "@/server/auth/viewer";
import { findNet } from "@/server/queries/nets";
import { cleanScanCode } from "@/lib/nets";
import { PageHeader } from "@/components/layout/page-header";
import { NetFinder } from "@/components/nets/net-finder";
import { Alert } from "@/components/ui/form";
import { Card } from "@/components/ui/card";
import { AddNetForm } from "@/components/nets/add-net";

export default async function OfficeFindNetPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const viewer = await requireYard();
  const code = cleanScanCode((await searchParams).code ?? "").slice(0, 60);
  const net = code ? await findNet(viewer, code) : null;
  if (net) redirect(`/office/nets/${net.id}`);
  return (
    <div className="grid max-w-xl gap-4">
      <PageHeader title="Net not found" back={{ href: "/office/nets", label: "Nets" }} />
      <Alert tone="warn">{code ? <>No net with number <b>{code}</b> on the register.</> : "Type the number on the tag."}</Alert>
      <NetFinder base="/office/nets" />
      {code && (
        <Card className="grid gap-3 p-4">
          <h2 className="text-[15px] font-bold">New net? Add it</h2>
          <AddNetForm tag={/^\d{5,}$/.test(code) ? code : undefined} />
        </Card>
      )}
    </div>
  );
}

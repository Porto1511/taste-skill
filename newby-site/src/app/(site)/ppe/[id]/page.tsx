import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { requireViewer } from "@/server/auth/viewer";
import { getPpeIssue } from "@/server/queries/ppe";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/form";
import { formatDateTime } from "@/lib/format";
import { ppeLineText } from "@/lib/ppe";
import { SignPpe } from "@/components/ppe/sign-ppe";

export const metadata: Metadata = { title: "Sign for PPE" };

export default async function PpeIssuePage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const x = await getPpeIssue(viewer, id);
  if (!x) notFound();
  const mine = x.user_id === viewer.id;
  return (
    <div className="grid gap-5">
      <PageHeader title={x.status === "awaiting" ? "PPE to sign for" : "PPE issued"}
        description={`Issued to ${x.full_name} on ${formatDateTime(x.issued_at)}${x.issued_by_name ? ` by ${x.issued_by_name}` : ""}.`} />
      <Card className="p-4">
        <ul className="grid gap-1.5 text-[17px] font-semibold">{x.items.map((l, k) => <li key={k}>{ppeLineText(l)}</li>)}</ul>
        {x.note && <p className="mt-2 text-[14px] text-muted">{x.note}</p>}
      </Card>
      {x.status === "signed" && (
        <Card className="flex items-center gap-3 p-4">
          <CheckCircle className="size-7 shrink-0 text-ok" weight="fill" />
          <p className="flex-1 text-[15px] font-semibold">Signed {formatDateTime(x.signed_at)}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/ppe/signatures/${x.id}`} alt={`Signature of ${x.full_name}`} className="h-12 w-28 object-contain" />
        </Card>
      )}
      {x.status === "cancelled" && <Alert tone="info">The office cancelled this one. Nothing to sign.</Alert>}
      {x.status === "awaiting" && (mine ? <Card className="p-4"><SignPpe issueId={x.id} /></Card> : <Alert tone="info">Waiting for {x.full_name} to sign on their phone.</Alert>)}
      <Link href="/ppe" className="text-[15px] font-semibold text-brand">← My PPE</Link>
    </div>
  );
}

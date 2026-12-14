import type { ReactNode } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { ppeLineText } from "@/lib/ppe";
import type { PpeIssue } from "@/server/queries/ppe";

const tone = { awaiting: "signal", signed: "ok", cancelled: "neutral" } as const;
const label = { awaiting: "Waiting to sign", signed: "Signed", cancelled: "Cancelled" } as const;

/** PPE issues, newest first, with the signature once signed. */
export function PpeList({ issues, showPerson = false, cancel, linkTo, empty = "No PPE issued yet." }: {
  issues: PpeIssue[]; showPerson?: boolean; cancel?: (id: string) => ReactNode; linkTo?: (id: string) => string; empty?: string;
}) {
  if (!issues.length) return <Card className="p-4 text-[14px] text-muted">{empty}</Card>;
  return (
    <Card className="divide-y divide-line overflow-hidden p-0">
      {issues.map((x) => {
        const body = (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {showPerson && <span className="text-[15px] font-semibold">{x.full_name}</span>}
              {showPerson && <span className="text-[12.5px] text-muted">{x.company_name}</span>}
              <Badge tone={tone[x.status]} className="ml-auto">{label[x.status]}</Badge>
            </div>
            <ul className="mt-1.5 text-[14.5px] font-medium">{x.items.map((l, k) => <li key={k}>{ppeLineText(l)}</li>)}</ul>
            {x.note && <p className="mt-1 text-[13px] text-muted">{x.note}</p>}
            <p className="mt-1.5 text-[12.5px] text-muted">
              Issued {formatDateTime(x.issued_at)}{x.issued_by_name ? ` by ${x.issued_by_name}` : ""}
              {x.signed_at ? ` · signed ${formatDateTime(x.signed_at)}` : ""}
            </p>
            {linkTo && x.status === "awaiting" && <p className="mt-2 text-[15px] font-semibold text-brand">Tap to sign →</p>}
          </>
        );
        return (
          <div key={x.id} className="flex items-start gap-3 px-4 py-3">
            {linkTo ? <Link href={linkTo(x.id)} className="min-w-0 flex-1">{body}</Link> : <div className="min-w-0 flex-1">{body}</div>}
            {x.status === "signed" && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/ppe/signatures/${x.id}`} alt={`Signature of ${x.full_name}`} className="h-12 w-28 shrink-0 object-contain" />
            )}
            {x.status === "awaiting" && cancel?.(x.id)}
          </div>
        );
      })}
    </Card>
  );
}

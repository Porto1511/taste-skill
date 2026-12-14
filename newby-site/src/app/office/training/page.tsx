import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/server/auth/viewer";
import { trainingMatrix } from "@/server/queries/training";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { PrintButton } from "@/components/office/print-button";
import { CARD_TYPES, expiryState, type ExpiryState } from "@/lib/cards";
import { COMPANY } from "@/lib/company";
import { NewbyLogo } from "@/components/ui/logo";
import { londonToday } from "@/lib/week";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Training matrix" };

const cellTone: Record<ExpiryState, string> = {
  expired: "bg-danger-soft text-danger font-bold",
  soon: "bg-warn-soft text-warn font-semibold",
  ok: "bg-ok-soft text-ok",
  none: "bg-ok-soft text-ok",
};
const short = (d: string) => new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** Who holds which card or ticket, and when each runs out. */
export default async function TrainingMatrixPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const viewer = await requireStaff();
  const sp = await searchParams;
  const companyId = sp.company && /^[0-9a-f-]{36}$/i.test(sp.company) ? sp.company : null;
  const { people, cards, companies } = await trainingMatrix(viewer, companyId);
  const today = londonToday();
  const seen = new Set(cards.map((c) => c.card_type));
  const types = [...CARD_TYPES.filter((t) => seen.has(t)), ...[...seen].filter((t) => !(CARD_TYPES as readonly string[]).includes(t)).sort()];
  const cell = new Map(cards.map((c) => [`${c.user_id}|${c.card_type}`, c]));
  const counts = { expired: 0, soon: 0 };
  for (const c of cards) { const s = expiryState(c.expires_on, today); if (s === "expired") counts.expired++; if (s === "soon") counts.soon++; }
  const companyName = companyId ? companies.find((c) => c.id === companyId)?.name : null;
  return (
    <div className="print-landscape grid gap-5 print:gap-3">
      <div className="hidden items-start justify-between border-b-2 border-black pb-3 print:flex">
        <div><h1 className="text-[20px] font-bold">Training matrix{companyName ? ` · ${companyName}` : ""}</h1><p className="text-[12px]">Printed {new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(new Date(`${today}T12:00:00Z`))}</p></div>
        <div className="text-right text-[11px]"><NewbyLogo className="ml-auto h-12" /><p className="mt-1">{COMPANY.name}</p></div>
      </div>
      <div className="print:hidden">
        <PageHeader title="Training matrix"
          description="Everyone's cards and tickets, from their page in People & access. Red has run out, amber runs out within 60 days."
          actions={<PrintButton />} />
      </div>
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href="/office/training" className={cn("rounded-full px-3.5 py-1.5 text-[13px] font-semibold ring-1 ring-line", !companyId ? "bg-ink text-white" : "bg-card")}>Everyone</Link>
        {companies.map((c) => (
          <Link key={c.id} href={`/office/training?company=${c.id}`} className={cn("rounded-full px-3.5 py-1.5 text-[13px] font-semibold ring-1 ring-line", companyId === c.id ? "bg-ink text-white" : "bg-card")}>{c.name}</Link>
        ))}
        <span className="ml-auto text-[13px] text-muted">{counts.expired ? <b className="text-danger">{counts.expired} expired</b> : "None expired"} · {counts.soon} due soon</span>
      </div>
      <Card className="overflow-x-auto p-0 print:overflow-visible print:shadow-none print:ring-0">
        {types.length === 0 ? (
          <p className="p-4 text-[14px] text-muted">No cards or tickets added yet. Add them on each person&apos;s page in People &amp; access.</p>
        ) : (
          <table className="w-full border-collapse text-[13px] print:text-[9px]">
            <thead>
              <tr className="border-b border-line">
                <th className="sticky left-0 z-10 bg-card px-3 py-2 text-left font-semibold">Name</th>
                {types.map((t) => <th key={t} className="min-w-[5.5rem] px-1.5 py-2 text-center align-bottom text-[12px] font-semibold leading-tight print:min-w-0">{t}</th>)}
              </tr>
            </thead>
            <tbody>
              {people.map((p, n) => (
                <tr key={p.id} className="border-b border-line last:border-0">
                  <td className="sticky left-0 z-10 bg-card px-3 py-1.5">
                    {(n === 0 || people[n - 1].company_id !== p.company_id) && <span className="block text-[11px] font-bold uppercase tracking-[0.06em] text-muted">{p.company_name}</span>}
                    <Link href={`/office/people/${p.id}`} className="font-semibold hover:underline">{p.full_name}</Link>
                  </td>
                  {types.map((t) => {
                    const c = cell.get(`${p.id}|${t}`);
                    if (!c) return <td key={t} className="px-1.5 py-1.5 text-center text-muted/60">–</td>;
                    const s = expiryState(c.expires_on, today);
                    return (
                      <td key={t} className="px-1 py-1 text-center">
                        <span className={cn("block rounded-md px-1 py-1 tabular", cellTone[s])} title={c.card_number ?? undefined}>
                          {c.expires_on ? short(c.expires_on) : "✓"}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="text-[12px] text-muted">✓ = held, no expiry date. Dates are when the card runs out.</p>
    </div>
  );
}

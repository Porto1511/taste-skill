import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { listStock, stockMoves, stockOrders } from "@/server/queries/stock";
import { movableJobs } from "@/server/queries/nets";
import { YardForm } from "@/components/stock/stock-forms";
import { SectionTitle } from "@/components/ui/card";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Yard stock" };

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).format(new Date(iso));
const orderStatus = { open: "Waiting", ordered: "Ordered", received: "In the yard", cancelled: "Cancelled" } as const;

export default async function YardPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const viewer = await requireViewer();
  if (!viewer.isMswEmployee) notFound();
  const raw = (await searchParams).mode;
  const mode = raw === "return" || raw === "order" ? raw : "take";
  const [items, jobs, mine, orders] = await Promise.all([
    listStock(viewer), movableJobs(viewer), stockMoves(viewer, { userId: viewer.id, limit: 10 }), stockOrders(viewer, { mine: true, limit: 5 }),
  ]);
  const tabs = [["take", "Take"], ["return", "Bring back"], ["order", "Order"]] as const;
  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight">Yard stock</h1>
        <p className="text-[15px] text-muted">{mode === "take" ? "Log what you take out of the yard. It comes off the stock count." : mode === "return" ? "Bringing stuff back? Book it in so the count's right." : "Running low on something? Ask the office to order it."}</p>
      </div>
      <nav className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1 ring-1 ring-line" aria-label="Yard">
        {tabs.map(([m, label]) => (
          <Link key={m} href={m === "take" ? "/yard" : `/yard?mode=${m}`} aria-current={mode === m ? "page" : undefined}
            className={cn("rounded-lg py-2.5 text-center text-[15px] font-semibold", mode === m ? "bg-brand text-white" : "text-muted")}>{label}</Link>
        ))}
      </nav>
      <YardForm key={mode} mode={mode} items={items} jobs={jobs} />
      {mode === "order" ? (
        orders.length > 0 && (
          <section>
            <SectionTitle>Your orders</SectionTitle>
            <ul className="divide-y divide-line rounded-xl bg-card ring-1 ring-line">
              {orders.map((o) => (
                <li key={o.id} className="px-4 py-3 text-[14px]">
                  <p className="font-semibold">{o.lines.map((l) => `${l.quantity} x ${l.item_name}`).join(", ")}</p>
                  <p className="text-[12px] text-muted">{when(o.created_at)} · <span className={o.status === "open" ? "text-warn" : o.status === "cancelled" ? "" : "text-ok"}>{orderStatus[o.status]}</span></p>
                </li>
              ))}
            </ul>
          </section>
        )
      ) : mine.length > 0 && (
        <section>
          <SectionTitle>What you&apos;ve logged</SectionTitle>
          <ul className="divide-y divide-line rounded-xl bg-card ring-1 ring-line">
            {mine.map((m) => (
              <li key={m.id} className="flex gap-3 px-4 py-2.5 text-[14px]">
                <span className={cn("w-12 shrink-0 text-right font-bold", m.change < 0 ? "text-accent" : "text-ok")}>{m.change > 0 ? `+${m.change}` : m.change}</span>
                <span className="min-w-0 flex-1"><b>{m.item_name}</b>{m.job_label ? <span className="text-muted"> · {m.job_label}</span> : null}<span className="block text-[12px] text-subtle">{when(m.at)}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

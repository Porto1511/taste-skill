import type { Metadata } from "next";
import { requireStaff } from "@/server/auth/viewer";
import { listStock, stockMoves, stockOrders } from "@/server/queries/stock";
import { handleOrderAction } from "@/server/actions/stock";
import { PageHeader } from "@/components/layout/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { OfficeStockForm, StockItemForm, StockTakeUpload } from "@/components/stock/stock-forms";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Yard stock" };

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).format(new Date(iso));
const kindText = { take: "Taken", return: "Brought back", delivery: "Delivered", count: "Stock-take" } as const;

export default async function OfficeStockPage() {
  const viewer = await requireStaff();
  const [items, all, moves, orders] = await Promise.all([listStock(viewer), listStock(viewer, true), stockMoves(viewer, { limit: 60 }), stockOrders(viewer, { limit: 30 })]);
  const low = items.filter((i) => i.low);
  const open = orders.filter((o) => o.status === "open" || o.status === "ordered");
  const orderButton = (id: string, status: string, label: string, variant: "primary" | "secondary" | "ghost" = "secondary") => (
    <form action={handleOrderAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} />
      <button className={buttonClass(variant, "sm")}>{label}</button></form>
  );
  return (
    <div className="grid gap-6">
      <PageHeader title="Yard stock" description="What's in the yard. The lads log what they take on their phones, and it comes off here. You get an alert when something runs low." />
      {low.length > 0 && (
        <Alert tone="warn" title={`${low.length} item${low.length === 1 ? "" : "s"} running low`}>
          {low.map((i) => `${i.name} (${i.on_hand} ${i.unit} left)`).join(" · ")}
        </Alert>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid gap-6">
          <Card className="overflow-x-auto p-0">
            <table className="w-full min-w-[520px] text-left text-[14px]">
              <thead className="border-b border-line text-[12px] font-bold uppercase tracking-[0.06em] text-muted">
                <tr><th className="px-4 py-3">Item</th><th className="px-3 py-3 text-right">In the yard</th><th className="px-3 py-3 text-right">Warn at</th><th className="px-3 py-3">Taken last 30 days</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((i) => {
                  const taken = i.taken_30;
                  return (
                    <tr key={i.id} className={cn(i.low && "bg-danger-soft/50")}>
                      <td className="px-4 py-2.5 font-semibold">{i.name}</td>
                      <td className={cn("px-3 py-2.5 text-right text-[16px] font-bold tabular", i.on_hand < 0 ? "text-danger" : i.low ? "text-danger" : "")}>{i.on_hand} <span className="text-[12px] font-normal text-muted">{i.unit}</span></td>
                      <td className="px-3 py-2.5 text-right text-muted">{i.low_at || "-"}</td>
                      <td className="px-3 py-2.5 text-muted">{taken || "-"}</td>
                    </tr>
                  );
                })}
                {items.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-muted">No items yet. Add them on the right, or upload a stock-take.</td></tr>}
              </tbody>
            </table>
          </Card>
          <section id="orders">
            <SectionTitle>Orders from site{open.length ? ` · ${open.length} open` : ""}</SectionTitle>
            {orders.length === 0 ? <p className="text-[14px] text-muted">Nothing asked for yet.</p> : (
              <ul className="divide-y divide-line rounded-xl bg-card ring-1 ring-line">
                {orders.map((o) => (
                  <li key={o.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", (o.status === "received" || o.status === "cancelled") && "opacity-60")}>
                    <div className="min-w-0 flex-1 text-[14px]">
                      <p className="font-semibold">{o.lines.map((l) => `${l.quantity} x ${l.item_name}`).join(", ")}</p>
                      <p className="text-[12px] text-muted">{o.by_name} · {when(o.created_at)}{o.note ? ` · "${o.note}"` : ""} · <b>{{ open: "Waiting", ordered: "Ordered", received: "Received", cancelled: "Cancelled" }[o.status]}</b></p>
                    </div>
                    {o.status === "open" && orderButton(o.id, "ordered", "Mark ordered")}
                    {(o.status === "open" || o.status === "ordered") && orderButton(o.id, "received", "Received: add to stock", "primary")}
                    {o.status === "open" && orderButton(o.id, "cancelled", "Cancel", "ghost")}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <SectionTitle>Who took what</SectionTitle>
            <Card className="overflow-x-auto p-0">
              <table className="w-full min-w-[620px] text-left text-[13.5px]">
                <tbody className="divide-y divide-line">
                  {moves.map((m) => (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap px-4 py-2 text-muted">{when(m.at)}</td>
                      <td className="px-3 py-2">{kindText[m.kind]}</td>
                      <td className={cn("px-3 py-2 text-right font-bold tabular", m.change < 0 ? "text-accent" : "text-ok")}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                      <td className="px-3 py-2 font-semibold">{m.item_name}</td>
                      <td className="px-3 py-2">{m.by_name}</td>
                      <td className="px-3 py-2 text-muted">{m.job_label ?? m.note ?? ""}</td>
                    </tr>
                  ))}
                  {moves.length === 0 && <tr><td className="px-4 py-6 text-center text-muted">Nothing logged yet.</td></tr>}
                </tbody>
              </table>
            </Card>
          </section>
        </div>
        <div className="grid gap-4">
          <Card className="grid gap-3 p-4"><h2 className="text-[15px] font-bold">Stock-take</h2><StockTakeUpload />
            <details><summary className="cursor-pointer text-[14px] font-semibold text-brand">Or type the counts in</summary><div className="mt-3"><OfficeStockForm kind="count" items={items} /></div></details>
          </Card>
          <Card className="grid gap-3 p-4"><h2 className="text-[15px] font-bold">Delivery in</h2><OfficeStockForm kind="delivery" items={items} /></Card>
          <Card className="grid gap-3 p-4"><h2 className="text-[15px] font-bold">Add an item</h2><StockItemForm /></Card>
          <details className="rounded-[var(--radius-card)] bg-card p-4 ring-1 ring-line">
            <summary className="cursor-pointer text-[15px] font-bold">Change an item</summary>
            <div className="mt-3 grid gap-4">{all.map((i) => <div key={i.id} className="border-t border-line pt-3"><StockItemForm item={i} /></div>)}</div>
          </details>
        </div>
      </div>
    </div>
  );
}

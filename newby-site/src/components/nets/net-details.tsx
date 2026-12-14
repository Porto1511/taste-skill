import Link from "next/link";
import { FilePdf } from "@phosphor-icons/react/dist/ssr";
import { Badge } from "@/components/ui/badge";
import { NET_STATUS } from "@/lib/nets";
import type { Net, NetEvent } from "@/server/queries/nets";

const when = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }).format(new Date(iso));
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }).format(new Date(iso));

export function NetStatusBadge({ status }: { status: Net["status"] }) {
  return <Badge tone={NET_STATUS[status].tone} dot>{NET_STATUS[status].label}</Badge>;
}

export function NetSummary({ net, jobHref }: { net: Net; jobHref?: (id: string) => string }) {
  const rows: [string, React.ReactNode][] = [
    ["Tag number", <span key="t" className="font-mono">{net.scan_code}</span>],
    ["Serial", net.serial ?? "-"],
    ["Size", net.size ?? "-"],
    ["Make / model", [net.manufacturer, net.model].filter(Boolean).join(" · ") || "-"],
    ["Where", net.status === "on_job" && net.job_id
      ? (jobHref ? <Link key="j" href={jobHref(net.job_id)} className="font-semibold text-brand">{net.job_number} · {net.job_name}</Link> : `${net.job_number} · ${net.job_name}`)
      : NET_STATUS[net.status].label],
    ["Last inspection", net.last_inspected_at ? `${net.last_inspection === "fail" ? "Failed" : "Passed"}, ${day(net.last_inspected_at)}` : "None logged"],
  ];
  return (
    <div className="rounded-xl bg-card ring-1 ring-line">
      <dl className="divide-y divide-line">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-2 px-4 py-2.5 text-[15px]">
            <dt className="text-muted">{k}</dt><dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t border-line p-3">
        {net.has_cert ? (
          <a href={`/api/nets/${net.id}/cert`} target="_blank" rel="noreferrer" className="flex min-h-12 items-center gap-3 rounded-lg bg-brand-soft px-3 text-[15px] font-semibold text-brand">
            <FilePdf className="size-6" weight="duotone" /> Test certificate{net.cert_uploaded_at ? <span className="font-normal text-muted"> · added {day(net.cert_uploaded_at)}</span> : null}
          </a>
        ) : <p className="px-1 text-[14px] text-warn">No test certificate on file yet.</p>}
      </div>
    </div>
  );
}

const kindText: Record<string, string> = {
  added: "Added to the register", to_job: "Put on", to_yard: "Back to the yard", inspected: "Inspected", cert: "Certificate added",
  quarantine: "Taken out of use", retired: "Retired", note: "Note",
};

export function NetHistory({ events }: { events: NetEvent[] }) {
  if (!events.length) return <p className="text-[14px] text-muted">Nothing yet.</p>;
  return (
    <ol className="divide-y divide-line rounded-xl bg-card ring-1 ring-line">
      {events.map((e) => (
        <li key={e.id} className="px-4 py-3 text-[14px]">
          <p className="font-semibold">
            {e.kind === "inspected" ? <>Inspected: <span className={e.result === "fail" ? "text-danger" : "text-ok"}>{e.result === "fail" ? "FAIL" : "pass"}</span></>
              : e.kind === "to_job" ? `${kindText.to_job} ${e.job_label ?? "a job"}` : kindText[e.kind] ?? e.kind}
            {e.kind === "to_yard" && e.job_label ? <span className="font-normal text-muted"> from {e.job_label}</span> : null}
          </p>
          {e.note && <p className="mt-0.5 text-muted">{e.note}</p>}
          <p className="mt-0.5 text-[12px] text-subtle">{when(e.at)}{e.by_name ? ` · ${e.by_name}` : ""}</p>
        </li>
      ))}
    </ol>
  );
}

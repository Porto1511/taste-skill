import { CheckCircle, Clock } from "@phosphor-icons/react/dist/ssr";
import type { Viewer } from "@/server/auth/viewer";
import type { getSession } from "@/server/queries/toolbox";
import { Card, SectionTitle } from "@/components/ui/card";
import { ShareCopy } from "@/components/handover/share-copy";
import { TalkBody } from "./talk-body";
import { PassRound, SignMyself } from "./toolbox-sign";
import { formatDateTime } from "@/lib/format";

const longDay = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** A toolbox talk: the words, signing (yourself, or passing the phone round), and who has signed. */
export function SessionView({ viewer, data }: { viewer: Viewer; data: NonNullable<Awaited<ReturnType<typeof getSession>>> }) {
  const { session: s, job, signatures, people } = data;
  const iAmFor = people.some((p) => p.user_id === viewer.id);
  const iSigned = signatures.some((x) => x.user_id === viewer.id);
  const giving = s.mode === "in_person" && s.given_by === viewer.id;
  const waiting = people.filter((p) => !p.signed);
  return (
    <div className="grid gap-5">
      <Card className="p-4">
        <p className="text-[12.5px] font-semibold text-muted">
          {s.mode === "sent" ? "Sent out" : "Given in person"} by {s.given_by_name ?? "—"} · {longDay(s.given_on)}
          {s.company_name ? ` · for ${s.company_name}` : " · for everyone on the job"}{s.custom ? " · written on site" : ""}
        </p>
        <h2 className="mt-1 text-[21px] font-bold leading-tight">{s.title}</h2>
        {s.site_note && (
          <div className="mt-3 rounded-xl border border-signal/60 bg-signal-soft px-4 py-3 text-[15px]">
            <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-signal-ink">Site note</p>
            <p className="mt-1 whitespace-pre-wrap">{s.site_note}</p>
          </div>
        )}
        <div className="mt-4"><TalkBody body={s.body} /></div>
      </Card>

      {iAmFor && !iSigned && !giving && <Card className="p-4"><SignMyself sessionId={s.id} /></Card>}
      {iSigned && <p className="flex items-center gap-2 rounded-xl bg-ok-soft px-4 py-3 text-[15px] font-semibold text-ok"><CheckCircle className="size-5" weight="fill" /> You&apos;ve signed this talk.</p>}
      {giving && (
        <>
          {!iSigned && iAmFor && <Card className="p-4"><SignMyself sessionId={s.id} /></Card>}
          <Card className="p-4"><PassRound sessionId={s.id} people={people.filter((p) => p.user_id !== viewer.id)} /></Card>
        </>
      )}

      <section>
        <SectionTitle>Signed ({signatures.length})</SectionTitle>
        {signatures.length ? (
          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {signatures.map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold">{x.name}</p>
                  <p className="text-[12.5px] text-muted">{x.company_name ?? ""} · {formatDateTime(x.signed_at)}</p>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/toolbox/signatures/${x.id}`} alt={`Signature of ${x.name}`} className="h-10 w-28 object-contain" />
              </div>
            ))}
          </div>
        ) : <p className="text-[14px] text-muted">Nobody has signed yet.</p>}
      </section>

      {waiting.length > 0 && (s.mode === "sent" || viewer.isStaff || viewer.isBoss) && (
        <section>
          <SectionTitle>Not signed yet ({waiting.length})</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {waiting.map((p) => <span key={p.user_id} className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[13.5px] ring-1 ring-line"><Clock className="size-4 text-muted" />{p.full_name}<span className="text-muted">· {p.company_name}</span></span>)}
          </div>
        </section>
      )}

      <Card className="p-4">
        <p className="mb-1 text-[15px] font-semibold">Register (PDF)</p>
        <p className="mb-3 text-[13px] text-muted">The talk and everyone&apos;s signatures, Newby-branded, for the site file or the main contractor.</p>
        <ShareCopy url={`/api/toolbox/${s.id}/pdf`} who="site / client" fileName={`Newby_toolbox_talk_${job.job_number}_${s.given_on}.pdf`} title={`Newby toolbox talk — ${job.job_number}: ${s.title}`} />
      </Card>
    </div>
  );
}

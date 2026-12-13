import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle, WarningCircle, EyeSlash } from "@phosphor-icons/react/dist/ssr";
import { requireStaff } from "@/server/auth/viewer";
import { listTalks, toolboxByJob } from "@/server/queries/toolbox";
import { setToolboxTalkActiveAction } from "@/server/actions/toolbox";
import { londonToday, mondayOf } from "@/lib/week";
import { PageHeader } from "@/components/layout/page-header";
import { Card, SectionTitle } from "@/components/ui/card";
import { ButtonLink, buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Toolbox talks" };
const day = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

/** Every live job's toolbox talks this week, and the list of talks to pick from. */
export default async function OfficeToolboxPage() {
  const viewer = await requireStaff();
  const monday = mondayOf(londonToday());
  const [jobs, talks] = await Promise.all([toolboxByJob(viewer, monday), listTalks(viewer)]);
  const missing = jobs.filter((j) => !j.this_week).length;
  const cats = [...new Set(talks.map((t) => t.category))];
  return (
    <div className="grid max-w-5xl gap-6">
      <PageHeader title="Toolbox talks"
        description="Talks are given on site (the phone is passed round to sign) or sent to the lads' phones. Every live job should have one each week."
        actions={<ButtonLink href="/office/toolbox/new" variant="primary">Send a talk to a job</ButtonLink>} />

      <section>
        <SectionTitle>This week (from {day(monday)}){missing ? ` · ${missing} job${missing === 1 ? "" : "s"} still to do` : ""}</SectionTitle>
        <Card className="divide-y divide-line overflow-hidden p-0">
          {jobs.map((j) => (
            <Link key={j.job_id} href={`/office/jobs/${j.job_id}/toolbox`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
              {j.this_week ? <CheckCircle className="size-6 shrink-0 text-ok" weight="fill" /> : <WarningCircle className="size-6 shrink-0 text-danger" weight="fill" />}
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold"><span className="font-mono text-[13px] text-muted">{j.job_number}</span> {j.name}</span>
                <span className="text-[12.5px] text-muted">{j.this_week ? `${j.this_week} this week` : "None this week"}{j.last_given ? ` · last: ${j.last_title} (${day(j.last_given)})` : " · none given yet"}</span>
              </span>
            </Link>
          ))}
          {!jobs.length && <p className="px-4 py-3 text-[14px] text-muted">No live jobs.</p>}
        </Card>
      </section>

      <section>
        <SectionTitle action={<Link href="/office/toolbox/talks/new" className="text-[13px] font-semibold text-brand">+ Add a talk</Link>}>The list ({talks.filter((t) => t.active).length} talks)</SectionTitle>
        <p className="mb-3 text-[13px] text-muted">These are examples to start with: check them against your RAMS. Changing a talk doesn&apos;t change talks already signed.</p>
        <div className="grid gap-4">
          {cats.map((c) => (
            <div key={c}>
              <h3 className="mb-2 text-[12px] font-bold uppercase tracking-[0.08em] text-muted">{c}</h3>
              <Card className="divide-y divide-line overflow-hidden p-0">
                {talks.filter((t) => t.category === c).map((t) => (
                  <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Link href={`/office/toolbox/talks/${t.id}`} className="min-w-0 flex-1 text-[15px] font-semibold hover:underline">
                      {t.number ? `${t.number}. ` : ""}{t.title}{!t.active && <span className="ml-2 inline-flex items-center gap-1 text-[12px] font-medium text-muted"><EyeSlash className="size-4" /> hidden</span>}
                    </Link>
                    <form action={setToolboxTalkActiveAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="active" value={t.active ? "0" : "1"} />
                      <button className={buttonClass("ghost", "sm")}>{t.active ? "Hide" : "Show"}</button>
                    </form>
                  </div>
                ))}
              </Card>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

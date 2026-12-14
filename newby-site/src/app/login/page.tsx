import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { config } from "@/server/config";
import { getViewer, homePathFor } from "@/server/auth/viewer";
import { demoEmail, demoUsers } from "@/server/seed/demo-data";
import { NewbyLogo } from "@/components/ui/logo";
import { Alert } from "@/components/ui/form";
import { LoginForm } from "./login-form";
import { ArrowRight, CaretDown, UsersThree } from "@phosphor-icons/react/dist/ssr";
import { COMPANY } from "@/lib/company";
import { telHref } from "@/lib/format";
import { demoSignInAction } from "./actions";
import { DEMO_VIEWS, demoUnlocked } from "@/server/demo-account";
import { HardHat, Briefcase, Buildings } from "@phosphor-icons/react/dist/ssr";

export const metadata: Metadata = { title: "Sign in" };

const personas: { group: string; people: { key: string; hint: string }[] }[] = [
  { group: "Newby office", people: [
    { key: "claire", hint: "Admin · controls access" },
    { key: "sam", hint: "Office · documents & reports" },
    { key: "pete", hint: "QS · checks hours & deliveries against invoices" },
  ] },
  { group: "Newby's own lads", people: [
    { key: "ian", hint: "Netting, decking & studs · deliveries · site visits" },
  ] },
  { group: "British Museum gangs", people: [
    { key: "john", hint: "Derby Decking · Levels 1–2" },
    { key: "liam", hint: "SOS · Levels 3–4" },
  ] },
  { group: "Check who can see what", people: [
    { key: "paul", hint: "Derby Decking · not on the British Museum job, so sees none of it" },
    { key: "dave", hint: "Derby Decking director · sees Derby Decking's own reports, only where the office allows" },
    { key: "gareth", hint: "Newby operative · every area, keeps a timesheet" },
  ] },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (viewer) redirect(homePathFor(viewer));
  const { next, error } = await searchParams;
  const needCode = config.demoAccount && !(await demoUnlocked());
  const viewIcons = { site: HardHat, manager: Briefcase, office: Buildings } as const;
  const viewHints = { site: "What the lads see on their phone", manager: "A subcontractor's manager", office: "The Newby office" } as const;

  return (
    <main className="flex min-h-[100dvh] flex-col lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Photo panel */}
      <section aria-hidden className="relative h-[42vh] min-h-64 shrink-0 overflow-hidden bg-ink lg:m-3 lg:h-auto lg:rounded-[2rem]">
        <div className="absolute inset-0 bg-[url('/img/login-bg.webp')] bg-cover bg-[center_35%]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(8_9_12/0.35)_0%,transparent_30%,transparent_55%,rgb(8_9_12/0.7)_100%)]" />
        <p className="absolute left-5 top-[max(1.25rem,env(safe-area-inset-top))] text-[13px] font-medium text-white/90 [text-shadow:0_1px_8px_rgb(0_0_0/0.5)] lg:bottom-8 lg:left-8 lg:top-auto">{COMPANY.name} · {COMPANY.trades}</p>
      </section>

      {/* Sign-in */}
      <section className="relative z-10 -mt-8 flex flex-1 flex-col rounded-t-[2rem] bg-[#f8f9fb] px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-7 shadow-[0_-20px_40px_-20px_rgb(0_0_0/0.35)] sm:px-10 lg:mt-0 lg:rounded-none lg:bg-transparent lg:px-16 lg:py-10 lg:shadow-none">
        <div className="flex flex-1 flex-col justify-center">
          <div className="mx-auto w-full max-w-[400px]">
            <span aria-hidden className="mx-auto mb-5 block h-1 w-10 rounded-full bg-ink/15 lg:hidden" />
            <NewbyLogo className="h-24" />
            <h1 className="mt-7 text-[30px] font-semibold tracking-[-0.025em]">Sign in</h1>
            <p className="mt-1.5 text-[15px] text-muted">For Newby staff and approved subcontractors.</p>
            {config.demoAccount && (
              <form action={demoSignInAction} className="mt-7 grid gap-2.5">
                <p className="w-fit rounded-lg bg-signal px-2.5 py-1 text-[13px] font-bold uppercase tracking-[0.12em] text-ink">Demo account</p>
                {needCode && (
                  <input name="passcode" type="password" inputMode="numeric" autoComplete="off" placeholder="Demo code" aria-label="Demo code"
                    className="h-12 rounded-xl border border-line-strong bg-card px-4 text-[16px] focus:border-ink focus:outline-none" />
                )}
                {DEMO_VIEWS.map((v) => {
                  const Icon = viewIcons[v.id];
                  return (
                    <button key={v.id} type="submit" name="view" value={v.id}
                      className="flex min-h-16 items-center gap-3 rounded-2xl bg-ink px-4 text-left text-white transition-transform active:scale-[0.99]">
                      <Icon className="size-7 shrink-0" weight="duotone" />
                      <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold">{v.label}</span><span className="block text-[13px] text-white/70">{viewHints[v.id]}</span></span>
                      <ArrowRight className="size-5 shrink-0" weight="bold" />
                    </button>
                  );
                })}
              </form>
            )}
            <div className="mt-7 grid gap-4">
              {error && <Alert>{error}</Alert>}
              <LoginForm next={next} />
              <p className="text-[13px] leading-relaxed text-muted">
                Forgotten your password or need access? Call the office on{" "}
                <a href={telHref(COMPANY.phone)} className="whitespace-nowrap font-semibold text-ink underline underline-offset-2">{COMPANY.phone}</a>.
              </p>
            </div>

            {config.quickSignIn && !needCode && (
              <details className="group mt-8 rounded-[1.25rem] bg-card ring-1 ring-line shadow-[var(--shadow-card)]">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-[14px] font-semibold text-ink">
                  <span className="flex items-center gap-2"><UsersThree className="size-5 text-muted" /> Try it as someone else</span>
                  <CaretDown className="size-4 text-muted transition-transform duration-300 group-open:rotate-180" weight="bold" />
                </summary>
                <div className="grid max-h-[45vh] gap-3 overflow-y-auto px-2 pb-3">
                  {personas.map((g) => (
                    <div key={g.group}>
                      <p className="mb-1 px-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-subtle">{g.group}</p>
                      <div className="grid gap-0.5">
                        {g.people.map((p) => {
                          const u = demoUsers.find((x) => x.key === p.key)!;
                          return (
                            <form key={p.key} action={demoSignInAction}>
                              <input type="hidden" name="email" value={demoEmail(u)} />
                              <button type="submit" className="group/p flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-paper active:scale-[0.99]">
                                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-[12px] font-bold text-white">{u.name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-[14px] font-semibold">{u.name}</span>
                                  <span className="block truncate text-[12px] text-muted">{p.hint}</span>
                                </span>
                                <ArrowRight className="size-4 shrink-0 text-muted transition-transform group-hover/p:translate-x-0.5" weight="bold" />
                              </button>
                            </form>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>
        <footer className="mx-auto mt-10 w-full max-w-[400px] text-[12px] text-muted">© {COMPANY.name}{COMPANY.address ? ` · ${COMPANY.address}` : ""}</footer>
      </section>
    </main>
  );
}

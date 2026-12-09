import { config } from "@/server/config";
import { BUILT_BY } from "@/lib/company";
import { requestNow } from "@/lib/now";
import { DEMO_VIEWS } from "@/server/demo-account";
import { demoSignInAction } from "@/app/login/actions";

// Shown only on the hosted showcase build, for the big reveal.
const LINES = [
  `Built in-house between site visits, brews and arguing with the printer`,
  `No, it won't fill your timesheet in for you`,
  `Zero paper sheets were lost in the making of this app`,
  `Approved by nobody · works anyway`,
  `Please direct all complaints to the hoist`,
];

/** Demo account: says so on every page, with one-tap switching between what each person sees. */
function DemoAccountStrip({ current }: { current?: "site" | "manager" | "office" }) {
  return (
    <aside aria-label="Demo account" className="mx-auto mt-3 flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-signal px-2 py-1.5 text-[13px] font-semibold text-ink shadow-[var(--shadow-card)] print:hidden">
      <span className="px-2 uppercase tracking-[0.12em]">Demo account</span>
      <span className="text-ink/60">See it as:</span>
      {DEMO_VIEWS.map((v) => (
        <form key={v.id} action={demoSignInAction}>
          <input type="hidden" name="view" value={v.id} />
          <button type="submit" aria-pressed={current === v.id}
            className={current === v.id ? "min-h-9 rounded-xl bg-ink px-3 text-white" : "min-h-9 rounded-xl bg-white/70 px-3 hover:bg-white"}>
            {v.label}
          </button>
        </form>
      ))}
    </aside>
  );
}

export function DemoStrip({ current }: { current?: "site" | "manager" | "office" } = {}) {
  if (config.demoAccount) return <DemoAccountStrip current={current} />;
  if (!config.isDemo) return null;
  const line = LINES[Math.floor(requestNow() / 864e5) % LINES.length]; // a new one each day
  return (
    <aside aria-label="Credits" className="mx-auto mt-3 flex w-fit max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full bg-card px-1.5 py-1 pr-4 text-[12px] text-muted shadow-[var(--shadow-card)] ring-1 ring-line">
      <span className="shrink-0 rounded-full bg-[linear-gradient(180deg,#e11d1e,#b30e10)] px-2.5 py-0.5 text-[12px] font-semibold text-white">Made by {BUILT_BY}</span>
      <span className="line-clamp-2 font-semibold text-ink">{line}</span>
    </aside>
  );
}

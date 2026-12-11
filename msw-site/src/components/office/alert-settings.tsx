import { setAlertScopeAction } from "@/server/actions/notifications";
import { cn } from "@/lib/cn";

/** Office: which jobs you get alerts for, plus a plain count of what's switched on. */
export function AlertSettings({ allJobs, devices, lastWeek }: { allJobs: boolean; devices: number; lastWeek: number }) {
  return (
    <div className="grid gap-3">
      <div>
        <p className="mb-1.5 text-[13px] font-semibold">Send me alerts for</p>
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink/[0.06] p-1">
          {([["all", "Every job"], ["mine", "Only jobs I manage"]] as const).map(([value, label]) => {
            const on = (value === "all") === allJobs;
            return (
              <form key={value} action={setAlertScopeAction}>
                <input type="hidden" name="scope" value={value} />
                <button type="submit" aria-pressed={on}
                  className={cn("h-11 w-full rounded-xl text-[14px] font-semibold", on ? "bg-card text-ink shadow-[var(--shadow-card)]" : "text-muted hover:text-ink")}>
                  {label}
                </button>
              </form>
            );
          })}
        </div>
      </div>
      <p className={cn("rounded-xl px-3 py-2 text-[13px]", devices ? "bg-ok-soft text-[#0f5132]" : "bg-warn-soft text-[#6b3300]")}>
        {devices
          ? <>Alerts are switched on on <strong>{devices} {devices === 1 ? "device" : "devices"}</strong>. </>
          : <><strong>No phone or computer has alerts switched on.</strong> Press Turn on notifications on each one you want them on. </>}
        You&apos;ve had {lastWeek} {lastWeek === 1 ? "alert" : "alerts"} in the last 7 days.
      </p>
    </div>
  );
}

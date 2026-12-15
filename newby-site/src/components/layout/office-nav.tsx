"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SquaresFour, Buildings, WarningCircle, UsersThree, ClockCounterClockwise, Bell, Signature, ClockClockwise, Timer, Certificate, Binoculars, ChalkboardTeacher, Swap, HardHat, IdentificationCard, GridFour, Package } from "@phosphor-icons/react";
import { cn } from "@/lib/cn";

/** `vertical`: always a stacked list (the phone drop-down). Otherwise the desktop side rail. */
/** `yardOnly`: a lad with the Yard tick-box sees just nets, yard stock and PPE issue. */
export function OfficeNav({ openReports, urgent, unread, vertical = false, light = false, yardOnly = false }: { openReports: number; urgent: number; unread: number; vertical?: boolean; light?: boolean; yardOnly?: boolean }) {
  const path = usePathname();
  const yard: { title: string; items: { href: string; label: string; icon: typeof GridFour; exact?: boolean; count?: number; alert?: boolean }[] }[] = [
    { title: "Yard", items: [
      { href: "/office/nets", label: "Nets", icon: GridFour },
      { href: "/office/stock", label: "Yard stock", icon: Package },
      { href: "/office/ppe", label: "PPE issue", icon: HardHat },
    ] },
  ];
  const groups = yardOnly ? yard : [
    { title: "Overview", items: [
      { href: "/office", label: "Dashboard", icon: SquaresFour, exact: true },
      { href: "/office/jobs", label: "Jobs", icon: Buildings },
      { href: "/office/reports", label: "Site reports", icon: WarningCircle, count: openReports, alert: urgent > 0 },
      { href: "/office/site-visits", label: "Site visits", icon: Binoculars },
      { href: "/office/toolbox", label: "Toolbox talks", icon: ChalkboardTeacher },
      { href: "/office/notifications", label: "Notifications", icon: Bell, count: unread },
    ] },
    { title: "Sign-offs", items: [
      { href: "/office/handovers", label: "Handovers", icon: Signature },
      { href: "/office/daywork", label: "Daywork sheets", icon: Timer },
      { href: "/office/variations", label: "Variations", icon: Swap },
      { href: "/office/certificates", label: "Certificates", icon: Certificate },
    ] },
    { title: "Yard", items: [
      { href: "/office/nets", label: "Nets", icon: GridFour },
      { href: "/office/stock", label: "Yard stock", icon: Package },
    ] },
    { title: "Office", items: [
      { href: "/office/timesheets", label: "Timesheets", icon: ClockClockwise },
      { href: "/office/people", label: "People", icon: UsersThree },
      { href: "/office/ppe", label: "PPE issue", icon: HardHat },
      { href: "/office/training", label: "Training matrix", icon: IdentificationCard },
      { href: "/office/activity", label: "Activity", icon: ClockCounterClockwise },
    ] },
  ];
  return (
    <nav aria-label="Office" className={cn("block px-3", vertical ? "pb-1" : "pb-0")}>
      {groups.map((g) => (
        <div key={g.title} className="mb-4 block last:mb-0">
          <p className={cn("px-4 pb-1.5 text-[12px] font-bold uppercase tracking-[0.12em]", light ? "text-subtle" : "text-white/70")}>{g.title}</p>
          {g.items.map(({ href, label, icon: Icon, exact, count, alert }) => {
            const active = exact ? path === href : path === href || path.startsWith(`${href}/`);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={cn(
                  "relative my-0.5 flex min-h-11 items-center gap-3 rounded-lg px-3.5 py-2 text-[15px] font-medium transition-[background-color,color] duration-200",
                  light
                    ? active ? "bg-brand-soft font-semibold text-brand before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-accent" : "text-ink/80 hover:bg-paper hover:text-ink"
                    : active ? "bg-white/[0.12] text-white" : "text-white/75 hover:bg-white/[0.06] hover:text-white",
                )}>
                <Icon className={cn("size-5", light ? (active ? "text-brand" : "text-subtle") : active ? "text-white" : "text-white/60")} weight={active ? "fill" : "regular"} />
                <span className="whitespace-nowrap">{label}</span>
                                {count ? (
                  <span className={cn("tabular ml-auto rounded-full px-2 text-[12px] font-bold leading-5", alert ? "bg-accent text-white" : light ? "bg-brand text-white" : "bg-white/12 text-white/90")}>{count}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

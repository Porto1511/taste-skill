"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HardHat, ClockClockwise, Bell, UserCircle, Shield } from "@phosphor-icons/react";
import { cn } from "@/lib/cn";

export function BottomNav({ unread, timesheet }: { unread: number; timesheet: boolean }) {
  const path = usePathname();
  const items = [
    { href: "/jobs", label: "Jobs", icon: HardHat, active: path === "/jobs" || path.startsWith("/jobs/") },
    ...(timesheet ? [{ href: "/timesheet", label: "Timesheet", icon: ClockClockwise, active: path.startsWith("/timesheet") }] : []),
    { href: "/ppe", label: "PPE", icon: Shield, active: path.startsWith("/ppe") },
    { href: "/notifications", label: "Alerts", icon: Bell, active: path.startsWith("/notifications"), count: unread },
    { href: "/account", label: "Me", icon: UserCircle, active: path.startsWith("/account") },
  ];
  return (
    <nav aria-label="Main" className="glass-bar fixed inset-x-0 bottom-0 z-30 pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-2xl">
        {items.map(({ href, label, icon: Icon, active, count }) => (
          <li key={href} className="flex-1">
            <Link href={href} aria-current={active ? "page" : undefined}
              className={cn("relative flex h-16 flex-col items-center justify-center gap-0.5 text-[12px] font-semibold transition-colors", active ? "text-brand before:absolute before:inset-x-4 before:top-0 before:h-[3px] before:rounded-b-full before:bg-accent" : "text-muted hover:text-ink")}>
              <span className="relative grid place-items-center">
                <Icon className="size-[22px]" weight={active ? "fill" : "regular"} />
                {count ? (
                  <span className="tabular absolute -right-0.5 -top-1.5 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[12px] font-bold leading-[18px] text-white">
                    {count > 99 ? "99+" : count}
                  </span>
                ) : null}
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

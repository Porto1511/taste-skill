import Link from "next/link";
import { requireViewer } from "@/server/auth/viewer";
import { NewbyLogo } from "@/components/ui/logo";
import { DemoStrip } from "@/components/layout/demo-strip";
import { BottomNav } from "@/components/layout/bottom-nav";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  return (
    <div className="min-h-[100dvh] overflow-x-clip pb-[calc(5.5rem+env(safe-area-inset-bottom))]">
      <header className="glass-bar-dark sticky top-0 z-30 pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-3">
          <Link href="/jobs" className="flex min-h-11 items-center gap-2.5" aria-label="Your jobs">
            <NewbyLogo className="size-11" onDark />
            <span className="leading-none"><span className="block text-[16px] font-bold tracking-tight">Newby Site</span><span className="mt-0.5 block text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">{viewer.fullName.split(" ")[0]}</span></span>
          </Link>
          <Link href="/account" className="flex min-h-11 min-w-11 items-center justify-end gap-2 text-[14px] font-medium text-white/85" aria-label="Your account">
            <span className="grid size-10 place-items-center rounded-full bg-white text-[13px] font-bold text-navy">{viewer.fullName.split(" ").map((p) => p[0]).slice(0, 2).join("")}</span>
          </Link>
        </div>
      </header>
      <DemoStrip current={viewer.role === "manager" ? "manager" : viewer.role === "admin" || viewer.role === "office" ? "office" : "site"} />
      <main className="mx-auto max-w-2xl px-4 pt-5">{children}</main>
      <BottomNav unread={viewer.unreadNotifications} timesheet={viewer.keepsTimesheet} />
    </div>
  );
}

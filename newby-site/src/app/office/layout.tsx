import Link from "next/link";
import { requireYard } from "@/server/auth/viewer";
import { countActiveReports } from "@/server/queries/office";
import { NewbyLogo } from "@/components/ui/logo";
import { DemoStrip } from "@/components/layout/demo-strip";
import { UserMenu } from "@/components/layout/user-menu";
import { OfficeNav } from "@/components/layout/office-nav";
import { OfficeMobileMenu } from "@/components/layout/office-mobile-menu";
import { labels } from "@/lib/format";

export default async function OfficeLayout({ children }: { children: React.ReactNode }) {
  // Office staff, or a lad with the Yard tick-box (who only gets the yard pages; every
  // other office page checks for staff itself).
  const viewer = await requireYard();
  const yardOnly = !viewer.isStaff;
  const counts = yardOnly ? { n: 0, urgent: 0 } : await countActiveReports(viewer);
  return (
    <div className="min-h-[100dvh] print:block">
      <header className="glass-dark sticky top-0 z-30 text-white print:hidden">
        <div className="flex h-16 items-center justify-between gap-3 px-3 sm:px-5">
          <Link href={yardOnly ? "/office/stock" : "/office"} className="flex items-center gap-3">
            <NewbyLogo className="size-11" onDark />
            <span className="leading-none">
              <span className="block text-[17px] font-bold tracking-tight">Newby Site</span>
              <span className="mt-1 block text-[12px] font-semibold uppercase tracking-[0.14em] text-white/70">{yardOnly ? "Yard" : "Office"}</span>
            </span>
          </Link>
          <div className="hidden items-center gap-3 lg:flex">
            <div className="text-right leading-tight">
              <p className="text-sm font-semibold">{viewer.fullName}</p>
              <p className="text-[12px] text-white/70">{labels.role[viewer.role]}</p>
            </div>
            <UserMenu viewer={viewer} />
          </div>
          <div className="lg:hidden">
            <OfficeMobileMenu name={viewer.fullName} role={viewer.jobTitle ?? labels.role[viewer.role]} company={viewer.companyName}
              yardOnly={yardOnly} counts={{ openReports: counts.n, urgent: counts.urgent, unread: viewer.unreadNotifications }} />
          </div>
        </div>
      </header>
      <div className="lg:grid lg:grid-cols-[250px_1fr] print:block">
        <aside aria-label="Office menu" className="sticky top-[67px] hidden h-[calc(100dvh-67px)] overflow-y-auto border-r border-line bg-white py-4 lg:block print:hidden">
          <OfficeNav light yardOnly={yardOnly} openReports={counts.n} urgent={counts.urgent} unread={viewer.unreadNotifications} />
        </aside>
        <div className="min-w-0">
          <div className="print:hidden"><DemoStrip current="office" /></div>
          <main className="mx-auto max-w-[1320px] px-4 pb-20 pt-5 sm:px-6 lg:px-10 lg:pt-7 print:max-w-none print:p-0">{children}</main>
        </div>
      </div>
    </div>
  );
}

import { cn } from "@/lib/cn";
import { COMPANY } from "@/lib/company";

/* Newby Decking Services roundel logo (PNG from their website, in /public/brand). */
// eslint-disable-next-line @next/next/no-img-element
const Img = ({ className }: { className?: string }) => <img src="/brand/newby-logo.png" alt={COMPANY.name} width={480} height={448} className={cn("h-7 w-auto", className)} />;

/** The full logo. On dark backgrounds it sits on a white disc so it stays readable. */
export function NewbyLogo({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  if (!onDark) return <Img className={className} />;
  return (
    <span className={cn("inline-grid shrink-0 place-items-center rounded-full bg-white p-0.5", className)}>
      <Img className="size-full object-contain" />
    </span>
  );
}

/** Square app mark (used where a compact icon is needed). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-grid size-9 place-items-center rounded-lg bg-white p-0.5", className)} aria-hidden>
      <Img className="h-auto w-full" />
    </span>
  );
}

export function Logo({ className, tone = "light", sub }: { className?: string; tone?: "light" | "dark"; sub?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <NewbyLogo className={tone === "light" ? "size-11" : "h-11"} onDark={tone === "light"} />
      <span className={cn("h-7 w-px", tone === "light" ? "bg-white/15" : "bg-line-strong")} aria-hidden />
      <span className="leading-none">
        <span className={cn("block text-[17px] font-semibold tracking-tight", tone === "light" ? "text-white" : "text-ink")}>Site</span>
        {sub && <span className={cn("mt-1 block text-[12px] font-medium uppercase tracking-[0.12em]", tone === "light" ? "text-white/70" : "text-muted")}>{sub}</span>}
      </span>
    </span>
  );
}

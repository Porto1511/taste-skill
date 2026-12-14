import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "dark" | "secondary" | "ghost" | "danger" | "success";
type Size = "sm" | "md" | "lg" | "xl";

const base =
  "cursor-pointer inline-flex select-none items-center justify-center gap-2 rounded-lg font-semibold transition-[transform,background-color,border-color,color,box-shadow] duration-300 ease-[var(--ease-out-soft)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0";
const variants: Record<Variant, string> = {
  primary: "bg-brand text-white shadow-[0_1px_2px_rgb(20_26_51/0.2)] hover:bg-brand-2",
  dark: "bg-navy text-white hover:bg-ink-3",
  secondary: "bg-white text-ink ring-1 ring-line-strong hover:bg-brand-soft hover:ring-brand/40",
  ghost: "text-ink hover:bg-ink/5",
  danger: "border border-danger/30 bg-card text-danger hover:bg-danger-soft",
  success: "bg-ok text-white hover:bg-[#125f31]",
};
const sizes: Record<Size, string> = {
  sm: "h-9 px-4 text-sm",
  md: "h-11 px-5 text-[15px]",
  lg: "h-13 px-6 text-base",
  xl: "min-h-14 px-7 text-[17px]",
};

export function buttonClass(variant: Variant = "secondary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({
  variant = "secondary", size = "md", className, ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  variant = "secondary", size = "md", className, href, children, external, ...props
}: Omit<ComponentProps<typeof Link>, "href"> & { href: string; variant?: Variant; size?: Size; external?: boolean; children: ReactNode }) {
  if (external || href.startsWith("tel:") || href.startsWith("mailto:") || href.startsWith("http")) {
    return (
      <a
        href={href}
        className={buttonClass(variant, size, className)}
        {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        {...(props as ComponentProps<"a">)}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...props}>
      {children}
    </Link>
  );
}

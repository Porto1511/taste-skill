"use client";

import { Printer } from "@phosphor-icons/react";
import { buttonClass } from "@/components/ui/button";

export function PrintButton({ label = "Print / save as PDF" }: { label?: string }) {
  return <button type="button" onClick={() => window.print()} className={buttonClass("dark", "md")}><Printer className="size-5" /> {label}</button>;
}

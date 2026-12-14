"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MagnifyingGlass, QrCode } from "@phosphor-icons/react";
import { Scanner } from "./scanner";
import { cleanScanCode } from "@/lib/nets";

/** Scan a tag, or type its number, to open that net. */
export function NetFinder({ base }: { base: "/nets" | "/office/nets" }) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  return (
    <div className="grid gap-3">
      <button type="button" onClick={() => setScanning(true)}
        className="flex min-h-16 items-center justify-center gap-3 rounded-xl bg-brand px-4 text-[18px] font-bold text-white active:bg-brand-2">
        <QrCode className="size-8" weight="bold" /> Scan a net tag
      </button>
      <form action={`${base}/find`} className="flex gap-2">
        <label className="sr-only" htmlFor="net-code">Number on the tag</label>
        <input id="net-code" name="code" inputMode="numeric" autoComplete="off" placeholder="Or type the number on the tag"
          className="h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-card px-4 text-[16px] focus:border-brand focus:outline-none" />
        <button className="grid h-12 w-14 place-items-center rounded-xl bg-navy text-white" aria-label="Find the net"><MagnifyingGlass className="size-6" weight="bold" /></button>
      </form>
      {scanning && <Scanner onClose={() => setScanning(false)}
        onCode={(t) => { setScanning(false); router.push(`${base}/find?code=${encodeURIComponent(cleanScanCode(t))}`); }} />}
    </div>
  );
}

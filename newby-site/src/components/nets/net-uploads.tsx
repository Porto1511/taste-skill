"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePdf, Table } from "@phosphor-icons/react";
import { Alert } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";

/** Load the net list from the ON!Track export (or any sheet with a Scan Code column). */
export function NetImport() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const send = async (file: File) => {
    setBusy(true); setMsg(null);
    const fd = new FormData(); fd.set("file", file);
    const res = await fetch("/api/nets/import", { method: "POST", body: fd }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { setMsg({ tone: "danger", text: body?.error ?? "Couldn't load that file. Try again." }); return; }
    setMsg({ tone: "ok", text: `${body.total} nets read: ${body.added} new, ${body.updated} already on the register (details updated).` });
    router.refresh();
  };
  return (
    <div className="grid gap-2">
      <input ref={input} type="file" accept=".xlsx,.csv" className="sr-only" aria-label="Choose the net spreadsheet"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); e.target.value = ""; }} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()} className={buttonClass("secondary", "md", "w-full")}>
        <Table className="size-5" /> {busy ? "Loading…" : "Load nets from a spreadsheet"}
      </button>
      <p className="text-[12px] text-muted">The ON!Track export works as it is (.xlsx). Nets already on the register are updated, not doubled up.</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}

type Done = { file: string; matched: string[]; error?: string };

/** Drop in the test certificates. Each PDF is matched to its net by file name (the serial number). */
export function CertUpload({ netId }: { netId?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<Done[]>([]);
  const send = async (picked: File[]) => {
    // A zip (how the certs come by email) is opened here and its PDFs sent one by one.
    const files: File[] = [];
    for (const f of picked) {
      if (!/\.zip$/i.test(f.name)) { files.push(f); continue; }
      try {
        const { unzipSync } = await import("fflate");
        for (const [name, bytes] of Object.entries(unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => /\.pdf$/i.test(e.name) && !/(^|\/)__MACOSX\//.test(e.name) }))) {
          files.push(new File([bytes as BlobPart], name.split("/").pop()!, { type: "application/pdf" }));
        }
      } catch { setResults([{ file: f.name, matched: [], error: "Couldn't open that zip" }]); return; }
    }
    if (!files.length) { setResults([{ file: picked[0]?.name ?? "zip", matched: [], error: "No PDFs in it" }]); return; }
    setResults([]); setProgress({ done: 0, total: files.length });
    const out: Done[] = [];
    for (const [i, file] of files.entries()) {
      const fd = new FormData(); fd.set("file", file); if (netId) fd.set("netId", netId);
      const res = await fetch("/api/nets/certs", { method: "POST", body: fd }).catch(() => null);
      const body = await res?.json().catch(() => null);
      out.push(res?.ok ? { file: file.name, matched: body.matched } : { file: file.name, matched: [], error: body?.error ?? "Upload failed" });
      setProgress({ done: i + 1, total: files.length });
    }
    setResults(out); setProgress(null);
    router.refresh();
  };
  const ok = results.filter((r) => r.matched.length);
  const missed = results.filter((r) => !r.matched.length);
  return (
    <div className="grid gap-2">
      <input ref={input} type="file" accept={netId ? "application/pdf,.pdf" : "application/pdf,.pdf,.zip,application/zip"} multiple={!netId} className="sr-only" aria-label="Choose certificate PDFs"
        onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) send(f); e.target.value = ""; }} />
      <button type="button" disabled={!!progress} onClick={() => input.current?.click()} className={buttonClass(netId ? "secondary" : "primary", "md", "w-full")}>
        <FilePdf className="size-5" /> {progress ? `Uploading ${progress.done} of ${progress.total}…` : netId ? "Upload its certificate" : "Upload certificates (PDFs or zips)"}
      </button>
      {!netId && <p className="text-[12px] text-muted">Pick as many PDFs or zips as you like. Each PDF goes on the net whose serial number is the file name, e.g. 926519.pdf (A000241 can be 000241.pdf).</p>}
      {ok.length > 0 && <Alert tone="ok">{ok.length} certificate{ok.length === 1 ? "" : "s"} matched{netId ? "" : ` (${ok.reduce((n, r) => n + r.matched.length, 0)} nets)`}.</Alert>}
      {missed.length > 0 && (
        <Alert tone="warn" title={`${missed.length} not matched`}>
          <ul className="mt-1 list-disc pl-4">{missed.slice(0, 30).map((r) => <li key={r.file}>{r.file}{r.error ? `: ${r.error}` : ": no net with that serial number"}</li>)}</ul>
          {missed.length > 30 && <p>…and {missed.length - 30} more.</p>}
        </Alert>
      )}
    </div>
  );
}

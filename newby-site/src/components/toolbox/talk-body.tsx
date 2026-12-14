/** A toolbox talk's words: "## " headings, "- " bullets, everything else as paragraphs. */
export function TalkBody({ body }: { body: string }) {
  const blocks: { kind: "h" | "p" | "ul"; lines: string[] }[] = [];
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line) { blocks.push({ kind: "p", lines: [] }); continue; }
    if (line.startsWith("## ")) { blocks.push({ kind: "h", lines: [line.slice(3)] }); continue; }
    if (/^[-*•]\s+/.test(line)) {
      const last = blocks[blocks.length - 1];
      const item = line.replace(/^[-*•]\s+/, "");
      if (last?.kind === "ul") last.lines.push(item); else blocks.push({ kind: "ul", lines: [item] });
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (last?.kind === "p" && last.lines.length) last.lines.push(line); else blocks.push({ kind: "p", lines: [line] });
  }
  return (
    <div className="grid gap-2 text-[16px] leading-relaxed">
      {blocks.filter((b) => b.lines.length).map((b, i) =>
        b.kind === "h" ? <h3 key={i} className="mt-2 text-[13px] font-bold uppercase tracking-[0.08em] text-brand">{b.lines[0]}</h3>
        : b.kind === "ul" ? <ul key={i} className="grid list-disc gap-1.5 pl-5 marker:text-brand">{b.lines.map((l, j) => <li key={j}>{l}</li>)}</ul>
        : <p key={i}>{b.lines.join(" ")}</p>)}
    </div>
  );
}

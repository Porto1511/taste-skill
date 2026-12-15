"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireYard, requireViewer } from "../auth/viewer";
import { withUser } from "../db";
import { attempt, str } from "./helpers";
import { findNet } from "../queries/nets";
import { toUserMessage } from "../errors";
import { cleanScanCode } from "@/lib/nets";
import type { ActionState } from "@/lib/action-state";

const uuid = z.string().uuid();
const optUuid = z.string().uuid().or(z.literal("")).transform((v) => v || null);

/** Put a net on a job, or back in the yard. */
export async function moveNetAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const netId = uuid.safeParse(str(f, "netId"));
  const jobId = optUuid.safeParse(str(f, "jobId") ?? "");
  if (!netId.success || !jobId.success) return { error: "Pick a job.", nonce: Date.now() };
  const res = await attempt("nets.move", async () => {
    await withUser(viewer.id, (tx) => tx.query("select public.move_net($1, $2, $3)", [netId.data, jobId.data, str(f, "note") ?? null]));
    return { ok: true, message: jobId.data ? "Put on the job." : "Back in the yard." };
  });
  if (!res.error) refresh();
  return res;
}

export async function inspectNetAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const netId = uuid.safeParse(str(f, "netId"));
  const result = z.enum(["pass", "fail"]).safeParse(str(f, "result"));
  if (!netId.success || !result.success) return { error: "Pass or fail?", nonce: Date.now() };
  const res = await attempt("nets.inspect", async () => {
    await withUser(viewer.id, (tx) => tx.query("select public.inspect_net($1, $2, $3)", [netId.data, result.data, (str(f, "note") ?? "").slice(0, 1000)]));
    return { ok: true, message: result.data === "pass" ? "Inspection logged: pass." : "Logged as failed. It's out of use and the office has been told." };
  });
  if (!res.error) refresh();
  return res;
}

export type ScanResult = { code: string; ok: boolean; text: string; netId?: string; nonce: number };

/** One scan in "scan nets onto a job" mode: find the net and move it straight away. */
export async function scanMoveAction(code: string, jobId: string | null): Promise<ScanResult> {
  const viewer = await requireViewer();
  const clean = cleanScanCode(code).slice(0, 60);
  const nonce = Date.now();
  if (!clean) return { code, ok: false, text: "Nothing read.", nonce };
  if (jobId !== null && !uuid.safeParse(jobId).success) return { code: clean, ok: false, text: "Pick a job first.", nonce };
  const net = await findNet(viewer, clean);
  if (!net) return { code: clean, ok: false, text: "Not on the register.", nonce };
  try {
    const r = await withUser(viewer.id, async (tx) => (await tx.query<{ r: string }>("select public.move_net($1, $2) as r", [net.id, jobId])).rows[0].r);
    const label = `${net.scan_code}${net.size ? ` (${net.size})` : ""}`;
    return { code: clean, ok: true, netId: net.id, nonce, text: r === "already" ? `${label}: already there` : `${label}: ${jobId ? "on the job" : "back in the yard"}` };
  } catch (e) {
    return { code: clean, ok: false, netId: net.id, nonce, text: toUserMessage(e, "nets.scan") };
  }
}

/** Typed or scanned tag number: open that net. */
export async function findNetAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const code = cleanScanCode(str(f, "code") ?? "");
  if (!code) return { error: "Type the number on the tag.", nonce: Date.now() };
  const net = await findNet(viewer, code);
  if (!net) return { error: `No net with number ${code} on the register.`, nonce: Date.now() };
  redirect(`${str(f, "base") === "office" ? "/office/nets" : "/nets"}/${net.id}`);
}

/** Office: take a net out of use, retire it, or put it back in use (in the yard). */
export async function setNetStatusAction(f: FormData) {
  const viewer = await requireYard();
  const id = uuid.parse(str(f, "id"));
  const status = z.enum(["yard", "quarantine", "retired"]).parse(str(f, "status"));
  const note = (str(f, "note") ?? "").slice(0, 1000) || null;
  await withUser(viewer.id, async (tx) => {
    await tx.query("update nets set status = $2, job_id = null, moved_at = now() where id = $1", [id, status]);
    await tx.query("select app.net_event($1, $2, null, null, $3)", [id, status === "yard" ? "to_yard" : status, note ?? (status === "yard" ? "Back in use" : null)]);
  });
  refresh();
}

const addNet = z.object({
  tag: z.string().trim().max(60),
  serial: z.string().trim().max(60),
  size: z.string().trim().max(30),
  make: z.string().trim().max(80),
});

/**
 * Add one net by hand (a new net, or one that isn't on ON!Track).  The tag
 * number is what gets scanned; with no tag yet, the serial number is used.
 */
export async function addNetAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireYard();
  const p = addNet.safeParse({ tag: str(f, "tag") ?? "", serial: str(f, "serial") ?? "", size: str(f, "size") ?? "", make: str(f, "make") ?? "" });
  if (!p.success) return { error: "Check the boxes: something's too long.", nonce: Date.now() };
  const tag = cleanScanCode(p.data.tag) || p.data.serial;
  if (!tag) return { error: "Put the tag number or the serial number.", fieldErrors: { tag: "Tag or serial needed" }, nonce: Date.now() };
  let id = "";
  const res = await attempt("nets.add", async () => {
    if (await findNet(viewer, tag)) return { error: `Net ${tag} is already on the register.`, nonce: Date.now() };
    id = await withUser(viewer.id, async (tx) => {
      const row = (await tx.query<{ id: string }>(
        "insert into nets (scan_code, serial, size, manufacturer) values ($1, $2, $3, $4) returning id",
        [tag, p.data.serial || null, p.data.size.replace(/\s*[xX×]\s*/, "x") || null, p.data.make || null])).rows[0];
      await tx.query("select app.net_event($1, 'added', null, null, null)", [row.id]);
      return row.id;
    });
    return { ok: true };
  });
  if (res.error) return res;
  redirect(`/office/nets/${id}?added=1`);
}

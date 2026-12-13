"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff, requireViewer } from "../auth/viewer";
import { withUser } from "../db";
import { attempt, str } from "./helpers";
import { fieldErrors } from "../validation";
import type { ActionState } from "@/lib/action-state";
import { UserError } from "../errors";

const uuid = z.string().uuid();
const start = z.object({
  jobId: uuid,
  mode: z.enum(["in_person", "sent"]),
  talkId: z.string().optional().transform((v) => v || null),
  title: z.string().trim().max(150).optional().transform((v) => v || null),
  body: z.string().trim().max(20000).optional().transform((v) => v || null),
  siteNote: z.string().trim().max(2000).optional().transform((v) => v || null),
  companyId: z.string().optional().transform((v) => v || null),
  back: z.enum(["site", "office"]).default("site"),
});

/**
 * Start a toolbox talk on a job: from the library (talkId) or written on site
 * (title + body).  In person, it opens for signing on this phone; sent, the
 * people it's for get an alert.  The words are copied, so the record never changes.
 */
export async function startToolboxTalkAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const parsed = start.safeParse({
    jobId: str(f, "jobId"), mode: str(f, "mode"), talkId: str(f, "talkId"), title: str(f, "title"), body: str(f, "body"),
    siteNote: str(f, "siteNote"), companyId: str(f, "companyId"), back: str(f, "back") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fieldErrors: fieldErrors(parsed.error), nonce: Date.now() };
  const d = parsed.data;
  if (!d.talkId && (!d.title || d.title.length < 3)) return { error: "Give your talk a title", fieldErrors: { title: "Give your talk a title" }, nonce: Date.now() };
  if (!d.talkId && (!d.body || d.body.length < 10)) return { error: "Write the points of your talk", fieldErrors: { body: "Write the points of your talk" }, nonce: Date.now() };
  if (d.talkId && !uuid.safeParse(d.talkId).success) return { error: "Pick a talk from the list", nonce: Date.now() };
  if (d.mode === "sent" && !viewer.isStaff && !viewer.isBoss) return { error: "Only the office or your company's manager can send a talk out.", nonce: Date.now() };
  let id = "";
  const res = await attempt("toolbox.start", async () => {
    id = await withUser(viewer.id, async (tx) => {
      let title = d.title, body = d.body;
      if (d.talkId) {
        const talk = (await tx.query<{ title: string; body: string }>("select title, body from toolbox_talks where id = $1 and active", [d.talkId])).rows[0];
        if (!talk) throw new UserError("That talk isn't in the list any more.");
        ({ title, body } = talk);
      }
      const company = viewer.isStaff ? (d.companyId && uuid.safeParse(d.companyId).success ? d.companyId : null) : viewer.companyId;
      const newId = crypto.randomUUID();
      await tx.query(
        "insert into toolbox_sessions (id, talk_id, job_id, company_id, mode, title, body, site_note, custom) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [newId, d.talkId, d.jobId, company, d.mode, title, body, d.siteNote, !d.talkId]);
      return newId;
    });
    return { ok: true };
  });
  if (res.error) return res;
  redirect(d.back === "office" ? `/office/toolbox/${id}` : `/jobs/${d.jobId}/toolbox/${id}`);
}

const talkInput = z.object({
  id: z.string().optional().transform((v) => v || null),
  title: z.string().trim().min(3, "Give it a title").max(150),
  category: z.string().trim().min(2, "Pick a category").max(60),
  body: z.string().trim().min(20, "Write the talk").max(20000),
});

/** Add or change a talk in the library (office). */
export async function saveToolboxTalkAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireStaff();
  const parsed = talkInput.safeParse({ id: str(f, "id"), title: str(f, "title"), category: str(f, "category"), body: str(f, "body") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fieldErrors: fieldErrors(parsed.error), nonce: Date.now() };
  const d = parsed.data;
  return attempt("toolbox.talk.save", async () => {
    await withUser(viewer.id, async (tx) => {
      if (d.id) await tx.query("update toolbox_talks set title = $1, category = $2, body = $3 where id = $4", [d.title, d.category, d.body, d.id]);
      else await tx.query("insert into toolbox_talks (title, category, body) values ($1, $2, $3)", [d.title, d.category, d.body]);
    });
    refresh();
    return { ok: true, message: d.id ? "Talk saved. Talks already given keep the words that were signed." : "Talk added to the list.", nonce: Date.now() };
  });
}

/** Hide a talk from the list, or show it again (office). */
export async function setToolboxTalkActiveAction(f: FormData) {
  const viewer = await requireStaff();
  const id = uuid.parse(str(f, "id"));
  await withUser(viewer.id, (tx) => tx.query("update toolbox_talks set active = $1 where id = $2", [str(f, "active") === "1", id]));
  refresh();
}

"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireViewer } from "../auth/viewer";
import { withUser } from "../db";
import { attempt, str } from "./helpers";
import { fieldErrors } from "../validation";
import type { ActionState } from "@/lib/action-state";

const input = z.object({
  jobId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the day"),
  workDone: z.string().trim().min(2, "Write what was done").max(6000),
  onSite: z.string().trim().max(1000).optional().transform((v) => v || null),
  heldUp: z.string().trim().max(3000).optional().transform((v) => v || null),
});

/** Write or update the gang's diary for one day on one job. */
export async function saveDiaryAction(_p: ActionState, f: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const parsed = input.safeParse({ jobId: str(f, "jobId"), date: str(f, "date"), workDone: str(f, "workDone"), onSite: str(f, "onSite"), heldUp: str(f, "heldUp") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, fieldErrors: fieldErrors(parsed.error), nonce: Date.now() };
  const d = parsed.data;
  return attempt("diary.save", async () => {
    const updated = await withUser(viewer.id, async (tx) => {
      const existing = (await tx.query<{ id: string }>(
        "select id from site_diaries where job_id = $1 and diary_date = $2 and company_id = $3", [d.jobId, d.date, viewer.companyId])).rows[0];
      if (existing) {
        await tx.query("update site_diaries set work_done = $1, on_site = $2, held_up = $3 where id = $4", [d.workDone, d.onSite, d.heldUp, existing.id]);
        return true;
      }
      await tx.query(
        "insert into site_diaries (job_id, company_id, diary_date, work_done, on_site, held_up) values ($1, $2, $3, $4, $5, $6)",
        [d.jobId, viewer.companyId, d.date, d.workDone, d.onSite, d.heldUp]);
      return false;
    });
    refresh();
    return { ok: true, message: updated ? "Diary updated." : "Diary saved — the office can see it.", nonce: Date.now() };
  });
}

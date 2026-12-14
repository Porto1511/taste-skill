import "server-only";
import { randomUUID } from "node:crypto";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";
import { getFileStore } from "../storage";
import { storagePaths } from "../storage/types";
import { UserError } from "../errors";
import { log } from "../log";
import { processSignature } from "./handovers";

/** The person signs for PPE issued to them. The database checks it's theirs and not already signed. */
export async function signPpe(viewer: Viewer, issueId: string, signature: Buffer) {
  const png = await processSignature(signature, "PPE");
  const store = getFileStore();
  const path = storagePaths.ppeSignature(issueId, randomUUID());
  await store.put(path, png, "image/png");
  try {
    await withUser(viewer.id, (tx) => tx.query("select public.sign_ppe_issue($1, $2)", [issueId, path]));
  } catch (err) {
    await store.remove([path]).catch(() => {});
    const e = err as { code?: string; message?: string };
    if (e.code === "42501" || e.code === "22023") throw new UserError(e.message ?? "Couldn't sign.", 403);
    throw err;
  }
  log.info("ppe.signed", { issueId, userId: viewer.id });
}

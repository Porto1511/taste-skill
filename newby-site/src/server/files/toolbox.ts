import "server-only";
import { randomUUID } from "node:crypto";
import type { Viewer } from "../auth/viewer";
import { withUser } from "../db";
import { getFileStore } from "../storage";
import { storagePaths } from "../storage/types";
import { UserError } from "../errors";
import { log } from "../log";
import { processSignature } from "./handovers";

/**
 * Sign a toolbox talk: for yourself (no userId/name), for someone on the job
 * picked on the giver's phone (userId), or a typed name with no login (name).
 * The database decides who may do which.
 */
export async function signToolboxTalk(viewer: Viewer, input: {
  sessionId: string; userId: string | null; name: string | null; companyName: string | null; signature: Buffer;
}) {
  const png = await processSignature(input.signature, "toolbox talk");
  const store = getFileStore();
  const id = randomUUID();
  const path = storagePaths.toolboxSignature(input.sessionId, id);
  const forUser = input.userId ?? (input.name ? null : viewer.id);
  if (!forUser && (!input.name || input.name.trim().length < 2)) throw new UserError("Type their name.");
  await store.put(path, png, "image/png");
  try {
    await withUser(viewer.id, async (tx) => {
      if (forUser) {
        const done = (await tx.query("select 1 from toolbox_signatures where session_id = $1 and user_id = $2", [input.sessionId, forUser])).rows.length;
        if (done) throw new UserError("Already signed.");
      }
      await tx.query(
        "insert into toolbox_signatures (id, session_id, user_id, name, company_name, signature_path) values ($1, $2, $3, $4, $5, $6)",
        [id, input.sessionId, forUser, forUser ? "-" : input.name!.trim().slice(0, 120), forUser ? null : input.companyName?.trim().slice(0, 120) || null, path]);
    });
  } catch (err) {
    await store.remove([path]).catch(() => {});
    if ((err as { code?: string }).code === "42501") throw new UserError("You can't sign for that person on this talk.", 403);
    throw err;
  }
  log.info("toolbox.signed", { sessionId: input.sessionId, userId: viewer.id, forUser: forUser ?? "typed" });
  return { id };
}

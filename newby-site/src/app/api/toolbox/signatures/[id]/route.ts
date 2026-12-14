import { getViewer } from "@/server/auth/viewer";
import { withUser } from "@/server/db";
import { getFileStore } from "@/server/storage";
import { notFound } from "@/server/files/serve";

/** A toolbox talk signature image; RLS decides who may see it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const { id } = await params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const path = await withUser(viewer.id, async (tx) => (await tx.query<{ p: string }>("select signature_path as p from toolbox_signatures where id = $1", [id])).rows[0]?.p);
  if (!path) return notFound();
  const data = await getFileStore().get(path);
  if (!data) return notFound();
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/png", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}

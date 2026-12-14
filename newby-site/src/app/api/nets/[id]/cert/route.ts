import { getViewer } from "@/server/auth/viewer";
import { notFound } from "@/server/files/serve";
import { netCertFile } from "@/server/files/nets";

/** A net's test certificate. Anyone at Newby can open it (RLS checks). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const viewer = await getViewer();
  const { id } = await params;
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const file = await netCertFile(viewer, id);
  if (!file) return notFound();
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${file.name.replace(/[^\w.() -]/g, "_")}"`,
      "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff",
    },
  });
}

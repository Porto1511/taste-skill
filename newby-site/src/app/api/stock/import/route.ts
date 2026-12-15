import { getViewer } from "@/server/auth/viewer";
import { importStockTake } from "@/server/files/stock";
import { fileFrom, jsonError, sameOrigin } from "@/server/http";

/** Office uploads a stock-take spreadsheet (.xlsx or .csv). */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const viewer = await getViewer();
  if (!viewer) return Response.json({ error: "Your session has expired. Sign in again." }, { status: 401 });
  if (!viewer.runsYard) return Response.json({ error: "Office or yard only." }, { status: 403 });
  const file = await fileFrom((await request.formData()).get("file"));
  if (!file) return Response.json({ error: "Choose the spreadsheet." }, { status: 422 });
  try {
    return Response.json(await importStockTake(viewer, file), { status: 201 });
  } catch (err) {
    return jsonError(err, "api.stock.import");
  }
}

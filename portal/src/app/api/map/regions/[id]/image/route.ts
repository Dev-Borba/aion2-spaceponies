import { errorResponse, HttpError } from "@/lib/auth/guard";
import { lerId, mapRepo } from "@/lib/data/map";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/**
 * Mapa da região (WEBP). ?t=leve devolve a versão leve (abre primeiro).
 * O endereço leva ?v=<versão>, então o navegador pode guardar por muito tempo.
 */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const id = lerId((await ctx.params).id);
    const img = await mapRepo().regionImage(id, new URL(req.url).searchParams.get("t") === "leve");
    if (!img) throw new HttpError(404, "Região não encontrada.");
    const etag = `"${img.version}-${new URL(req.url).searchParams.get("t") === "leve" ? "l" : "h"}"`;
    const headers = {
      "Content-Type": "image/webp",
      "Cache-Control": new URL(req.url).searchParams.get("v") === img.version ? "public, max-age=31536000, immutable" : "public, max-age=300",
      ETag: etag,
      "X-Content-Type-Options": "nosniff",
    };
    if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return new Response(new Uint8Array(img.image), { headers });
  } catch (e) {
    return errorResponse(e);
  }
}

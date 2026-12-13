import { NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/auth/guard";
import { itemNoEncantamento } from "@/lib/aion2/itens";
import { buscaLigada, limitarPorIp } from "@/lib/aion2/official";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Atributos de um item do catálogo no encantamento ?enc= (sem pedras mágicas). */
export async function GET(req: Request, ctx: Ctx) {
  try {
    if (!buscaLigada()) throw new HttpError(503, "O catálogo de itens está desligado.");
    const { id } = await ctx.params;
    if (!/^\d{1,12}$/.test(id)) throw new HttpError(404, "Item não encontrado no catálogo.");
    const enc = Number(new URL(req.url).searchParams.get("enc") ?? 0);
    if (!Number.isInteger(enc) || enc < 0 || enc > 50) throw new HttpError(422, "Encantamento inválido.");
    limitarPorIp(req, "item", 80);
    const item = await itemNoEncantamento(Number(id), enc);
    return NextResponse.json(item, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    return errorResponse(e);
  }
}

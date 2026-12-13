import { NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/auth/guard";
import { listarItens } from "@/lib/aion2/itens";
import { buscaLigada } from "@/lib/aion2/official";

export const dynamic = "force-dynamic";

/** Itens do catálogo para um slot, que servem para a classe pedida (?slot=MainHand&classe=Mago&q=). */
export async function GET(req: Request) {
  try {
    if (!buscaLigada()) throw new HttpError(503, "O catálogo de itens está desligado.");
    const u = new URL(req.url);
    const slot = u.searchParams.get("slot") ?? "";
    if (!/^[A-Za-z]{2,20}\d{0,2}$/.test(slot)) throw new HttpError(422, "Slot inválido.");
    const classe = (u.searchParams.get("classe") ?? "").trim().slice(0, 40);
    const busca = (u.searchParams.get("q") ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim();
    const itens = await listarItens(slot, classe, busca);
    return NextResponse.json({ itens }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (e) {
    return errorResponse(e);
  }
}

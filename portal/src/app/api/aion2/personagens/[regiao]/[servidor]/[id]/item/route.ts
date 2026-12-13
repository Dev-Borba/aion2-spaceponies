import { NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/auth/guard";
import { itemDoPersonagem, lerPersonagemId, lerRegiao, lerServidor, limitarPorIp } from "@/lib/aion2/official";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ regiao: string; servidor: string; id: string }> };

/** Atributos do item que o personagem usa no slot ?slot= (usado pelo comparador de equipamentos). */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const p = await ctx.params;
    const regiao = lerRegiao(p.regiao);
    const serverId = lerServidor(p.servidor);
    const id = lerPersonagemId(p.id);
    const slot = Number(new URL(req.url).searchParams.get("slot"));
    if (!Number.isInteger(slot) || slot < 1 || slot > 60) throw new HttpError(422, "Slot inválido.");
    limitarPorIp(req, "item", 80);
    const item = await itemDoPersonagem(regiao, serverId, id, slot);
    return NextResponse.json(item, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    return errorResponse(e);
  }
}

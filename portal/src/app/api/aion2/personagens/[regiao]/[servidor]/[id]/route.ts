import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth/guard";
import { fichaDoPersonagem, lerPersonagemId, lerRegiao, lerServidor, limitarPorIp } from "@/lib/aion2/official";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ regiao: string; servidor: string; id: string }> };

/** Ficha de um personagem em JSON (o /personagem do bot usa para o cartão no Discord). */
export async function GET(req: Request, ctx: Ctx) {
  try {
    const p = await ctx.params;
    const regiao = lerRegiao(p.regiao);
    const serverId = lerServidor(p.servidor);
    const id = lerPersonagemId(p.id);
    limitarPorIp(req);
    const ficha = await fichaDoPersonagem(regiao, serverId, id);
    const caminho = `/aion2/personagens/${regiao}/${serverId}/${encodeURIComponent(id)}`;
    return NextResponse.json({ ...ficha, caminho }, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (e) {
    return errorResponse(e);
  }
}

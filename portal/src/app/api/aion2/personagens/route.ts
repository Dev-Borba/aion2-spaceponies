import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth/guard";
import { buscarPersonagens, lerFiltro, lerNome, lerRegiao, limitarPorIp } from "@/lib/aion2/official";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const nome = lerNome(u.searchParams.get("nome"));
    limitarPorIp(req);
    const filtro = lerFiltro(u.searchParams.get("raca"), u.searchParams.get("servidor"));
    const busca = await buscarPersonagens(nome, lerRegiao(u.searchParams.get("regiao")), Number(u.searchParams.get("pagina") ?? 1), filtro);
    return NextResponse.json(busca, { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (e) {
    return errorResponse(e);
  }
}

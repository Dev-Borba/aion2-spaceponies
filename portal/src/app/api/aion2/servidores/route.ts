import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/auth/guard";
import { lerRegiao, servidoresDaRegiao } from "@/lib/aion2/official";

export const dynamic = "force-dynamic";

/** Servidores da região, Elyos e Asmodianos, para o filtro da busca de personagens. */
export async function GET(req: Request) {
  try {
    const servidores = await servidoresDaRegiao(lerRegiao(new URL(req.url).searchParams.get("regiao")));
    return NextResponse.json({ servidores }, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (e) {
    return errorResponse(e);
  }
}

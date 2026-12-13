import { NextResponse } from "next/server";
import { errorResponse, HttpError } from "@/lib/auth/guard";
import { classesComDados, estatisticasDaClasse } from "@/lib/aion2/habilidades";

export const dynamic = "force-dynamic";

/** Habilidades dos jogadores de uma classe (?classe=Mago&nivel=40). Sem classe: as classes que já têm dados. */
export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const classe = (u.searchParams.get("classe") ?? "").trim().slice(0, 40);
    const nivel = Number(u.searchParams.get("nivel") ?? 40);
    if (!Number.isInteger(nivel) || nivel < 1 || nivel > 100) throw new HttpError(422, "Nível inválido.");
    const classes = await classesComDados();
    if (!classe) return NextResponse.json({ classes }, { headers: { "Cache-Control": "public, max-age=300" } });
    if (!classes.some((c) => c.classe === classe)) throw new HttpError(404, "Ainda não temos dados dessa classe.");
    return NextResponse.json(await estatisticasDaClasse(classe, nivel), { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (e) {
    return errorResponse(e);
  }
}

import { NextResponse } from "next/server";
import { assertSameOrigin, errorResponse, HttpError } from "@/lib/auth/guard";
import { chave, LOTE_MAX } from "@/lib/aion2/fabricacao";
import { receitaSchema, receitasRepo, requireReceitasStaff } from "@/lib/data/receitas";

export const dynamic = "force-dynamic";

/**
 * Staff: várias receitas de uma vez (o texto colado já vem lido pelo navegador).
 * Cada uma é validada como no cadastro normal. Se o item já tiver receita: pula ou substitui.
 */
export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const staff = await requireReceitasStaff();
    const body = (await req.json().catch(() => null)) as { receitas?: unknown; substituir?: unknown } | null;
    if (!body || !Array.isArray(body.receitas) || !body.receitas.length) throw new HttpError(400, "Nenhuma receita enviada.");
    if (body.receitas.length > LOTE_MAX) throw new HttpError(400, `No máximo ${LOTE_MAX} receitas por vez.`);
    const substituir = body.substituir === true;

    const repo = receitasRepo();
    const existentes = new Map((await repo.listar()).map((r) => [chave(r.produto), r.id]));
    const vistas = new Set<string>();
    const res = { criadas: 0, substituidas: 0, puladas: [] as string[], erros: [] as { produto: string; erro: string }[] };

    for (const bruta of body.receitas) {
      const p = receitaSchema.safeParse(bruta);
      const nome = typeof (bruta as { produto?: unknown })?.produto === "string" ? String((bruta as { produto: string }).produto).slice(0, 80) : "?";
      if (!p.success) {
        res.erros.push({ produto: nome, erro: p.error.issues[0]?.message ?? "Receita inválida." });
        continue;
      }
      const k = chave(p.data.produto);
      if (vistas.has(k)) {
        res.erros.push({ produto: p.data.produto, erro: "Item repetido no texto." });
        continue;
      }
      vistas.add(k);
      try {
        const id = existentes.get(k);
        if (id && !substituir) res.puladas.push(p.data.produto);
        else if (id) {
          await repo.atualizar(staff.userId, id, p.data);
          res.substituidas++;
        } else {
          const n = await repo.criar(staff.userId, p.data);
          existentes.set(k, n.id);
          res.criadas++;
        }
      } catch (e) {
        res.erros.push({ produto: p.data.produto, erro: e instanceof HttpError ? e.message : "Não consegui salvar." });
      }
    }
    return NextResponse.json(res);
  } catch (e) {
    return errorResponse(e);
  }
}

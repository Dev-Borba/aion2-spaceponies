import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { mapViewer } from "@/lib/data/map";
import { chave, RECEITA_LIMITES as L, type Receita } from "@/lib/aion2/fabricacao";

/**
 * Receitas de fabricação de AION 2, cadastradas pela staff do site (o jogo não publica receitas).
 * Todo mundo lê; só a staff (quem tem acesso ao painel do servidor da SpacePonies) cria, edita e apaga.
 */

const limpo = (max: number, campo: string, min = 0) =>
  z
    .string()
    .trim()
    .max(max, `${campo} muito longo`)
    .transform((v) => v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " "))
    .refine((v) => v.length >= min, `${campo} muito curto`);

export const receitaSchema = z
  .object({
    produto: limpo(L.nome, "Nome do item", 2),
    rende: z.coerce.number().int("Use um número inteiro").min(1, "Rende pelo menos 1").max(L.quantidade, "Quantidade alta demais"),
    taxa: z.coerce.number().int("Use um número inteiro").min(0, "A taxa não pode ser negativa").max(L.taxa, "Taxa alta demais"),
    categoria: limpo(L.categoria, "Categoria").default(""),
    nota: z
      .string()
      .trim()
      .max(L.nota, "Observação muito longa")
      .transform((v) => v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " "))
      .default(""),
    ingredientes: z
      .array(z.object({ nome: limpo(L.nome, "Nome do material", 2), quantidade: z.coerce.number().int("Use um número inteiro").min(1, "Quantidade mínima é 1").max(L.quantidade, "Quantidade alta demais") }))
      .min(1, "Coloque pelo menos um material")
      .max(L.ingredientes, `No máximo ${L.ingredientes} materiais`),
  })
  .superRefine((r, ctx) => {
    const vistos = new Set<string>();
    for (const i of r.ingredientes) {
      const k = chave(i.nome);
      if (k === chave(r.produto)) ctx.addIssue({ code: "custom", message: "O item não pode ser material dele mesmo" });
      if (vistos.has(k)) ctx.addIssue({ code: "custom", message: `“${i.nome}” aparece duas vezes nos materiais` });
      vistos.add(k);
    }
  });
export type ReceitaEntrada = z.infer<typeof receitaSchema>;

export async function receitasViewer() {
  const v = await mapViewer();
  return { loggedIn: v.loggedIn, staff: v.staff, userId: v.userId };
}
export async function requireReceitasStaff() {
  const v = await receitasViewer();
  if (!v.userId) throw new HttpError(401, "Entre com o Discord para continuar.");
  if (!v.staff) throw new HttpError(403, "Só a staff do site pode mexer nas receitas.");
  return v as typeof v & { userId: string };
}

/* ───────── Repositório ───────── */

interface Repo {
  listar(): Promise<Receita[]>;
  criar(por: string, r: ReceitaEntrada): Promise<Receita>;
  atualizar(por: string, id: string, r: ReceitaEntrada): Promise<Receita>;
  apagar(id: string): Promise<void>;
}

const duplicada = () => new HttpError(409, "Já existe uma receita para esse item. Edite a que existe.");
const memoria = ((globalThis as unknown as { __receitas?: Map<string, Receita> }).__receitas ??= new Map());

const memoryRepo: Repo = {
  async listar() {
    return [...memoria.values()];
  },
  async criar(_por, r) {
    if ([...memoria.values()].some((x) => chave(x.produto) === chave(r.produto))) throw duplicada();
    const n: Receita = { id: randomUUID(), ...r, atualizadoEm: new Date().toISOString() };
    memoria.set(n.id, n);
    return n;
  },
  async atualizar(_por, id, r) {
    if (!memoria.has(id)) throw new HttpError(404, "Receita não encontrada.");
    if ([...memoria.values()].some((x) => x.id !== id && chave(x.produto) === chave(r.produto))) throw duplicada();
    const n: Receita = { id, ...r, atualizadoEm: new Date().toISOString() };
    memoria.set(id, n);
    return n;
  },
  async apagar(id) {
    if (!memoria.delete(id)) throw new HttpError(404, "Receita não encontrada.");
  },
};

type Row = { id: string; product: string; yield: number; fee: string; category: string; note: string; ingredients: { nome: string; quantidade: number }[]; updated_at: Date };
const daLinha = (r: Row): Receita => ({
  id: r.id, produto: r.product, rende: r.yield, taxa: Number(r.fee), categoria: r.category, nota: r.note,
  ingredientes: Array.isArray(r.ingredients) ? r.ingredients : [], atualizadoEm: r.updated_at.toISOString(),
});
const unico = (e: unknown) => {
  if ((e as { code?: string }).code === "23505") throw duplicada();
  throw e;
};

const postgresRepo: Repo = {
  async listar() {
    await ensurePortalSchema();
    const { rows } = await db().query<Row>("select id, product, yield, fee, category, note, ingredients, updated_at from portal.aion2_recipes order by product");
    return rows.map(daLinha);
  },
  async criar(por, r) {
    await ensurePortalSchema();
    const { rows } = await db()
      .query<Row>(
        `insert into portal.aion2_recipes (id, product, yield, fee, category, note, ingredients, created_by, updated_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $8) returning id, product, yield, fee, category, note, ingredients, updated_at`,
        [randomUUID(), r.produto, r.rende, r.taxa, r.categoria, r.nota, JSON.stringify(r.ingredientes), por],
      )
      .catch(unico);
    return daLinha(rows[0]);
  },
  async atualizar(por, id, r) {
    await ensurePortalSchema();
    const { rows } = await db()
      .query<Row>(
        `update portal.aion2_recipes set product = $2, yield = $3, fee = $4, category = $5, note = $6, ingredients = $7, updated_by = $8, updated_at = now()
          where id = $1 returning id, product, yield, fee, category, note, ingredients, updated_at`,
        [id, r.produto, r.rende, r.taxa, r.categoria, r.nota, JSON.stringify(r.ingredientes), por],
      )
      .catch(unico);
    if (!rows[0]) throw new HttpError(404, "Receita não encontrada.");
    return daLinha(rows[0]);
  },
  async apagar(id) {
    await ensurePortalSchema();
    const r = await db().query("delete from portal.aion2_recipes where id = $1", [id]);
    if (!r.rowCount) throw new HttpError(404, "Receita não encontrada.");
  },
};

export const receitasRepo = (): Repo => (dbConfigured() ? postgresRepo : memoryRepo);

export function lerReceita(body: unknown): ReceitaEntrada {
  const r = receitaSchema.safeParse(body);
  if (!r.success) throw new HttpError(400, r.error.issues[0]?.message ?? "Receita inválida.");
  return r.data;
}

import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { chave, RECEITA_LIMITES } from "@/lib/aion2/fabricacao";

/**
 * Ícones dos itens que aparecem nas receitas.
 * 1º o que a staff enviou (guardado aqui, 64×64 webp); 2º o ícone oficial do catálogo de equipamentos, se o nome bater.
 */

export const ICONE_MAX_BYTES = 2 * 1024 * 1024;
const LADO = 64;

type Guardado = { nome: string; imagem: Buffer; em: Date };
const memoria = ((globalThis as unknown as { __icones?: Map<string, Guardado> }).__icones ??= new Map());

export const urlDoIcone = (k: string, em: Date) => `/api/aion2/icones/${encodeURIComponent(k)}?v=${Math.floor(em.getTime() / 1000)}`;

/** chave do nome → URL do ícone, para os nomes pedidos. */
export async function iconesDosItens(nomes: string[]): Promise<Record<string, string>> {
  const chaves = [...new Set(nomes.map(chave).filter(Boolean))];
  const out: Record<string, string> = {};
  if (!chaves.length) return out;
  if (!dbConfigured()) {
    for (const k of chaves) {
      const g = memoria.get(k);
      if (g) out[k] = urlDoIcone(k, g.em);
    }
    return out;
  }
  await ensurePortalSchema();
  const [oficiais, enviados] = await Promise.all([
    db().query<{ k: string; icon: string }>(
      `select distinct on (k) lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) as k, icon from portal.aion2_items
        where icon is not null and lower(regexp_replace(btrim(name), '\\s+', ' ', 'g')) = any($1) order by k, item_id`,
      [chaves],
    ),
    db().query<{ name_key: string; updated_at: Date }>("select name_key, updated_at from portal.aion2_item_icons where name_key = any($1)", [chaves]),
  ]);
  for (const r of oficiais.rows) out[r.k] = r.icon;
  for (const r of enviados.rows) out[r.name_key] = urlDoIcone(r.name_key, r.updated_at);
  return out;
}

export async function lerIcone(k: string): Promise<{ imagem: Buffer; em: Date } | null> {
  if (!dbConfigured()) {
    const g = memoria.get(k);
    return g ? { imagem: g.imagem, em: g.em } : null;
  }
  await ensurePortalSchema();
  const { rows } = await db().query<{ image: Buffer; updated_at: Date }>("select image, updated_at from portal.aion2_item_icons where name_key = $1", [k]);
  return rows[0] ? { imagem: rows[0].image, em: rows[0].updated_at } : null;
}

/** Decodifica qualquer PNG/JPEG/WebP/GIF e grava de novo como 64×64 webp (nada do arquivo original é guardado). */
export async function salvarIcone(nome: string, bruto: Buffer, por: string): Promise<string> {
  const n = nome.trim().replace(/\s+/g, " ");
  if (n.length < 2 || n.length > RECEITA_LIMITES.nome) throw new HttpError(400, "Nome do item inválido.");
  if (!bruto.length || bruto.length > ICONE_MAX_BYTES) throw new HttpError(413, "Imagem grande demais (máximo 2 MB).");
  const { default: sharp } = await import("sharp");
  let imagem: Buffer;
  try {
    const img = sharp(bruto, { limitInputPixels: 4096 * 4096, animated: false });
    const m = await img.metadata();
    if (!m.format || !["png", "jpeg", "webp", "gif"].includes(m.format)) throw new Error("formato");
    imagem = await img.resize(LADO, LADO, { fit: "cover" }).webp({ quality: 90 }).toBuffer();
  } catch {
    throw new HttpError(400, "Não consegui ler a imagem. Use PNG, JPG ou WebP.");
  }
  const k = chave(n);
  if (!dbConfigured()) {
    const em = new Date();
    memoria.set(k, { nome: n, imagem, em });
    return urlDoIcone(k, em);
  }
  await ensurePortalSchema();
  const { rows } = await db().query<{ updated_at: Date }>(
    `insert into portal.aion2_item_icons (name_key, name, image, updated_by) values ($1, $2, $3, $4)
     on conflict (name_key) do update set name = excluded.name, image = excluded.image, updated_by = excluded.updated_by, updated_at = now()
     returning updated_at`,
    [k, n, imagem, por],
  );
  return urlDoIcone(k, rows[0].updated_at);
}

export async function apagarIcone(k: string) {
  if (!dbConfigured()) {
    memoria.delete(k);
    return;
  }
  await ensurePortalSchema();
  await db().query("delete from portal.aion2_item_icons where name_key = $1", [k]);
}

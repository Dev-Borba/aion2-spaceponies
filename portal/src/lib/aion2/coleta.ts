import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { env } from "@/lib/env";
import { BUSCA, buscaLigada, catalogoDeHabilidades, classesPorPc, equip, lerPersonagemId, lista, numero, obj, oficial, SITE } from "@/lib/aion2/official";
import { detalharUmPendente, registrarEquipamentos } from "@/lib/aion2/itens";
import { registrarHabilidades } from "@/lib/aion2/habilidades";

/**
 * Coleta lenta para o catálogo de itens do Equipment Planner.
 * A cada 20 s: no máximo um item ganha os atributos. A cada 2 min: no máximo um personagem é lido
 * (equipamentos e habilidades, numa chamada só) e, se a fila estiver curta, uma página da busca oficial entra na fila.
 * Isso dá uns 720 personagens por dia, bem abaixo do limite geral de chamadas do site.
 * Liga sozinha com o PostgreSQL; AION2_COLETA=off desliga, e AION2_BUSCA_OFICIAL=off também para tudo.
 */

const PASSO_MS = 20_000;
const PASSOS_POR_PERSONAGEM = 6; // 6 × 20 s = 2 min
const REGIAO = "la";
const NIVEL_MIN = 30;
const RELER_DIAS = 7;
/** A busca oficial aceita uma letra só e devolve até 10.000 nomes (334 páginas de 30). */
const PALAVRAS = ["a", "e", "i", "o", "u", "r", "n", "l", "s", "m"];
const MAX_PAGINAS = 334;

type Alvo = { region: string; server_id: string; character_id: string; class_name: string; level: number | null };
const g = globalThis as unknown as { __coleta?: { timer: ReturnType<typeof setInterval>; passo: number; rodando: boolean } };

export const coletaLigada = () => buscaLigada() && (env.AION2_COLETA === "on" || (env.AION2_COLETA === "auto" && dbConfigured()));

/* ───────── Fila (só PostgreSQL; em memória a coleta não guarda fila) ───────── */

async function lerKv(chave: string) {
  const { rows } = await db().query<{ value: string }>("select value from portal.aion2_kv where key = $1", [chave]);
  return rows[0]?.value ?? null;
}
async function gravarKv(chave: string, valor: string) {
  await db().query("insert into portal.aion2_kv (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, updated_at = now()", [chave, valor]);
}

async function naFila() {
  const { rows } = await db().query<{ n: string }>(`select count(*) as n from portal.aion2_crawl where read_at is null or read_at < now() - interval '${RELER_DIAS} days'`);
  return Number(rows[0]?.n ?? 0);
}

/** Próxima página da busca oficial: cada letra, da página 1 até a última, e recomeça. */
async function buscarMais() {
  const [i0, p0] = ((await lerKv("coleta_cursor")) ?? "0:1").split(":").map(Number);
  let i = Number.isInteger(i0) && i0 >= 0 && i0 < PALAVRAS.length ? i0 : 0;
  const pagina = Number.isInteger(p0) && p0 >= 1 ? p0 : 1;
  const q = new URLSearchParams({ keyword: PALAVRAS[i], serverId: "", page: String(pagina), size: "30", region: REGIAO, localeInfo: "pt-BR" });
  const [d, classes] = await Promise.all([oficial<Record<string, unknown>>(`${BUSCA}?${q}`, 0), classesPorPc(REGIAO)]);
  const fim = numero(obj(d.pagination).endPage) ?? 1;
  let novos = 0;
  for (const c of lista(d.list)) {
    const nivel = numero(c.level) ?? 0;
    const serverId = numero(c.serverId);
    if (nivel < NIVEL_MIN || !serverId) continue;
    let id: string;
    try {
      id = lerPersonagemId(String(c.characterId ?? ""));
    } catch {
      continue;
    }
    const r = await db().query(
      `insert into portal.aion2_crawl (region, server_id, character_id, level, class_name) values ($1, $2, $3, $4, $5)
       on conflict (region, server_id, character_id) do update set level = excluded.level, class_name = excluded.class_name`,
      [REGIAO, String(serverId), id, nivel, classes.get(numero(c.pcId)) ?? ""],
    );
    novos += r.rowCount ?? 0;
  }
  let prox = pagina + 1;
  if (prox > Math.min(fim, MAX_PAGINAS)) {
    prox = 1;
    i = (i + 1) % PALAVRAS.length;
  }
  await gravarKv("coleta_cursor", `${i}:${prox}`);
  return novos;
}

async function lerUmPersonagem() {
  const { rows } = await db().query<Alvo>(
    // Entre os que faltam ler, primeiro as classes com menos personagens já lidos (para todas terem amostra).
    `select c.region, c.server_id, c.character_id, c.class_name, c.level from portal.aion2_crawl c
       left join (select class_name, count(*) as n from portal.aion2_char_skills group by class_name) s on s.class_name = c.class_name
      where c.read_at is null or c.read_at < now() - interval '${RELER_DIAS} days'
      order by c.read_at nulls first, coalesce(s.n, 0), c.level desc nulls last limit 1`,
  );
  const a = rows[0];
  if (!a) return false;
  // Marca antes: se o personagem sumiu ou deu erro, não trava a fila.
  await db().query("update portal.aion2_crawl set read_at = now() where region = $1 and server_id = $2 and character_id = $3", [a.region, a.server_id, a.character_id]);
  const q = new URLSearchParams({ region: a.region, lang: "pt-BR", characterId: a.character_id, serverId: a.server_id });
  try {
    const eq = await oficial<Record<string, unknown>>(`${SITE}/api/character/equipment?${q}`, 0);
    const itens = lista(obj(eq.equipment).equipmentList).map(equip);
    const p = { regiao: a.region, serverId: a.server_id, personagemId: a.character_id };
    await registrarEquipamentos(p, a.class_name, itens);
    await registrarHabilidades(p, a.class_name, a.level, catalogoDeHabilidades(eq));
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 404) throw e;
  }
  return true;
}

/* ───────── Laço ───────── */

async function passo() {
  const c = g.__coleta;
  if (!c || c.rodando || !coletaLigada()) return;
  c.rodando = true;
  c.passo++;
  try {
    await ensurePortalSchema();
    await detalharUmPendente();
    if (c.passo % PASSOS_POR_PERSONAGEM === 0) {
      if ((await naFila()) < 60) await buscarMais();
      await lerUmPersonagem();
    }
  } catch (e) {
    // Limite de chamadas (429) ou site fora do ar: tenta no próximo passo.
    if (!(e instanceof HttpError)) console.error("[coleta]", e);
  } finally {
    c.rodando = false;
  }
}

/** Chamado uma vez quando o servidor sobe (src/instrumentation.ts). */
export function iniciarColeta() {
  if (g.__coleta || !coletaLigada() || !dbConfigured()) return;
  // Começa já no passo de ler personagem, depois de 1 min.
  g.__coleta = { timer: setInterval(() => void passo(), PASSO_MS), passo: PASSOS_POR_PERSONAGEM - 3, rodando: false };
  g.__coleta.timer.unref?.();
  console.log("[coleta] catálogo de itens: coleta lenta ligada");
}

/** Para testes e diagnóstico: um passo agora. */
export const passoDaColeta = passo;

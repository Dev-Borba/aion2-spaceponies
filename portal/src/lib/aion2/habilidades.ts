import "server-only";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import type { Habilidade } from "@/lib/aion2/official";
import type { Portador } from "@/lib/aion2/itens";

/**
 * Habilidades dos jogadores: o que os personagens lidos (fichas abertas e coleta lenta) aprenderam e equiparam.
 * Os números são uma amostra desses personagens, não uma regra do jogo.
 * Como no site oficial: sem aprender ou com nível 0, a habilidade não conta como aprendida nem equipada.
 */

type Linha = [id: number, nivel: number, equipada: 0 | 1];
type Personagem = { classe: string; nivel: number | null; skills: Linha[] };
type Info = { id: number; nome: string; categoria: string; icone: string | null; nivelExigido: number | null };

export type EstatHabilidade = Info & { aprenderam: number; equiparam: number; nivelMedio: number | null; nivelComum: number | null; nivelMax: number | null };
export type EstatClasse = { classe: string; personagens: number; nivelMin: number; habilidades: EstatHabilidade[] };
export type ClasseComDados = { classe: string; personagens: number };

const linhas = (cat: Habilidade[]): Linha[] =>
  cat.map((h) => {
    const liberada = h.aprendida && h.nivel > 0;
    return [h.id, liberada ? h.nivel : 0, liberada && h.equipada ? 1 : 0];
  });

/* ───────── Repositório ───────── */

interface Repo {
  salvar(p: Portador, classe: string, nivel: number | null, cat: Habilidade[]): Promise<void>;
  classes(): Promise<ClasseComDados[]>;
  daClasse(classe: string, nivelMin: number): Promise<{ infos: Info[]; personagens: Personagem[] }>;
}

const mem = ((globalThis as unknown as { __aion2Hab?: { infos: Map<string, Map<number, Info>>; pers: Map<string, Personagem> } }).__aion2Hab ??= {
  infos: new Map(),
  pers: new Map(),
});

const memoryRepo: Repo = {
  async salvar(p, classe, nivel, cat) {
    const m = mem.infos.get(classe) ?? new Map<number, Info>();
    for (const h of cat) m.set(h.id, { id: h.id, nome: h.nome, categoria: h.categoria, icone: h.icone, nivelExigido: h.nivelExigido });
    mem.infos.set(classe, m);
    mem.pers.set(`${p.regiao}/${p.serverId}/${p.personagemId}`, { classe, nivel, skills: linhas(cat) });
  },
  async classes() {
    const n = new Map<string, number>();
    for (const x of mem.pers.values()) n.set(x.classe, (n.get(x.classe) ?? 0) + 1);
    return [...n].map(([classe, personagens]) => ({ classe, personagens }));
  },
  async daClasse(classe, nivelMin) {
    return {
      infos: [...(mem.infos.get(classe)?.values() ?? [])],
      personagens: [...mem.pers.values()].filter((x) => x.classe === classe && (x.nivel ?? 0) >= nivelMin),
    };
  },
};

const MAX_AMOSTRA = 5000;

const postgresRepo: Repo = {
  async salvar(p, classe, nivel, cat) {
    await ensurePortalSchema();
    await db().query(
      `insert into portal.aion2_skills (class_name, skill_id, name, category, icon, need_level)
       select $1, x.id, x.name, x.category, x.icon, x.need_level
         from jsonb_to_recordset($2::jsonb) as x(id bigint, name text, category text, icon text, need_level integer)
       on conflict (class_name, skill_id) do update set name = excluded.name, category = excluded.category,
         icon = coalesce(excluded.icon, portal.aion2_skills.icon), need_level = excluded.need_level, updated_at = now()`,
      [classe, JSON.stringify(cat.map((h) => ({ id: h.id, name: h.nome, category: h.categoria, icon: h.icone, need_level: h.nivelExigido })))],
    );
    await db().query(
      `insert into portal.aion2_char_skills (region, server_id, character_id, class_name, level, skills) values ($1, $2, $3, $4, $5, $6)
       on conflict (region, server_id, character_id) do update set class_name = excluded.class_name, level = excluded.level, skills = excluded.skills, read_at = now()`,
      [p.regiao, p.serverId, p.personagemId, classe, nivel, JSON.stringify(linhas(cat))],
    );
  },
  async classes() {
    await ensurePortalSchema();
    const { rows } = await db().query<{ class_name: string; n: string }>("select class_name, count(*) as n from portal.aion2_char_skills group by class_name");
    return rows.map((r) => ({ classe: r.class_name, personagens: Number(r.n) }));
  },
  async daClasse(classe, nivelMin) {
    await ensurePortalSchema();
    const [a, b] = await Promise.all([
      db().query<{ skill_id: string; name: string; category: string; icon: string | null; need_level: number | null }>(
        "select skill_id, name, category, icon, need_level from portal.aion2_skills where class_name = $1",
        [classe],
      ),
      db().query<{ level: number | null; skills: Linha[] }>(
        `select level, skills from portal.aion2_char_skills where class_name = $1 and coalesce(level, 0) >= $2 order by read_at desc limit ${MAX_AMOSTRA}`,
        [classe, nivelMin],
      ),
    ]);
    return {
      infos: a.rows.map((r) => ({ id: Number(r.skill_id), nome: r.name, categoria: r.category, icone: r.icon, nivelExigido: r.need_level })),
      personagens: b.rows.map((r) => ({ classe, nivel: r.level, skills: Array.isArray(r.skills) ? r.skills : [] })),
    };
  },
};

const repo = (): Repo => (dbConfigured() ? postgresRepo : memoryRepo);

/* ───────── Uso ───────── */

export async function registrarHabilidades(p: Portador, classe: string, nivel: number | null, cat: Habilidade[]) {
  if (!classe || !cat.length) return;
  await repo().salvar(p, classe, nivel, cat);
}

const cache = ((globalThis as unknown as { __aion2HabCache?: Map<string, { em: number; v: EstatClasse }> }).__aion2HabCache ??= new Map());

export async function classesComDados() {
  return (await repo().classes()).sort((a, b) => a.classe.localeCompare(b.classe, "pt-BR"));
}

/** Para cada habilidade da classe: quantos personagens aprenderam e equiparam, e os níveis que usam. */
export async function estatisticasDaClasse(classe: string, nivelMin: number): Promise<EstatClasse> {
  const k = `${classe}|${nivelMin}`;
  const c = cache.get(k);
  if (c && Date.now() - c.em < 10 * 60_000) return c.v;

  const { infos, personagens } = await repo().daClasse(classe, nivelMin);
  const soma = new Map<number, { apr: number; eq: number; total: number; max: number; niveis: Map<number, number> }>();
  for (const p of personagens) {
    for (const l of p.skills) {
      if (!Array.isArray(l)) continue;
      const [id, nivel, eq] = l;
      if (typeof id !== "number" || typeof nivel !== "number" || nivel <= 0) continue;
      const s = soma.get(id) ?? { apr: 0, eq: 0, total: 0, max: 0, niveis: new Map() };
      s.apr++;
      if (eq === 1) s.eq++;
      s.total += nivel;
      s.max = Math.max(s.max, nivel);
      s.niveis.set(nivel, (s.niveis.get(nivel) ?? 0) + 1);
      soma.set(id, s);
    }
  }
  const habilidades = infos.map((h): EstatHabilidade => {
    const s = soma.get(h.id);
    const comum = s ? [...s.niveis].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0] : null;
    return { ...h, aprenderam: s?.apr ?? 0, equiparam: s?.eq ?? 0, nivelMedio: s ? Math.round((s.total / s.apr) * 10) / 10 : null, nivelComum: comum, nivelMax: s?.max ?? null };
  });
  const v: EstatClasse = { classe, personagens: personagens.length, nivelMin, habilidades };
  if (cache.size > 100) cache.clear();
  cache.set(k, { em: Date.now(), v });
  return v;
}

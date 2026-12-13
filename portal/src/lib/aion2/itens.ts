import "server-only";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { detalheOficial, lerRegiao, SLOTS, type Equipamento, type ItemDetalhe } from "@/lib/aion2/official";

/**
 * Catálogo de itens do Equipment Planner.
 * O site oficial não publica uma lista de itens e só mostra os atributos de um item através de alguém que o
 * está usando. Então o catálogo guarda cada item visto em personagens reais (fichas abertas no site/bot e a
 * coleta lenta), com um "portador": o personagem e o slot onde ele foi visto, para pedir os atributos.
 * Nada aqui é inventado: sem portador, o item fica só com os atributos guardados no +0.
 */

export type Portador = { regiao: string; serverId: string; personagemId: string };
export type ItemCatalogo = {
  id: number; nome: string; grau: string; grauNome: string; icone: string | null;
  slot: string; slotNome: string; categoria: string; nivel: number | null;
  classes: string[]; raca: string; maxEncantamento: number | null; temAtributos: boolean;
};
type Linha = ItemCatalogo & {
  vistoPor: string[]; atributos: ItemDetalhe | null; atributosEm: number | null;
  portador: (Portador & { slotPos: number }) | null;
};

/** Brinco 1 e 2, Anel 1 e 2 etc. aceitam os mesmos itens. */
export const grupoDoSlot = (chave: string) => chave.replace(/\d+$/, "");
const RENOVAR_MS = 14 * 24 * 3600_000;

/* ───────── Repositório: PostgreSQL ou memória (desenvolvimento) ───────── */

type Registro = { id: number; nome: string; grau: string; icone: string | null; slot: string; slotNome: string; classe: string; portador: Portador & { slotPos: number } };

interface Repo {
  registrar(itens: Registro[]): Promise<void>;
  pendentes(n: number): Promise<Linha[]>;
  salvarAtributos(id: number, d: ItemDetalhe): Promise<void>;
  tirarPortador(id: number): Promise<void>;
  listar(slot: string, classe: string, busca: string, limite: number): Promise<ItemCatalogo[]>;
  pegar(id: number): Promise<Linha | null>;
  contar(): Promise<{ itens: number; comAtributos: number }>;
}

const memoria = ((globalThis as unknown as { __aion2Itens?: Map<number, Linha> }).__aion2Itens ??= new Map());

const memoryRepo: Repo = {
  async registrar(itens) {
    for (const r of itens) {
      const atual = memoria.get(r.id);
      const vistoPor = [...new Set([...(atual?.vistoPor ?? []), r.classe].filter(Boolean))];
      memoria.set(r.id, {
        id: r.id, nome: r.nome, grau: r.grau, grauNome: atual?.grauNome ?? "", icone: r.icone ?? atual?.icone ?? null,
        slot: r.slot, slotNome: r.slotNome, categoria: atual?.categoria ?? "", nivel: atual?.nivel ?? null,
        classes: atual?.classes ?? [], raca: atual?.raca ?? "", maxEncantamento: atual?.maxEncantamento ?? null,
        temAtributos: !!atual?.atributos, vistoPor, atributos: atual?.atributos ?? null, atributosEm: atual?.atributosEm ?? null,
        portador: r.portador,
      });
    }
  },
  async pendentes(n) {
    return [...memoria.values()].filter((l) => l.portador && (!l.atributosEm || Date.now() - l.atributosEm > RENOVAR_MS)).slice(0, n);
  },
  async salvarAtributos(id, d) {
    const l = memoria.get(id);
    if (!l) return;
    Object.assign(l, { atributos: d, atributosEm: Date.now(), temAtributos: true, grauNome: d.grauNome, categoria: d.categoria, nivel: d.nivel, classes: d.classes ?? [], raca: d.raca ?? "", maxEncantamento: d.maxEncantamento });
  },
  async tirarPortador(id) {
    const l = memoria.get(id);
    if (l) l.portador = null;
  },
  async listar(slot, classe, busca, limite) {
    const b = busca.toLowerCase();
    return [...memoria.values()]
      .filter((l) => l.slot === slot && servePara(l, classe) && (!b || l.nome.toLowerCase().includes(b)))
      .sort(ordem)
      .slice(0, limite)
      .map(publico);
  },
  async pegar(id) {
    return memoria.get(id) ?? null;
  },
  async contar() {
    const xs = [...memoria.values()];
    return { itens: xs.length, comAtributos: xs.filter((l) => l.temAtributos).length };
  },
};

const servePara = (l: Pick<Linha, "classes" | "vistoPor">, classe: string) => !classe || (l.classes.length ? l.classes.includes(classe) : l.vistoPor.includes(classe));
const ordem = (a: ItemCatalogo, b: ItemCatalogo) => (b.nivel ?? -1) - (a.nivel ?? -1) || a.nome.localeCompare(b.nome, "pt-BR");
const publico = (l: Linha): ItemCatalogo => ({
  id: l.id, nome: l.nome, grau: l.grau, grauNome: l.grauNome, icone: l.icone, slot: l.slot, slotNome: l.slotNome,
  categoria: l.categoria, nivel: l.nivel, classes: l.classes, raca: l.raca, maxEncantamento: l.maxEncantamento, temAtributos: l.temAtributos,
});

type Row = {
  item_id: string; name: string; grade: string; grade_name: string; icon: string | null; slot_group: string; slot_label: string;
  category: string; level: number | null; classes: string[]; seen_classes: string[]; race: string; max_enchant: number | null;
  stats: ItemDetalhe | null; stats_at: Date | null; wearer_region: string | null; wearer_server: string | null; wearer_id: string | null; wearer_slot: number | null;
};
const daLinha = (r: Row): Linha => ({
  id: Number(r.item_id), nome: r.name, grau: r.grade, grauNome: r.grade_name, icone: r.icon, slot: r.slot_group, slotNome: r.slot_label,
  categoria: r.category, nivel: r.level, classes: r.classes ?? [], raca: r.race, maxEncantamento: r.max_enchant, temAtributos: !!r.stats,
  vistoPor: r.seen_classes ?? [], atributos: r.stats, atributosEm: r.stats_at ? r.stats_at.getTime() : null,
  portador: r.wearer_id && r.wearer_region && r.wearer_server && r.wearer_slot ? { regiao: r.wearer_region, serverId: r.wearer_server, personagemId: r.wearer_id, slotPos: r.wearer_slot } : null,
});
const COLUNAS = "item_id, name, grade, grade_name, icon, slot_group, slot_label, category, level, classes, seen_classes, race, max_enchant, stats, stats_at, wearer_region, wearer_server, wearer_id, wearer_slot";

const postgresRepo: Repo = {
  async registrar(itens) {
    if (!itens.length) return;
    await ensurePortalSchema();
    for (const r of itens) {
      await db().query(
        `insert into portal.aion2_items (item_id, name, grade, icon, slot_group, slot_label, seen_classes, wearer_region, wearer_server, wearer_id, wearer_slot, wearer_seen_at)
         values ($1, $2, $3, $4, $5, $6, case when $7 = '' then '{}'::text[] else array[$7] end, $8, $9, $10, $11, now())
         on conflict (item_id) do update set
           name = excluded.name, grade = excluded.grade, icon = coalesce(excluded.icon, portal.aion2_items.icon),
           slot_label = excluded.slot_label,
           seen_classes = case when $7 = '' or $7 = any(portal.aion2_items.seen_classes) then portal.aion2_items.seen_classes
                               else array_append(portal.aion2_items.seen_classes, $7) end,
           wearer_region = excluded.wearer_region, wearer_server = excluded.wearer_server, wearer_id = excluded.wearer_id,
           wearer_slot = excluded.wearer_slot, wearer_seen_at = now()`,
        [r.id, r.nome, r.grau, r.icone, r.slot, r.slotNome, r.classe, r.portador.regiao, r.portador.serverId, r.portador.personagemId, r.portador.slotPos],
      );
    }
  },
  async pendentes(n) {
    await ensurePortalSchema();
    const { rows } = await db().query<Row>(
      `select ${COLUNAS} from portal.aion2_items
        where wearer_id is not null and (stats_at is null or stats_at < now() - interval '14 days')
        order by stats_at nulls first, first_seen limit $1`,
      [n],
    );
    return rows.map(daLinha);
  },
  async salvarAtributos(id, d) {
    await ensurePortalSchema();
    await db().query(
      `update portal.aion2_items set stats = $2, stats_at = now(), grade_name = $3, category = $4, level = $5, classes = $6, race = $7, max_enchant = $8,
              icon = coalesce($9, icon)
        where item_id = $1`,
      [id, JSON.stringify(d), d.grauNome, d.categoria, d.nivel, d.classes ?? [], d.raca ?? "", d.maxEncantamento, d.icone],
    );
  },
  async tirarPortador(id) {
    await ensurePortalSchema();
    await db().query("update portal.aion2_items set wearer_region = null, wearer_server = null, wearer_id = null, wearer_slot = null where item_id = $1", [id]);
  },
  async listar(slot, classe, busca, limite) {
    await ensurePortalSchema();
    const like = `%${busca.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const { rows } = await db().query<Row>(
      `select ${COLUNAS} from portal.aion2_items
        where slot_group = $1
          and ($2 = '' or (cardinality(classes) > 0 and $2 = any(classes)) or (cardinality(classes) = 0 and $2 = any(seen_classes)))
          and ($3 = '' or name ilike $4)
        order by level desc nulls last, name limit $5`,
      [slot, classe, busca, like, limite],
    );
    return rows.map(daLinha).map(publico);
  },
  async pegar(id) {
    await ensurePortalSchema();
    const { rows } = await db().query<Row>(`select ${COLUNAS} from portal.aion2_items where item_id = $1`, [id]);
    return rows[0] ? daLinha(rows[0]) : null;
  },
  async contar() {
    await ensurePortalSchema();
    const { rows } = await db().query<{ itens: string; com: string }>("select count(*) as itens, count(stats) as com from portal.aion2_items");
    return { itens: Number(rows[0]?.itens ?? 0), comAtributos: Number(rows[0]?.com ?? 0) };
  },
};

const repo = (): Repo => (dbConfigured() ? postgresRepo : memoryRepo);

/* ───────── Uso ───────── */

/** Guarda no catálogo os itens que um personagem está usando. */
export async function registrarEquipamentos(p: Portador, classe: string, equipamentos: Equipamento[]) {
  const itens: Registro[] = equipamentos.flatMap((e) =>
    e.itemId && e.chave && e.nome
      ? [{ id: e.itemId, nome: e.nome, grau: e.grau, icone: e.icone, slot: grupoDoSlot(e.chave), slotNome: SLOTS[e.chave] ?? e.slot, classe, portador: { ...p, slotPos: e.ordem } }]
      : [],
  );
  await repo().registrar(itens);
  return itens.length;
}

/** Busca os atributos no +0 de um item que ainda não tem (ou que estão velhos). Usado pela coleta lenta. */
export async function detalharUmPendente(): Promise<boolean> {
  const [l] = await repo().pendentes(1);
  if (!l?.portador) return false;
  try {
    const d = await detalheOficial({ regiao: lerRegiao(l.portador.regiao), serverId: l.portador.serverId, personagemId: l.portador.personagemId, itemId: l.id, encantamento: 0, slotPos: l.portador.slotPos, cacheMs: 0 });
    await repo().salvarAtributos(l.id, { ...d, pedras: [] });
  } catch (e) {
    // O portador trocou de item: espera outra ficha mostrar alguém com ele.
    if (e instanceof HttpError && e.status === 404) await repo().tirarPortador(l.id);
    else throw e;
  }
  return true;
}

export async function listarItens(slot: string, classe: string, busca: string) {
  return repo().listar(grupoDoSlot(slot), classe, busca.slice(0, 40), 80);
}

export const contarCatalogo = () => repo().contar();

/**
 * Atributos de um item do catálogo no encantamento pedido (sem as pedras mágicas, que são de cada item).
 * Pede ao site oficial pelo portador; se ele não usa mais o item, só o +0 guardado continua valendo.
 */
export async function itemNoEncantamento(id: number, encantamento: number): Promise<ItemDetalhe & { aviso?: string }> {
  const l = await repo().pegar(id);
  if (!l) throw new HttpError(404, "Item não encontrado no catálogo.");
  const max = l.maxEncantamento ?? l.atributos?.maxEncantamento ?? null;
  const enc = Math.max(0, Math.min(encantamento, max ?? encantamento));
  if (l.portador) {
    try {
      const d = await detalheOficial({ regiao: lerRegiao(l.portador.regiao), serverId: l.portador.serverId, personagemId: l.portador.personagemId, itemId: l.id, encantamento: enc, slotPos: l.portador.slotPos, cacheMs: 30 * 60_000 });
      if (!l.atributos || !l.atributosEm || Date.now() - l.atributosEm > RENOVAR_MS) {
        if (enc === 0) await repo().salvarAtributos(l.id, { ...d, pedras: [] }).catch(() => {});
      }
      return { ...d, pedras: [] };
    } catch (e) {
      if (!(e instanceof HttpError) || e.status !== 404) throw e;
      await repo().tirarPortador(l.id).catch(() => {});
    }
  }
  if (l.atributos) return { ...l.atributos, pedras: [], aviso: enc > 0 ? "Só temos este item no +0 agora: ninguém que conhecemos está usando ele." : undefined };
  throw new HttpError(404, "Ainda não temos os atributos deste item. Tente de novo mais tarde.");
}

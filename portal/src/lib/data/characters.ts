import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { classes } from "@/content/classes";
import { MAX_CHARACTERS_PER_MEMBER, factions, gameRegions, type CharacterInput, type OwnedCharacter, type PublicCharacter, type Snapshot, type SyncStatus } from "@/content/legion";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { HttpError } from "@/lib/auth/guard";
import { caminhoDaFicha, type Alvo, type Conferido } from "@/lib/aion2/legion-sync";

/**
 * Personagens cadastrados pelos membros. O membro informa nome, região e servidor (e, até a MABEL
 * achar o personagem no jogo, também classe, nível e poder de combate). Depois disso a ficha oficial
 * manda: veja src/lib/aion2/legion-sync.ts e src/lib/data/legion-refresh.ts.
 * Desenvolvimento usa memória do processo; produção usa portal.characters (db/migrations/002 e 003).
 */

const ids = <T extends readonly { id: string }[]>(list: T) => list.map((x) => x.id) as [T[number]["id"], ...T[number]["id"][]];

export const characterInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nome muito curto")
    .max(24, "Nome muito longo")
    .regex(/^[\p{L}\p{N}_\- ]+$/u, "Use apenas letras, números, espaço, _ ou -"),
  region: z.enum(ids(gameRegions)),
  server: z.string().trim().min(2, "Informe o servidor").max(32),
  faction: z.enum(ids(factions)),
  classSlug: z.enum(classes.map((c) => c.slug) as [string, ...string[]]),
  level: z.coerce.number().int().min(1).max(99),
  combatPower: z.coerce.number().int().min(0).max(10_000_000),
  isMain: z.boolean().default(false),
  isPublic: z.boolean().default(true),
});

const DAY = 86_400_000;

interface Row extends CharacterInput {
  id: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  history: Snapshot[];
  officialId: string | null;
  officialServerId: string | null;
  itemLevel: number | null;
  legion: string | null;
  syncedAt: string | null;
  syncStatus: SyncStatus;
}

/** Alvo a conferir no jogo, com o id interno. */
export type SyncTarget = Alvo & { id: string };

/** Conferido de novo a cada 6 h; quem não foi achado, a cada 24 h. */
export const SYNC_OK_MS = 6 * 3_600_000;
export const SYNC_MISSING_MS = 24 * 3_600_000;

function cpDelta7d(history: Snapshot[], current: number): number | null {
  if (history.length < 2) return null;
  const cutoff = Date.now() - 7 * DAY;
  // histórico vem do mais novo para o mais antigo
  const base = history.find((s) => new Date(s.at).getTime() <= cutoff) ?? history[history.length - 1];
  return base ? current - base.combatPower : null;
}

const toPublic = (r: Row): PublicCharacter => ({
  id: r.id,
  name: r.name,
  region: r.region,
  server: r.server,
  faction: r.faction,
  classSlug: r.classSlug,
  level: r.level,
  combatPower: r.combatPower,
  isMain: r.isMain,
  updatedAt: r.updatedAt,
  cpDelta7d: cpDelta7d(r.history, r.combatPower),
  itemLevel: r.syncStatus === "ok" ? r.itemLevel : null,
  legion: r.syncStatus === "ok" ? r.legion : null,
  verifiedAt: r.syncStatus === "ok" ? r.syncedAt : null,
  sheetPath: r.syncStatus === "ok" && r.officialId && r.officialServerId ? caminhoDaFicha(r.region, r.officialServerId, r.officialId) : null,
});
const toOwned = (r: Row): OwnedCharacter => ({ ...toPublic(r), isPublic: r.isPublic, syncStatus: r.syncStatus, history: r.history.slice(0, 30) });
const toTarget = (r: Row): SyncTarget => ({ id: r.id, name: r.name, region: r.region, server: r.server, officialId: r.officialId, officialServerId: r.officialServerId });

const due = (r: Pick<Row, "syncedAt" | "syncStatus">, now = Date.now()) =>
  !r.syncedAt || now - new Date(r.syncedAt).getTime() >= (r.syncStatus === "missing" ? SYNC_MISSING_MS : SYNC_OK_MS);

export interface CharactersRepo {
  listPublic(): Promise<PublicCharacter[]>;
  listByOwner(ownerId: string): Promise<OwnedCharacter[]>;
  create(ownerId: string, input: CharacterInput): Promise<OwnedCharacter>;
  update(ownerId: string, id: string, input: CharacterInput): Promise<OwnedCharacter>;
  remove(ownerId: string, id: string): Promise<void>;
  /** Personagens que já passaram da hora de conferir no jogo, os mais antigos primeiro. */
  dueForSync(limit: number): Promise<SyncTarget[]>;
  syncTarget(id: string): Promise<SyncTarget | null>;
  /** Grava o que veio da ficha oficial (null = não achado no jogo). */
  applySync(id: string, data: Conferido | null): Promise<void>;
}

const duplicate = (mine = false) =>
  new HttpError(409, mine ? "Você já cadastrou este personagem." : "Este personagem já foi cadastrado por outro membro. Se ele é seu, fale com a staff da SpacePonies.");
const notFound = () => new HttpError(404, "Personagem não encontrado");
const sameIdentity = (a: CharacterInput, b: CharacterInput) =>
  a.region === b.region && a.server.toLowerCase() === b.server.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase();

/* ───────── memória (desenvolvimento) ───────── */
const g = globalThis as unknown as { __mabelChars?: Map<string, Row> };
const mem = () => (g.__mabelChars ??= new Map());

const memoryRepo: CharactersRepo = {
  async listPublic() {
    return [...mem().values()].filter((r) => r.isPublic).map(toPublic);
  },
  async listByOwner(ownerId) {
    return [...mem().values()]
      .filter((r) => r.ownerId === ownerId)
      .sort((a, b) => Number(b.isMain) - Number(a.isMain) || b.combatPower - a.combatPower)
      .map(toOwned);
  },
  async create(ownerId, input) {
    const all = [...mem().values()];
    const taken = all.find((r) => sameIdentity(r, input));
    if (taken) throw duplicate(taken.ownerId === ownerId);
    if (all.filter((r) => r.ownerId === ownerId).length >= MAX_CHARACTERS_PER_MEMBER) throw new HttpError(400, `Limite de ${MAX_CHARACTERS_PER_MEMBER} personagens por membro`);
    if (input.isMain) all.filter((r) => r.ownerId === ownerId).forEach((r) => (r.isMain = false));
    const now = new Date().toISOString();
    const row: Row = {
      ...input, id: randomUUID(), ownerId, createdAt: now, updatedAt: now, history: [{ combatPower: input.combatPower, level: input.level, at: now }],
      officialId: null, officialServerId: null, itemLevel: null, legion: null, syncedAt: null, syncStatus: null,
    };
    mem().set(row.id, row);
    return toOwned(row);
  },
  async update(ownerId, id, input) {
    const row = mem().get(id);
    if (!row || row.ownerId !== ownerId) throw notFound();
    const taken = [...mem().values()].find((r) => r.id !== id && sameIdentity(r, input));
    if (taken) throw duplicate(taken.ownerId === ownerId);
    if (input.isMain) [...mem().values()].filter((r) => r.ownerId === ownerId).forEach((r) => (r.isMain = false));
    const now = new Date().toISOString();
    const changed = row.combatPower !== input.combatPower || row.level !== input.level;
    // Trocou nome, região ou servidor: é outro personagem no jogo, confere de novo do zero.
    if (!sameIdentity(row, input)) Object.assign(row, { officialId: null, officialServerId: null, itemLevel: null, legion: null, syncedAt: null, syncStatus: null });
    Object.assign(row, input, { updatedAt: now });
    if (changed) row.history.unshift({ combatPower: input.combatPower, level: input.level, at: now });
    return toOwned(row);
  },
  async remove(ownerId, id) {
    const row = mem().get(id);
    if (!row || row.ownerId !== ownerId) throw notFound();
    mem().delete(id);
  },
  async dueForSync(limit) {
    return [...mem().values()]
      .filter((r) => due(r))
      .sort((a, b) => (a.syncedAt ?? "").localeCompare(b.syncedAt ?? ""))
      .slice(0, limit)
      .map(toTarget);
  },
  async syncTarget(id) {
    const row = mem().get(id);
    return row ? toTarget(row) : null;
  },
  async applySync(id, d) {
    const row = mem().get(id);
    if (!row) return;
    const now = new Date().toISOString();
    if (!d) {
      Object.assign(row, { syncedAt: now, syncStatus: "missing" });
      return;
    }
    const level = d.level ?? row.level;
    const combatPower = d.combatPower ?? row.combatPower;
    // Primeira vez achado no jogo (ou outro personagem): o histórico recomeça da ficha oficial,
    // para a variação de 7 dias não comparar com o número digitado no cadastro.
    if (row.syncStatus !== "ok" || row.officialId !== d.officialId) row.history = [{ combatPower, level, at: now }];
    else if (level !== row.level || combatPower !== row.combatPower) row.history.unshift({ combatPower, level, at: now });
    const clash = [...mem().values()].some((r) => r.id !== id && sameIdentity(r, { ...row, name: d.name, server: d.server }));
    Object.assign(row, {
      ...(clash ? {} : { name: d.name, server: d.server }),
      faction: d.faction ?? row.faction, classSlug: d.classSlug ?? row.classSlug, level, combatPower,
      officialId: d.officialId, officialServerId: d.officialServerId, itemLevel: d.itemLevel, legion: d.legion,
      syncedAt: now, syncStatus: "ok", updatedAt: now,
    });
  },
};

/* ───────── PostgreSQL (produção) ───────── */
const pool = db;

const SELECT = `
  select c.id, c.discord_user_id as "ownerId", c.name, c.region, c.server, c.faction, c.class_slug as "classSlug",
         c.level, c.combat_power as "combatPower", c.is_main as "isMain", c.is_public as "isPublic",
         c.created_at as "createdAt", c.updated_at as "updatedAt",
         c.official_id as "officialId", c.official_server_id as "officialServerId", c.item_level as "itemLevel",
         c.legion, c.synced_at as "syncedAt", c.sync_status as "syncStatus",
         coalesce((select json_agg(json_build_object('combatPower', s.combat_power, 'level', s.level, 'at', s.recorded_at) order by s.recorded_at desc)
                   from (select * from portal.character_snapshots where character_id = c.id order by recorded_at desc limit 60) s), '[]') as history
  from portal.characters c`;

const fromDb = (r: Record<string, unknown>): Row => ({
  ...(r as unknown as Row),
  createdAt: new Date(r.createdAt as string).toISOString(),
  updatedAt: new Date(r.updatedAt as string).toISOString(),
  syncedAt: r.syncedAt ? new Date(r.syncedAt as string).toISOString() : null,
});

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "23505";

async function ownsIdentity(ownerId: string, i: CharacterInput) {
  const r = await pool().query("select 1 from portal.characters where region = $1 and lower(server) = lower($2) and lower(name) = lower($3) and discord_user_id = $4", [i.region, i.server, i.name, ownerId]);
  return Boolean(r.rowCount);
}

const postgresRepo: CharactersRepo = {
  async listPublic() {
    await ensurePortalSchema();
    const r = await pool().query(`${SELECT} where c.is_public order by c.combat_power desc limit 500`);
    return r.rows.map(fromDb).map(toPublic);
  },
  async listByOwner(ownerId) {
    await ensurePortalSchema();
    const r = await pool().query(`${SELECT} where c.discord_user_id = $1 order by c.is_main desc, c.combat_power desc`, [ownerId]);
    return r.rows.map(fromDb).map(toOwned);
  },
  async create(ownerId, i) {
    await ensurePortalSchema();
    const client = await pool().connect();
    try {
      await client.query("begin");
      const count = await client.query("select count(*)::int as n from portal.characters where discord_user_id = $1", [ownerId]);
      if (count.rows[0].n >= MAX_CHARACTERS_PER_MEMBER) throw new HttpError(400, `Limite de ${MAX_CHARACTERS_PER_MEMBER} personagens por membro`);
      if (i.isMain) await client.query("update portal.characters set is_main = false where discord_user_id = $1", [ownerId]);
      const ins = await client.query(
        `insert into portal.characters (discord_user_id, name, region, server, faction, class_slug, level, combat_power, is_main, is_public)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        [ownerId, i.name, i.region, i.server, i.faction, i.classSlug, i.level, i.combatPower, i.isMain, i.isPublic],
      );
      await client.query("insert into portal.character_snapshots (character_id, combat_power, level) values ($1,$2,$3)", [ins.rows[0].id, i.combatPower, i.level]);
      await client.query("commit");
      const r = await pool().query(`${SELECT} where c.id = $1`, [ins.rows[0].id]);
      return toOwned(fromDb(r.rows[0]));
    } catch (e) {
      await client.query("rollback");
      if (isUniqueViolation(e)) throw duplicate(await ownsIdentity(ownerId, i));
      throw e;
    } finally {
      client.release();
    }
  },
  async update(ownerId, id, i) {
    await ensurePortalSchema();
    const client = await pool().connect();
    try {
      await client.query("begin");
      const cur = await client.query("select combat_power, level, name, region, server from portal.characters where id = $1 and discord_user_id = $2 for update", [id, ownerId]);
      if (!cur.rowCount) throw notFound();
      // Trocou nome, região ou servidor: é outro personagem no jogo, confere de novo do zero.
      if (!sameIdentity(cur.rows[0], i))
        await client.query("update portal.characters set official_id=null, official_server_id=null, item_level=null, legion=null, synced_at=null, sync_status=null where id = $1", [id]);
      if (i.isMain) await client.query("update portal.characters set is_main = false where discord_user_id = $1 and id <> $2", [ownerId, id]);
      await client.query(
        `update portal.characters set name=$3, region=$4, server=$5, faction=$6, class_slug=$7, level=$8, combat_power=$9, is_main=$10, is_public=$11, updated_at=now()
         where id = $1 and discord_user_id = $2`,
        [id, ownerId, i.name, i.region, i.server, i.faction, i.classSlug, i.level, i.combatPower, i.isMain, i.isPublic],
      );
      if (cur.rows[0].combat_power !== i.combatPower || cur.rows[0].level !== i.level)
        await client.query("insert into portal.character_snapshots (character_id, combat_power, level) values ($1,$2,$3)", [id, i.combatPower, i.level]);
      await client.query("commit");
      const r = await pool().query(`${SELECT} where c.id = $1`, [id]);
      return toOwned(fromDb(r.rows[0]));
    } catch (e) {
      await client.query("rollback");
      if (isUniqueViolation(e)) throw duplicate(await ownsIdentity(ownerId, i));
      throw e;
    } finally {
      client.release();
    }
  },
  async remove(ownerId, id) {
    await ensurePortalSchema();
    const r = await pool().query("delete from portal.characters where id = $1 and discord_user_id = $2", [id, ownerId]);
    if (!r.rowCount) throw notFound();
  },
  async dueForSync(limit) {
    await ensurePortalSchema();
    const r = await pool().query(
      `select id, name, region, server, official_id as "officialId", official_server_id as "officialServerId"
       from portal.characters
       where synced_at is null
          or (sync_status = 'missing' and synced_at < now() - make_interval(secs => $2))
          or (sync_status is distinct from 'missing' and synced_at < now() - make_interval(secs => $3))
       order by synced_at nulls first
       limit $1`,
      [limit, SYNC_MISSING_MS / 1000, SYNC_OK_MS / 1000],
    );
    return r.rows as SyncTarget[];
  },
  async syncTarget(id) {
    await ensurePortalSchema();
    const r = await pool().query(`select id, name, region, server, official_id as "officialId", official_server_id as "officialServerId" from portal.characters where id = $1`, [id]);
    return (r.rows[0] as SyncTarget | undefined) ?? null;
  },
  async applySync(id, d) {
    await ensurePortalSchema();
    if (!d) {
      await pool().query("update portal.characters set synced_at = now(), sync_status = 'missing' where id = $1", [id]);
      return;
    }
    const client = await pool().connect();
    try {
      await client.query("begin");
      const cur = await client.query("select combat_power, level, sync_status, official_id from portal.characters where id = $1 for update", [id]);
      if (!cur.rowCount) {
        await client.query("rollback");
        return;
      }
      const level = d.level ?? cur.rows[0].level;
      const cp = d.combatPower ?? cur.rows[0].combat_power;
      const set = `faction = coalesce($2, faction), class_slug = coalesce($3, class_slug), level = $4, combat_power = $5,
                   official_id = $6, official_server_id = $7, item_level = $8, legion = $9, synced_at = now(), sync_status = 'ok', updated_at = now()`;
      const args = [id, d.faction, d.classSlug, level, cp, d.officialId, d.officialServerId, d.itemLevel, d.legion];
      // Corrige maiúsculas e acentos de nome e servidor como o jogo escreve; se bater com outro cadastro, deixa como está.
      await client.query("savepoint nome");
      try {
        await client.query(`update portal.characters set ${set}, name = $10, server = $11 where id = $1`, [...args, d.name, d.server]);
      } catch (e) {
        if (!isUniqueViolation(e)) throw e;
        await client.query("rollback to savepoint nome");
        await client.query(`update portal.characters set ${set} where id = $1`, args);
      }
      // Primeira vez achado no jogo (ou outro personagem): o histórico recomeça da ficha oficial,
      // para a variação de 7 dias não comparar com o número digitado no cadastro.
      const recomeca = cur.rows[0].sync_status !== "ok" || cur.rows[0].official_id !== d.officialId;
      if (recomeca) await client.query("delete from portal.character_snapshots where character_id = $1", [id]);
      if (recomeca || cur.rows[0].combat_power !== cp || cur.rows[0].level !== level)
        await client.query("insert into portal.character_snapshots (character_id, combat_power, level) values ($1,$2,$3)", [id, cp, level]);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  },
};

export const charactersRepo = (): CharactersRepo => (dbConfigured() ? postgresRepo : memoryRepo);

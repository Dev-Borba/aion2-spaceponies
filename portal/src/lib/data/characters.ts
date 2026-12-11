import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { classes } from "@/content/classes";
import { MAX_CHARACTERS_PER_MEMBER, factions, gameRegions, type CharacterInput, type OwnedCharacter, type PublicCharacter, type Snapshot } from "@/content/legion";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { HttpError } from "@/lib/auth/guard";

/**
 * Personagens cadastrados pelos membros. Nenhum dado vem da NC: tudo é informado pelo jogador.
 * Desenvolvimento usa memória do processo; produção usa portal.characters (db/migrations/002_characters.sql).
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
}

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
});
const toOwned = (r: Row): OwnedCharacter => ({ ...toPublic(r), isPublic: r.isPublic, history: r.history.slice(0, 30) });

export interface CharactersRepo {
  listPublic(): Promise<PublicCharacter[]>;
  listByOwner(ownerId: string): Promise<OwnedCharacter[]>;
  create(ownerId: string, input: CharacterInput): Promise<OwnedCharacter>;
  update(ownerId: string, id: string, input: CharacterInput): Promise<OwnedCharacter>;
  remove(ownerId: string, id: string): Promise<void>;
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
    const row: Row = { ...input, id: randomUUID(), ownerId, createdAt: now, updatedAt: now, history: [{ combatPower: input.combatPower, level: input.level, at: now }] };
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
    Object.assign(row, input, { updatedAt: now });
    if (changed) row.history.unshift({ combatPower: input.combatPower, level: input.level, at: now });
    return toOwned(row);
  },
  async remove(ownerId, id) {
    const row = mem().get(id);
    if (!row || row.ownerId !== ownerId) throw notFound();
    mem().delete(id);
  },
};

/* ───────── PostgreSQL (produção) ───────── */
const pool = db;

const SELECT = `
  select c.id, c.discord_user_id as "ownerId", c.name, c.region, c.server, c.faction, c.class_slug as "classSlug",
         c.level, c.combat_power as "combatPower", c.is_main as "isMain", c.is_public as "isPublic",
         c.created_at as "createdAt", c.updated_at as "updatedAt",
         coalesce((select json_agg(json_build_object('combatPower', s.combat_power, 'level', s.level, 'at', s.recorded_at) order by s.recorded_at desc)
                   from (select * from portal.character_snapshots where character_id = c.id order by recorded_at desc limit 60) s), '[]') as history
  from portal.characters c`;

const fromDb = (r: Record<string, unknown>): Row => ({
  ...(r as unknown as Row),
  createdAt: new Date(r.createdAt as string).toISOString(),
  updatedAt: new Date(r.updatedAt as string).toISOString(),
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
      const cur = await client.query("select combat_power, level from portal.characters where id = $1 and discord_user_id = $2 for update", [id, ownerId]);
      if (!cur.rowCount) throw notFound();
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
};

export const charactersRepo = (): CharactersRepo => (dbConfigured() ? postgresRepo : memoryRepo);

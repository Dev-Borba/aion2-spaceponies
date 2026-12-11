import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";
import { tx } from "@/lib/data/role-panels";

/**
 * Salas de voz temporárias (tabelas temp_voice_configs e temp_voice_channels do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/temp-voice-schema.sql                              → tabelas e limites
 *   - src/modules/discord/temp-voice/temp-voice-runtime.js      → como as salas são criadas e apagadas
 *   - src/modules/discord/temp-voice/temp-voice-controls.js     → botões do painel e /sala
 */

const id = z.string().regex(/^\d{17,20}$/);

/** padrao: canal de criar; clonar: a sala copia o canal de criar; dinamico: sempre uma sala vazia na categoria. */
export const MODOS = ["padrao", "clonar", "dinamico"] as const;
export const tempVoiceSettings = z.object({
  mode: z.enum(MODOS).default("padrao"),
  /** Vazio ou null no tipo dinâmico (sem canal de criar). */
  hubChannelId: z.union([id, z.literal("")]).nullable().transform((v) => v || null),
  categoryId: id.nullable(),
  nameTemplate: z.string().max(400),
  userLimit: z.number().int(),
  enabled: z.boolean(),
  /** Manda os botões de controle no chat de cada sala criada. */
  roomPanel: z.boolean().default(true),
});
export type TempVoiceSettings = z.infer<typeof tempVoiceSettings>;
export const tempVoiceUpdate = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646), settings: tempVoiceSettings });
export type TempVoiceConfig = TempVoiceSettings & { id: string; revision: number; updatedAt: string; panelChannelId: string | null; panelMessageId: string | null };
export type TempRoom = { channelId: string; ownerId: string | null; configId: string | null; createdAt: string; locked: boolean; hidden: boolean };

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

export function validarSalas(s: TempVoiceSettings): TempVoiceSettings {
  if (/[\u0000\r\n\t]/.test(s.nameTemplate)) bad("O nome das salas deve ficar numa linha só.");
  const nameTemplate = s.nameTemplate.trim();
  if (!nameTemplate || nameTemplate.length > 90) bad("O nome das salas deve ter entre 1 e 90 caracteres.");
  if (!Number.isInteger(s.userLimit) || s.userLimit < 0 || s.userLimit > 99) bad("O limite de pessoas vai de 0 (sem limite) a 99.");
  if (s.mode === "dinamico") {
    if (!s.categoryId) bad("Escolha a categoria onde as salas dinâmicas vão ficar.");
    return { ...s, nameTemplate, hubChannelId: null };
  }
  if (!s.hubChannelId) bad("Escolha o canal de criar sala.");
  return { ...s, nameTemplate };
}

/* ───────── Banco ───────── */

type Row = { id: string; mode: TempVoiceSettings["mode"]; hub_channel_id: string | null; category_id: string | null; name_template: string; user_limit: number; enabled: boolean; room_panel: boolean; panel_channel_id: string | null; panel_message_id: string | null; revision: number; updated_at: Date };
const fromRow = (r: Row): TempVoiceConfig => ({
  id: String(r.id),
  mode: r.mode ?? "padrao",
  hubChannelId: r.hub_channel_id,
  categoryId: r.category_id,
  nameTemplate: r.name_template,
  userLimit: r.user_limit,
  enabled: r.enabled,
  roomPanel: r.room_panel,
  panelChannelId: r.panel_channel_id,
  panelMessageId: r.panel_message_id,
  revision: r.revision,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const g = globalThis as unknown as { __mabelSalas?: Map<string, TempVoiceConfig & { guildId: string }>; __mabelSalasSeq?: number; __mabelSalasAbertas?: (TempRoom & { guildId: string })[] };
const mem = () => (g.__mabelSalas ??= new Map());

const audit = (c: PoolClient, guildId: string, actorId: string, action: string, detail: object) =>
  c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, `tempvoice.settings.${action}`, JSON.stringify({ ...detail, via: "portal" })]);

const conflito = () => bad("Esta configuração foi alterada em outra sessão. Recarregue antes de continuar.", 409);
const naoAchou = () => bad("Configuração não encontrada neste servidor.", 404);
const repetido = () => bad("Esse canal já é usado por outra configuração de salas.", 409);

/** 23505 = o canal de criar já está em outra configuração (hub_channel_id é único). 23514 = tipo sem canal/categoria. */
const traduzir = (e: unknown): never => {
  if ((e as { code?: string }).code === "23505") repetido();
  if ((e as { code?: string }).code === "23514") bad("Falta o canal de criar sala ou a categoria para esse tipo de sala.");
  throw e;
};

export async function listTempVoice(guildId: string): Promise<TempVoiceConfig[]> {
  if (!dbConfigured()) return [...mem().values()].filter((c) => c.guildId === guildId);
  const { rows } = await db().query("select * from temp_voice_configs where guild_id = $1 order by id limit 25", [guildId]);
  return rows.map(fromRow);
}

export async function listTempRooms(guildId: string): Promise<TempRoom[]> {
  if (!dbConfigured()) return (g.__mabelSalasAbertas ?? []).filter((r) => r.guildId === guildId);
  const { rows } = await db().query("select channel_id, owner_id, config_id::text as config_id, created_at, locked, hidden from temp_voice_channels where guild_id = $1 order by created_at desc limit 100", [guildId]);
  return rows.map((r: { channel_id: string; owner_id: string | null; config_id: string | null; created_at: Date; locked: boolean; hidden: boolean }) => ({ channelId: r.channel_id, ownerId: r.owner_id, configId: r.config_id, createdAt: new Date(r.created_at).toISOString(), locked: r.locked, hidden: r.hidden }));
}

export async function createTempVoice(guildId: string, actorId: string, s: TempVoiceSettings): Promise<TempVoiceConfig> {
  if (!dbConfigured()) {
    if (s.hubChannelId && [...mem().values()].some((c) => c.hubChannelId === s.hubChannelId)) repetido();
    const novoId = String((g.__mabelSalasSeq = (g.__mabelSalasSeq ?? 0) + 1));
    const novo = { ...s, id: novoId, guildId, revision: 1, updatedAt: new Date().toISOString(), panelChannelId: null, panelMessageId: null };
    mem().set(novoId, novo);
    return novo;
  }
  return tx(async (c) => {
    const { rows } = await c
      .query(
        `insert into temp_voice_configs (guild_id, hub_channel_id, category_id, name_template, user_limit, enabled, room_panel, created_by, updated_by, mode)
         values ($1, $2, $3, $4, $5, $6, $8, $7, $7, $9) returning *`,
        [guildId, s.hubChannelId, s.categoryId, s.nameTemplate, s.userLimit, s.enabled, actorId, s.roomPanel, s.mode],
      )
      .catch(traduzir);
    const criado = fromRow(rows[0]);
    await audit(c, guildId, actorId, "create", { config: criado });
    return criado;
  });
}

export async function updateTempVoice(guildId: string, actorId: string, configId: string, expectedRevision: number, s: TempVoiceSettings): Promise<TempVoiceConfig> {
  if (!dbConfigured()) {
    const cur = mem().get(configId);
    if (!cur || cur.guildId !== guildId) return naoAchou();
    if (cur.revision !== expectedRevision) conflito();
    if (s.hubChannelId && [...mem().values()].some((c) => c.id !== configId && c.hubChannelId === s.hubChannelId)) repetido();
    const next = { ...cur, ...s, revision: cur.revision + 1, updatedAt: new Date().toISOString() };
    mem().set(configId, next);
    return next;
  }
  return tx(async (c) => {
    const { rows } = await c.query("select * from temp_voice_configs where guild_id = $1 and id = $2 for update", [guildId, configId]);
    if (!rows[0]) naoAchou();
    if (rows[0].revision !== expectedRevision) conflito();
    const r = await c
      .query(
        `update temp_voice_configs set hub_channel_id = $3, category_id = $4, name_template = $5, user_limit = $6, enabled = $7,
           room_panel = $9, mode = $10, updated_by = $8, updated_at = now(), revision = revision + 1
         where guild_id = $1 and id = $2 returning *`,
        [guildId, configId, s.hubChannelId, s.categoryId, s.nameTemplate, s.userLimit, s.enabled, actorId, s.roomPanel, s.mode],
      )
      .catch(traduzir);
    const depois = fromRow(r.rows[0]);
    await audit(c, guildId, actorId, "update", { before: fromRow(rows[0]), after: depois });
    return depois;
  });
}

export async function deleteTempVoice(guildId: string, actorId: string, configId: string, expectedRevision: number) {
  if (!dbConfigured()) {
    const cur = mem().get(configId);
    if (!cur || cur.guildId !== guildId) return naoAchou();
    if (cur.revision !== expectedRevision) conflito();
    mem().delete(configId);
    return;
  }
  await tx(async (c) => {
    const { rows } = await c.query("select * from temp_voice_configs where guild_id = $1 and id = $2 for update", [guildId, configId]);
    if (!rows[0]) naoAchou();
    if (rows[0].revision !== expectedRevision) conflito();
    await c.query("delete from temp_voice_configs where guild_id = $1 and id = $2", [guildId, configId]);
    await audit(c, guildId, actorId, "delete", { config: fromRow(rows[0]) });
  });
}

export async function getTempVoice(guildId: string, configId: string): Promise<TempVoiceConfig> {
  if (!dbConfigured()) {
    const cur = mem().get(configId);
    return cur && cur.guildId === guildId ? cur : naoAchou();
  }
  const { rows } = await db().query("select * from temp_voice_configs where guild_id = $1 and id = $2", [guildId, configId]);
  return rows[0] ? fromRow(rows[0]) : naoAchou();
}

/** Guarda onde está o painel fixo com botões (null = sem painel). Não muda a versão da configuração. */
export async function setTempVoicePanel(guildId: string, actorId: string, configId: string, channelId: string | null, messageId: string | null): Promise<TempVoiceConfig> {
  if (!dbConfigured()) {
    const cur = mem().get(configId);
    if (!cur || cur.guildId !== guildId) return naoAchou();
    const next = { ...cur, panelChannelId: channelId, panelMessageId: messageId };
    mem().set(configId, next);
    return next;
  }
  return tx(async (c) => {
    const { rows } = await c.query(
      "update temp_voice_configs set panel_channel_id = $3, panel_message_id = $4 where guild_id = $1 and id = $2 returning *",
      [guildId, configId, channelId, messageId],
    );
    if (!rows[0]) naoAchou();
    await audit(c, guildId, actorId, channelId ? "panel.publish" : "panel.remove", { configId, channelId, messageId });
    return fromRow(rows[0]);
  });
}

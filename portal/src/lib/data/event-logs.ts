import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";
import { tx } from "@/lib/data/role-panels";
import { eventLogTypes } from "@/lib/data/event-log-types";

/**
 * Registros do servidor (tabelas event_log_configs e event_log_config_events do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/event-log-schema.sql                          → tabelas
 *   - src/modules/discord/event-logs/event-logs.js         → catálogo de eventos e regras (validateEventLogSettings)
 *   - src/modules/discord/event-logs/event-log-runtime.js  → o que o bot envia em cada evento
 */

export { eventLogTypes, grupos } from "@/lib/data/event-log-types";

const tipos = eventLogTypes.map((t) => t.eventType) as [string, ...string[]];
const id = z.string().regex(/^\d{17,20}$/);

export const eventLogSettings = z.object({
  name: z.string().max(400),
  defaultChannelId: id.nullable(),
  events: z.array(z.object({ eventType: z.enum(tipos), enabled: z.boolean(), channelId: id.nullable() })).max(100),
});
export type EventLogSettings = z.infer<typeof eventLogSettings>;
export const eventLogUpdate = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646), settings: eventLogSettings });

export type EventLogConfig = EventLogSettings & { id: string; revision: number; updatedAt: string };

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

/** Mesmas regras de validateEventLogSettings. */
export function validarLogs(s: EventLogSettings): EventLogSettings {
  if (s.name.includes("\0")) bad("Informe um nome válido para a configuração.");
  const name = s.name.replace(/\r\n?/g, "\n").trim();
  if (!name || name.length > 100) bad("O nome da configuração deve ter entre 1 e 100 caracteres.");
  if (s.events.length !== eventLogTypes.length) bad("Envie todos os tipos de eventos. Recarregue a página para atualizar o catálogo de logs.");
  const recebidos = new Map<string, EventLogSettings["events"][number]>();
  for (const e of s.events) {
    if (recebidos.has(e.eventType)) bad("A lista contém um evento inválido ou repetido.");
    if (e.enabled && !e.channelId && !s.defaultChannelId) bad(`Escolha um canal padrão ou um canal específico para: ${eventLogTypes.find((t) => t.eventType === e.eventType)!.label}.`);
    recebidos.set(e.eventType, e);
  }
  return { name, defaultChannelId: s.defaultChannelId, events: eventLogTypes.map((t) => recebidos.get(t.eventType)!) };
}

/* ───────── Banco ───────── */

type Row = { id: string; name: string; default_channel_id: string | null; revision: number; updated_at: Date; events: { eventType: string; enabled: boolean; channelId: string | null }[] };

const fromRow = (r: Row): EventLogConfig => {
  const salvos = new Map((r.events ?? []).map((e) => [e.eventType, e]));
  return {
    id: String(r.id),
    name: r.name,
    defaultChannelId: r.default_channel_id,
    revision: r.revision,
    updatedAt: new Date(r.updated_at).toISOString(),
    // Eventos novos ainda não salvos aparecem desligados (igual ao bot).
    events: eventLogTypes.map((t) => ({ eventType: t.eventType, enabled: salvos.get(t.eventType)?.enabled ?? false, channelId: salvos.get(t.eventType)?.channelId ?? null })),
  };
};

const SELECT = `
  select c.*, coalesce((
    select jsonb_agg(jsonb_build_object('eventType', e.event_type, 'enabled', e.enabled, 'channelId', e.channel_id))
    from event_log_config_events e where e.guild_id = c.guild_id and e.config_id = c.id
  ), '[]'::jsonb) as events
  from event_log_configs c`;

const g = globalThis as unknown as { __mabelLogs?: Map<string, EventLogConfig & { guildId: string }>; __mabelLogsSeq?: number };
const mem = () => (g.__mabelLogs ??= new Map());

const audit = (c: PoolClient, guildId: string, actorId: string, action: string, detail: object) =>
  c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, `eventlog.settings.${action}`, JSON.stringify({ ...detail, via: "portal" })]);

async function gravarEventos(c: PoolClient, guildId: string, configId: string, events: EventLogSettings["events"]) {
  await c.query("delete from event_log_config_events where guild_id = $1 and config_id = $2", [guildId, configId]);
  await c.query(
    `insert into event_log_config_events (guild_id, config_id, event_type, enabled, channel_id)
     select $1, $2, e."eventType", e.enabled, e."channelId" from jsonb_to_recordset($3::jsonb) as e("eventType" text, enabled boolean, "channelId" text)`,
    [guildId, configId, JSON.stringify(events)],
  );
}

export async function listEventLogs(guildId: string): Promise<EventLogConfig[]> {
  if (!dbConfigured()) return [...mem().values()].filter((c) => c.guildId === guildId);
  const { rows } = await db().query(`${SELECT} where c.guild_id = $1 order by c.id limit 25`, [guildId]);
  return rows.map(fromRow);
}

export async function createEventLog(guildId: string, actorId: string, s: EventLogSettings): Promise<EventLogConfig> {
  if (!dbConfigured()) {
    const id = String((g.__mabelLogsSeq = (g.__mabelLogsSeq ?? 0) + 1));
    const novo = { ...s, id, guildId, revision: 1, updatedAt: new Date().toISOString() };
    mem().set(id, novo);
    return novo;
  }
  return tx(async (c) => {
    const { rows } = await c.query(
      "insert into event_log_configs (guild_id, name, default_channel_id, created_by, updated_by) values ($1, $2, $3, $4, $4) returning id::text as id",
      [guildId, s.name, s.defaultChannelId, actorId],
    );
    await gravarEventos(c, guildId, rows[0].id, s.events);
    const criado = fromRow((await c.query(`${SELECT} where c.guild_id = $1 and c.id = $2`, [guildId, rows[0].id])).rows[0]);
    await audit(c, guildId, actorId, "create", { config: criado });
    return criado;
  });
}

const conflito = () => bad("Esta configuração foi alterada em outra sessão. Recarregue antes de continuar.", 409);

export async function updateEventLog(guildId: string, actorId: string, configId: string, expectedRevision: number, s: EventLogSettings): Promise<EventLogConfig> {
  if (!dbConfigured()) {
    const cur = mem().get(configId);
    if (!cur || cur.guildId !== guildId) return bad("Configuração de logs não encontrada neste servidor.", 404);
    if (cur.revision !== expectedRevision) conflito();
    const next = { ...cur, ...s, revision: cur.revision + 1, updatedAt: new Date().toISOString() };
    mem().set(configId, next);
    return next;
  }
  return tx(async (c) => {
    const { rows } = await c.query(`${SELECT} where c.guild_id = $1 and c.id = $2 for update of c`, [guildId, configId]);
    if (!rows[0]) bad("Configuração de logs não encontrada neste servidor.", 404);
    if (rows[0].revision !== expectedRevision) conflito();
    const antes = fromRow(rows[0]);
    await c.query("update event_log_configs set name = $3, default_channel_id = $4, updated_by = $5, updated_at = now(), revision = revision + 1 where guild_id = $1 and id = $2", [guildId, configId, s.name, s.defaultChannelId, actorId]);
    await gravarEventos(c, guildId, configId, s.events);
    const depois = fromRow((await c.query(`${SELECT} where c.guild_id = $1 and c.id = $2`, [guildId, configId])).rows[0]);
    await audit(c, guildId, actorId, "update", { before: antes, after: depois });
    return depois;
  });
}

export async function deleteEventLog(guildId: string, actorId: string, configId: string, expectedRevision: number) {
  if (!dbConfigured()) {
    const cur = mem().get(configId);
    if (!cur || cur.guildId !== guildId) return bad("Configuração de logs não encontrada neste servidor.", 404);
    if (cur.revision !== expectedRevision) conflito();
    mem().delete(configId);
    return;
  }
  await tx(async (c) => {
    const { rows } = await c.query(`${SELECT} where c.guild_id = $1 and c.id = $2 for update of c`, [guildId, configId]);
    if (!rows[0]) bad("Configuração de logs não encontrada neste servidor.", 404);
    if (rows[0].revision !== expectedRevision) conflito();
    await c.query("delete from event_log_configs where guild_id = $1 and id = $2", [guildId, configId]);
    await audit(c, guildId, actorId, "delete", { config: fromRow(rows[0]) });
  });
}

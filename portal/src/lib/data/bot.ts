import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";

/**
 * Integração com o bot (aion2-spaceponies) pelo PostgreSQL compartilhado.
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/config/shugo.js          → IDs dos eventos (shugoEventNames) e região 'global-sa'
 *   - src/modules/aion2/shugo/*.js → shugo_schedule_cache.events e shugo_alert_settings
 *   - src/db/index.js (mutate)     → toda alteração grava uma linha em `audit`
 */

export const BOT_SCHEDULE_REGION = "global-sa";

/** Catálogo de eventos do bot, com o ID equivalente na agenda do portal (região SA). */
export const botEvents = [
  { id: "rift", name: "Fenda do Espaço-Tempo", portalId: "sa-rift" },
  { id: "shugo-festival", name: "Festival Shugo", portalId: "sa-shugo" },
  { id: "dimensional-invasion", name: "Invasão Dimensional", portalId: "sa-invasion" },
  { id: "artifact-siege", name: "Cerco do Artefato", portalId: "sa-siege" },
  { id: "siege-bosses", name: "Chefes do Cerco (Tamasa e Argo)", portalId: "sa-executors" },
  { id: "guardian-nahma", name: "Lorde Guardião Nahma", portalId: "sa-nahma" },
  { id: "watcher-kaira", name: "Vigilante Kaira", portalId: "sa-kaira" },
  { id: "daily-reset", name: "Reset diário", portalId: "sa-daily-reset" },
  { id: "weekly-reset", name: "Reset semanal", portalId: "sa-weekly-reset" },
] as const;
export type BotEventId = (typeof botEvents)[number]["id"];
const botEventIds = botEvents.map((e) => e.id) as [BotEventId, ...BotEventId[]];

/* ───────── Agenda (lida do cache que o bot sincroniza) ───────── */

const cachedEvent = z.object({
  eventId: z.string(),
  durationMinutes: z.number().int().min(0),
  timezone: z.string(),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1),
  times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).min(1),
});
export type BotScheduledEvent = z.infer<typeof cachedEvent>;

export async function getBotSchedule(): Promise<{ events: BotScheduledEvent[]; fetchedAt: string } | null> {
  if (!dbConfigured()) return null;
  const r = await db().query("select events, fetched_at from shugo_schedule_cache where region = $1", [BOT_SCHEDULE_REGION]);
  if (!r.rowCount) return null;
  const events = z.array(cachedEvent).parse(r.rows[0].events);
  return { events, fetchedAt: new Date(r.rows[0].fetched_at).toISOString() };
}

/* ───────── Alertas (shugo_alert_settings) ───────── */

const snowflake = z.string().regex(/^\d{17,20}$/);

export const botAlertInput = z
  .object({
    eventId: z.enum(botEventIds),
    enabled: z.boolean(),
    channelId: snowflake.nullable(),
    roleId: snowflake.nullable(),
    leadMinutes: z.number().int().min(0, "Antecedência de 0 a 120 minutos").max(120, "Antecedência de 0 a 120 minutos"),
  })
  .refine((v) => !v.enabled || v.channelId !== null, { message: "Escolha um canal para ativar o alerta.", path: ["channelId"] });
export type BotAlertInput = z.infer<typeof botAlertInput>;
export type BotAlert = BotAlertInput & { name: string; configured: boolean; updatedAt: string | null };

const DEFAULTS = { enabled: false, channelId: null, roleId: null, leadMinutes: 10 } as const;

type Row = { event_id: string; enabled: boolean; channel_id: string | null; role_id: string | null; lead_minutes: number; updated_at: Date };
const g = globalThis as unknown as { __mabelBotAlerts?: Map<string, Row> };
const mem = () => (g.__mabelBotAlerts ??= new Map());

export async function getBotAlerts(guildId: string): Promise<BotAlert[]> {
  const rows: Row[] = dbConfigured()
    ? (await db().query("select event_id, enabled, channel_id, role_id, lead_minutes, updated_at from shugo_alert_settings where guild_id = $1", [guildId])).rows
    : [...mem().entries()].filter(([k]) => k.startsWith(guildId + ":")).map(([, v]) => v);
  const saved = new Map(rows.map((r) => [r.event_id, r]));
  return botEvents.map((e) => {
    const r = saved.get(e.id);
    return {
      eventId: e.id,
      name: e.name,
      configured: Boolean(r),
      enabled: r?.enabled ?? DEFAULTS.enabled,
      channelId: r?.channel_id ?? DEFAULTS.channelId,
      roleId: r?.role_id ?? DEFAULTS.roleId,
      leadMinutes: r?.lead_minutes ?? DEFAULTS.leadMinutes,
      updatedAt: r ? new Date(r.updated_at).toISOString() : null,
    };
  });
}

/** Grava como o bot grava: upsert + linha em `audit`, na mesma transação. */
export async function saveBotAlert(guildId: string, actorId: string, s: BotAlertInput) {
  if (!dbConfigured()) {
    mem().set(`${guildId}:${s.eventId}`, { event_id: s.eventId, enabled: s.enabled, channel_id: s.channelId, role_id: s.roleId, lead_minutes: s.leadMinutes, updated_at: new Date() });
    return;
  }
  const client = await db().connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into shugo_alert_settings (guild_id, event_id, enabled, channel_id, role_id, lead_minutes)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (guild_id, event_id) do update set
         enabled = excluded.enabled, channel_id = excluded.channel_id, role_id = excluded.role_id,
         lead_minutes = excluded.lead_minutes, updated_at = now()`,
      [guildId, s.eventId, s.enabled, s.channelId, s.roleId, s.leadMinutes],
    );
    await client.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [
      guildId,
      actorId,
      "shugo.alert.configure",
      JSON.stringify({ eventId: s.eventId, enabled: s.enabled, channelId: s.channelId, roleId: s.roleId, leadMinutes: s.leadMinutes, via: "portal" }),
    ]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function deleteBotAlert(guildId: string, actorId: string, eventId: BotEventId) {
  if (!dbConfigured()) {
    if (!mem().delete(`${guildId}:${eventId}`)) throw new HttpError(404, "Este alerta não existe mais. Atualize a lista.");
    return;
  }
  const client = await db().connect();
  try {
    await client.query("begin");
    const r = await client.query("delete from shugo_alert_settings where guild_id = $1 and event_id = $2", [guildId, eventId]);
    if (!r.rowCount) throw new HttpError(404, "Este alerta não existe mais. Atualize a lista.");
    await client.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, "shugo.alert.delete", JSON.stringify({ eventId, via: "portal" })]);
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

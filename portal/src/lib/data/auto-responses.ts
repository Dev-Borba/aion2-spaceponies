import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";

/**
 * Respostas automáticas da MABEL (tabela auto_responses do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/auto-response-schema.sql                          → tabela e limites
 *   - src/modules/discord/auto-responses/auto-responses.js     → validação, `revision` e auditoria
 *   - src/modules/discord/auto-responses/auto-response-runtime.js → como a mensagem é comparada
 * O bot lê a tabela a cada mensagem: o que for salvo aqui vale na hora.
 */

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

export const autoResponseSettings = z.object({
  name: z.string().max(400),
  enabled: z.boolean(),
  triggerText: z.string().max(800),
  matchType: z.enum(["exact", "contains"], { message: "Escolha como a mensagem será comparada ao gatilho." }),
  caseSensitive: z.boolean(),
  channelId: z.string().regex(/^\d{17,20}$/, "Canal inválido.").nullable(),
  responseContent: z.string().max(8000),
  replyToMessage: z.boolean(),
  cooldownSeconds: z.number().int().min(5, "Escolha um intervalo entre 5 e 86400 segundos.").max(86400, "Escolha um intervalo entre 5 e 86400 segundos."),
});
export type AutoResponseSettings = z.infer<typeof autoResponseSettings>;

export const autoResponseUpdate = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646), settings: autoResponseSettings });

function texto(value: string, label: string, max: number) {
  if (value.includes("\0")) bad(`${label}: informe um texto válido.`);
  const t = value.replace(/\r\n?/g, "\n").trim();
  if (!t) bad(`${label}: preencha este campo.`);
  if (t.length > max) bad(`${label}: use no máximo ${max} caracteres.`);
  return t;
}

/** Mesmas regras de validateAutoResponseSettings no bot. */
export function validarResposta(s: AutoResponseSettings): AutoResponseSettings {
  return {
    ...s,
    name: texto(s.name, "Nome", 100),
    triggerText: texto(s.triggerText, "Gatilho", 200),
    responseContent: texto(s.responseContent, "Texto da resposta", 2000),
  };
}

export type AutoResponse = AutoResponseSettings & { id: string; revision: number; updatedBy: string; updatedAt: string; createdAt: string };

type Row = {
  id: string;
  name: string;
  enabled: boolean;
  trigger_text: string;
  match_type: "exact" | "contains";
  case_sensitive: boolean;
  channel_id: string | null;
  response_content: string;
  reply_to_message: boolean;
  cooldown_seconds: number;
  revision: number;
  created_by: string;
  updated_by: string;
  created_at: Date;
  updated_at: Date;
};

const fromRow = (r: Row): AutoResponse => ({
  id: String(r.id),
  name: r.name,
  enabled: r.enabled,
  triggerText: r.trigger_text,
  matchType: r.match_type,
  caseSensitive: r.case_sensitive,
  channelId: r.channel_id,
  responseContent: r.response_content,
  replyToMessage: r.reply_to_message,
  cooldownSeconds: r.cooldown_seconds,
  revision: r.revision,
  updatedBy: r.updated_by,
  updatedAt: new Date(r.updated_at).toISOString(),
  createdAt: new Date(r.created_at).toISOString(),
});

const toCols = (s: AutoResponseSettings) => [s.name, s.enabled, s.triggerText, s.matchType, s.caseSensitive, s.channelId, s.responseContent, s.replyToMessage, s.cooldownSeconds];
const COLS = "name, enabled, trigger_text, match_type, case_sensitive, channel_id, response_content, reply_to_message, cooldown_seconds";

/* Modo memória (desenvolvimento sem banco). */
const g = globalThis as unknown as { __mabelAuto?: (Row & { guild_id: string })[]; __mabelAutoSeq?: number };
const mem = () => (g.__mabelAuto ??= []);

const LIMITE = 200;

export async function listAutoResponses(guildId: string): Promise<AutoResponse[]> {
  if (!dbConfigured()) return mem().filter((r) => r.guild_id === guildId).sort((a, b) => Number(b.id) - Number(a.id)).map(fromRow);
  const { rows } = await db().query(`select * from auto_responses where guild_id = $1 order by id desc limit ${LIMITE}`, [guildId]);
  return rows.map(fromRow);
}

async function tx<T>(fn: (c: import("pg").PoolClient) => Promise<T>) {
  const c = await db().connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

const audit = (c: import("pg").PoolClient, guildId: string, actorId: string, action: string, detail: unknown) =>
  c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, action, JSON.stringify(detail)]);

const conflito = (acao: string) => bad(`Outra pessoa alterou esta resposta enquanto você editava. Recarregue antes de ${acao}.`, 409);

export async function createAutoResponse(guildId: string, actorId: string, s: AutoResponseSettings): Promise<AutoResponse> {
  if (!dbConfigured()) {
    const id = String((g.__mabelAutoSeq = (g.__mabelAutoSeq ?? 0) + 1));
    const now = new Date();
    const row = { id, guild_id: guildId, name: s.name, enabled: s.enabled, trigger_text: s.triggerText, match_type: s.matchType, case_sensitive: s.caseSensitive, channel_id: s.channelId, response_content: s.responseContent, reply_to_message: s.replyToMessage, cooldown_seconds: s.cooldownSeconds, revision: 1, created_by: actorId, updated_by: actorId, created_at: now, updated_at: now };
    mem().push(row);
    return fromRow(row);
  }
  return tx(async (c) => {
    const { rows } = await c.query(`insert into auto_responses (guild_id, created_by, updated_by, ${COLS}) values ($1, $2, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning *`, [guildId, actorId, ...toCols(s)]);
    const created = fromRow(rows[0]);
    await audit(c, guildId, actorId, "autoresponse.create", { response: created, via: "portal" });
    return created;
  });
}

export async function updateAutoResponse(guildId: string, actorId: string, id: string, expectedRevision: number, s: AutoResponseSettings): Promise<AutoResponse> {
  if (!dbConfigured()) {
    const r = mem().find((x) => x.guild_id === guildId && x.id === id) ?? bad("Resposta automática não encontrada.", 404);
    if (r.revision !== expectedRevision) conflito("salvar");
    Object.assign(r, { name: s.name, enabled: s.enabled, trigger_text: s.triggerText, match_type: s.matchType, case_sensitive: s.caseSensitive, channel_id: s.channelId, response_content: s.responseContent, reply_to_message: s.replyToMessage, cooldown_seconds: s.cooldownSeconds, revision: r.revision + 1, updated_by: actorId, updated_at: new Date() });
    return fromRow(r);
  }
  return tx(async (c) => {
    const prev = await c.query("select * from auto_responses where guild_id = $1 and id = $2 for update", [guildId, id]);
    if (!prev.rowCount) bad("Resposta automática não encontrada.", 404);
    if (prev.rows[0].revision !== expectedRevision) conflito("salvar");
    const { rows } = await c.query(
      `update auto_responses set name = $5, enabled = $6, trigger_text = $7, match_type = $8, case_sensitive = $9, channel_id = $10,
         response_content = $11, reply_to_message = $12, cooldown_seconds = $13, revision = revision + 1, updated_by = $3, updated_at = now()
       where guild_id = $1 and id = $2 and revision = $4 returning *`,
      [guildId, id, actorId, expectedRevision, ...toCols(s)],
    );
    if (!rows[0]) conflito("salvar");
    const updated = fromRow(rows[0]);
    await audit(c, guildId, actorId, "autoresponse.update", { before: fromRow(prev.rows[0]), after: updated, via: "portal" });
    return updated;
  });
}

export async function deleteAutoResponse(guildId: string, actorId: string, id: string, expectedRevision: number) {
  if (!dbConfigured()) {
    const i = mem().findIndex((x) => x.guild_id === guildId && x.id === id);
    if (i < 0) bad("Resposta automática não encontrada.", 404);
    if (mem()[i].revision !== expectedRevision) conflito("excluir");
    mem().splice(i, 1);
    return;
  }
  await tx(async (c) => {
    const prev = await c.query("select * from auto_responses where guild_id = $1 and id = $2 for update", [guildId, id]);
    if (!prev.rowCount) bad("Resposta automática não encontrada.", 404);
    if (prev.rows[0].revision !== expectedRevision) conflito("excluir");
    const del = await c.query("delete from auto_responses where guild_id = $1 and id = $2 and revision = $3 returning id", [guildId, id, expectedRevision]);
    if (!del.rowCount) conflito("excluir");
    await audit(c, guildId, actorId, "autoresponse.delete", { response: fromRow(prev.rows[0]), via: "portal" });
  });
}

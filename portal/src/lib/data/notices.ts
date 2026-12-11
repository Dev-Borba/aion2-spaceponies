import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";
import { tx } from "@/lib/data/role-panels";

/**
 * Avisos para a administração (tabelas bot_notice_settings e bot_notices do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/notice-schema.sql                     → tabelas
 *   - src/modules/discord/notices/notices.js       → quando e como a MABEL avisa
 */

const id = z.string().regex(/^\d{17,20}$/);
export const noticeSettings = z.object({ enabled: z.boolean(), channelId: id.nullable(), mentionRoleId: id.nullable() });
export type NoticeSettings = z.infer<typeof noticeSettings>;
/** expectedRevision 0 = ainda não existe configuração. */
export const noticeUpdate = z.object({ expectedRevision: z.number().int().min(0).max(2_147_483_646), settings: noticeSettings });
export type NoticeConfig = NoticeSettings & { revision: number };
export type Notice = { id: string; area: string; title: string; message: string; delivered: boolean; createdAt: string };

const g = globalThis as unknown as { __mabelAvisosCfg?: Map<string, NoticeConfig>; __mabelAvisos?: (Notice & { guildId: string })[] };
const vazio = (): NoticeConfig => ({ enabled: true, channelId: null, mentionRoleId: null, revision: 0 });

export async function getNoticeSettings(guildId: string): Promise<NoticeConfig> {
  if (!dbConfigured()) return (g.__mabelAvisosCfg ??= new Map()).get(guildId) ?? vazio();
  const { rows } = await db().query("select enabled, channel_id, mention_role_id, revision from bot_notice_settings where guild_id = $1", [guildId]);
  const r = rows[0];
  return r ? { enabled: r.enabled, channelId: r.channel_id, mentionRoleId: r.mention_role_id, revision: r.revision } : vazio();
}

export async function saveNoticeSettings(guildId: string, actorId: string, expectedRevision: number, s: NoticeSettings): Promise<NoticeConfig> {
  if (s.mentionRoleId === guildId) throw new HttpError(422, "O @everyone não pode ser mencionado nos avisos.");
  if (s.enabled && !s.channelId) throw new HttpError(422, "Escolha o canal de avisos ou desligue os avisos no canal.");
  const conflito = () => {
    throw new HttpError(409, "Outra pessoa mudou os avisos enquanto você editava. Recarregue antes de continuar.");
  };
  if (!dbConfigured()) {
    const m = (g.__mabelAvisosCfg ??= new Map());
    if ((m.get(guildId)?.revision ?? 0) !== expectedRevision) conflito();
    const novo = { ...s, revision: expectedRevision + 1 };
    m.set(guildId, novo);
    return novo;
  }
  return tx(async (c) => {
    const { rows } = await c.query("select enabled, channel_id, mention_role_id, revision from bot_notice_settings where guild_id = $1 for update", [guildId]);
    if ((rows[0]?.revision ?? 0) !== expectedRevision) conflito();
    // Duas pessoas criando ao mesmo tempo: a segunda cai no conflito.
    const r = rows[0]
      ? await c.query(
          "update bot_notice_settings set enabled = $2, channel_id = $3, mention_role_id = $4, updated_by = $5, updated_at = now(), revision = revision + 1 where guild_id = $1 returning revision",
          [guildId, s.enabled, s.channelId, s.mentionRoleId, actorId],
        )
      : await c.query(
          "insert into bot_notice_settings (guild_id, enabled, channel_id, mention_role_id, updated_by) values ($1, $2, $3, $4, $5) on conflict (guild_id) do nothing returning revision",
          [guildId, s.enabled, s.channelId, s.mentionRoleId, actorId],
        );
    if (!r.rows[0]) conflito();
    await c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [
      guildId,
      actorId,
      "notices.settings.update",
      JSON.stringify({ before: rows[0] ?? null, after: s, via: "portal" }),
    ]);
    return { ...s, revision: r.rows[0].revision };
  });
}

const PAGINA = 25;

export async function listNotices(guildId: string, before: string | null): Promise<{ notices: Notice[]; next: string | null }> {
  let lista: Notice[];
  if (!dbConfigured()) {
    lista = (g.__mabelAvisos ?? []).filter((n) => n.guildId === guildId && (!before || BigInt(n.id) < BigInt(before))).sort((a, b) => Number(BigInt(b.id) - BigInt(a.id))).slice(0, PAGINA + 1);
  } else {
    const { rows } = await db().query(
      `select id::text as id, area, title, message, delivered, created_at from bot_notices
        where guild_id = $1 and ($2::bigint is null or id < $2::bigint) order by id desc limit ${PAGINA + 1}`,
      [guildId, before],
    );
    lista = rows.map((r: { id: string; area: string; title: string; message: string; delivered: boolean; created_at: Date }) => ({ id: r.id, area: r.area, title: r.title, message: r.message, delivered: r.delivered, createdAt: new Date(r.created_at).toISOString() }));
  }
  const notices = lista.slice(0, PAGINA);
  return { notices, next: lista.length > PAGINA ? notices[notices.length - 1].id : null };
}

/** Guarda o aviso de teste no histórico (igual ao bot). */
export async function recordTestNotice(guildId: string, delivered: boolean) {
  const n = { area: "test", title: "Aviso de teste", message: "Teste enviado pelo site.", delivered };
  if (!dbConfigured()) {
    const lista = (g.__mabelAvisos ??= []);
    lista.push({ ...n, guildId, id: String(lista.length + 1), createdAt: new Date().toISOString() });
    return;
  }
  await db().query("insert into bot_notices (guild_id, area, title, message, delivered) values ($1, $2, $3, $4, $5)", [guildId, n.area, n.title, n.message, delivered]);
}

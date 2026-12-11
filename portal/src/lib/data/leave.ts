import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";

/**
 * Despedidas da MABEL (tabela leave_settings do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/leave-schema.sql                         → tabela e limites
 *   - src/modules/discord/leave/leave-settings.js     → validação, `revision` e `configured`
 *   - src/modules/discord/leave/leave-message.js      → variáveis e montagem da mensagem
 */

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

const id = z.string().regex(/^\d{17,20}$/);
export const leaveSettings = z.object({
  enabled: z.boolean(),
  channelId: id.nullable(),
  messageContent: z.string().max(8000),
  embedEnabled: z.boolean(),
  embedColor: z.number().int().min(0).max(0xffffff),
  embedTitle: z.string().max(1000),
  embedDescription: z.string().max(16000),
  embedFooter: z.string().max(8000),
  imageUrl: z.string().max(4000).nullable(),
  thumbnailUrl: z.string().max(4000).nullable(),
  showMemberAvatar: z.boolean(),
});
export type LeaveSettings = z.infer<typeof leaveSettings>;
export const leaveSave = z.object({ expectedRevision: z.number().int().min(0).max(2_147_483_646), settings: leaveSettings });

export const leaveDefaults = (): LeaveSettings => ({
  enabled: false,
  channelId: null,
  messageContent: "",
  embedEnabled: true,
  embedColor: 25600,
  embedTitle: "Até a próxima, {nome}!",
  embedDescription: "{nome} saiu do servidor. Agora somos {total_membros} membros.",
  embedFooter: "",
  imageUrl: null,
  thumbnailUrl: null,
  showMemberAvatar: true,
});

// No bot, os textos das despedidas são aparados (trim) ao validar.
function texto(v: string, label: string, max: number) {
  const t = v.replace(/\r\n?/g, "\n").trim();
  if (t.includes("\0") || t.length > max) bad(`${label}: use no máximo ${max} caracteres válidos.`);
  return t;
}

function imagem(v: string | null, label: string) {
  if (v === null) return null;
  const t = texto(v, label, 2048);
  if (!t) return null;
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return bad(`${label}: informe um endereço HTTPS válido.`);
  }
  if (!t.startsWith("https://") || u.protocol !== "https:" || !u.hostname || u.username || u.password) bad(`${label}: use um endereço HTTPS.`);
  return t;
}

/** Mesmas regras de validateLeaveSettings no bot. */
export function validarLeave(s: LeaveSettings): LeaveSettings {
  const v: LeaveSettings = {
    ...s,
    messageContent: texto(s.messageContent, "Mensagem", 2000),
    embedTitle: texto(s.embedTitle, "Título", 256),
    embedDescription: texto(s.embedDescription, "Descrição", 4096),
    embedFooter: texto(s.embedFooter, "Rodapé", 2048),
    imageUrl: imagem(s.imageUrl, "Imagem"),
    thumbnailUrl: imagem(s.thumbnailUrl, "Miniatura"),
  };
  if (v.embedTitle.length + v.embedDescription.length + v.embedFooter.length > 6000) bad("Os textos do embed devem somar no máximo 6000 caracteres.");
  if (v.enabled && !v.channelId) bad("Escolha um canal para ligar as despedidas.");
  if (v.enabled && !v.messageContent && !(v.embedEnabled && (v.embedTitle || v.embedDescription))) bad("Escreva uma mensagem ou preencha o título ou a descrição do embed.");
  return v;
}

export type LeaveState = LeaveSettings & { revision: number; updatedBy: string | null; updatedAt: string | null };

type Row = {
  configured: boolean;
  enabled: boolean;
  channel_id: string | null;
  message_content: string;
  embed_enabled: boolean;
  embed_color: number;
  embed_title: string;
  embed_description: string;
  embed_footer: string;
  image_url: string | null;
  thumbnail_url: string | null;
  show_member_avatar: boolean;
  revision: number;
  updated_by: string;
  updated_at: Date;
};

const fromRow = (r: Row): LeaveState => ({
  // Linha "excluída" no painel antigo (configured = false): mostra os padrões, como o bot.
  ...(r.configured
    ? {
        enabled: r.enabled,
        channelId: r.channel_id,
        messageContent: r.message_content,
        embedEnabled: r.embed_enabled,
        embedColor: r.embed_color,
        embedTitle: r.embed_title,
        embedDescription: r.embed_description,
        embedFooter: r.embed_footer,
        imageUrl: r.image_url,
        thumbnailUrl: r.thumbnail_url,
        showMemberAvatar: r.show_member_avatar,
      }
    : leaveDefaults()),
  revision: r.revision,
  updatedBy: r.updated_by,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const vazio = (): LeaveState => ({ ...leaveDefaults(), revision: 0, updatedBy: null, updatedAt: null });

/* Modo memória (desenvolvimento sem banco). */
const g = globalThis as unknown as { __mabelLeave?: Map<string, LeaveState> };
const mem = () => (g.__mabelLeave ??= new Map());

export async function getLeave(guildId: string): Promise<LeaveState> {
  if (!dbConfigured()) return mem().get(guildId) ?? vazio();
  const { rows } = await db().query("select * from leave_settings where guild_id = $1", [guildId]);
  return rows[0] ? fromRow(rows[0]) : vazio();
}

const conflito = () => bad("Outra pessoa alterou as despedidas enquanto você editava. Recarregue antes de salvar.", 409);
const COLS = "enabled, channel_id, message_content, embed_enabled, embed_color, embed_title, embed_description, embed_footer, image_url, thumbnail_url, show_member_avatar";
const vals = (s: LeaveSettings) => [s.enabled, s.channelId, s.messageContent, s.embedEnabled, s.embedColor, s.embedTitle, s.embedDescription, s.embedFooter, s.imageUrl, s.thumbnailUrl, s.showMemberAvatar];

export async function saveLeave(guildId: string, actorId: string, expectedRevision: number, s: LeaveSettings): Promise<LeaveState> {
  if (!dbConfigured()) {
    const cur = mem().get(guildId) ?? vazio();
    if (cur.revision !== expectedRevision) conflito();
    const next = { ...s, revision: cur.revision + 1, updatedBy: actorId, updatedAt: new Date().toISOString() };
    mem().set(guildId, next);
    return next;
  }
  const c = await db().connect();
  try {
    await c.query("begin");
    let row: Row | undefined;
    let action = "leave.settings.update";
    if (expectedRevision === 0) {
      // Primeira configuração: se outra pessoa criou ao mesmo tempo, nada é gravado.
      const r = await c.query(
        `insert into leave_settings (guild_id, created_by, updated_by, configured, ${COLS})
         values ($1, $2, $2, true, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         on conflict (guild_id) do nothing returning *`,
        [guildId, actorId, ...vals(s)],
      );
      row = r.rows[0];
      if (!row) conflito();
      action = "leave.settings.create";
    } else {
      const cur = await c.query("select revision, configured from leave_settings where guild_id = $1 for update", [guildId]);
      if (!cur.rows[0] || cur.rows[0].revision !== expectedRevision) conflito();
      if (!cur.rows[0].configured) action = "leave.settings.create";
      const r = await c.query(
        `update leave_settings set enabled = $3, channel_id = $4, message_content = $5, embed_enabled = $6, embed_color = $7, embed_title = $8,
           embed_description = $9, embed_footer = $10, image_url = $11, thumbnail_url = $12, show_member_avatar = $13,
           created_by = case when configured then created_by else $2 end, created_at = case when configured then created_at else now() end,
           configured = true, updated_by = $2, updated_at = now(), revision = revision + 1
         where guild_id = $1 returning *`,
        [guildId, actorId, ...vals(s)],
      );
      row = r.rows[0];
    }
    const saved = fromRow(row!);
    await c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, action, JSON.stringify({ guildId, ...saved, via: "portal" })]);
    await c.query("commit");
    return saved;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

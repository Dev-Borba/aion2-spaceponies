import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/auth/guard";
import { botWrite, DiscordWriteError } from "@/lib/auth/discord";
import { db, dbConfigured } from "@/lib/db";
import { audit, imagem, texto, tx } from "@/lib/data/role-panels";

/**
 * Anúncios (tabela announcements do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/announcement-schema.sql                                → colunas e limites
 *   - src/modules/discord/announcements/announcement-scheduler.js   → formato da mensagem e envio dos agendados
 * O site publica na hora com o token do bot. Agendado = rascunho com scheduled_at; o bot publica no horário.
 */

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

const snowflake = z.string().regex(/^\d{17,20}$/);
export const announcementInput = z.object({
  name: z.string().max(400),
  publishChannelId: snowflake.nullable(),
  mentionRoleId: snowflake.nullable(),
  messageContent: z.string().max(8000),
  embedEnabled: z.boolean(),
  embedTitle: z.string().max(1000),
  embedDescription: z.string().max(16000),
  embedColor: z.number().int().min(0).max(0xffffff),
  embedImageUrl: z.string().max(4000).nullable(),
  embedThumbnailUrl: z.string().max(4000).nullable(),
  embedFooterText: z.string().max(8000).nullable(),
  embedFooterIconUrl: z.string().max(4000).nullable(),
});
export type AnnouncementInput = z.infer<typeof announcementInput>;
const revisao = z.number().int().min(1).max(2_147_483_646);
export const announcementUpdate = z.object({ expectedRevision: revisao, announcement: announcementInput });
export const revisionBody = z.object({ expectedRevision: revisao });
export const scheduleBody = z.object({ expectedRevision: revisao, at: z.string().max(40) });

export type Announcement = AnnouncementInput & {
  id: string;
  state: "draft" | "published" | "archived";
  publishedChannelId: string | null;
  publishedMessageId: string | null;
  publishedAt: string | null;
  scheduledAt: string | null;
  lastError: string | null;
  revision: number;
  updatedAt: string;
};

/** Até quando dá para agendar. */
export const AGENDA_MAXIMA_DIAS = 60;
/** Espaço da menção no começo do texto. */
const ESPACO_MENCAO = 30;

/* ───────── Validação ───────── */

export function validarAnuncio(a: AnnouncementInput): AnnouncementInput {
  const embedFooterText = a.embedFooterText === null ? null : texto(a.embedFooterText, "Texto do rodapé", 2048, false) || null;
  const embedFooterIconUrl = imagem(a.embedFooterIconUrl, "Ícone do rodapé");
  if (embedFooterIconUrl && !embedFooterText) bad("Preencha o texto do rodapé para usar um ícone nele.");
  const v: AnnouncementInput = {
    ...a,
    name: texto(a.name, "Nome do anúncio", 100),
    messageContent: texto(a.messageContent, "Texto da mensagem", 2000 - ESPACO_MENCAO, false),
    embedTitle: texto(a.embedTitle, "Título", 256, false),
    embedDescription: texto(a.embedDescription, "Descrição", 4096, false),
    embedImageUrl: imagem(a.embedImageUrl, "Imagem principal"),
    embedThumbnailUrl: imagem(a.embedThumbnailUrl, "Miniatura"),
    embedFooterText,
    embedFooterIconUrl,
  };
  if (v.embedTitle.length + v.embedDescription.length + (embedFooterText?.length ?? 0) > 6000) bad("O título, a descrição e o rodapé juntos podem ter no máximo 6000 caracteres.");
  return v;
}

/** Tem algo para mostrar? (mesma regra do CHECK announcements_published_settings) */
function temConteudo(a: AnnouncementInput) {
  return Boolean(a.messageContent.trim() || (a.embedEnabled && (a.embedTitle.trim() || a.embedDescription.trim() || a.embedImageUrl || a.embedThumbnailUrl)));
}

function prontoParaEnviar(a: AnnouncementInput) {
  if (!a.publishChannelId) bad("Escolha o canal do anúncio.");
  if (!temConteudo(a)) bad("Escreva o texto da mensagem ou preencha o quadro (título, descrição ou imagem).");
}

/* ───────── Mensagem do Discord (igual ao announcement-scheduler.js) ───────── */

export function mensagemDoAnuncio(a: AnnouncementInput, guildId: string) {
  const mencao = a.mentionRoleId ? (a.mentionRoleId === guildId ? "@everyone" : `<@&${a.mentionRoleId}>`) : "";
  const content = [mencao, a.messageContent.trim()].filter(Boolean).join("\n");
  const embeds: Record<string, unknown>[] = [];
  if (a.embedEnabled) {
    const embed: Record<string, unknown> = { color: a.embedColor };
    if (a.embedTitle.trim()) embed.title = a.embedTitle;
    if (a.embedDescription.trim()) embed.description = a.embedDescription;
    if (a.embedImageUrl) embed.image = { url: a.embedImageUrl };
    if (a.embedThumbnailUrl) embed.thumbnail = { url: a.embedThumbnailUrl };
    if (a.embedFooterText) embed.footer = { text: a.embedFooterText, ...(a.embedFooterIconUrl ? { icon_url: a.embedFooterIconUrl } : {}) };
    if (Object.keys(embed).length > 1) embeds.push(embed);
  }
  const allowed_mentions = !a.mentionRoleId ? { parse: [] } : a.mentionRoleId === guildId ? { parse: ["everyone"] } : { parse: [], roles: [a.mentionRoleId] };
  return { content, embeds, allowed_mentions };
}

function erroDiscord(e: unknown): never {
  if (e instanceof DiscordWriteError) {
    if (e.status === 403 || e.code === 50001 || e.code === 50013) bad("A MABEL não tem permissão nesse canal. Ela precisa de Ver canal, Enviar mensagens e Inserir links.");
    if (e.code === 10003) bad("Esse canal não existe mais. Escolha outro.");
    if (e.status === 400) bad("O Discord recusou a mensagem. Confira os links das imagens e os textos.");
  }
  throw new HttpError(502, "Não consegui falar com o Discord agora. Tente de novo em instantes.");
}

type Publicacao = { publishChannelId: string | null; publishedChannelId: string | null; publishedMessageId: string | null };

/** Envia: edita a mensagem no mesmo canal, ou posta no canal novo e apaga a antiga. */
async function enviar(p: Publicacao, corpo: unknown, editar: boolean): Promise<{ channelId: string; messageId: string }> {
  if (editar && p.publishedMessageId && p.publishedChannelId && p.publishedChannelId === p.publishChannelId) {
    try {
      await botWrite("PATCH", `/channels/${p.publishedChannelId}/messages/${p.publishedMessageId}`, corpo);
      return { channelId: p.publishedChannelId, messageId: p.publishedMessageId };
    } catch (e) {
      // Apagaram a mensagem no Discord: publica de novo abaixo.
      if (!(e instanceof DiscordWriteError && e.code === 10008)) erroDiscord(e);
    }
  }
  let msg: { id: string } | null = null;
  try {
    msg = await botWrite<{ id: string }>("POST", `/channels/${p.publishChannelId}/messages`, corpo);
  } catch (e) {
    erroDiscord(e);
  }
  if (p.publishedMessageId && p.publishedChannelId && p.publishedChannelId !== p.publishChannelId)
    await botWrite("DELETE", `/channels/${p.publishedChannelId}/messages/${p.publishedMessageId}`).catch(() => {});
  return { channelId: p.publishChannelId!, messageId: msg!.id };
}

const apagarMensagem = (p: Publicacao) =>
  p.publishedChannelId && p.publishedMessageId
    ? botWrite("DELETE", `/channels/${p.publishedChannelId}/messages/${p.publishedMessageId}`).then(
        () => {},
        (e) => {
          if (!(e instanceof DiscordWriteError && e.code === 10008)) erroDiscord(e);
        },
      )
    : Promise.resolve();

/** Lê a data do agendamento (ISO com fuso) e confere o intervalo. */
export function lerHorario(at: string) {
  const t = Date.parse(at);
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(at) || !Number.isFinite(t)) bad("Data inválida. Escolha o dia e a hora de novo.");
  if (t < Date.now() + 60_000) bad("Escolha um horário pelo menos 1 minuto no futuro.");
  if (t > Date.now() + AGENDA_MAXIMA_DIAS * 86_400_000) bad(`Escolha um horário dentro dos próximos ${AGENDA_MAXIMA_DIAS} dias.`);
  return new Date(t);
}

/* ───────── Banco ───────── */

type Row = {
  id: string;
  name: string;
  publish_channel_id: string | null;
  mention_role_id: string | null;
  message_content: string;
  embed_enabled: boolean;
  embed_title: string;
  embed_description: string;
  embed_color: number;
  embed_image_url: string | null;
  embed_thumbnail_url: string | null;
  embed_footer_text: string | null;
  embed_footer_icon_url: string | null;
  state: Announcement["state"];
  published_channel_id: string | null;
  published_message_id: string | null;
  published_at: Date | null;
  scheduled_at: Date | null;
  last_error: string | null;
  revision: number;
  updated_at: Date;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
const fromRow = (r: Row): Announcement => ({
  id: String(r.id),
  name: r.name,
  publishChannelId: r.publish_channel_id,
  mentionRoleId: r.mention_role_id,
  messageContent: r.message_content,
  embedEnabled: r.embed_enabled,
  embedTitle: r.embed_title,
  embedDescription: r.embed_description,
  embedColor: r.embed_color,
  embedImageUrl: r.embed_image_url,
  embedThumbnailUrl: r.embed_thumbnail_url,
  embedFooterText: r.embed_footer_text,
  embedFooterIconUrl: r.embed_footer_icon_url,
  state: r.state,
  publishedChannelId: r.published_channel_id,
  publishedMessageId: r.published_message_id,
  publishedAt: iso(r.published_at),
  scheduledAt: iso(r.scheduled_at),
  lastError: r.last_error,
  revision: r.revision,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const COLS = `id::text as id, name, publish_channel_id, mention_role_id, message_content, embed_enabled, embed_title, embed_description, embed_color,
  embed_image_url, embed_thumbnail_url, embed_footer_text, embed_footer_icon_url, state, published_channel_id, published_message_id,
  published_at, scheduled_at, last_error, revision, updated_at`;

const campos = (a: AnnouncementInput) => [a.name, a.publishChannelId, a.mentionRoleId, a.messageContent, a.embedEnabled, a.embedTitle, a.embedDescription, a.embedColor, a.embedImageUrl, a.embedThumbnailUrl, a.embedFooterText, a.embedFooterIconUrl];

/* Modo memória (desenvolvimento sem banco nem token). */
type Mem = Announcement & { guildId: string };
const g = globalThis as unknown as { __mabelAnuncios?: Map<string, Mem>; __mabelAnunciosSeq?: number };
const mem = () => (g.__mabelAnuncios ??= new Map());
function memPegar(guildId: string, id: string, expectedRevision: number) {
  const cur = mem().get(id);
  if (!cur || cur.guildId !== guildId) return bad("Anúncio não encontrado.", 404);
  if (cur.revision !== expectedRevision) conflito();
  return cur;
}
function memGravar(cur: Mem, mudancas: Partial<Mem>) {
  const next = { ...cur, ...mudancas, revision: cur.revision + 1, updatedAt: new Date().toISOString() };
  mem().set(cur.id, next);
  return next;
}

const conflito = () => bad("Outra pessoa (ou a própria MABEL, no horário agendado) alterou este anúncio enquanto você editava. Recarregue antes de continuar.", 409);

export async function listAnnouncements(guildId: string): Promise<Announcement[]> {
  if (!dbConfigured()) return [...mem().values()].filter((a) => a.guildId === guildId).sort((a, b) => Number(b.id) - Number(a.id));
  const { rows } = await db().query(`select ${COLS} from announcements where guild_id = $1 and state <> 'archived' order by id desc limit 100`, [guildId]);
  return rows.map(fromRow);
}

async function travar(c: PoolClient, guildId: string, id: string, expectedRevision: number) {
  const { rows } = await c.query(`select ${COLS} from announcements where guild_id = $1 and id = $2 for update`, [guildId, id]);
  if (!rows[0]) bad("Anúncio não encontrado.", 404);
  if (rows[0].revision !== expectedRevision) conflito();
  return fromRow(rows[0]);
}

const reler = async (c: PoolClient, guildId: string, id: string) => fromRow((await c.query(`select ${COLS} from announcements where guild_id = $1 and id = $2`, [guildId, id])).rows[0]);

export async function createAnnouncement(guildId: string, actorId: string, a: AnnouncementInput): Promise<Announcement> {
  if (!dbConfigured()) {
    const id = String((g.__mabelAnunciosSeq = (g.__mabelAnunciosSeq ?? 0) + 1));
    const novo: Mem = { ...a, id, guildId, state: "draft", publishedChannelId: null, publishedMessageId: null, publishedAt: null, scheduledAt: null, lastError: null, revision: 1, updatedAt: new Date().toISOString() };
    mem().set(id, novo);
    return novo;
  }
  return tx(async (c) => {
    const { rows } = await c.query(
      `insert into announcements (guild_id, name, publish_channel_id, mention_role_id, message_content, embed_enabled, embed_title, embed_description, embed_color,
         embed_image_url, embed_thumbnail_url, embed_footer_text, embed_footer_icon_url, created_by, updated_by, state, revision)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14, 'draft', 1) returning id::text as id`,
      [guildId, ...campos(a), actorId],
    );
    const criado = await reler(c, guildId, rows[0].id);
    await audit(c, guildId, actorId, "announcement.create", { announcement: criado });
    return criado;
  });
}

/** Salva. Se já está no Discord, a mensagem é atualizada junto; se está agendado, confere se ainda dá para enviar. */
export async function updateAnnouncement(guildId: string, actorId: string, id: string, expectedRevision: number, a: AnnouncementInput): Promise<Announcement> {
  if (!dbConfigured()) {
    const cur = memPegar(guildId, id, expectedRevision);
    if (cur.state === "published" || cur.scheduledAt) prontoParaEnviar(a);
    return memGravar(cur, { ...a, ...(cur.state === "published" ? { publishedChannelId: a.publishChannelId } : {}) });
  }
  return tx(async (c) => {
    const antes = await travar(c, guildId, id, expectedRevision);
    let pub = { channelId: antes.publishedChannelId, messageId: antes.publishedMessageId };
    if (antes.state === "published" || antes.scheduledAt) prontoParaEnviar(a);
    if (antes.state === "published") pub = await enviar({ ...antes, publishChannelId: a.publishChannelId }, mensagemDoAnuncio(a, guildId), true);
    await c.query(
      `update announcements set name = $3, publish_channel_id = $4, mention_role_id = $5, message_content = $6, embed_enabled = $7, embed_title = $8,
         embed_description = $9, embed_color = $10, embed_image_url = $11, embed_thumbnail_url = $12, embed_footer_text = $13, embed_footer_icon_url = $14,
         published_channel_id = $15, published_message_id = $16, updated_by = $17, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, id, ...campos(a), pub.channelId, pub.messageId, actorId],
    );
    const depois = await reler(c, guildId, id);
    await audit(c, guildId, actorId, "announcement.update", { before: antes, after: depois });
    return depois;
  });
}

/** Publica agora (e cancela o agendamento, se houver). */
export async function publishAnnouncement(guildId: string, actorId: string, id: string, expectedRevision: number): Promise<Announcement> {
  if (!dbConfigured()) {
    const cur = memPegar(guildId, id, expectedRevision);
    if (cur.state === "published") bad("Este anúncio já está no Discord.", 409);
    prontoParaEnviar(cur);
    return memGravar(cur, { state: "published", publishedChannelId: cur.publishChannelId, publishedMessageId: String(Date.now()), publishedAt: new Date().toISOString(), scheduledAt: null, lastError: null });
  }
  return tx(async (c) => {
    const a = await travar(c, guildId, id, expectedRevision);
    if (a.state === "published") bad("Este anúncio já está no Discord.", 409);
    prontoParaEnviar(a);
    const pub = await enviar({ publishChannelId: a.publishChannelId, publishedChannelId: null, publishedMessageId: null }, mensagemDoAnuncio(a, guildId), false);
    await c.query(
      `update announcements set state = 'published', published_channel_id = $3, published_message_id = $4, published_at = now(), scheduled_at = null,
         send_attempts = 0, last_error = null, updated_by = $5, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, id, pub.channelId, pub.messageId, actorId],
    );
    await audit(c, guildId, actorId, "announcement.publish", { announcementId: id, channelId: pub.channelId, messageId: pub.messageId });
    return reler(c, guildId, id);
  });
}

/** Apaga a mensagem do Discord; o anúncio volta a ser rascunho. */
export async function unpublishAnnouncement(guildId: string, actorId: string, id: string, expectedRevision: number): Promise<Announcement> {
  if (!dbConfigured()) {
    const cur = memPegar(guildId, id, expectedRevision);
    return memGravar(cur, { state: "draft", publishedChannelId: null, publishedMessageId: null, publishedAt: null });
  }
  return tx(async (c) => {
    const a = await travar(c, guildId, id, expectedRevision);
    if (a.state !== "published") bad("Este anúncio não está no Discord.", 409);
    await apagarMensagem(a);
    await c.query(
      `update announcements set state = 'draft', published_channel_id = null, published_message_id = null, published_at = null,
         updated_by = $3, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, id, actorId],
    );
    await audit(c, guildId, actorId, "announcement.unpublish", { announcementId: id, channelId: a.publishedChannelId, messageId: a.publishedMessageId });
    return reler(c, guildId, id);
  });
}

/** Agenda (ou muda o horário). `quando` já validado por lerHorario. */
export async function scheduleAnnouncement(guildId: string, actorId: string, id: string, expectedRevision: number, quando: Date): Promise<Announcement> {
  if (!dbConfigured()) {
    const cur = memPegar(guildId, id, expectedRevision);
    if (cur.state === "published") bad("Este anúncio já está no Discord.", 409);
    prontoParaEnviar(cur);
    return memGravar(cur, { scheduledAt: quando.toISOString(), lastError: null });
  }
  return tx(async (c) => {
    const a = await travar(c, guildId, id, expectedRevision);
    if (a.state === "published") bad("Este anúncio já está no Discord.", 409);
    prontoParaEnviar(a);
    await c.query(
      `update announcements set scheduled_at = $3, send_attempts = 0, last_error = null, updated_by = $4, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, id, quando, actorId],
    );
    await audit(c, guildId, actorId, "announcement.schedule", { announcementId: id, at: quando.toISOString(), before: a.scheduledAt });
    return reler(c, guildId, id);
  });
}

export async function unscheduleAnnouncement(guildId: string, actorId: string, id: string, expectedRevision: number): Promise<Announcement> {
  if (!dbConfigured()) {
    const cur = memPegar(guildId, id, expectedRevision);
    return memGravar(cur, { scheduledAt: null });
  }
  return tx(async (c) => {
    const a = await travar(c, guildId, id, expectedRevision);
    if (!a.scheduledAt) bad("Este anúncio não está agendado.", 409);
    await c.query(
      `update announcements set scheduled_at = null, send_attempts = 0, updated_by = $3, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, id, actorId],
    );
    await audit(c, guildId, actorId, "announcement.unschedule", { announcementId: id, at: a.scheduledAt });
    return reler(c, guildId, id);
  });
}

/** Exclui; se estava no Discord, apaga a mensagem também. */
export async function deleteAnnouncement(guildId: string, actorId: string, id: string, expectedRevision: number) {
  if (!dbConfigured()) {
    memPegar(guildId, id, expectedRevision);
    mem().delete(id);
    return;
  }
  await tx(async (c) => {
    const a = await travar(c, guildId, id, expectedRevision);
    if (a.state === "published") await apagarMensagem(a);
    await c.query("delete from announcements where guild_id = $1 and id = $2", [guildId, id]);
    await audit(c, guildId, actorId, "announcement.delete", { announcement: a });
  });
}

import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/auth/guard";
import { botWrite, DiscordWriteError } from "@/lib/auth/discord";
import { db, dbConfigured } from "@/lib/db";
import { emojiServidor } from "@/lib/data/sorteios";

/**
 * Painéis de cargos por botões (tabelas role_panels e role_panel_options do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/role-panel-schema.sql                          → tabelas e limites
 *   - src/modules/discord/roles/role-panel-validation.js    → regras dos campos
 *   - src/modules/discord/roles/role-panel-buttons.js       → custom_id dos botões e o que o clique faz
 * O site publica a mensagem no Discord com o token do bot; o bot só responde aos cliques.
 */

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

const id = z.string().regex(/^\d{17,20}$/);
export const panelOption = z.object({
  label: z.string().max(400),
  emoji: z.string().max(200),
  buttonStyle: z.number().int().min(1).max(4),
  roleId: id,
});
export const panelInput = z.object({
  name: z.string().max(400),
  title: z.string().max(1000),
  description: z.string().max(16000),
  embedColor: z.number().int().min(0).max(0xffffff),
  embedImageUrl: z.string().max(4000).nullable(),
  embedThumbnailUrl: z.string().max(4000).nullable(),
  embedFooterText: z.string().max(8000).nullable(),
  embedFooterIconUrl: z.string().max(4000).nullable(),
  publishChannelId: id.nullable(),
  selectionMode: z.enum(["multiple", "single"]),
  allowRemoval: z.boolean(),
  options: z.array(panelOption).max(5, "Um painel pode ter até cinco botões."),
});
export type PanelInput = z.infer<typeof panelInput>;
export const panelUpdate = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646), panel: panelInput });

export type Panel = PanelInput & {
  id: string;
  state: "draft" | "published" | "archived";
  publishedChannelId: string | null;
  publishedMessageId: string | null;
  revision: number;
  updatedAt: string;
};

/* ───────── Validação (mesmas regras de role-panel-validation.js) ───────── */

const emojiUnico = new RegExp("^\\p{RGI_Emoji}$", "v");

export function texto(v: string, label: string, max: number, obrigatorio = true) {
  if (v.includes("\0")) bad(`${label}: informe um texto válido.`);
  const t = v.replace(/\r\n?/g, "\n").trim();
  if (obrigatorio && !t) bad(`${label}: este campo é obrigatório.`);
  if (t.length > max) bad(`${label}: use no máximo ${max} caracteres.`);
  return t;
}

export function imagem(v: string | null, label: string) {
  if (v === null || !v.trim()) return null;
  const t = v.trim();
  if (t.length > 2048 || /[\u0000- \u007f]/u.test(t)) bad(`${label}: use um endereço HTTPS válido, sem espaços.`);
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return bad(`${label}: informe um endereço válido.`);
  }
  if (u.protocol !== "https:" || !u.hostname || u.username || u.password || u.href.length > 2048) bad(`${label}: use um endereço HTTPS.`);
  return u.href;
}

export function validarEmoji(e: string, n: string, emojisDoServidor: string[] | null) {
  const emoji = e.trim();
  const custom = emojiServidor.exec(emoji);
  if (emoji && !custom && (emoji.length > 32 || !emojiUnico.test(emoji))) bad(`${n}: escolha um único emoji ou deixe sem emoji.`);
  if (custom && emojisDoServidor && !emojisDoServidor.includes(custom[3])) bad(`${n}: esse emoji não pertence a este servidor.`);
  return emoji;
}

/** Título, descrição e rodapé da mensagem (mesmas regras nos painéis de cargos e de tickets). */
export function validarEmbed<T extends { title: string; description: string; embedImageUrl: string | null; embedThumbnailUrl: string | null; embedFooterText: string | null; embedFooterIconUrl: string | null }>(p: T): T {
  const embedFooterText = p.embedFooterText === null ? null : texto(p.embedFooterText, "Texto do rodapé", 2048, false) || null;
  const embedFooterIconUrl = imagem(p.embedFooterIconUrl, "Ícone do rodapé");
  if (embedFooterIconUrl && !embedFooterText) bad("Preencha o texto do rodapé para usar um ícone nele.");
  const v = {
    ...p,
    title: texto(p.title, "Título", 256),
    description: texto(p.description, "Descrição", 4096, false),
    embedImageUrl: imagem(p.embedImageUrl, "Imagem principal"),
    embedThumbnailUrl: imagem(p.embedThumbnailUrl, "Miniatura"),
    embedFooterText,
    embedFooterIconUrl,
  };
  if (v.title.length + v.description.length + (embedFooterText?.length ?? 0) > 6000) bad("O título, a descrição e o rodapé juntos podem ter no máximo 6000 caracteres.");
  return v;
}

/** `emojisDoServidor`: IDs dos emojis do servidor (null = não conferir, sem token). */
export function validarPainel(p: PanelInput, guildId: string, emojisDoServidor: string[] | null): PanelInput {
  const v: PanelInput = { ...validarEmbed(p), name: texto(p.name, "Nome do painel", 100), options: [] };
  const cargos = new Set<string>();
  v.options = p.options.map((o, i) => {
    const n = `Botão ${i + 1}`;
    if (o.roleId === guildId) bad(`${n}: o cargo @everyone não pode ser usado.`);
    if (cargos.has(o.roleId)) bad("Escolha um cargo diferente para cada botão do painel.");
    cargos.add(o.roleId);
    const emoji = validarEmoji(o.emoji, n, emojisDoServidor);
    return { label: texto(o.label, `${n} — texto`, 80), emoji, buttonStyle: o.buttonStyle, roleId: o.roleId };
  });
  return v;
}

/* ───────── Mensagem do Discord ───────── */

/** Mesmo formato de custom_id que o bot espera (role-panel-buttons.js). */
export const roleButtonId = (panelId: string, roleId: string) => `mabel:cargo:${panelId}:${roleId}`;

export function emojiDoBotao(e: string) {
  if (!e) return undefined;
  const c = emojiServidor.exec(e);
  return c ? { id: c[3], name: c[2], animated: c[1] === "a" } : { name: e };
}

export function embedDoPainel(p: Pick<Panel, "title" | "description" | "embedColor" | "embedImageUrl" | "embedThumbnailUrl" | "embedFooterText" | "embedFooterIconUrl">) {
  const embed: Record<string, unknown> = { title: p.title, color: p.embedColor };
  if (p.description) embed.description = p.description;
  if (p.embedImageUrl) embed.image = { url: p.embedImageUrl };
  if (p.embedThumbnailUrl) embed.thumbnail = { url: p.embedThumbnailUrl };
  if (p.embedFooterText) embed.footer = { text: p.embedFooterText, ...(p.embedFooterIconUrl ? { icon_url: p.embedFooterIconUrl } : {}) };
  return embed;
}

export function mensagemDoPainel(p: Panel) {
  return {
    embeds: [embedDoPainel(p)],
    components: [
      {
        type: 1,
        components: p.options.map((o) => ({ type: 2, style: o.buttonStyle, label: o.label, emoji: emojiDoBotao(o.emoji), custom_id: roleButtonId(p.id, o.roleId) })),
      },
    ],
    allowed_mentions: { parse: [] },
  };
}

export function erroDiscord(e: unknown): never {
  if (e instanceof DiscordWriteError) {
    if (e.status === 403 || e.code === 50001 || e.code === 50013)
      bad("A MABEL não tem permissão nesse canal. Ela precisa de Ver canal, Enviar mensagens e Inserir links.", 422);
    if (e.code === 10003) bad("Esse canal não existe mais. Escolha outro.", 422);
    if (e.status === 400) bad("O Discord recusou a mensagem. Confira os emojis, os links das imagens e os textos dos botões.", 422);
  }
  throw new HttpError(502, "Não consegui falar com o Discord agora. Tente de novo em instantes.");
}

/* ───────── Banco ───────── */

type Row = {
  id: string;
  name: string;
  title: string;
  description: string;
  embed_color: number;
  embed_image_url: string | null;
  embed_thumbnail_url: string | null;
  embed_footer_text: string | null;
  embed_footer_icon_url: string | null;
  publish_channel_id: string | null;
  selection_mode: "multiple" | "single";
  allow_removal: boolean;
  state: Panel["state"];
  published_channel_id: string | null;
  published_message_id: string | null;
  revision: number;
  updated_at: Date;
  options: { label: string; emoji: string | null; buttonStyle: number; roleId: string | null }[] | null;
};

const fromRow = (r: Row): Panel => ({
  id: String(r.id),
  name: r.name,
  title: r.title,
  description: r.description,
  embedColor: r.embed_color,
  embedImageUrl: r.embed_image_url,
  embedThumbnailUrl: r.embed_thumbnail_url,
  embedFooterText: r.embed_footer_text,
  embedFooterIconUrl: r.embed_footer_icon_url,
  publishChannelId: r.publish_channel_id,
  selectionMode: r.selection_mode,
  allowRemoval: r.allow_removal,
  // Rascunhos antigos podem ter botão sem cargo; o editor pede para escolher.
  options: (r.options ?? []).map((o) => ({ label: o.label, emoji: o.emoji ?? "", buttonStyle: o.buttonStyle, roleId: o.roleId ?? "" })),
  state: r.state,
  publishedChannelId: r.published_channel_id,
  publishedMessageId: r.published_message_id,
  revision: r.revision,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const SELECT = `
  select p.*, (
    select json_agg(json_build_object('label', o.label, 'emoji', o.emoji, 'buttonStyle', o.button_style, 'roleId', o.role_id) order by o.position)
    from role_panel_options o where o.guild_id = p.guild_id and o.panel_id = p.id
  ) as options
  from role_panels p`;

/* Modo memória (desenvolvimento sem banco nem token). */
const g = globalThis as unknown as { __mabelPaineis?: Map<string, Panel & { guildId: string }>; __mabelPaineisSeq?: number };
const mem = () => (g.__mabelPaineis ??= new Map());

export async function listPanels(guildId: string): Promise<Panel[]> {
  if (!dbConfigured()) return [...mem().values()].filter((p) => p.guildId === guildId).sort((a, b) => Number(b.id) - Number(a.id));
  const { rows } = await db().query(`${SELECT} where p.guild_id = $1 and p.state <> 'archived' order by p.id desc limit 100`, [guildId]);
  return rows.map(fromRow);
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>) {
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

export const audit = (c: PoolClient, guildId: string, actorId: string, action: string, detail: unknown) =>
  c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, action, JSON.stringify({ ...(detail as object), via: "portal" })]);

export const conflito = () => bad("Outra pessoa alterou este painel enquanto você editava. Recarregue antes de continuar.", 409);

async function travar(c: PoolClient, guildId: string, panelId: string, expectedRevision: number) {
  const { rows } = await c.query(`${SELECT} where p.guild_id = $1 and p.id = $2 for update of p`, [guildId, panelId]);
  if (!rows[0]) bad("Painel não encontrado.", 404);
  if (rows[0].revision !== expectedRevision) conflito();
  return fromRow(rows[0]);
}

async function gravarOpcoes(c: PoolClient, guildId: string, panelId: string, p: PanelInput) {
  await c.query("delete from role_panel_options where guild_id = $1 and panel_id = $2", [guildId, panelId]);
  for (const [i, o] of p.options.entries())
    await c.query("insert into role_panel_options (guild_id, panel_id, position, label, emoji, button_style, role_id) values ($1, $2, $3, $4, $5, $6, $7)", [guildId, panelId, i + 1, o.label, o.emoji || null, o.buttonStyle, o.roleId]);
}

const campos = (p: PanelInput) => [p.name, p.title, p.description, p.embedColor, p.embedImageUrl, p.embedThumbnailUrl, p.embedFooterText, p.embedFooterIconUrl, p.publishChannelId, p.selectionMode, p.allowRemoval];

export async function createPanel(guildId: string, actorId: string, p: PanelInput): Promise<Panel> {
  if (!dbConfigured()) {
    const id = String((g.__mabelPaineisSeq = (g.__mabelPaineisSeq ?? 0) + 1));
    const novo = { ...p, id, guildId, state: "draft" as const, publishedChannelId: null, publishedMessageId: null, revision: 1, updatedAt: new Date().toISOString() };
    mem().set(id, novo);
    return novo;
  }
  return tx(async (c) => {
    const { rows } = await c.query(
      `insert into role_panels (guild_id, name, title, description, embed_color, embed_image_url, embed_thumbnail_url, embed_footer_text, embed_footer_icon_url,
         publish_channel_id, selection_mode, allow_removal, created_by, updated_by, state, revision)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13, 'draft', 1) returning id::text as id`,
      [guildId, ...campos(p), actorId],
    );
    await gravarOpcoes(c, guildId, rows[0].id, p);
    const criado = fromRow((await c.query(`${SELECT} where p.guild_id = $1 and p.id = $2`, [guildId, rows[0].id])).rows[0]);
    await audit(c, guildId, actorId, "rolepanel.create", { panel: criado });
    return criado;
  });
}

/** Publica (ou atualiza) a mensagem do painel no Discord. Devolve o canal e a mensagem. */
async function publicarNoDiscord(p: Panel): Promise<{ channelId: string; messageId: string }> {
  if (!p.publishChannelId) bad("Escolha o canal onde o painel vai ficar.");
  if (!p.options.length) bad("Adicione pelo menos um botão antes de publicar.");
  if (p.options.some((o) => !o.roleId)) bad("Escolha o cargo de cada botão antes de publicar.");
  return enviarPainel(p, mensagemDoPainel(p));
}

type Publicacao = { publishChannelId: string | null; publishedChannelId: string | null; publishedMessageId: string | null };

/** Envia a mensagem de um painel: edita no mesmo canal, ou posta no novo e apaga a antiga. */
export async function enviarPainel(p: Publicacao, corpo: unknown): Promise<{ channelId: string; messageId: string }> {
  // Mesmo canal: edita a mensagem que já existe.
  if (p.publishedMessageId && p.publishedChannelId && p.publishedChannelId === p.publishChannelId) {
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
  // Trocou de canal: tira a mensagem antiga (se ainda existir).
  if (p.publishedMessageId && p.publishedChannelId && p.publishedChannelId !== p.publishChannelId)
    await botWrite("DELETE", `/channels/${p.publishedChannelId}/messages/${p.publishedMessageId}`).catch(() => {});
  return { channelId: p.publishChannelId!, messageId: msg!.id };
}

export const apagarMensagem = (p: Publicacao) =>
  p.publishedChannelId && p.publishedMessageId ? botWrite("DELETE", `/channels/${p.publishedChannelId}/messages/${p.publishedMessageId}`).catch((e) => {
    if (!(e instanceof DiscordWriteError && e.code === 10008)) erroDiscord(e);
  }) : Promise.resolve();

/** Salva o painel. Se ele já está publicado, a mensagem no Discord é atualizada junto. */
export async function updatePanel(guildId: string, actorId: string, panelId: string, expectedRevision: number, p: PanelInput): Promise<Panel> {
  if (!dbConfigured()) {
    const cur = mem().get(panelId);
    if (!cur || cur.guildId !== guildId) return bad("Painel não encontrado.", 404);
    if (cur.revision !== expectedRevision) conflito();
    const next = { ...cur, ...p, revision: cur.revision + 1, updatedAt: new Date().toISOString() };
    if (next.state === "published") Object.assign(next, { publishedChannelId: next.publishChannelId, publishedMessageId: next.publishedMessageId ?? "1" });
    mem().set(panelId, next);
    return next;
  }
  return tx(async (c) => {
    const antes = await travar(c, guildId, panelId, expectedRevision);
    const novo: Panel = { ...antes, ...p };
    let pub = { channelId: antes.publishedChannelId, messageId: antes.publishedMessageId };
    if (antes.state === "published") pub = await publicarNoDiscord(novo);
    await c.query(
      `update role_panels set name = $3, title = $4, description = $5, embed_color = $6, embed_image_url = $7, embed_thumbnail_url = $8, embed_footer_text = $9,
         embed_footer_icon_url = $10, publish_channel_id = $11, selection_mode = $12, allow_removal = $13, published_channel_id = $14, published_message_id = $15,
         updated_by = $16, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, panelId, ...campos(p), pub.channelId, pub.messageId, actorId],
    );
    await gravarOpcoes(c, guildId, panelId, p);
    const depois = fromRow((await c.query(`${SELECT} where p.guild_id = $1 and p.id = $2`, [guildId, panelId])).rows[0]);
    await audit(c, guildId, actorId, "rolepanel.update", { before: antes, after: depois });
    return depois;
  });
}

export async function publishPanel(guildId: string, actorId: string, panelId: string, expectedRevision: number): Promise<Panel> {
  if (!dbConfigured()) {
    const cur = mem().get(panelId);
    if (!cur || cur.guildId !== guildId) return bad("Painel não encontrado.", 404);
    if (cur.revision !== expectedRevision) conflito();
    if (!cur.publishChannelId) bad("Escolha o canal onde o painel vai ficar.");
    if (!cur.options.length) bad("Adicione pelo menos um botão antes de publicar.");
    const next = { ...cur, state: "published" as const, publishedChannelId: cur.publishChannelId, publishedMessageId: String(Date.now()), revision: cur.revision + 1 };
    mem().set(panelId, next);
    return next;
  }
  return tx(async (c) => {
    const p = await travar(c, guildId, panelId, expectedRevision);
    const pub = await publicarNoDiscord(p);
    await c.query(
      `update role_panels set state = 'published', published_channel_id = $3, published_message_id = $4, updated_by = $5, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, panelId, pub.channelId, pub.messageId, actorId],
    );
    await audit(c, guildId, actorId, "rolepanel.publish", { panelId, channelId: pub.channelId, messageId: pub.messageId });
    return fromRow((await c.query(`${SELECT} where p.guild_id = $1 and p.id = $2`, [guildId, panelId])).rows[0]);
  });
}

/** Tira a mensagem do Discord e volta o painel para rascunho. */
export async function unpublishPanel(guildId: string, actorId: string, panelId: string, expectedRevision: number): Promise<Panel> {
  if (!dbConfigured()) {
    const cur = mem().get(panelId);
    if (!cur || cur.guildId !== guildId) return bad("Painel não encontrado.", 404);
    if (cur.revision !== expectedRevision) conflito();
    const next = { ...cur, state: "draft" as const, publishedChannelId: null, publishedMessageId: null, revision: cur.revision + 1 };
    mem().set(panelId, next);
    return next;
  }
  return tx(async (c) => {
    const p = await travar(c, guildId, panelId, expectedRevision);
    await apagarMensagem(p);
    await c.query(
      `update role_panels set state = 'draft', published_channel_id = null, published_message_id = null, updated_by = $3, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, panelId, actorId],
    );
    await audit(c, guildId, actorId, "rolepanel.unpublish", { panelId, channelId: p.publishedChannelId, messageId: p.publishedMessageId });
    return fromRow((await c.query(`${SELECT} where p.guild_id = $1 and p.id = $2`, [guildId, panelId])).rows[0]);
  });
}

/** Exclui o painel; se estava publicado, apaga a mensagem no Discord também. */
export async function deletePanel(guildId: string, actorId: string, panelId: string, expectedRevision: number) {
  if (!dbConfigured()) {
    const cur = mem().get(panelId);
    if (!cur || cur.guildId !== guildId) return bad("Painel não encontrado.", 404);
    if (cur.revision !== expectedRevision) conflito();
    mem().delete(panelId);
    return;
  }
  await tx(async (c) => {
    const p = await travar(c, guildId, panelId, expectedRevision);
    await apagarMensagem(p);
    await c.query("delete from role_panels where guild_id = $1 and id = $2", [guildId, panelId]);
    await audit(c, guildId, actorId, "rolepanel.delete", { panel: p });
  });
}

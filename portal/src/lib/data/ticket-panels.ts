import "server-only";
import { z } from "zod";
import type { PoolClient } from "pg";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";
import { apagarMensagem, audit, conflito, embedDoPainel, emojiDoBotao, enviarPainel, texto, tx, validarEmbed, validarEmoji } from "@/lib/data/role-panels";

/**
 * Painéis de atendimento (tabelas ticket_panels e ticket_panel_options do bot) e a lista de tickets (tabela tickets).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/ticket-schema.sql e src/db/ticket-instance-schema.sql      → tabelas e limites
 *   - src/modules/discord/tickets/ticket-panels.js                       → regras dos campos
 *   - src/modules/discord/tickets/ticket-buttons.js                      → custom_id dos botões e o que o clique faz
 * O site publica a mensagem com o token do bot; o bot abre, fecha, reabre e apaga os tickets.
 */

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

const id = z.string().regex(/^\d{17,20}$/);
export const ticketOption = z.object({ label: z.string().max(400), emoji: z.string().max(200), buttonStyle: z.number().int().min(1).max(4) });
export const ticketPanelInput = z.object({
  name: z.string().max(400),
  title: z.string().max(1000),
  description: z.string().max(16000),
  embedColor: z.number().int().min(0).max(0xffffff),
  embedImageUrl: z.string().max(4000).nullable(),
  embedThumbnailUrl: z.string().max(4000).nullable(),
  embedFooterText: z.string().max(8000).nullable(),
  embedFooterIconUrl: z.string().max(4000).nullable(),
  publishChannelId: id.nullable(),
  ticketCategoryId: id.nullable(),
  staffRoleId: id.nullable(),
  options: z.array(ticketOption).max(5, "Um painel pode ter até cinco botões."),
});
export type TicketPanelInput = z.infer<typeof ticketPanelInput>;
export const ticketPanelUpdate = z.object({ expectedRevision: z.number().int().min(1).max(2_147_483_646), panel: ticketPanelInput });

export type TicketPanel = Omit<TicketPanelInput, "options"> & {
  id: string;
  state: "draft" | "published" | "archived";
  publishedChannelId: string | null;
  publishedMessageId: string | null;
  revision: number;
  updatedAt: string;
  options: (TicketPanelInput["options"][number] & { id?: string })[];
};

/** Mesmas regras de ticket-panels.js (validateDraft). */
export function validarPainelTicket(p: TicketPanelInput, guildId: string, emojisDoServidor: string[] | null): TicketPanelInput {
  if (p.staffRoleId === guildId) bad("O cargo @everyone não pode ser a equipe de atendimento.");
  if (p.publishChannelId && p.publishChannelId === p.ticketCategoryId) bad("O canal de publicação e a categoria dos tickets devem ser diferentes.");
  return {
    ...validarEmbed(p),
    name: texto(p.name, "Nome do painel", 100),
    options: p.options.map((o, i) => {
      const n = `Botão ${i + 1}`;
      return { label: texto(o.label, n, 80), emoji: validarEmoji(o.emoji, n, emojisDoServidor), buttonStyle: o.buttonStyle };
    }),
  };
}

/** Botão de abrir ticket: o bot espera mabel:ticket:<painel>:<opção> (ticket-buttons.js). */
export const ticketButtonId = (panelId: string, optionId: string) => `mabel:ticket:${panelId}:${optionId}`;

function mensagem(p: TicketPanel) {
  return {
    embeds: [embedDoPainel(p)],
    components: [
      {
        type: 1,
        components: p.options.map((o, i) => ({ type: 2, style: o.buttonStyle, label: o.label, emoji: emojiDoBotao(o.emoji), custom_id: ticketButtonId(p.id, o.id ?? String(i + 1)) })),
      },
    ],
    allowed_mentions: { parse: [] },
  };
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
  ticket_category_id: string | null;
  staff_role_id: string | null;
  state: TicketPanel["state"];
  published_channel_id: string | null;
  published_message_id: string | null;
  revision: number;
  updated_at: Date;
  options: { id: number | string; label: string; emoji: string | null; buttonStyle: number }[] | null;
};

const fromRow = (r: Row): TicketPanel => ({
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
  ticketCategoryId: r.ticket_category_id,
  staffRoleId: r.staff_role_id,
  options: (r.options ?? []).map((o) => ({ id: String(o.id), label: o.label, emoji: o.emoji ?? "", buttonStyle: o.buttonStyle })),
  state: r.state,
  publishedChannelId: r.published_channel_id,
  publishedMessageId: r.published_message_id,
  revision: r.revision,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const SELECT = `
  select p.*, (
    select json_agg(json_build_object('id', o.id, 'label', o.label, 'emoji', o.emoji, 'buttonStyle', o.button_style) order by o.position)
    from ticket_panel_options o where o.guild_id = p.guild_id and o.panel_id = p.id
  ) as options
  from ticket_panels p`;

const ler = async (c: PoolClient, guildId: string, panelId: string) => fromRow((await c.query(`${SELECT} where p.guild_id = $1 and p.id = $2`, [guildId, panelId])).rows[0]);

/* Modo memória (desenvolvimento sem banco nem token). */
type Mem = TicketPanel & { guildId: string };
const g = globalThis as unknown as { __mabelTicketPaineis?: Map<string, Mem>; __mabelTicketSeq?: number };
const mem = () => (g.__mabelTicketPaineis ??= new Map());
const memGet = (guildId: string, panelId: string, rev: number) => {
  const cur = mem().get(panelId);
  if (!cur || cur.guildId !== guildId) return bad("Painel não encontrado.", 404);
  if (cur.revision !== rev) conflito();
  return cur;
};
const comIds = (p: TicketPanelInput) => ({ ...p, options: p.options.map((o, i) => ({ ...o, id: String(i + 1) })) });

export async function listTicketPanels(guildId: string): Promise<TicketPanel[]> {
  if (!dbConfigured()) return [...mem().values()].filter((p) => p.guildId === guildId).sort((a, b) => Number(b.id) - Number(a.id));
  const { rows } = await db().query(`${SELECT} where p.guild_id = $1 and p.state <> 'archived' order by p.id desc limit 100`, [guildId]);
  return rows.map(fromRow);
}

async function travar(c: PoolClient, guildId: string, panelId: string, expectedRevision: number) {
  const { rows } = await c.query(`${SELECT} where p.guild_id = $1 and p.id = $2 for update of p`, [guildId, panelId]);
  if (!rows[0]) bad("Painel não encontrado.", 404);
  if (rows[0].revision !== expectedRevision) conflito();
  return fromRow(rows[0]);
}

async function gravarOpcoes(c: PoolClient, guildId: string, panelId: string, p: TicketPanelInput) {
  await c.query("delete from ticket_panel_options where guild_id = $1 and panel_id = $2", [guildId, panelId]);
  for (const [i, o] of p.options.entries())
    await c.query("insert into ticket_panel_options (guild_id, panel_id, position, label, emoji, button_style) values ($1, $2, $3, $4, $5, $6)", [guildId, panelId, i + 1, o.label, o.emoji || null, o.buttonStyle]);
}

const campos = (p: TicketPanelInput) => [p.name, p.title, p.description, p.embedColor, p.embedImageUrl, p.embedThumbnailUrl, p.embedFooterText, p.embedFooterIconUrl, p.publishChannelId, p.ticketCategoryId, p.staffRoleId];

function prontoParaPublicar(p: TicketPanel) {
  if (!p.publishChannelId) bad("Escolha o canal onde o painel vai ficar.");
  if (!p.ticketCategoryId) bad("Escolha a categoria onde os canais dos tickets vão ser criados.");
  if (!p.staffRoleId) bad("Escolha o cargo da equipe que atende os tickets.");
  if (!p.options.length) bad("Adicione pelo menos um botão antes de publicar.");
}

export async function createTicketPanel(guildId: string, actorId: string, p: TicketPanelInput): Promise<TicketPanel> {
  if (!dbConfigured()) {
    const id = String((g.__mabelTicketSeq = (g.__mabelTicketSeq ?? 0) + 1));
    const novo: Mem = { ...comIds(p), id, guildId, state: "draft", publishedChannelId: null, publishedMessageId: null, revision: 1, updatedAt: new Date().toISOString() };
    mem().set(id, novo);
    return novo;
  }
  return tx(async (c) => {
    const { rows } = await c.query(
      `insert into ticket_panels (guild_id, name, title, description, embed_color, embed_image_url, embed_thumbnail_url, embed_footer_text, embed_footer_icon_url,
         publish_channel_id, ticket_category_id, staff_role_id, created_by, updated_by, state, revision)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13, 'draft', 1) returning id::text as id`,
      [guildId, ...campos(p), actorId],
    );
    await gravarOpcoes(c, guildId, rows[0].id, p);
    const criado = await ler(c, guildId, rows[0].id);
    await audit(c, guildId, actorId, "ticketpanel.create", { panel: criado });
    return criado;
  });
}

/** Salva o painel. Se ele já está publicado, a mensagem no Discord é atualizada junto (com os botões novos). */
export async function updateTicketPanel(guildId: string, actorId: string, panelId: string, expectedRevision: number, p: TicketPanelInput): Promise<TicketPanel> {
  if (!dbConfigured()) {
    const cur = memGet(guildId, panelId, expectedRevision);
    const next: Mem = { ...cur, ...comIds(p), revision: cur.revision + 1, updatedAt: new Date().toISOString() };
    if (next.state === "published") {
      prontoParaPublicar(next);
      next.publishedChannelId = next.publishChannelId;
    }
    mem().set(panelId, next);
    return next;
  }
  return tx(async (c) => {
    const antes = await travar(c, guildId, panelId, expectedRevision);
    await c.query(
      `update ticket_panels set name = $3, title = $4, description = $5, embed_color = $6, embed_image_url = $7, embed_thumbnail_url = $8, embed_footer_text = $9,
         embed_footer_icon_url = $10, publish_channel_id = $11, ticket_category_id = $12, staff_role_id = $13, updated_by = $14, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, panelId, ...campos(p), actorId],
    );
    await gravarOpcoes(c, guildId, panelId, p);
    let depois = await ler(c, guildId, panelId);
    // Os botões ganham IDs novos: a mensagem publicada precisa ser atualizada na mesma hora.
    if (antes.state === "published") {
      prontoParaPublicar(depois);
      const pub = await enviarPainel(antes.publishedChannelId ? { ...depois, publishedChannelId: antes.publishedChannelId, publishedMessageId: antes.publishedMessageId } : depois, mensagem(depois));
      await c.query("update ticket_panels set published_channel_id = $3, published_message_id = $4 where guild_id = $1 and id = $2", [guildId, panelId, pub.channelId, pub.messageId]);
      depois = await ler(c, guildId, panelId);
    }
    await audit(c, guildId, actorId, "ticketpanel.update", { before: antes, after: depois });
    return depois;
  });
}

export async function publishTicketPanel(guildId: string, actorId: string, panelId: string, expectedRevision: number): Promise<TicketPanel> {
  if (!dbConfigured()) {
    const cur = memGet(guildId, panelId, expectedRevision);
    prontoParaPublicar(cur);
    const next: Mem = { ...cur, state: "published", publishedChannelId: cur.publishChannelId, publishedMessageId: String(Date.now()), revision: cur.revision + 1 };
    mem().set(panelId, next);
    return next;
  }
  return tx(async (c) => {
    const p = await travar(c, guildId, panelId, expectedRevision);
    prontoParaPublicar(p);
    const pub = await enviarPainel(p, mensagem(p));
    await c.query(
      `update ticket_panels set state = 'published', published_channel_id = $3, published_message_id = $4, updated_by = $5, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, panelId, pub.channelId, pub.messageId, actorId],
    );
    await audit(c, guildId, actorId, "ticketpanel.publish", { panelId, channelId: pub.channelId, messageId: pub.messageId });
    return ler(c, guildId, panelId);
  });
}

/** Tira a mensagem do Discord; o painel volta a ser rascunho. Tickets já abertos continuam funcionando. */
export async function unpublishTicketPanel(guildId: string, actorId: string, panelId: string, expectedRevision: number): Promise<TicketPanel> {
  if (!dbConfigured()) {
    const cur = memGet(guildId, panelId, expectedRevision);
    const next: Mem = { ...cur, state: "draft", publishedChannelId: null, publishedMessageId: null, revision: cur.revision + 1 };
    mem().set(panelId, next);
    return next;
  }
  return tx(async (c) => {
    const p = await travar(c, guildId, panelId, expectedRevision);
    await apagarMensagem(p);
    await c.query(
      `update ticket_panels set state = 'draft', published_channel_id = null, published_message_id = null, updated_by = $3, updated_at = now(), revision = revision + 1
       where guild_id = $1 and id = $2`,
      [guildId, panelId, actorId],
    );
    await audit(c, guildId, actorId, "ticketpanel.unpublish", { panelId, channelId: p.publishedChannelId, messageId: p.publishedMessageId });
    return ler(c, guildId, panelId);
  });
}

export async function deleteTicketPanel(guildId: string, actorId: string, panelId: string, expectedRevision: number) {
  if (!dbConfigured()) {
    memGet(guildId, panelId, expectedRevision);
    mem().delete(panelId);
    return;
  }
  await tx(async (c) => {
    const p = await travar(c, guildId, panelId, expectedRevision);
    await apagarMensagem(p);
    await c.query("delete from ticket_panels where guild_id = $1 and id = $2", [guildId, panelId]);
    await audit(c, guildId, actorId, "ticketpanel.delete", { panel: p });
  });
}

/* ───────── Tickets ───────── */

export type Ticket = {
  id: string;
  number: number;
  topic: string;
  openerId: string;
  openerName: string;
  channelId: string | null;
  state: "open" | "closed";
  closedBy: string | null;
  createdAt: string;
  closedAt: string | null;
};

export async function listTickets(guildId: string, state: "open" | "closed"): Promise<Ticket[]> {
  if (!dbConfigured()) return [];
  const { rows } = await db().query(
    `select id::text, number, topic, opener_id, opener_name, channel_id, state, closed_by, created_at, closed_at
       from tickets where guild_id = $1 and state = $2 and channel_id is not null
      order by ${state === "open" ? "created_at" : "closed_at"} desc, id desc limit 100`,
    [guildId, state],
  );
  return rows.map((r) => ({
    id: r.id,
    number: r.number,
    topic: r.topic,
    openerId: r.opener_id,
    openerName: r.opener_name,
    channelId: r.channel_id,
    state: r.state,
    closedBy: r.closed_by,
    createdAt: new Date(r.created_at).toISOString(),
    closedAt: r.closed_at ? new Date(r.closed_at).toISOString() : null,
  }));
}

export async function ticketCounts(guildId: string) {
  if (!dbConfigured()) return { open: 0, closed: 0 };
  const { rows } = await db().query("select count(*) filter (where state = 'open')::int as open, count(*) filter (where state = 'closed')::int as closed from tickets where guild_id = $1", [guildId]);
  return rows[0] as { open: number; closed: number };
}

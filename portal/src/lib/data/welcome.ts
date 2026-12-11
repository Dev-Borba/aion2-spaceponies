import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";

/**
 * Boas-vindas e cargo automático da MABEL (tabela welcome_settings do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/welcome-schema.sql                          → tabela e limites
 *   - src/modules/discord/welcome/welcome-settings.js    → validação, `revision` e trava por servidor
 *   - src/modules/discord/welcome/welcome-message.js     → variáveis e montagem da mensagem
 *   - src/modules/discord/welcome/welcome-members.js     → envio e cargo automático na entrada
 */

const bad = (msg: string, status = 422): never => {
  throw new HttpError(status, msg);
};

export const welcomeVariables = [
  ["{membro}", "Menciona quem entrou."],
  ["{nome}", "Nome exibido de quem entrou."],
  ["{usuario}", "Nome de usuário no Discord."],
  ["{servidor}", "Nome do servidor."],
  ["{total_membros}", "Quantidade de membros."],
] as const;

const id = z.string().regex(/^\d{17,20}$/);
export const welcomeSettings = z.object({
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
  autoroleEnabled: z.boolean(),
  autoroleId: id.nullable(),
});
export type WelcomeSettings = z.infer<typeof welcomeSettings>;
export const welcomeSave = z.object({ expectedRevision: z.number().int().min(0).max(2_147_483_646), settings: welcomeSettings });

export const welcomeDefaults = (): WelcomeSettings => ({
  enabled: false,
  channelId: null,
  messageContent: "👋 {membro}",
  embedEnabled: true,
  embedColor: 0x006400,
  embedTitle: "Bem-vindo(a) ao {servidor}!",
  embedDescription: "Olá, {membro}! Que bom ter você por aqui. Confira as regras e aproveite a comunidade.",
  embedFooter: "",
  imageUrl: null,
  thumbnailUrl: null,
  showMemberAvatar: true,
  autoroleEnabled: false,
  autoroleId: null,
});

function texto(v: string, label: string, max: number) {
  const t = v.replace(/\r\n?/g, "\n");
  if (t.includes("\0")) bad(`${label}: o texto contém caracteres inválidos.`);
  if (t.length > max) bad(`${label}: use no máximo ${max} caracteres.`);
  return t;
}

function imagem(v: string | null, label: string) {
  if (v === null || v.trim() === "") return null;
  const t = v.trim();
  if (t.length > 2048) bad(`${label}: use um endereço com até 2048 caracteres.`);
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return bad(`${label}: informe um endereço válido.`);
  }
  if (u.protocol !== "https:" || !u.hostname || u.username || u.password) bad(`${label}: use um endereço HTTPS.`);
  return t;
}

/** Mesmas regras de validateWelcomeSettings no bot. */
export function validarWelcome(s: WelcomeSettings, guildId: string): WelcomeSettings {
  if (s.autoroleId === guildId) bad("O cargo @everyone não pode ser o cargo automático.");
  const v: WelcomeSettings = {
    ...s,
    messageContent: texto(s.messageContent, "Mensagem", 2000),
    embedTitle: texto(s.embedTitle, "Título", 256),
    embedDescription: texto(s.embedDescription, "Descrição", 4096),
    embedFooter: texto(s.embedFooter, "Rodapé", 2048),
    imageUrl: imagem(s.imageUrl, "Imagem"),
    thumbnailUrl: imagem(s.thumbnailUrl, "Miniatura"),
  };
  if (v.embedTitle.length + v.embedDescription.length + v.embedFooter.length > 6000) bad("Os textos do embed devem somar no máximo 6000 caracteres.");
  if (v.enabled && !v.channelId) bad("Escolha um canal para ligar as boas-vindas.");
  if (v.autoroleEnabled && !v.autoroleId) bad("Escolha um cargo para ligar o cargo automático.");
  const temMensagem = v.messageContent.trim().length > 0;
  const temEmbed = v.embedEnabled && (v.embedTitle.trim().length > 0 || v.embedDescription.trim().length > 0);
  if (v.enabled && !temMensagem && !temEmbed) bad("Escreva uma mensagem ou preencha o título ou a descrição do embed.");
  return v;
}

export type WelcomeState = WelcomeSettings & { revision: number; updatedBy: string | null; updatedAt: string | null };

type Row = {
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
  autorole_enabled: boolean;
  autorole_id: string | null;
  revision: number;
  updated_by: string;
  updated_at: Date;
  autorole_created: boolean;
};

const fromRow = (r: Row): WelcomeState => ({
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
  autoroleEnabled: r.autorole_enabled,
  autoroleId: r.autorole_id,
  revision: r.revision,
  updatedBy: r.updated_by,
  updatedAt: new Date(r.updated_at).toISOString(),
});

const vazio = (): WelcomeState => ({ ...welcomeDefaults(), revision: 0, updatedBy: null, updatedAt: null });

/* Modo memória (desenvolvimento sem banco). */
const g = globalThis as unknown as { __mabelWelcome?: Map<string, WelcomeState> };
const mem = () => (g.__mabelWelcome ??= new Map());

export async function getWelcome(guildId: string): Promise<WelcomeState> {
  if (!dbConfigured()) return mem().get(guildId) ?? vazio();
  const { rows } = await db().query("select * from welcome_settings where guild_id = $1", [guildId]);
  return rows[0] ? fromRow(rows[0]) : vazio();
}

const conflito = () => bad("Outra pessoa alterou as boas-vindas enquanto você editava. Recarregue antes de salvar.", 409);

export async function saveWelcome(guildId: string, actorId: string, expectedRevision: number, s: WelcomeSettings): Promise<WelcomeState> {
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
    // Mesma trava do bot, para não cruzar com outra gravação do mesmo servidor.
    await c.query("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [`mabel:welcome:${guildId}`]);
    const cur = await c.query("select * from welcome_settings where guild_id = $1 for update", [guildId]);
    const atual: Row | undefined = cur.rows[0];
    if ((atual?.revision ?? 0) !== expectedRevision) conflito();
    const { rows } = await c.query(
      `insert into welcome_settings (guild_id, enabled, channel_id, message_content, embed_enabled, embed_color, embed_title, embed_description, embed_footer,
         image_url, thumbnail_url, show_member_avatar, autorole_enabled, autorole_id, updated_by, revision, welcome_created, autorole_created)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, true, $17)
       on conflict (guild_id) do update set enabled = excluded.enabled, channel_id = excluded.channel_id, message_content = excluded.message_content,
         embed_enabled = excluded.embed_enabled, embed_color = excluded.embed_color, embed_title = excluded.embed_title, embed_description = excluded.embed_description,
         embed_footer = excluded.embed_footer, image_url = excluded.image_url, thumbnail_url = excluded.thumbnail_url, show_member_avatar = excluded.show_member_avatar,
         autorole_enabled = excluded.autorole_enabled, autorole_id = excluded.autorole_id, updated_by = excluded.updated_by, revision = excluded.revision,
         welcome_created = true, autorole_created = excluded.autorole_created, updated_at = now()
       returning *`,
      [
        guildId, s.enabled, s.channelId, s.messageContent, s.embedEnabled, s.embedColor, s.embedTitle, s.embedDescription, s.embedFooter,
        s.imageUrl, s.thumbnailUrl, s.showMemberAvatar, s.autoroleEnabled, s.autoroleId, actorId, expectedRevision + 1,
        Boolean(atual?.autorole_created) || s.autoroleEnabled || s.autoroleId !== null,
      ],
    );
    await c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [
      guildId, actorId, "welcome.settings.update", JSON.stringify({ revision: expectedRevision + 1, settings: s, via: "portal" }),
    ]);
    await c.query("commit");
    return fromRow(rows[0]);
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

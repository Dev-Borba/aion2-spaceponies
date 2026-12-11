import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";
import { botEvents, type BotEventId } from "@/lib/data/bot";

/**
 * Mensagem personalizada de cada alerta (tabela shugo_embed_templates do bot).
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/shugo-embed-schema.sql                         → tabela e colunas
 *   - src/modules/aion2/shugo/shugo-embed-templates.js      → validação e gravação com `revision`
 *   - src/modules/aion2/shugo/shugo-embed-renderer.js       → variáveis e checagem depois de trocá-las
 * Se o modelo falhar na hora do envio, o bot usa a mensagem padrão.
 */

/** Nomes que o bot coloca em {evento} (src/config/shugo.js → shugoEventNames). */
export const alertEventNames: Record<BotEventId, string> = {
  rift: "🌀 Fenda Espaço-Temporal",
  "shugo-festival": "🎪 Festival Shugo",
  "dimensional-invasion": "🛡️ Invasão Dimensional",
  "artifact-siege": "🏰 Cerco de Artefatos",
  "siege-bosses": "👹 Chefes do Cerco",
  "guardian-nahma": "🐉 Nahma",
  "watcher-kaira": "👁️ Kaira",
  "daily-reset": "🔄 Reset diário",
  "weekly-reset": "📅 Reset semanal",
};

export const alertEmbedVariables = ["evento", "horario", "tempo_relativo", "antecedencia", "regiao", "duracao"] as const;

const bad = (msg: string): never => {
  throw new HttpError(422, msg);
};

export const alertEmbedTemplate = z.object({
  enabled: z.boolean(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Escolha uma cor válida no formato #006400."),
  title: z.string().max(4096),
  description: z.string().max(8192),
  authorName: z.string().max(4096),
  footerText: z.string().max(4096),
  thumbnailUrl: z.string().max(2048).nullable(),
  imageUrl: z.string().max(2048).nullable(),
  fields: z.array(z.object({ name: z.string().max(2048), value: z.string().max(4096), inline: z.boolean() })).max(25, "Use até 25 campos extras."),
  showTimestamp: z.boolean(),
});
export type AlertEmbedTemplate = z.infer<typeof alertEmbedTemplate>;

export const alertEmbedInput = z.object({
  eventId: z.enum(botEvents.map((e) => e.id) as [BotEventId, ...BotEventId[]]),
  expectedRevision: z.number().int().min(0).max(2_147_483_646),
  template: alertEmbedTemplate,
});

export const defaultAlertEmbed = (): AlertEmbedTemplate => ({
  enabled: false,
  color: "#006400",
  title: "{evento}",
  description: "🔔 Prepare-se! {evento} começa {tempo_relativo}.",
  authorName: "Mabel • AION 2",
  footerText: "Cronograma previsto • Não confirma o evento ao vivo",
  thumbnailUrl: null,
  imageUrl: null,
  fields: [],
  showTimestamp: true,
});

/* ───────── Validação (porte de validateShugoEmbedTemplate) ───────── */

function texto(value: string, label: string, max: number, required = false) {
  if (value.includes("\0")) bad(`${label} inválido.`);
  const t = value.replace(/\r\n?/g, "\n").trim();
  if (required && !t) bad(`Preencha ${label.toLocaleLowerCase("pt-BR")}.`);
  if (t.length > max) bad(`${label} deve ter até ${max} caracteres.`);
  for (const m of t.matchAll(/\{([a-z_]+)\}/g)) if (!(alertEmbedVariables as readonly string[]).includes(m[1])) bad(`Variável não reconhecida: ${m[0]}.`);
  return t;
}

function imagem(value: string | null, label: string) {
  if (value === null || value === "") return null;
  if (/[\s\u0000-\u001f\u007f]/.test(value)) bad(`${label}: informe um endereço HTTPS válido.`);
  let u: URL | null = null;
  try {
    u = new URL(value);
  } catch {}
  if (!u || u.protocol !== "https:" || u.username || u.password || u.href.length > 2048) bad(`${label}: informe um endereço HTTPS válido, sem senha.`);
  return u!.href;
}

function conferir(t: AlertEmbedTemplate): AlertEmbedTemplate {
  const fields = t.fields.map((f, i) => ({ name: texto(f.name, `Nome do campo ${i + 1}`, 256, true), value: texto(f.value, `Texto do campo ${i + 1}`, 1024, true), inline: f.inline }));
  const out = {
    enabled: t.enabled,
    color: t.color.toUpperCase(),
    title: texto(t.title, "Título", 256, true),
    description: texto(t.description, "Mensagem", 4096),
    authorName: texto(t.authorName, "Nome do autor", 256),
    footerText: texto(t.footerText, "Rodapé", 2048),
    thumbnailUrl: imagem(t.thumbnailUrl, "Miniatura"),
    imageUrl: imagem(t.imageUrl, "Imagem"),
    fields,
    showTimestamp: t.showTimestamp,
  };
  const total = out.title.length + out.description.length + out.authorName.length + out.footerText.length + fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
  if (total > 6000) bad("O texto total da mensagem deve ter até 6000 caracteres.");
  return out;
}

/**
 * Valida como o bot valida ao salvar e, de novo, com as variáveis trocadas pelos valores mais longos possíveis
 * (o bot repete essa checagem no envio e, se falhar, manda a mensagem padrão sem avisar).
 */
export function validarAlertEmbed(eventId: BotEventId, t: AlertEmbedTemplate) {
  const template = conferir(t);
  const ts = "<t:9999999999:F>";
  const vars: Record<string, string> = {
    evento: alertEventNames[eventId],
    horario: ts,
    tempo_relativo: ts,
    antecedencia: "120",
    regiao: "América do Sul (SA)",
    duracao: "9999999 minutos",
  };
  const troca = (s: string) => s.replace(/\{([a-z_]+)\}/g, (m, k: string) => vars[k] ?? m);
  try {
    conferir({ ...template, title: troca(template.title), description: troca(template.description), authorName: troca(template.authorName), footerText: troca(template.footerText), fields: template.fields.map((f) => ({ ...f, name: troca(f.name), value: troca(f.value) })) });
  } catch (e) {
    if (e instanceof HttpError) bad(`Depois de trocar as variáveis: ${e.message.charAt(0).toLocaleLowerCase("pt-BR")}${e.message.slice(1)}`);
    throw e;
  }
  return template;
}

/* ───────── Leitura e gravação ───────── */

export type AlertEmbed = { eventId: BotEventId; template: AlertEmbedTemplate; revision: number; updatedAt: string | null };

type Row = { event_id: string; enabled: boolean; color: string; title: string; description: string; author_name: string; footer_text: string; thumbnail_url: string | null; image_url: string | null; fields: AlertEmbedTemplate["fields"]; show_timestamp: boolean; revision: number; updated_at: Date };
const g = globalThis as unknown as { __mabelAlertEmbeds?: Map<string, Row> };
const mem = () => (g.__mabelAlertEmbeds ??= new Map());

const fromRow = (r: Row): AlertEmbed => ({
  eventId: r.event_id as BotEventId,
  template: { enabled: r.enabled, color: r.color, title: r.title, description: r.description, authorName: r.author_name, footerText: r.footer_text, thumbnailUrl: r.thumbnail_url, imageUrl: r.image_url, fields: r.fields ?? [], showTimestamp: r.show_timestamp },
  revision: r.revision,
  updatedAt: new Date(r.updated_at).toISOString(),
});

export async function getAlertEmbeds(guildId: string): Promise<AlertEmbed[]> {
  const rows: Row[] = dbConfigured()
    ? (await db().query("select * from shugo_embed_templates where guild_id = $1", [guildId])).rows
    : [...mem().entries()].filter(([k]) => k.startsWith(guildId + ":")).map(([, v]) => v);
  const saved = new Map(rows.map((r) => [r.event_id, r]));
  return botEvents.map((e) => {
    const r = saved.get(e.id);
    return r ? fromRow(r) : { eventId: e.id, template: defaultAlertEmbed(), revision: 0, updatedAt: null };
  });
}

const conflito = () => new HttpError(409, "Outra pessoa alterou esta mensagem enquanto você editava. Recarregue a página antes de salvar de novo.");

/** Grava como o bot grava: upsert condicionado à `revision` + linha em `audit`, na mesma transação. */
export async function saveAlertEmbed(guildId: string, actorId: string, eventId: BotEventId, template: AlertEmbedTemplate, expectedRevision: number): Promise<AlertEmbed> {
  if (!dbConfigured()) {
    const key = `${guildId}:${eventId}`;
    const atual = mem().get(key);
    if ((atual?.revision ?? 0) !== expectedRevision) throw conflito();
    const row: Row = { event_id: eventId, enabled: template.enabled, color: template.color, title: template.title, description: template.description, author_name: template.authorName, footer_text: template.footerText, thumbnail_url: template.thumbnailUrl, image_url: template.imageUrl, fields: template.fields, show_timestamp: template.showTimestamp, revision: expectedRevision + 1, updated_at: new Date() };
    mem().set(key, row);
    return fromRow(row);
  }
  const client = await db().connect();
  try {
    await client.query("begin");
    const r = await client.query(
      `insert into shugo_embed_templates (guild_id, event_id, enabled, color, title, description, author_name, footer_text, thumbnail_url, image_url, fields, show_timestamp, updated_by)
       select $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13
       where $14::integer = 0 or exists (select 1 from shugo_embed_templates where guild_id = $1 and event_id = $2 and revision = $14::integer)
       on conflict (guild_id, event_id) do update set
         enabled = excluded.enabled, color = excluded.color, title = excluded.title, description = excluded.description,
         author_name = excluded.author_name, footer_text = excluded.footer_text, thumbnail_url = excluded.thumbnail_url,
         image_url = excluded.image_url, fields = excluded.fields, show_timestamp = excluded.show_timestamp,
         updated_by = excluded.updated_by, revision = shugo_embed_templates.revision + 1, updated_at = now()
       where shugo_embed_templates.revision = $14::integer
       returning *`,
      [guildId, eventId, template.enabled, template.color, template.title, template.description, template.authorName, template.footerText, template.thumbnailUrl, template.imageUrl, JSON.stringify(template.fields), template.showTimestamp, actorId, expectedRevision],
    );
    if (!r.rowCount) throw conflito();
    await client.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [guildId, actorId, "shugo.embed.configure", JSON.stringify({ eventId, expectedRevision, template, via: "portal" })]);
    await client.query("commit");
    return fromRow(r.rows[0]);
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

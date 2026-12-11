import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { db, dbConfigured } from "@/lib/db";

/**
 * Sorteios da MABEL pelo PostgreSQL compartilhado com o bot (aion2-spaceponies).
 * O portal só coloca o sorteio na fila (state = 'fila'); o bot publica, recebe as inscrições e apura.
 * Espelha o contrato do bot — não altere sem alterar o bot:
 *   - src/db/sorteios.sql                       → tabela mabel_sorteios
 *   - src/web/sorteios-api.js                   → formato de `modelos` gravado pelo painel antigo
 *   - src/modules/discord/sorteios/editor.js    → validação das mensagens (mensagem / salvarNaFila)
 *   - src/modules/discord/sorteios/botao.js     → validação do botão (validarBotao)
 *   - src/modules/discord/sorteios/requisitos.js→ validação dos requisitos (validarRequisitos)
 */

const bad = (msg: string): never => {
  throw new HttpError(422, msg);
};

/* ───────── Formato enviado pelo dashboard ───────── */

const texto = (max: number) => z.string().max(max * 2, "Texto muito longo.").default("");
const link = z.string().max(2048, "Link muito longo.").default("");

export const modeloInput = z.object({
  content: texto(2000),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, "Cor de embed inválida."),
  author: texto(256),
  authorUrl: link,
  authorIcon: link,
  title: texto(256),
  url: link,
  description: texto(4096),
  thumbnail: link,
  image: link,
  footer: texto(2048),
  footerIcon: link,
  timestamp: z.boolean().default(false),
  fields: z
    .array(z.object({ name: z.string().max(512), value: z.string().max(2048), inline: z.boolean().default(false) }))
    .max(25, "Use até 25 campos por embed."),
});
export type Modelo = z.infer<typeof modeloInput>;

const snowflake = z.string().regex(/^\d{17,20}$/);

export const sorteioInput = z.object({
  channelId: snowflake,
  prize: z.string().trim().min(1, "Informe o prêmio.").max(200, "O prêmio pode ter até 200 caracteres."),
  termino: z.string().datetime({ offset: true, message: "Escolha a data de término." }),
  ganhadores: z.number().int().min(1, "Escolha entre 1 e 20 ganhadores.").max(20, "Escolha entre 1 e 20 ganhadores."),
  botao: z.object({ label: z.string(), emoji: z.string(), style: z.number().int() }),
  requisitos: z.object({
    obrigatorios: z.array(snowflake).max(250).default([]),
    bloqueados: z.array(snowflake).max(250).default([]),
    diasConta: z.number().int().min(0).max(3650, "Informe de 0 a 3650 dias inteiros.").default(0),
    diasServidor: z.number().int().min(0).max(3650, "Informe de 0 a 3650 dias inteiros.").default(0),
  }),
  modelos: z.object({ aberto: modeloInput, encerrado: modeloInput }),
});
export type SorteioInput = z.infer<typeof sorteioInput>;

/* ───────── Botão (mesmas regras do bot) ───────── */

export const emojiServidor = /^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;
const emojiUnico = new RegExp("^\\p{RGI_Emoji}$", "v");

export function validarBotao(b: SorteioInput["botao"], emojisDoServidor: string[] | null) {
  const label = b.label.trim();
  const emoji = b.emoji.trim();
  if (!label || label.length > 80) bad("Escreva a etiqueta do botão (até 80 caracteres).");
  if (b.style < 1 || b.style > 4) bad("Escolha um estilo de botão.");
  const custom = emojiServidor.exec(emoji);
  if (emoji && !custom && (emoji.length > 32 || !emojiUnico.test(emoji))) bad("Escolha um único emoji para o botão ou deixe sem emoji.");
  if (custom && emojisDoServidor && !emojisDoServidor.includes(custom[3])) bad("Esse emoji não pertence a este servidor.");
  return { label, emoji, style: b.style };
}

/* ───────── Mensagens (porte de editor.js → mensagem) ───────── */

const limites = { content: 2000, author: 256, title: 256, description: 4096, footer: 2048 } as const;
const links = ["url", "authorUrl", "authorIcon", "thumbnail", "image", "footerIcon"] as const;
const nomesLinks: Record<(typeof links)[number], string> = {
  url: "link do título",
  authorUrl: "link do autor",
  authorIcon: "ícone do autor",
  thumbnail: "miniatura",
  image: "imagem grande",
  footerIcon: "ícone do rodapé",
};

type Exemplo = { prize: string; id: string; winner: string | null; entrants: number; quantidade: number; vencedores: string[] };

function conferirMensagem(o: Modelo, r: Exemplo, fim: number, etapa: string) {
  const vars: Record<string, string> = {
    premio: r.prize,
    emoji: "🎉",
    numero: r.id,
    encerra_em: `<t:${fim}:F>`,
    ganhadores: String(r.quantidade),
    vencedor: r.vencedores.length ? r.vencedores.map((id) => `<@${id}>`).join(", ") : r.winner ? `<@${r.winner}>` : "Sem vencedor",
    participantes: String(r.entrants),
  };
  const aplicar = (v: string, max: number, nome: string) => {
    const s = v.trim().replace(/\{(\w+)\}/g, (m, k: string) => (Object.hasOwn(vars, k) ? vars[k] : m));
    if (s.length > max) bad(`${etapa}: ${nome} fica longo demais depois de trocar as variáveis (limite: ${max}).`);
    return s;
  };
  const nomes = { content: "o texto acima da embed", author: "o autor", title: "o título", description: "a descrição", footer: "o rodapé" };
  const t = Object.fromEntries(Object.entries(limites).map(([k, max]) => [k, aplicar(o[k as keyof typeof limites], max, nomes[k as keyof typeof limites])])) as Record<keyof typeof limites, string>;
  for (const k of links) {
    if (!o[k]) continue;
    let u: URL | null = null;
    try {
      u = new URL(o[k]);
    } catch {}
    if (!u || !["https:", "http:"].includes(u.protocol) || u.username || u.password) bad(`${etapa}: use um link HTTP ou HTTPS válido em ${nomesLinks[k]}.`);
  }
  if ((o.authorIcon || o.authorUrl) && !t.author) bad(`${etapa}: preencha o nome do autor para usar o link ou o ícone dele.`);
  if (o.footerIcon && !t.footer) bad(`${etapa}: preencha o rodapé para usar o ícone dele.`);
  if (o.url && !t.title) bad(`${etapa}: preencha o título para usar o link dele.`);
  const campos = o.fields.map((f) => {
    const name = aplicar(f.name, 256, "o nome de um campo");
    const value = aplicar(f.value, 1024, "o valor de um campo");
    if (!name || !value) bad(`${etapa}: cada campo precisa de nome e valor. Preencha ou remova o campo vazio.`);
    return [name, value];
  });
  if (!t.author && !t.title && !t.description && !o.thumbnail && !o.image && !t.footer && !campos.length) bad(`${etapa}: adicione ao menos um texto, campo ou imagem à embed.`);
  const total = [t.author, t.title, t.description, t.footer, ...campos.flat()].reduce((n, s) => n + s.length, 0);
  if (total > 6000) bad(`${etapa}: a embed passa de 6000 caracteres depois de trocar as variáveis.`);
}

/** Mesma checagem que salvarNaFila faz no bot: com o maior exemplo possível e sem vencedor. */
export function validarModelos(modelos: SorteioInput["modelos"], prize: string, quantidade: number) {
  const exemplo = { prize, id: "9999999999999999999", winner: "99999999999999999999", entrants: 999999999, quantidade };
  for (const [etapa, nome] of [
    ["aberto", "Inscrições abertas"],
    ["encerrado", "Resultado"],
  ] as const) {
    conferirMensagem(modelos[etapa], { ...exemplo, vencedores: Array.from({ length: quantidade }, () => exemplo.winner) }, 1999999999, nome);
    conferirMensagem(modelos[etapa], { ...exemplo, winner: null, entrants: 0, vencedores: [] }, 1999999999, nome);
  }
}

/* ───────── Requisitos ───────── */

export function validarRequisitos(r: SorteioInput["requisitos"], cargos: string[] | null) {
  const obrigatorios = [...new Set(r.obrigatorios)];
  const bloqueados = [...new Set(r.bloqueados)];
  if (cargos && [...obrigatorios, ...bloqueados].some((id) => !cargos.includes(id))) bad("Um cargo não existe mais no servidor. Recarregue a página.");
  if (obrigatorios.some((id) => bloqueados.includes(id))) bad("O mesmo cargo não pode ser obrigatório e bloqueado.");
  return { obrigatorios, bloqueados, diasConta: r.diasConta, diasServidor: r.diasServidor };
}

/* ───────── Leitura e gravação ───────── */

export type SorteioRow = {
  id: string;
  prize: string;
  state: string;
  msg: string | null;
  channelId: string;
  ends: string | null;
  winner: string | null;
  vencedores: string[] | null;
  entrants: number | null;
  error: string | null;
  created: string;
};

type MemRow = SorteioRow & { guildId: string; modelos: unknown; actor: string; minutes: number };
const g = globalThis as unknown as { __mabelSorteios?: MemRow[]; __mabelSorteioSeq?: number };
const mem = () => (g.__mabelSorteios ??= []);

export async function listSorteios(guildId: string): Promise<SorteioRow[]> {
  if (!dbConfigured()) return mem().filter((r) => r.guildId === guildId).slice(-50).reverse();
  const { rows } = await db().query(
    `select id::text, prize, state, msg, channel_id, ends, winner, modelos->'vencedores' as vencedores, entrants, error, created
       from mabel_sorteios where guild_id = $1 order by id desc limit 50`,
    [guildId],
  );
  return rows.map((r) => ({
    id: r.id,
    prize: r.prize,
    state: r.state,
    msg: r.msg,
    channelId: r.channel_id,
    ends: r.ends ? new Date(r.ends).toISOString() : null,
    winner: r.winner,
    vencedores: Array.isArray(r.vencedores) ? r.vencedores : null,
    entrants: r.entrants,
    error: r.error,
    created: new Date(r.created).toISOString(),
  }));
}

export type NovoSorteio = {
  channelId: string;
  prize: string;
  minutes: number;
  modelos: {
    aberto: Modelo;
    encerrado: Modelo;
    config: { requisitos: ReturnType<typeof validarRequisitos>; fim: number; quantidade: number; botao: ReturnType<typeof validarBotao> };
  };
};

/** Coloca o sorteio na fila do bot, com registro em `audit`, numa única transação. */
export async function enfileirarSorteio(guildId: string, actorId: string, s: NovoSorteio): Promise<string> {
  if (!dbConfigured()) {
    const id = String((g.__mabelSorteioSeq = (g.__mabelSorteioSeq ?? 0) + 1));
    mem().push({ id, guildId, actor: actorId, prize: s.prize, minutes: s.minutes, modelos: s.modelos, state: "fila", msg: null, channelId: s.channelId, ends: null, winner: null, vencedores: null, entrants: null, error: null, created: new Date().toISOString() });
    return id;
  }
  const client = await db().connect();
  try {
    await client.query("begin");
    const r = await client.query(
      "insert into mabel_sorteios (guild_id, channel_id, actor, prize, minutes, modelos) values ($1, $2, $3, $4, $5, $6::jsonb) returning id::text",
      [guildId, s.channelId, actorId, s.prize, s.minutes, JSON.stringify(s.modelos)],
    );
    const id: string = r.rows[0].id;
    await client.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [
      guildId,
      actorId,
      "sorteio.create",
      JSON.stringify({ id, channelId: s.channelId, prize: s.prize, fim: s.modelos.config.fim, quantidade: s.modelos.config.quantidade, via: "portal" }),
    ]);
    await client.query("commit");
    return id;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

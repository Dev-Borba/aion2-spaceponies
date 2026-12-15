import "server-only";
import { z } from "zod";
import { HttpError } from "@/lib/auth/guard";
import { botWrite, DiscordWriteError } from "@/lib/auth/discord";
import { db, dbConfigured, ensurePortalSchema } from "@/lib/db";
import { env } from "@/lib/env";
import { classes } from "@/content/classes";
import { charactersRepo } from "@/lib/data/characters";
import { atualizarAtrasados } from "@/lib/data/legion-refresh";
import { tx } from "@/lib/data/role-panels";

/**
 * Ranking semanal no Discord: todo domingo às 20h (Brasília) o site posta, com o token da MABEL,
 * os personagens da SpacePonies que mais ganharam combat power nos últimos 7 dias.
 * - Só entram personagens públicos ("Mostrar no ranking") e conferidos no jogo; nunca o usuário do Discord.
 * - A variação é a mesma do Ranking da legião no site (cpDelta7d).
 * - Na hora antes da postagem, os personagens atrasados são conferidos no jogo (6 por minuto).
 * - Se o site estiver fora do ar no horário, posta quando voltar, até 6 h depois.
 * Tabela: portal.legion_weekly (src/lib/db.ts).
 */

const FUSO = "America/Sao_Paulo";
const HORA = 20;
const DIA = 86_400_000;
const ATRASO_MAXIMO_MS = 6 * 3_600_000;
const AQUECER_MS = 60 * 60_000;
const TOP = 5;

/* ───────── Horário ───────── */

/** Hora de Brasília como "relógio de parede" (ms em UTC fingido) e a diferença para a hora real. */
function relogio(agora: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
      .formatToParts(agora)
      .map((x) => [x.type, x.value]),
  );
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const diferenca = Math.round((local - agora.getTime()) / 60_000) * 60_000;
  return { local, diferenca };
}

/** A postagem mais recente que já passou (com a data do domingo, que identifica a semana) e a próxima. */
export function horarios(agora = new Date()) {
  const { local, diferenca } = relogio(agora);
  const d = new Date(local);
  let ultima = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - d.getUTCDay(), HORA);
  if (ultima > local) ultima -= 7 * DIA;
  return { semana: new Date(ultima).toISOString().slice(0, 10), ultima: ultima - diferenca, proxima: ultima + 7 * DIA - diferenca };
}

/* ───────── Ranking ───────── */

export type Subida = { nome: string; classe: string; servidor: string; ganho: number; cp: number };

/** Quem mais ganhou combat power nos últimos 7 dias (públicos e conferidos no jogo). */
export async function quemMaisSubiu(limite = TOP): Promise<Subida[]> {
  const lista = await charactersRepo().listPublic();
  return lista
    .filter((c) => c.verifiedAt && (c.cpDelta7d ?? 0) > 0)
    .sort((a, b) => b.cpDelta7d! - a.cpDelta7d! || b.combatPower - a.combatPower)
    .slice(0, limite)
    .map((c) => ({ nome: c.name, classe: classes.find((k) => k.slug === c.classSlug)?.name ?? c.classSlug, servidor: c.server, ganho: c.cpDelta7d!, cp: c.combatPower }));
}

const nf = new Intl.NumberFormat("pt-BR");
const POSICAO = ["🥇", "🥈", "🥉", "4º", "5º"];
const escapar = (t: string) => t.replace(/([\\*_~`|>])/g, "\\$1");

export function mensagemDoRanking(lista: Subida[], previa: boolean) {
  const linhas = lista.map(
    (s, i) => `${POSICAO[i] ?? `${i + 1}º`} **${escapar(s.nome)}** · ${s.classe} · ${escapar(s.servidor)}\n▲ **+${nf.format(s.ganho)}** de combat power · agora ${nf.format(s.cp)}`,
  );
  const description = lista.length
    ? `Quem da SpacePonies mais ganhou combat power nos últimos 7 dias.\n\n${linhas.join("\n\n")}`
    : "Ninguém da SpacePonies subiu de combat power nos últimos 7 dias.\n\nCadastre seu personagem no site para entrar no ranking.";
  return {
    embeds: [
      {
        color: 0xf1c40f,
        title: "📈 Quem mais subiu na semana",
        url: new URL("/spaceponies/legiao", env.NEXT_PUBLIC_SITE_URL).toString(),
        description,
        footer: { text: `Ranking da legião · só personagens conferidos no jogo${previa ? " · prévia pedida no site" : ""}` },
        timestamp: new Date().toISOString(),
      },
    ],
    allowed_mentions: { parse: [] },
  };
}

/** Posta o ranking de agora no canal. Devolve quantos personagens entraram. */
export async function postarRanking(channelId: string, previa: boolean) {
  const lista = await quemMaisSubiu();
  await botWrite("POST", `/channels/${channelId}/messages`, mensagemDoRanking(lista, previa));
  return lista.length;
}

/** Erros do Discord que não se resolvem tentando de novo. */
const PERMANENTES = new Set([10003, 50001, 50013, 50035]);
export const erroPermanente = (e: unknown) => e instanceof DiscordWriteError && (PERMANENTES.has(e.code ?? 0) || e.status === 403 || e.status === 404);

export function motivoDoErro(e: unknown) {
  if (e instanceof DiscordWriteError) {
    if (e.code === 10003 || e.status === 404) return "O canal escolhido não existe mais. Escolha outro.";
    if (e.code === 50001 || e.code === 50013 || e.status === 403) return "A MABEL não consegue escrever nesse canal. Ela precisa de Ver canal, Enviar mensagens e Inserir links.";
    return "O Discord não aceitou a mensagem agora.";
  }
  return "Não consegui falar com o Discord.";
}

/* ───────── Configuração ───────── */

const id = z.string().regex(/^\d{17,20}$/);
export const weeklySettings = z.object({ enabled: z.boolean(), channelId: id.nullable() });
export type WeeklySettings = z.infer<typeof weeklySettings>;
/** expectedRevision 0 = ainda não existe configuração. */
export const weeklyUpdate = z.object({ expectedRevision: z.number().int().min(0).max(2_147_483_646), settings: weeklySettings });
export type WeeklyConfig = WeeklySettings & { revision: number; lastPostedAt: string | null; lastError: string | null };

const g = globalThis as unknown as { __rankingSemanalCfg?: Map<string, WeeklyConfig>; __rankingSemanal?: { timer: ReturnType<typeof setInterval>; rodando: boolean } };
const vazio = (): WeeklyConfig => ({ enabled: false, channelId: null, revision: 0, lastPostedAt: null, lastError: null });

type Linha = { enabled: boolean; channel_id: string | null; revision: number; last_posted_at: Date | null; last_error: string | null; last_week: string | null };
const daLinha = (r: Linha): WeeklyConfig => ({
  enabled: r.enabled,
  channelId: r.channel_id,
  revision: r.revision,
  lastPostedAt: r.last_posted_at ? new Date(r.last_posted_at).toISOString() : null,
  lastError: r.last_error,
});

export async function getWeeklySettings(guildId: string): Promise<WeeklyConfig> {
  if (!dbConfigured()) return (g.__rankingSemanalCfg ??= new Map()).get(guildId) ?? vazio();
  await ensurePortalSchema();
  const { rows } = await db().query<Linha>("select enabled, channel_id, revision, last_posted_at, last_error, last_week from portal.legion_weekly where guild_id = $1", [guildId]);
  return rows[0] ? daLinha(rows[0]) : vazio();
}

export async function saveWeeklySettings(guildId: string, actorId: string, expectedRevision: number, s: WeeklySettings): Promise<WeeklyConfig> {
  if (s.enabled && !s.channelId) throw new HttpError(422, "Escolha o canal do ranking ou desligue o ranking semanal.");
  const conflito = (): never => {
    throw new HttpError(409, "Outra pessoa mudou o ranking semanal enquanto você editava. Recarregue antes de continuar.");
  };
  if (!dbConfigured()) {
    const m = (g.__rankingSemanalCfg ??= new Map());
    const antes = m.get(guildId) ?? vazio();
    if (antes.revision !== expectedRevision) conflito();
    const novo = { ...antes, ...s, revision: expectedRevision + 1 };
    m.set(guildId, novo);
    return novo;
  }
  await ensurePortalSchema();
  // Ao ligar, a semana que já passou do horário conta como feita: o primeiro post é no próximo domingo.
  const semana = horarios().semana;
  return tx(async (c) => {
    const { rows } = await c.query<Linha>("select enabled, channel_id, revision, last_posted_at, last_error, last_week from portal.legion_weekly where guild_id = $1 for update", [guildId]);
    const antes = rows[0];
    if ((antes?.revision ?? 0) !== expectedRevision) conflito();
    const ligou = s.enabled && !antes?.enabled;
    const r = antes
      ? await c.query<Linha>(
          `update portal.legion_weekly set enabled = $2, channel_id = $3, updated_by = $4, updated_at = now(), revision = revision + 1,
                  last_week = case when $5 then $6 else last_week end
            where guild_id = $1 returning enabled, channel_id, revision, last_posted_at, last_error, last_week`,
          [guildId, s.enabled, s.channelId, actorId, ligou, semana],
        )
      : await c.query<Linha>(
          `insert into portal.legion_weekly (guild_id, enabled, channel_id, updated_by, last_week) values ($1, $2, $3, $4, $5)
           on conflict (guild_id) do nothing returning enabled, channel_id, revision, last_posted_at, last_error, last_week`,
          [guildId, s.enabled, s.channelId, actorId, semana],
        );
    if (!r.rows[0]) conflito();
    await c.query("insert into audit (guild_id, actor, action, detail) values ($1, $2, $3, $4)", [
      guildId,
      actorId,
      "legion.weekly.update",
      JSON.stringify({ before: antes ? { enabled: antes.enabled, channelId: antes.channel_id } : null, after: s, via: "portal" }),
    ]);
    return daLinha(r.rows[0]);
  });
}

/* ───────── Avisos para a administração (mesmas tabelas do bot) ───────── */

async function avisar(guildId: string, texto: string) {
  const titulo = "Ranking semanal não foi postado";
  let entregue = false;
  try {
    const { rows } = await db().query("select enabled, channel_id, mention_role_id from bot_notice_settings where guild_id = $1", [guildId]);
    const c = rows[0];
    if (c?.enabled && c.channel_id) {
      await botWrite("POST", `/channels/${c.channel_id}/messages`, {
        content: c.mention_role_id ? `<@&${c.mention_role_id}>` : undefined,
        embeds: [{ color: 0xe67e22, title: `⚠️ ${titulo}`, description: texto, footer: { text: "Avisos da MABEL" }, timestamp: new Date().toISOString() }],
        allowed_mentions: { parse: [], roles: c.mention_role_id ? [c.mention_role_id] : [] },
      });
      entregue = true;
    }
  } catch {
    // Sem canal de avisos que funcione: o aviso fica só no site.
  }
  await db()
    .query("insert into bot_notices (guild_id, area, title, message, delivered) values ($1, $2, $3, $4, $5)", [guildId, "ranking", titulo, texto, entregue])
    .catch(() => {});
}

/* ───────── Agendador ───────── */

type Pendente = { guild_id: string; channel_id: string; last_week: string | null };

async function postarDaSemana(p: Pendente, semana: string) {
  // Trava a semana antes de enviar: o mesmo domingo nunca é postado duas vezes.
  const trava = await db().query("update portal.legion_weekly set last_week = $2 where guild_id = $1 and last_week is not distinct from $3 returning guild_id", [p.guild_id, semana, p.last_week]);
  if (!trava.rowCount) return;
  try {
    await postarRanking(p.channel_id, false);
    await db().query("update portal.legion_weekly set last_posted_at = now(), last_error = null where guild_id = $1", [p.guild_id]);
  } catch (e) {
    const permanente = erroPermanente(e);
    const motivo = motivoDoErro(e);
    // Erro passageiro: solta a semana para tentar de novo no próximo minuto.
    await db().query("update portal.legion_weekly set last_error = $2, last_week = case when $3 then last_week else $4 end where guild_id = $1", [p.guild_id, motivo, permanente, p.last_week]);
    if (permanente) await avisar(p.guild_id, `O ranking semanal da legião não foi postado em <#${p.channel_id}>. ${motivo} Confira em **Dashboard → Ranking semanal**.`);
    else console.error("[ranking semanal]", e);
  }
}

/** Uma rodada: confere os personagens na hora antes e posta quando chega o horário. */
export async function rodadaDoRanking(agora = new Date()) {
  const estado = g.__rankingSemanal;
  if (estado?.rodando) return;
  if (estado) estado.rodando = true;
  try {
    const h = horarios(agora);
    const t = agora.getTime();
    if (h.proxima - t <= AQUECER_MS) await atualizarAtrasados();
    if (t - h.ultima > ATRASO_MAXIMO_MS) return;
    await ensurePortalSchema();
    const { rows } = await db().query<Pendente>(
      "select guild_id, channel_id, last_week from portal.legion_weekly where enabled and channel_id is not null and last_week is distinct from $1",
      [h.semana],
    );
    for (const p of rows) await postarDaSemana(p, h.semana);
  } catch (e) {
    console.error("[ranking semanal]", e);
  } finally {
    if (estado) estado.rodando = false;
  }
}

/** Chamado uma vez quando o servidor sobe (src/instrumentation.ts). */
export function iniciarRankingSemanal() {
  if (g.__rankingSemanal || !dbConfigured() || !env.DISCORD_BOT_TOKEN) return;
  g.__rankingSemanal = { timer: setInterval(() => void rodadaDoRanking(), 60_000), rodando: false };
  g.__rankingSemanal.timer.unref?.();
}

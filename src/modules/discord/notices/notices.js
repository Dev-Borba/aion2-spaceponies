import { EmbedBuilder, Events, PermissionFlagsBits } from 'discord.js';

// Avisos para a administração (configurados no site, tabela bot_notice_settings).
// Qualquer módulo chama avisarAdmin(...) quando não consegue fazer algo.
// O aviso fica no histórico (bot_notices, visto no site) e vai para o canal
// de avisos, se houver. O mesmo aviso só se repete depois de 1 hora.

const P = PermissionFlagsBits;
const REPETE_MS = 60 * 60_000;
const CACHE_MS = 30_000;
const COR = 0xe67e22;

let cliente = null;
let banco = null;
const ultimos = new Map();
const cache = new Map();

async function configuracao(guildId) {
  const item = cache.get(guildId);
  if (item && Date.now() - item.at < CACHE_MS) return item.valor;
  const { rows } = await banco.query(
    'SELECT enabled, channel_id, mention_role_id FROM bot_notice_settings WHERE guild_id = $1',
    [guildId],
  );
  const valor = rows[0] ?? null;
  cache.set(guildId, { at: Date.now(), valor });
  return valor;
}

export function clearNoticeCache() {
  cache.clear();
}

async function entregar(guildId, titulo, texto) {
  const cfg = await configuracao(guildId);
  if (!cfg?.enabled || !cfg.channel_id || !cliente?.isReady()) return false;

  const guild = cliente.guilds.cache.get(guildId);
  const channel = guild?.channels.cache.get(cfg.channel_id);
  if (!channel?.isTextBased()) return false;

  const me = guild.members.me;
  if (!channel.permissionsFor(me)?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) return false;

  await channel.send({
    content: cfg.mention_role_id ? `<@&${cfg.mention_role_id}>` : undefined,
    embeds: [
      new EmbedBuilder()
        .setColor(COR)
        .setTitle(`⚠️ ${titulo}`.slice(0, 256))
        .setDescription(texto.slice(0, 4000))
        .setFooter({ text: 'Avisos da MABEL • aparece de novo em 1 hora se continuar' })
        .setTimestamp(),
    ],
    allowedMentions: { roles: cfg.mention_role_id ? [cfg.mention_role_id] : [] },
  });
  return true;
}

/**
 * Avisa a administração do servidor.
 * `chave` identifica o problema (ex.: `logs:canal:123`) para não repetir o mesmo aviso.
 * Nunca lança erro: quem chama não precisa se preocupar.
 */
export function avisarAdmin(guildId, area, chave, titulo, texto) {
  if (!banco || !/^\d{17,20}$/.test(String(guildId ?? ''))) return;
  const id = `${guildId}:${area}:${chave}`;
  if ((ultimos.get(id) ?? 0) > Date.now()) return;
  ultimos.set(id, Date.now() + REPETE_MS);

  (async () => {
    const entregue = await entregar(guildId, titulo, texto).catch(() => false);
    await banco.query(
      'INSERT INTO bot_notices (guild_id, area, title, message, delivered) VALUES ($1, $2, $3, $4, $5)',
      [guildId, area.slice(0, 40), titulo.slice(0, 200), texto.slice(0, 2000), entregue],
    );
  })().catch((error) => {
    console.error('Avisos:', error.code ?? error.name);
  });
}

/* ───────── Canal apagado que estava em uso ───────── */

// Onde cada área guarda canais. Só configurações ligadas.
const USOS = [
  ['Boas-vindas', 'welcome', 'SELECT 1 FROM welcome_settings WHERE guild_id = $1 AND enabled AND channel_id = $2'],
  ['Despedidas', 'leave', 'SELECT 1 FROM leave_settings WHERE guild_id = $1 AND enabled AND channel_id = $2'],
  ['Alertas de eventos', 'alerts', 'SELECT 1 FROM guild_config WHERE guild_id = $1 AND enabled AND channel_id = $2'],
  ['Alertas do Shugo', 'shugo', 'SELECT 1 FROM shugo_alert_settings WHERE guild_id = $1 AND enabled AND channel_id = $2'],
  ['Painel do Shugo', 'shugo', 'SELECT 1 FROM shugo_panels WHERE guild_id = $1 AND enabled AND channel_id = $2'],
  ['Logs', 'logs', 'SELECT 1 FROM event_log_configs c WHERE c.guild_id = $1 AND (c.default_channel_id = $2 OR EXISTS (SELECT 1 FROM event_log_config_events e WHERE e.guild_id = c.guild_id AND e.config_id = c.id AND e.enabled AND e.channel_id = $2))'],
  ['Cargos por botões', 'roles', 'SELECT 1 FROM role_panels WHERE guild_id = $1 AND published_channel_id = $2'],
  ['Tickets (painel)', 'tickets', 'SELECT 1 FROM ticket_panels WHERE guild_id = $1 AND published_channel_id = $2'],
  ['Tickets (categoria)', 'tickets', 'SELECT 1 FROM ticket_panels WHERE guild_id = $1 AND ticket_category_id = $2'],
  ['Anúncios agendados', 'announcements', "SELECT 1 FROM announcements WHERE guild_id = $1 AND state = 'draft' AND scheduled_at IS NOT NULL AND publish_channel_id = $2"],
  ['Salas de voz', 'voice', 'SELECT 1 FROM temp_voice_configs WHERE guild_id = $1 AND enabled AND (hub_channel_id = $2 OR category_id = $2 OR panel_channel_id = $2)'],
];

async function canalApagado(channel) {
  if (!channel.guildId) return;
  const usado = [];
  let area = 'channels';

  for (const [nome, a, sql] of USOS) {
    const { rows } = await banco.query(sql, [channel.guildId, channel.id]).catch(() => ({ rows: [] }));
    if (rows.length) {
      usado.push(nome);
      area = a;
    }
  }

  const cfg = await configuracao(channel.guildId).catch(() => null);
  if (cfg?.channel_id === channel.id) usado.push('Avisos (este canal)');

  if (!usado.length) return;

  avisarAdmin(
    channel.guildId,
    usado.length > 1 ? 'channels' : area,
    `canal-apagado:${channel.id}`,
    'Um canal usado pela MABEL foi apagado',
    `O canal **#${channel.name}** foi apagado, mas estava configurado em: **${usado.join(', ')}**.\nEscolha outro canal no site para isso voltar a funcionar.`,
  );
}

export function registerNotices(client, db) {
  cliente = client;
  banco = db;

  client.on(Events.ChannelDelete, (channel) => {
    canalApagado(channel).catch((error) => {
      console.error('Avisos:', error.code ?? error.name);
    });
  });

  // Guarda só os últimos 90 dias de avisos.
  setInterval(() => {
    db.query("DELETE FROM bot_notices WHERE created_at < NOW() - INTERVAL '90 days'").catch(() => {});
    const agora = Date.now();
    for (const [k, ate] of ultimos) if (ate < agora) ultimos.delete(k);
  }, 6 * 60 * 60_000).unref();
}

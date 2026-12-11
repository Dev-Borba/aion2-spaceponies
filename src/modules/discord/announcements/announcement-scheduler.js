import { PermissionFlagsBits as P } from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';

// Publica os anúncios agendados pelo site (tabela announcements).
// Agendado = state 'draft' com scheduled_at preenchido.
// O site usa o mesmo formato de mensagem (portal/src/lib/data/announcements.ts).
// Cada anúncio é travado com FOR UPDATE SKIP LOCKED: o site e o bot nunca
// publicam o mesmo anúncio duas vezes.

const LOTE = 5;
const TENTATIVAS = 5;
// Se a MABEL ficou fora do ar e passou muito do horário, não envia.
export const ATRASO_MAXIMO_MS = 6 * 60 * 60_000;
const PERMANENTES = new Set([10003, 10004, 50001, 50006, 50013, 50035]);

export function mensagemDoAnuncio(a) {
  const mencao = a.mention_role_id
    ? a.mention_role_id === a.guild_id ? '@everyone' : `<@&${a.mention_role_id}>`
    : '';
  const texto = (a.message_content ?? '').trim();
  const content = [mencao, texto].filter(Boolean).join('\n');

  const embeds = [];
  if (a.embed_enabled) {
    const embed = { color: a.embed_color };
    if (a.embed_title?.trim()) embed.title = a.embed_title;
    if (a.embed_description?.trim()) embed.description = a.embed_description;
    if (a.embed_image_url) embed.image = { url: a.embed_image_url };
    if (a.embed_thumbnail_url) embed.thumbnail = { url: a.embed_thumbnail_url };
    if (a.embed_footer_text) {
      embed.footer = { text: a.embed_footer_text };
      if (a.embed_footer_icon_url) embed.footer.icon_url = a.embed_footer_icon_url;
    }
    if (Object.keys(embed).length > 1) embeds.push(embed);
  }

  const allowedMentions = !a.mention_role_id
    ? { parse: [] }
    : a.mention_role_id === a.guild_id
      ? { parse: ['everyone'] }
      : { parse: [], roles: [a.mention_role_id] };

  return { content: content || undefined, embeds, allowedMentions };
}

function motivoDoErro(e) {
  if (e.code === 10003) return 'O canal escolhido não existe mais.';
  if (e.code === 50001 || e.code === 50013) return 'A MABEL não tem permissão para enviar mensagens nesse canal.';
  if (e.code === 50035) return 'O Discord recusou a mensagem. Confira os links das imagens e os textos.';
  return `Erro do Discord: ${e.code ?? e.status ?? e.name}.`;
}

async function auditar(c, client, a, action, detail) {
  await c.query(
    'INSERT INTO audit (guild_id, actor, action, detail) VALUES ($1, $2, $3, $4)',
    [a.guild_id, client.user?.id ?? 'mabel', action, JSON.stringify({ announcementId: String(a.id), ...detail, via: 'bot' })],
  );
}

/** Desiste do agendamento: o anúncio volta a ser rascunho com o motivo. */
async function falhar(c, client, a, motivo) {
  await c.query(
    `UPDATE announcements
        SET scheduled_at = NULL, send_attempts = 0, last_error = $3,
            revision = revision + 1, updated_at = NOW()
      WHERE guild_id = $1 AND id = $2`,
    [a.guild_id, a.id, motivo.slice(0, 500)],
  );
  await auditar(c, client, a, 'announcement.schedule.failed', { reason: motivo });
  return motivo;
}

/** Tenta publicar um anúncio travado. Devolve o motivo da falha, ou null. */
async function publicar(c, client, a) {
  if (Date.now() - new Date(a.scheduled_at).getTime() > ATRASO_MAXIMO_MS) {
    return falhar(c, client, a, 'A MABEL estava fora do ar no horário marcado e já passou mais de 6 horas, então o anúncio não foi enviado. Agende de novo se ainda fizer sentido.');
  }

  const guild = client.guilds.cache.get(a.guild_id);
  if (!guild) return falhar(c, client, a, 'A MABEL não está neste servidor.');

  const channel = a.publish_channel_id ? guild.channels.cache.get(a.publish_channel_id) : null;
  if (!channel?.isTextBased()) return falhar(c, client, a, 'O canal escolhido não existe mais.');

  const precisa = [[P.ViewChannel, 'Ver canal'], [P.SendMessages, 'Enviar mensagens']];
  if (a.embed_enabled) precisa.push([P.EmbedLinks, 'Inserir links']);
  if (a.mention_role_id === a.guild_id) precisa.push([P.MentionEveryone, 'Mencionar @everyone']);
  const perms = channel.permissionsFor(guild.members.me);
  const faltam = precisa.filter(([f]) => !perms?.has(f)).map(([, n]) => n);
  if (faltam.length) return falhar(c, client, a, `A MABEL não tem ${faltam.join(', ')} em #${channel.name}.`);

  let msg;
  try {
    msg = await channel.send(mensagemDoAnuncio(a));
  } catch (e) {
    const permanente = PERMANENTES.has(e.code) || [400, 403, 404].includes(e.status);
    if (permanente || a.send_attempts + 1 >= TENTATIVAS) return falhar(c, client, a, motivoDoErro(e));
    await c.query('UPDATE announcements SET send_attempts = send_attempts + 1 WHERE guild_id = $1 AND id = $2', [a.guild_id, a.id]);
    return null;
  }

  await c.query(
    `UPDATE announcements
        SET state = 'published', published_channel_id = $3, published_message_id = $4,
            published_at = NOW(), scheduled_at = NULL, send_attempts = 0, last_error = NULL,
            revision = revision + 1, updated_at = NOW()
      WHERE guild_id = $1 AND id = $2`,
    [a.guild_id, a.id, channel.id, msg.id],
  );
  await auditar(c, client, a, 'announcement.publish', { channelId: channel.id, messageId: msg.id, scheduled: true });
  return null;
}

/** Chamado a cada 15 s pelo agendador do bot. */
export async function processAnnouncements(db, client) {
  if (!client.isReady()) return;

  // Cada anúncio é tentado no máximo uma vez por rodada (erro passageiro tenta na próxima).
  const vistos = [];
  for (let i = 0; i < LOTE; i++) {
    const c = await db.connect();
    let falha = null;
    let a = null;
    try {
      await c.query('BEGIN');
      const { rows } = await c.query(
        `SELECT * FROM announcements
          WHERE state = 'draft' AND scheduled_at IS NOT NULL AND scheduled_at <= NOW()
            AND NOT (id = ANY($1::bigint[]))
          ORDER BY scheduled_at, id
          LIMIT 1
          FOR UPDATE SKIP LOCKED`,
        [vistos],
      );
      a = rows[0];
      if (!a) {
        await c.query('COMMIT');
        return;
      }
      vistos.push(String(a.id));
      falha = await publicar(c, client, a);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }

    if (falha) {
      avisarAdmin(a.guild_id, 'announcements', `agendado:${a.id}`, 'Anúncio agendado não foi enviado',
        `**${a.name}**: ${falha}\nConfira **Anúncios** no site.`);
    }
  }
}

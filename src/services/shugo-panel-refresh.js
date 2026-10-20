import { DateTime } from 'luxon';
import { getShugoCachedSchedule } from './shugo-source.js';
import { createShugoPanel } from './shugo-panel.js';

const MAX_CACHE_AGE_HOURS = 24;

export async function buildCurrentShugoPanel(
  db,
  now = DateTime.utc(),
) {
  const cached = await getShugoCachedSchedule(db);

  if (!cached) {
    return createShugoPanel({
      events: [],
      now,
    });
  }

  const fetchedAt = DateTime.fromJSDate(cached.fetchedAt);
  const ageHours = now.diff(fetchedAt, 'hours').hours;

  const fresh =
    fetchedAt.isValid &&
    ageHours >= 0 &&
    ageHours <= MAX_CACHE_AGE_HOURS;

  if (!fresh) {
    const embed = createShugoPanel({
      events: [],
      now,
    });

    embed
      .setColor(0xe67e22)
      .setDescription(
        '⚠️ Os dados da fonte estão desatualizados.\n' +
        'Os horários voltarão a aparecer após uma consulta válida.',
      )
      .setFields({
        name: '📥 Última consulta válida',
        value: fetchedAt.isValid
          ? `<t:${Math.floor(fetchedAt.toSeconds())}:F>`
          : 'Data indisponível',
        inline: false,
      });

    return embed;
  }

  return createShugoPanel({
    events: cached.events,
    fetchedAt,
    now,
  });
}

export async function refreshShugoPanel(
  db,
  client,
  guildId,
) {
  const { rows } = await db.query(
    `
      SELECT channel_id, message_id
      FROM shugo_panels
      WHERE guild_id = $1
        AND enabled = TRUE
    `,
    [guildId],
  );

  const panel = rows[0];

  if (!panel) {
    return false;
  }

  const channel = await client.channels.fetch(panel.channel_id);

  if (
    !channel ||
    channel.guildId !== guildId ||
    !channel.isTextBased() ||
    !channel.messages
  ) {
    throw new Error('Canal do painel indisponível.');
  }

  const message = await channel.messages.fetch(panel.message_id);

  if (message.author.id !== client.user.id) {
    throw new Error('A mensagem do painel não pertence ao bot.');
  }

  const embed = await buildCurrentShugoPanel(db);

  await message.edit({
    embeds: [embed],
    allowedMentions: { parse: [] },
  });

  await db.query(
    `
      UPDATE shugo_panels
      SET last_refreshed_at = NOW()
      WHERE guild_id = $1
        AND channel_id = $2
        AND message_id = $3
    `,
    [guildId, panel.channel_id, panel.message_id],
  );

  return true;
}
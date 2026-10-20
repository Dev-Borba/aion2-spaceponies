import { EmbedBuilder } from 'discord.js';
import { DateTime } from 'luxon';
import { buildShugoTimeline } from './shugo-timeline.js';

function discordTime(date, style = 'R') {
  return `<t:${Math.floor(date.toSeconds())}:${style}>`;
}

export function createShugoPanel({
  events = [],
  fetchedAt = null,
  now = DateTime.utc(),
}) {
  const embed = new EmbedBuilder()
    .setColor(0x9b5de5)
    .setAuthor({
      name: 'SpacePonies • AION 2 SA',
    })
    .setTitle('📡 Painel de eventos')
    .setURL('https://shugo.gg/timers')
    .setDescription(
      'Próximos eventos e resets • América do Sul\n' +
      '[Consultar Shugo.GG](https://shugo.gg/timers)',
    )
    .setFooter({
      text: 'Previsões do cronograma comunitário • Não confirma eventos no jogo',
    })
    .setTimestamp(now.toJSDate());

  if (events.length === 0) {
    embed.addFields({
      name: '⏳ Aguardando sincronização',
      value: 'Ainda não há cronogramas disponíveis da fonte.',
      inline: false,
    });

    return embed;
  }

  const timeline = buildShugoTimeline(events, now);

  for (let index = 0; index < timeline.length; index += 1) {
    const event = timeline[index];
    const lines = [];

    if (event.status === 'running') {
      lines.push(
        '🟢 **Em andamento previsto**',
        `Término: ${discordTime(event.currentEndsAt)}`,
      );
    } else {
      lines.push(
        event.durationMinutes === 0
          ? '🔄 **Próximo reset**'
          : '⏳ **Próximo evento**',
      );
    }

    if (event.nextStartsAt) {
      lines.push(
        `Próximo: ${discordTime(event.nextStartsAt)}`,
        `🕒 ${discordTime(event.nextStartsAt, 'f')}`,
      );
    } else {
      lines.push('Próximo horário indisponível.');
    }

    embed.addFields({
      name: event.name,
      value: lines.join('\n'),
      inline: true,
    });

    // Mantém dois eventos por linha na visualização ampla.
    if (
      index % 2 === 1 &&
      index < timeline.length - 1
    ) {
      embed.addFields({
        name: '\u200B',
        value: '\u200B',
        inline: true,
      });
    }
  }

  let syncedAt = null;

  if (DateTime.isDateTime(fetchedAt)) {
    syncedAt = fetchedAt;
  } else if (fetchedAt instanceof Date) {
    syncedAt = DateTime.fromJSDate(fetchedAt);
  } else if (typeof fetchedAt === 'string') {
    syncedAt = DateTime.fromISO(fetchedAt);
  }

  embed.addFields({
    name: '📥 Última consulta à fonte',
    value: syncedAt?.isValid
      ? discordTime(syncedAt, 'f')
      : 'Não registrada',
    inline: false,
  });

  return embed;
}
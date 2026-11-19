import { EmbedBuilder } from 'discord.js';

import {
  shugoConfig,
  shugoEventNames,
} from '../../../config/shugo.js';

export function createShugoAlertEmbed({
  eventId,
  startsAt,
  durationMinutes = 0,
  leadMinutes = 10,
}) {
  const name = shugoEventNames[eventId];

  if (!name) {
    throw new Error('Evento Shugo desconhecido.');
  }

  // startsAt deve ser uma instância válida de DateTime (Luxon).
  if (!startsAt?.isValid) {
    throw new Error('Horário do evento inválido.');
  }

  if (
    !Number.isInteger(leadMinutes) ||
    leadMinutes < 0 ||
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 0
  ) {
    throw new Error('Antecedência ou duração inválida.');
  }

  const timestamp = Math.floor(startsAt.toSeconds());

  const embed = new EmbedBuilder()
    .setColor(0x006400)
    .setAuthor({
      name: 'Mabel • AION 2 SA',
    })
    .setTitle(name)
    .setURL(`${shugoConfig.siteUrl}timers`)
    .setDescription(
      leadMinutes === 0
        ? '🔔 Chegou o horário previsto do evento!'
        : `🔔 Prepare-se! Início previsto <t:${timestamp}:R>.`,
    )
    .addFields(
      {
        name: '🕒 Horário previsto',
        value: `<t:${timestamp}:F>`,
        inline: false,
      },
      {
        name: '🌎 Região',
        value: 'América do Sul (SA)',
        inline: true,
      },
      {
        name: '📡 Fonte',
        value: '[Shugo.GG](https://shugo.gg/timers)',
        inline: true,
      },
    )
    .setFooter({
      text: 'Cronograma comunitário • Não confirma o evento ao vivo',
    })
    .setTimestamp();

  if (durationMinutes > 0) {
    embed.addFields({
      name: '⏳ Duração prevista',
      value: `${durationMinutes} minutos`,
      inline: true,
    });
  }

  return embed;
}
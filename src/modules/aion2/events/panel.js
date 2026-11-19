import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';

import { DateTime } from 'luxon';
import { upcoming, verified } from './schedule.js';
import { safe, card, categories } from '../../../shared/discord/embeds.js';

export { safe } from '../../../shared/discord/embeds.js';

// Mostra os próximos eventos com cronograma válido.
export async function agenda(db, guildId) {
  const { rows } = await db.query(
    'SELECT * FROM events WHERE guild_id = $1',
    [guildId],
  );

  const events = upcoming(rows, DateTime.utc()).slice(0, 12);

  const embed = card('📅 Próximos eventos');

  if (!events.length) {
    embed.setDescription(
      'Nenhum cronograma verificado válido disponível.',
    );
  } else {
    const description = events.map(({ event, at }) => {
      const timestamp = Math.floor(at.toSeconds());
      const category = categories[event.category] ?? '📅 Evento';

      return [
        `**${safe(event.name)}**`,
        category,
        `🕒 <t:${timestamp}:F>`,
        `⏳ <t:${timestamp}:R>`,
      ].join('\n');
    });

    embed.setDescription(description.join('\n\n'));
  }

  return embed.setFooter({
    text: 'Região SA • Agenda prevista, sem detecção de spawn ao vivo',
  });
}

// Botões do painel.
export function buttons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('agenda')
        .setLabel('Próximos eventos')
        .setEmoji('📅')
        .setStyle(ButtonStyle.Primary),

      new ButtonBuilder()
        .setCustomId('status')
        .setLabel('Status dos alertas')
        .setEmoji('⚙️')
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

// Exibe a configuração atual em embed.
export async function status(db, guildId) {
  const configResult = await db.query(
    'SELECT * FROM guild_config WHERE guild_id = $1',
    [guildId],
  );

  const eventsResult = await db.query(
    'SELECT * FROM events WHERE guild_id = $1',
    [guildId],
  );

  const config = configResult.rows[0];
  const events = eventsResult.rows;
  const now = DateTime.utc();

  const validEvents = events.filter((event) =>
    verified(event, now),
  );

  return card('⚙️ Status dos alertas')
    .addFields(
      {
        name: 'Envio de alertas',
        value: config?.enabled ? '🟢 Ativo' : '⏸️ Pausado',
        inline: true,
      },
      {
        name: 'Canal',
        value: config?.channel_id
          ? `<#${config.channel_id}>`
          : 'Não configurado',
        inline: true,
      },
      {
        name: 'Antecedência',
        value: `${config?.lead_minutes ?? 10} minutos`,
        inline: true,
      },
      {
        name: 'Cronogramas válidos',
        value: `${validEvents.length}/${events.length}`,
        inline: true,
      },
      {
        name: 'Região',
        value: 'América do Sul (SA)',
        inline: true,
      },
      {
        name: 'Cargo de notificação',
        value: config?.role_id
          ? `<@&${config.role_id}>`
          : 'Sem menção de cargo',
        inline: true,
      },
      {
        name: 'Origem dos eventos',
        value:
          'Cadastro próprio. A sincronização externa ainda não foi configurada.',
      },
    )
    .setFooter({
      text: 'Cadastro em São Paulo • Datas exibidas no fuso do leitor',
    });
}
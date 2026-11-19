import { EmbedBuilder } from 'discord.js';
import { DateTime } from 'luxon';
import { verified } from '../../modules/aion2/events/schedule.js';

export const safe = (value) =>
  String(value).replace(/[@*_`~|<>]/g, '');

export const categories = {
  worldboss: '🐉 World Boss',
  abismo: '⚔️ Abismo',
  shugo: '🎪 Shugo',
  outro: '📅 Outros eventos',
};

// Aparência padrão dos embeds da Mabel.
export function card(title, description) {
  const embed = new EmbedBuilder()
    .setColor(0x006400)
    .setAuthor({
      name: 'Mabel • AION 2 SA',
    })
    .setTitle(title)
    .setTimestamp();

  if (description) {
    embed.setDescription(description);
  }

  return embed;
}

// Embed usado nos avisos de eventos.
export function alertEmbed(event, at) {
  const timestamp = Math.floor(at.toSeconds());

  return card(
    safe(event.name),
    `⏳ **Início previsto:** <t:${timestamp}:R>`,
  )
    .addFields(
      {
        name: 'Horário',
        value: `<t:${timestamp}:F>`,
      },
      {
        name: 'Evento',
        value: categories[event.category] ?? '📅 Evento',
        inline: true,
      },
      {
        name: 'Região',
        value: 'América do Sul (SA)',
        inline: true,
      },
      {
        name: 'Fonte registrada',
        value: safe(event.source || 'Não informada').slice(0, 500),
      },
    )
    .setFooter({
      text: 'Cronograma previsto • Não confirma spawn ao vivo',
    });
}

// Embed com a lista de cronogramas cadastrados.
export function eventsEmbed(events, now = DateTime.utc()) {
  const embed = card('📅 Cronogramas cadastrados');

  if (!events.length) {
    return embed.setDescription('Nenhum evento cadastrado.');
  }

  const days = {
    1: 'Seg',
    2: 'Ter',
    3: 'Qua',
    4: 'Qui',
    5: 'Sex',
    6: 'Sáb',
    7: 'Dom',
  };

  for (const event of events.slice(0, 20)) {
    let state;

    if (verified(event, now)) {
      state = '🟢 Ativo';
    } else if (!event.verified_at) {
      state = '🟡 Pendente';
    } else if (!event.enabled) {
      state = '⏸️ Pausado';
    } else {
      state = '🟠 Conferência vencida ou inválida';
    }

    const category = categories[event.category] ?? '📅 Evento';

    const weekdays = event.weekdays
      .map((day) => days[day])
      .join(', ');

    embed.addFields({
      name: `#${event.id} • ${safe(event.name)}`.slice(0, 150),
      value:
        `${category} · ${state}\n` +
        `${weekdays} · **${event.local_time}** (São Paulo)`,
    });
  }

  return embed.setFooter({
    text:
      events.length > 20
        ? 'Mostrando os primeiros 20 eventos.'
        : 'Região SA • Horários de cadastro em São Paulo',
  });
}

// Embed para confirmações de configuração.
export function resultEmbed(message) {
  return card('Configuração do bot', message);
}
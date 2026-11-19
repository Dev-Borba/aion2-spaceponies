import {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  escapeMarkdown,
} from 'discord.js';

import {
  getPtFunctionSlots,
  validatePtId,
} from './pt-parties.js';

const functionNames = Object.freeze({
  tank: '🛡️ Tank',
  healer: '💚 Healer',
  dps: '⚔️ DPS',
});

const stateNames = Object.freeze({
  forming: '🟢 Procurando jogadores',
  full: '✅ Grupo completo',
  closed: '🔒 PT encerrada',
  cancelled: '⛔ PT cancelada',
});

function formatMembers(party, partyFunction) {
  const slots = getPtFunctionSlots(partyFunction);

  return slots.map((slot) => {
    const member = party.members.find(
      (item) => item.slot === slot,
    );

    return member
      ? `✅ <@${member.userId}>`
      : '▫️ Vaga disponível';
  }).join('\n');
}

function countMembers(party, partyFunction) {
  return party.members.filter(
    (member) => member.partyFunction === partyFunction,
  ).length;
}

function getPartyColor(state) {
  switch (state) {
    case 'full':
      return 0xffd447;
    case 'closed':
    case 'cancelled':
      return 0x747f8d;
    default:
      return 0x006400;
  }
}

export function createPtEmbed(party) {
  validatePtId(party.id);

  const description = [
    stateNames[party.state] ?? 'Estado indisponível',
    '',
    `**Organizador:** <@${party.leaderId}>`,
  ];

  if (party.startsAt) {
    const date = new Date(party.startsAt);

    if (Number.isFinite(date.getTime())) {
      const timestamp = Math.floor(date.getTime() / 1000);

      description.push(
        `**Horário:** <t:${timestamp}:F>`,
        `**Início:** <t:${timestamp}:R>`,
      );
    }
  } else {
    description.push('**Horário:** combinar com o grupo');
  }

  if (party.description) {
    description.push(
      '',
      '**Observações**',
      escapeMarkdown(party.description),
    );
  }

  const embed = new EmbedBuilder()
    .setColor(getPartyColor(party.state))
    .setAuthor({
      name: 'Mabel • Organizador de PT',
    })
    .setTitle(
      `🏰 ${escapeMarkdown(party.dungeon)}`,
    )
    .setDescription(description.join('\n'))
    .addFields(
      {
        name: `🛡️ Tank • ${countMembers(party, 'tank')}/1`,
        value: formatMembers(party, 'tank'),
        inline: true,
      },
      {
        name: `💚 Healer • ${countMembers(party, 'healer')}/1`,
        value: formatMembers(party, 'healer'),
        inline: true,
      },
      {
        name: `⚔️ DPS • ${countMembers(party, 'dps')}/3`,
        value: formatMembers(party, 'dps'),
        inline: false,
      },
    )
    .setFooter({
      text:
        `PT #${party.id} • ${party.members.length}/5 jogadores` +
        ` • Versão ${party.revision}`,
    });

  const updatedAt = new Date(party.updatedAt);

  if (Number.isFinite(updatedAt.getTime())) {
    embed.setTimestamp(updatedAt);
  }

  if (party.state === 'forming' || party.state === 'full') {
    embed.addFields({
      name: 'Como participar',
      value:
        'Clique na função que deseja ocupar. ' +
        'Você precisa ter o cargo correspondente.\n' +
        'Para trocar de função, clique na nova função disponível.',
      inline: false,
    });
  }

  return embed;
}

export function createPtComponents(
  party,
  { interactive = true } = {},
) {
  validatePtId(party.id);

  const open =
    party.state === 'forming' ||
    party.state === 'full';

  // Os botões são liberados após a mensagem ser registrada.
  const enabled =
    interactive &&
    open &&
    Boolean(party.messageId);

  const joinButtons = new ActionRowBuilder();

  for (const partyFunction of ['tank', 'healer', 'dps']) {
    const capacity = getPtFunctionSlots(partyFunction).length;
    const occupied = countMembers(party, partyFunction);

    joinButtons.addComponents(
      new ButtonBuilder()
        .setCustomId(
          `pt:join:${partyFunction}:${party.id}`,
        )
        .setLabel(functionNames[partyFunction])
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!enabled || occupied >= capacity),
    );
  }

  const actionButtons = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(`pt:leave:${party.id}`)
        .setLabel('Sair da PT')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!enabled),

      new ButtonBuilder()
        .setCustomId(`pt:refresh:${party.id}`)
        .setLabel('Atualizar painel')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!interactive || !party.messageId),

      new ButtonBuilder()
        .setCustomId(`pt:cancel:${party.id}`)
        .setLabel('Cancelar PT')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(!enabled),
    );

  return [
    joinButtons,
    actionButtons,
  ];
}

export function createPtMessagePayload(
  party,
  options = {},
) {
  return {
    content: '',
    embeds: [createPtEmbed(party)],
    components: createPtComponents(party, options),

    // Exibe os participantes sem notificá-los em cada atualização.
    allowedMentions: {
      parse: [],
      users: [],
      roles: [],
      repliedUser: false,
    },
  };
}
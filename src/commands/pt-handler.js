import {
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';

import { DateTime } from 'luxon';

import {
  ptFunctions,
  savePtSettings,
} from '../modules/aion2/parties/pt-settings.js';

import {
  attachPtMessage,
  createPtParty,
  getPtParty,
  ptError,
  validatePtId,
} from '../modules/aion2/parties/pt-parties.js';

import {
  cancelPtParty,
  joinPtParty,
  leavePtParty,
} from '../modules/aion2/parties/pt-members.js';

import {
  createPtMessagePayload,
} from '../modules/aion2/parties/pt-embeds.js';

import {
  preparePtChannel,
  refreshPtPanel,
} from '../modules/aion2/parties/pt-panel.js';

const NO_MENTIONS = {
  parse: [],
  users: [],
  roles: [],
  repliedUser: false,
};

async function respond(interaction, content) {
  await interaction.editReply({
    content,
    embeds: [],
    components: [],
    allowedMentions: NO_MENTIONS,
  });
}

function parseStartTime(value) {
  if (value === null) return null;

  if (!/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(value)) {
    throw ptError(
      'Informe o horário no formato DD/MM/AAAA HH:mm.',
    );
  }

  const date = DateTime.fromFormat(
    value,
    'dd/MM/yyyy HH:mm',
    {
      zone: 'America/Sao_Paulo',
      locale: 'pt-BR',
    },
  );

  if (
    !date.isValid ||
    date.toFormat('dd/MM/yyyy HH:mm') !== value
  ) {
    throw ptError('Informe uma data e um horário válidos.');
  }

  if (date.toMillis() <= Date.now()) {
    throw ptError(
      'Escolha um horário futuro. Use o horário de São Paulo.',
    );
  }

  return date.toJSDate();
}

async function fetchMember(interaction, channel) {
  const member = await channel.guild.members.fetch({
    user: interaction.user.id,
    force: true,
  });

  const permissions = channel.permissionsFor(member);

  if (!permissions?.has(PermissionFlagsBits.ViewChannel)) {
    throw ptError(
      'Você precisa ter acesso ao canal desta PT.',
    );
  }

  return member;
}

async function configure(interaction, db) {
  const tankRoleId = interaction.options
    .getRole('tank', true).id;

  const healerRoleId = interaction.options
    .getRole('healer', true).id;

  const dpsRoleId = interaction.options
    .getRole('dps', true).id;

  await savePtSettings(db, {
    guild: interaction.guild,
    actorId: interaction.user.id,
    tankRoleId,
    healerRoleId,
    dpsRoleId,
  });

  await respond(
    interaction,
    '✅ Funções da PT configuradas para este servidor.\n\n' +
      `🛡️ Tank: <@&${tankRoleId}>\n` +
      `💚 Healer: <@&${healerRoleId}>\n` +
      `⚔️ DPS: <@&${dpsRoleId}>\n\n` +
      'Agora os membros podem usar `/pt criar`.',
  );
}

async function create(interaction, db) {
  const channelId = interaction.options
    .getChannel('canal')?.id ?? interaction.channelId;

  const channel = await preparePtChannel(
    interaction.client,
    interaction.guildId,
    channelId,
  );

  const member = await fetchMember(interaction, channel);

  if (
    !channel.permissionsFor(member)?.has(
      PermissionFlagsBits.SendMessages,
    )
  ) {
    throw ptError(
      'Você precisa poder enviar mensagens no canal escolhido.',
    );
  }

  const leaderFunction = interaction.options
    .getString('funcao', true);

  const startsAt = parseStartTime(
    interaction.options.getString('horario'),
  );

  const party = await createPtParty(db, {
    guildId: interaction.guildId,
    channelId: channel.id,
    leaderId: interaction.user.id,
    dungeon: interaction.options.getString('dg', true),
    description:
      interaction.options.getString('descricao') ?? '',
    startsAt,
    leaderFunction,
    memberRoleIds: [...member.roles.cache.keys()],
  });

  let message;

  try {
    // Os botões começam desativados até a mensagem
    // estar vinculada à PT no banco.
    message = await channel.send(
      createPtMessagePayload(party, {
        interactive: false,
      }),
    );

    await attachPtMessage(db, {
      guildId: party.guildId,
      partyId: party.id,
      channelId: channel.id,
      messageId: message.id,
    });

    await refreshPtPanel(
      db,
      interaction.client,
      party.guildId,
      party.id,
    );
  } catch (error) {
    console.error(
      `PT: falha ao publicar #${party.id}:`,
      error.name,
      error.message,
    );

    // Uma falha de banco pode acontecer depois do vínculo
    // ter sido salvo. Conferimos antes de orientar o usuário.
    let saved;

    try {
      saved = await getPtParty(
        db,
        party.guildId,
        party.id,
      );
    } catch {
      // O resultado continua incerto.
    }

    if (message && saved?.messageId === message.id) {
      await respond(
        interaction,
        `A PT #${party.id} foi criada, mas a atualização ` +
          'do painel não foi concluída.\n\n' +
          `${message.url}\n\n` +
          'Se os botões estiverem desativados, informe ' +
          'esse número ao administrador para verificarmos.',
      );

      return;
    }

    await respond(
      interaction,
      `A PT #${party.id} foi registrada, mas não consegui ` +
        'confirmar a publicação do painel.\n\n' +
        'Não repita a criação ainda. Informe esse número ' +
        'ao administrador para verificarmos.' +
        (message ? `\n\nMensagem: ${message.url}` : ''),
    );

    return;
  }

  const functionName = ptFunctions[leaderFunction].name;

  await respond(
    interaction,
    `✅ PT #${party.id} criada!\n` +
      `Você entrou como **${functionName}**.\n\n` +
      message.url,
  );
}

function parseButton(customId) {
  const join = /^pt:join:(tank|healer|dps):([1-9]\d{0,18})$/
    .exec(customId);

  if (join) {
    validatePtId(join[2]);

    return {
      action: 'join',
      partyFunction: join[1],
      partyId: join[2],
    };
  }

  const other = /^pt:(leave|refresh|cancel):([1-9]\d{0,18})$/
    .exec(customId);

  if (!other) {
    throw ptError('Este botão de PT é inválido.');
  }

  validatePtId(other[2]);

  return {
    action: other[1],
    partyId: other[2],
  };
}

async function handleButton(interaction, db) {
  const button = parseButton(interaction.customId);

  if (
    interaction.message.author.id !==
    interaction.client.user.id
  ) {
    throw ptError('Este painel não pertence à Mabel.');
  }

  const party = await getPtParty(
    db,
    interaction.guildId,
    button.partyId,
  );

  if (
    !party ||
    party.channelId !== interaction.channelId ||
    party.messageId !== interaction.message.id
  ) {
    throw ptError(
      'Este painel não está vinculado a uma PT válida.',
    );
  }

  const channel = await preparePtChannel(
    interaction.client,
    interaction.guildId,
    interaction.channelId,
  );

  const member = await fetchMember(interaction, channel);

  const context = {
    guildId: interaction.guildId,
    partyId: party.id,
    actorId: interaction.user.id,
    channelId: interaction.channelId,
    messageId: interaction.message.id,
  };

  let confirmation;

  if (button.action === 'join') {
    const result = await joinPtParty(db, {
      ...context,
      partyFunction: button.partyFunction,
      memberRoleIds: [...member.roles.cache.keys()],
    });

    const name = ptFunctions[button.partyFunction].name;

    confirmation = result.changed
      ? `✅ Sua inscrição como **${name}** foi salva.`
      : `Você já está inscrito como **${name}**.`;
  } else if (button.action === 'leave') {
    const result = await leavePtParty(db, context);

    confirmation = result.changed
      ? '✅ Você saiu desta PT.'
      : 'Você não está inscrito nesta PT.';
  } else if (button.action === 'cancel') {
    const result = await cancelPtParty(db, {
      ...context,
      canManage: member.permissions.has(
        PermissionFlagsBits.ManageGuild,
      ),
    });

    confirmation = result.changed
      ? '✅ A PT foi cancelada.'
      : 'Esta PT já está cancelada.';
  } else {
    await refreshPtPanel(
      db,
      interaction.client,
      interaction.guildId,
      party.id,
    );

    await respond(interaction, '✅ Painel atualizado.');
    return;
  }

  // A inscrição ou o cancelamento já foi salvo.
  // Uma falha na edição da mensagem não desfaz a operação.
  try {
    await refreshPtPanel(
      db,
      interaction.client,
      interaction.guildId,
      party.id,
    );
  } catch (error) {
    console.error(
      `PT: falha ao atualizar #${party.id}:`,
      error.name,
      error.message,
    );

    await respond(
      interaction,
      confirmation +
        '\n\nNão consegui atualizar a mensagem. ' +
        'Use o botão **Atualizar painel** para tentar novamente.',
    );

    return;
  }

  await respond(interaction, confirmation);
}

export async function handlePt(interaction, db) {
  const isCommand =
    interaction.isChatInputCommand() &&
    interaction.commandName === 'pt';

  const isButton =
    interaction.isButton() &&
    interaction.customId.startsWith('pt:');

  if (!isCommand && !isButton) return false;

  try {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral,
    });

    if (!interaction.inGuild() || !interaction.guild) {
      throw ptError(
        'Use os comandos de PT dentro de um servidor.',
      );
    }

    if (isButton) {
      await handleButton(interaction, db);
      return true;
    }

    const subcommand = interaction.options.getSubcommand();

    if (subcommand === 'configurar') {
      await configure(interaction, db);
    } else if (subcommand === 'criar') {
      await create(interaction, db);
    } else {
      throw ptError('Comando de PT desconhecido.');
    }
  } catch (error) {
    console.error(
      'PT: falha na interação:',
      error.name,
      error.message,
    );

    const content = error.name === 'PtValidationError'
      ? error.message
      : 'Não consegui concluir essa ação. ' +
        'Peça ao administrador para verificar os logs.';

    try {
      if (interaction.deferred || interaction.replied) {
        await respond(interaction, content);
      } else {
        await interaction.reply({
          content,
          flags: MessageFlags.Ephemeral,
          allowedMentions: NO_MENTIONS,
        });
      }
    } catch {
      console.error('PT: não foi possível responder à interação.');
    }
  }

  return true;
}
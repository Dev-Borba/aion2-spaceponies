import {
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';

import {
  getModerationCase,
  listModerationCases,
} from '../modules/discord/moderation/moderation-cases.js';

import {
  recordModerationWarning,
  revokeModerationWarning,
} from '../modules/discord/moderation/moderation-warnings.js';

const NO_MENTIONS = {
  parse: [],
  users: [],
  roles: [],
  repliedUser: false,
};

const ACTIONS = Object.freeze({
  warn: 'Advertência',
  timeout: 'Castigo temporário',
  kick: 'Expulsão',
  ban: 'Banimento',
  unban: 'Remoção de banimento',
});

const STATES = Object.freeze({
  draft: 'Rascunho',
  applied: 'Aplicado',
  revoked: 'Revogado',
});

function fail(message) {
  const error = new Error(message);

  error.name = 'ModerationCommandError';

  throw error;
}

async function respond(
  interaction,
  content,
  embeds = [],
) {
  const payload = {
    content,
    embeds,
    components: [],
    allowedMentions: NO_MENTIONS,
  };

  if (
    interaction.deferred ||
    interaction.replied
  ) {
    return interaction.editReply(payload);
  }

  return interaction.reply({
    ...payload,
    flags: MessageFlags.Ephemeral,
  });
}

function dateText(value) {
  if (!value) return 'Não informado';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Não informado';
  }

  return date.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  });
}

function memberText(id) {
  return id
    ? `<@${id}> (\`${id}\`)`
    : 'Não informado';
}

function caseEmbeds(record) {
  const embed = {
    title: `Caso #${record.id}`,

    color:
      record.state === 'revoked'
        ? 0x9b59b6
        : 0xb6d957,

    description: record.reason,

    fields: [
      {
        name: 'Membro',
        value: memberText(record.targetUserId),
      },
      {
        name: 'Ação',
        value:
          ACTIONS[record.action] ??
          record.action,
        inline: true,
      },
      {
        name: 'Estado',
        value:
          STATES[record.state] ??
          record.state,
        inline: true,
      },
      {
        name: 'Criado por',
        value: memberText(record.createdBy),
      },
      {
        name: 'Criado em',
        value: dateText(record.createdAt),
      },
      {
        name: 'Atualizado em',
        value: dateText(record.updatedAt),
      },
    ],

    footer: {
      text:
        `Revisão ${record.revision} • ` +
        'Horário de São Paulo',
    },
  };

  if (record.timeoutSeconds !== null) {
    embed.fields.push({
      name: 'Duração do castigo',
      value: `${record.timeoutSeconds} segundos`,
    });
  }

  if (record.appliedAt) {
    embed.fields.push(
      {
        name: 'Aplicado por',
        value: memberText(record.appliedBy),
      },
      {
        name: 'Aplicado em',
        value: dateText(record.appliedAt),
      },
    );
  }

  const embeds = [embed];

  if (record.state === 'revoked') {
    embeds.push({
      title: 'Revogação',
      color: 0x9b59b6,
      description: record.revocationReason,

      fields: [
        {
          name: 'Revogado por',
          value: memberText(record.revokedBy),
        },
        {
          name: 'Revogado em',
          value: dateText(record.revokedAt),
        },
      ],
    });
  }

  return embeds;
}

async function fetchActor(interaction) {
  const member = await interaction.guild.members.fetch({
    user: interaction.user.id,
    force: true,
  });

  if (
    !member.permissions.has(
      PermissionFlagsBits.ModerateMembers,
    )
  ) {
    fail(
      'Você precisa da permissão Moderar membros ' +
      'para usar este comando.',
    );
  }

  return member;
}

async function fetchTarget(
  guild,
  userId,
  allowMissing = false,
) {
  try {
    return await guild.members.fetch({
      user: userId,
      force: true,
    });
  } catch (error) {
    if (error.code === 10007) {
      if (allowMissing) return null;

      fail(
        'O usuário escolhido não é membro deste servidor.',
      );
    }

    throw error;
  }
}

function checkHierarchy(
  guild,
  actor,
  target,
  creating = false,
) {
  if (!target) return;

  if (
    creating &&
    target.id === actor.id
  ) {
    fail('Você não pode advertir a si mesmo.');
  }

  if (
    creating &&
    target.user.bot
  ) {
    fail(
      'Escolha um membro humano para registrar uma advertência.',
    );
  }

  if (actor.id === guild.ownerId) {
    return;
  }

  if (
    target.id === guild.ownerId ||
    actor.roles.highest.comparePositionTo(
      target.roles.highest,
    ) <= 0
  ) {
    fail(
      'Você só pode realizar esta ação para ' +
      'membros abaixo do seu cargo.',
    );
  }
}

async function requireCase(
  db,
  guildId,
  id,
) {
  const record = await getModerationCase(db, {
    guildId,
    id,
  });

  if (!record) {
    fail('Caso não encontrado neste servidor.');
  }

  return record;
}

async function listCases(interaction, db) {
  const member = interaction.options.getUser(
    'membro',
  );

  const action = interaction.options.getString(
    'acao',
  ) ?? 'all';

  const state = interaction.options.getString(
    'estado',
  ) ?? 'all';

  const before = interaction.options.getString(
    'antes',
  ) ?? null;

  const result = await listModerationCases(db, {
    guildId: interaction.guildId,
    targetUserId: member?.id ?? null,
    action,
    state,
    before,
  });

  if (!result.cases.length) {
    await respond(
      interaction,
      'Nenhum caso encontrado com esses filtros.',
    );

    return;
  }

  const description = result.cases
    .map((record) =>
      `**#${record.id}** · ` +
      `${ACTIONS[record.action] ?? record.action}` +
      ` · ${STATES[record.state] ?? record.state}\n` +
      `Membro: ${memberText(record.targetUserId)}`
    )
    .join('\n\n');

  const content = result.nextBefore
    ? 'Para continuar, repita os mesmos filtros e use ' +
      `\`antes:${result.nextBefore}\` em /casos listar.`
    : 'Fim dos resultados para estes filtros.';

  await respond(
    interaction,
    content,
    [
      {
        title: 'Casos de moderação',
        color: 0xb6d957,
        description,

        footer: {
          text:
            `${result.cases.length} caso(s) nesta página • ` +
            'Use /casos consultar id',
        },
      },
    ],
  );
}

export async function handleModerationCases(
  interaction,
  db,
) {
  if (
    !interaction.isChatInputCommand() ||
    !['advertir', 'casos'].includes(
      interaction.commandName,
    )
  ) {
    return false;
  }

  let saved = null;
  let writeAttempted = false;

  try {
    await interaction.deferReply({
      flags: MessageFlags.Ephemeral,
    });

    if (
      !interaction.inGuild() ||
      !interaction.guild
    ) {
      fail(
        'Use este comando dentro de um servidor.',
      );
    }

    const actor = await fetchActor(interaction);

    if (interaction.commandName === 'advertir') {
      const user = interaction.options.getUser(
        'membro',
        true,
      );

      const target = await fetchTarget(
        interaction.guild,
        user.id,
      );

      checkHierarchy(
        interaction.guild,
        actor,
        target,
        true,
      );

      writeAttempted = true;

      saved = await recordModerationWarning(db, {
        guildId: interaction.guildId,
        actorId: interaction.user.id,
        targetUserId: target.id,

        reason: interaction.options.getString(
          'motivo',
          true,
        ),
      });

      await respond(
        interaction,
        `✅ Advertência registrada no caso #${saved.id}. ` +
        'Nenhuma mensagem direta foi enviada ao membro.',
        caseEmbeds(saved),
      );

      return true;
    }

    const subcommand =
      interaction.options.getSubcommand();

    if (subcommand === 'listar') {
      await listCases(interaction, db);

      return true;
    }

    if (
      !['consultar', 'revogar'].includes(subcommand)
    ) {
      fail(
        'Este comando de casos não é reconhecido.',
      );
    }

    const id = interaction.options.getString(
      'id',
      true,
    );

    const record = await requireCase(
      db,
      interaction.guildId,
      id,
    );

    if (subcommand === 'consultar') {
      await respond(
        interaction,

        record.state === 'draft'
          ? 'Este caso é um rascunho. Nenhuma ação foi aplicada.'
          : 'Detalhes do caso neste servidor.',

        caseEmbeds(record),
      );

      return true;
    }

    if (
      record.action !== 'warn' ||
      record.state !== 'applied'
    ) {
      fail(
        'Somente advertências aplicadas podem ' +
        'ser revogadas por este comando.',
      );
    }

    const target = await fetchTarget(
      interaction.guild,
      record.targetUserId,
      true,
    );

    checkHierarchy(
      interaction.guild,
      actor,
      target,
    );

    writeAttempted = true;

    saved = await revokeModerationWarning(db, {
      guildId: interaction.guildId,
      actorId: interaction.user.id,
      id: record.id,

      reason: interaction.options.getString(
        'motivo',
        true,
      ),

      expectedRevision: record.revision,
    });

    await respond(
      interaction,
      `✅ Advertência do caso #${saved.id} revogada. ` +
      'O histórico foi preservado.',
      caseEmbeds(saved),
    );
  } catch (error) {
    const known = [
      'ModerationCommandError',
      'ModerationWarningError',
      'ModerationCaseError',
    ].includes(error.name);

    let message;

    if (saved) {
      message =
        `O caso #${saved.id} foi salvo, ` +
        'mas a resposta não foi concluída. ' +
        'Consulte esse ID antes de executar outra ação.';
    } else if (known) {
      message = error.message;
    } else if (writeAttempted) {
      message =
        'Não consegui confirmar o resultado da operação. ' +
        'Consulte os casos no dashboard antes ' +
        'de repetir o comando.';
    } else {
      message =
        'Não foi possível concluir a consulta. ' +
        'Tente novamente mais tarde.';
    }

    if (!known || saved) {
      console.error(
        'Falha nos comandos de casos:',
        error.code ?? error.name,
        saved ? `Caso #${saved.id}` : '',
      );
    }

    try {
      await respond(interaction, message);
    } catch (replyError) {
      console.error(
        'Não foi possível responder ao comando de casos:',
        replyError.code ?? replyError.name,
      );
    }
  }

  return true;
}
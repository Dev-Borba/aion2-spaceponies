import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';

import { card } from '../shared/discord/embeds.js';

import {
  getShugoAlertSettings,
  saveShugoAlertSettings,
} from '../modules/aion2/shugo/shugo-settings.js';

import {
  publishShugoPanel,
} from '../modules/aion2/shugo/shugo-panel-publish.js';

export async function handleShugo(interaction, db, guildId) {
  if (
    !interaction.isChatInputCommand() ||
    interaction.commandName !== 'shugo'
  ) {
    return false;
  }

  if (
    !interaction.inGuild() ||
    interaction.guildId !== guildId
  ) {
    await interaction.reply({
      content: 'Este comando só funciona no servidor configurado.',
      flags: MessageFlags.Ephemeral,
    });

    return true;
  }

  if (
    !interaction.memberPermissions?.has(
      PermissionFlagsBits.ManageGuild,
    )
  ) {
    await interaction.reply({
      content: 'Você precisa da permissão Gerenciar Servidor.',
      flags: MessageFlags.Ephemeral,
    });

    return true;
  }

  await interaction.deferReply({
    flags: MessageFlags.Ephemeral,
  });

  const reply = (embed) =>
    interaction.editReply({
      embeds: [embed],
      allowedMentions: { parse: [] },
    });

  const subcommand = interaction.options.getSubcommand();

  if (subcommand === 'painel') {
    const selectedChannel =
      interaction.options.getChannel('canal');

    const targetChannelId =
      selectedChannel?.id ?? interaction.channelId;

    const result = await publishShugoPanel({
      db,
      client: interaction.client,
      guildId,
      channelId: targetChannelId,
      actorId: interaction.user.id,
    });

    let title;
    let description;

    if (result.moved) {
      title = '✅ Painel movido';

      description = [
        `O painel agora está em <#${targetChannelId}>.`,
        'As próximas atualizações serão feitas nesse canal.',
      ];
    } else if (result.updated) {
      title = '✅ Painel atualizado';

      description = [
        `O painel de <#${targetChannelId}> foi atualizado.`,
      ];
    } else {
      title = '✅ Painel publicado';

      description = [
        `O painel foi publicado em <#${targetChannelId}>.`,
      ];
    }

    description.push(
      '',
      `[Abrir painel](${result.url})`,
    );

    if (result.cleanupFailed) {
      description.push(
        '',
        '⚠️ Não consegui remover a mensagem do painel anterior.',
        'Você pode apagar essa mensagem manualmente. ' +
          'Ela não receberá mais atualizações periódicas.',
      );
    }

    description.push(
      '',
      'Os horários dependem de uma sincronização válida da fonte.',
    );

    await reply(
      card(title, description.join('\n')),
    );

    return true;
  }

  const settings = await getShugoAlertSettings(db, guildId);

  if (subcommand === 'listar') {
    const embed = card(
      '🔔 Alertas Shugo • SA',
      'Configuração dos avisos por evento.',
    );

    for (let index = 0; index < settings.length; index += 1) {
      const setting = settings[index];

      embed.addFields({
        name: setting.name,
        value: [
          `${
            setting.enabled ? '▶️ Ativo' : '⏸️ Pausado'
          } • ${setting.leadMinutes} min antes`,
          setting.channelId
            ? `Canal: <#${setting.channelId}>`
            : 'Canal: —',
          setting.roleId
            ? `Cargo: <@&${setting.roleId}>`
            : 'Cargo: —',
        ].join('\n'),
        inline: true,
      });

      if (
        index % 2 === 1 &&
        index < settings.length - 1
      ) {
        embed.addFields({
          name: '\u200B',
          value: '\u200B',
          inline: true,
        });
      }
    }

    embed.setFooter({
      text: 'Configurações de alertas • Não é o painel de horários',
    });

    await reply(embed);
    return true;
  }

  if (subcommand !== 'configurar') {
    await reply(card('Comando desconhecido'));
    return true;
  }

  const options = interaction.options;
  const eventId = options.getString('evento', true);

  const current = settings.find(
    (setting) => setting.eventId === eventId,
  );

  if (!current) {
    await reply(card('Evento Shugo desconhecido.'));
    return true;
  }

  const selectedChannel = options.getChannel('canal');
  const selectedRole = options.getRole('cargo');

  const removeRole =
    options.getBoolean('remover_cargo') === true;

  if (selectedRole && removeRole) {
    await reply(
      card(
        'Escolha um cargo ou remova o atual, uma opção por vez.',
      ),
    );

    return true;
  }

  const enabled = options.getBoolean('ativo', true);

  const channelId =
    selectedChannel?.id ?? current.channelId;

  const roleId = removeRole
    ? null
    : selectedRole?.id ?? current.roleId;

  const leadMinutes =
    options.getInteger('antecedencia') ??
    current.leadMinutes;

  const reject = async (message) => {
    await reply(
      card('Não foi possível configurar', message),
    );

    return true;
  };

  if (enabled && !channelId) {
    return reject(
      'Escolha um canal para ativar este alerta.',
    );
  }

  if (enabled || selectedChannel) {
    const channel =
      await interaction.guild.channels.fetch(channelId);

    if (
      !channel ||
      ![
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement,
      ].includes(channel.type)
    ) {
      return reject(
        'Escolha um canal de texto ou de anúncios.',
      );
    }

    const member =
      await interaction.guild.members.fetch(
        interaction.user.id,
      );

    if (
      !channel.permissionsFor(member)?.has(
        PermissionFlagsBits.ViewChannel,
      )
    ) {
      return reject(
        'Você precisa ter acesso ao canal escolhido.',
      );
    }

    const bot =
      await interaction.guild.members.fetchMe();

    if (
      !channel.permissionsFor(bot)?.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ])
    ) {
      return reject(
        'O bot precisa de Ver Canal, Enviar Mensagens ' +
          'e Inserir Links no canal escolhido.',
      );
    }
  }

  if (roleId && (enabled || selectedRole)) {
    const role =
      await interaction.guild.roles.fetch(roleId);

    if (
      !role ||
      role.id === guildId ||
      role.managed ||
      !role.mentionable
    ) {
      return reject(
        'Escolha um cargo comum com a opção de permitir ' +
          'menções ativada. O cargo @everyone não pode ser usado.',
      );
    }
  }

  await saveShugoAlertSettings(db, {
    guildId,
    actorId: interaction.user.id,
    eventId,
    enabled,
    channelId,
    roleId,
    leadMinutes,
  });

  await reply(
    card(
      '✅ Configuração salva',
      [
        current.name,
        '',
        `Alerta: ${enabled ? 'Habilitado' : 'Pausado'}`,
        `Canal: ${
          channelId ? `<#${channelId}>` : 'Não configurado'
        }`,
        `Antecedência: ${leadMinutes} minutos`,
        `Cargo: ${
          roleId ? `<@&${roleId}>` : 'Sem menção'
        }`,
        '',
        'O envio depende da sincronização ativa ' +
          'e de um cronograma válido.',
      ].join('\n'),
    ),
  );

  return true;
}
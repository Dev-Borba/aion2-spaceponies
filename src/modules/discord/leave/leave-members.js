import {
  ChannelType,
  PermissionFlagsBits,
} from 'discord.js';

import { getLeaveSettings } from './leave-settings.js';

import {
  createLeaveContext,
  createLeaveMessage,
} from './leave-message.js';

// Envia a despedida configurada no site quando alguém sai do servidor.
export async function handleLeaveMember(db, member) {
  if (!member?.guild || member.user?.bot) return;

  const settings = await getLeaveSettings(db, {
    guildId: member.guild.id,
  });

  if (
    !settings.configured ||
    !settings.enabled ||
    !settings.channelId
  ) {
    return;
  }

  const channel = await member.guild.channels.fetch(
    settings.channelId,
  );

  if (
    !channel ||
    channel.guildId !== member.guild.id ||
    ![
      ChannelType.GuildText,
      ChannelType.GuildAnnouncement,
    ].includes(channel.type)
  ) {
    throw new Error('O canal de despedidas não está disponível.');
  }

  const payload = createLeaveMessage({
    settings,
    context: createLeaveContext(member),
  });

  const bot = await member.guild.members.fetchMe();
  const permissions = channel.permissionsFor(bot);

  const required = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
  ];

  if (payload.embeds.length > 0) {
    required.push(PermissionFlagsBits.EmbedLinks);
  }

  if (
    bot.isCommunicationDisabled() ||
    !permissions?.has(required)
  ) {
    throw new Error(
      'A Mabel não tem permissão para enviar a despedida neste canal.',
    );
  }

  await channel.send(payload);
}

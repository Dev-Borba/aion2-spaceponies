import {
  ChannelType,
  PermissionFlagsBits,
} from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';

import { getWelcomeSettings } from './welcome-settings.js';

import {
  createWelcomeContext,
  createWelcomeMessage,
} from './welcome-message.js';

async function sendWelcome(member, settings) {
  if (!settings.enabled || !settings.channelId) return;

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
    throw new Error(
      'O canal de boas-vindas não está disponível.',
    );
  }

  const payload = createWelcomeMessage({
    settings,
    context: createWelcomeContext(member),
  });

  const bot = await member.guild.members.fetchMe();
  const permissions = channel.permissionsFor(bot);

  const requiredPermissions = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
  ];

  if (payload.embeds.length > 0) {
    requiredPermissions.push(
      PermissionFlagsBits.EmbedLinks,
    );
  }

  if (
    bot.isCommunicationDisabled() ||
    !permissions?.has(requiredPermissions)
  ) {
    throw new Error(
      'A Mabel não tem permissão para enviar as boas-vindas neste canal.',
    );
  }

  await channel.send(payload);
}

async function applyAutorole(member, settings) {
  if (
    !settings.autoroleEnabled ||
    !settings.autoroleId ||
    member.pending
  ) {
    return;
  }

  const role = await member.guild.roles.fetch(
    settings.autoroleId,
  );

  if (
    !role ||
    role.id === member.guild.id ||
    role.managed
  ) {
    throw new Error(
      'O cargo automático não está disponível.',
    );
  }

  const bot = await member.guild.members.fetchMe();

  if (
    bot.isCommunicationDisabled() ||
    !bot.permissions.has(PermissionFlagsBits.ManageRoles) ||
    bot.roles.highest.comparePositionTo(role) <= 0
  ) {
    throw new Error(
      'A Mabel precisa de Gerenciar Cargos e de um cargo acima do cargo automático.',
    );
  }

  // Atualiza os dados antes de alterar os cargos.
  const currentMember = await member.guild.members.fetch({
    user: member.id,
    force: true,
  });

  if (
    currentMember.pending ||
    currentMember.user.bot ||
    currentMember.roles.cache.has(role.id)
  ) {
    return;
  }

  await currentMember.roles.add(
    role,
    'Cargo automático de entrada configurado no dashboard da Mabel.',
  );
}

function logFailure(guildId, action, error) {
  const proprio = error?.name === 'Error' && /^(A Mabel|O canal)/.test(error.message ?? '');
  avisarAdmin(guildId, 'welcome', action, 'Boas-vindas com problema',
    `Houve ${action}. ${proprio ? error.message : error?.code === 10003 ? 'O canal escolhido não existe mais.' : error?.code === 50013 || error?.code === 50001 ? 'A MABEL não tem permissão para isso.' : `Erro: ${error?.code ?? error?.name}.`} Confira **Boas-vindas** no site.`);

  console.error(
    `Boas-vindas: ${action} • servidor ${guildId}:`,
    error.name,
    error.message,
  );
}

export async function handleWelcomeMember(db, member) {
  if (!member?.guild || member.user.bot) return;

  const settings = await getWelcomeSettings(
    db,
    member.guild.id,
  );

  // Uma falha no cargo não impede a mensagem,
  // e uma falha na mensagem não impede o cargo.
  const results = await Promise.allSettled([
    sendWelcome(member, settings),
    applyAutorole(member, settings),
  ]);

  const actions = [
    'falha no envio da mensagem',
    'falha ao aplicar o cargo automático',
  ];

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      logFailure(
        member.guild.id,
        actions[index],
        result.reason,
      );
    }
  });
}

export async function handleWelcomeScreeningComplete(
  db,
  previousMember,
  member,
) {
  if (
    !member?.guild ||
    member.user.bot ||
    previousMember.pending !== true ||
    member.pending !== false
  ) {
    return;
  }

  // Em servidores com triagem de membros, o cargo
  // só é aplicado depois da conclusão da triagem.
  const settings = await getWelcomeSettings(
    db,
    member.guild.id,
  );

  try {
    await applyAutorole(member, settings);
  } catch (error) {
    logFailure(
      member.guild.id,
      'falha ao aplicar o cargo após a triagem',
      error,
    );
  }
}
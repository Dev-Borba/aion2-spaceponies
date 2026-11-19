import {
  ChannelType,
  PermissionFlagsBits as P,
  REST,
  Routes,
} from 'discord.js';

import {
  validateWelcomeSettings,
} from '../modules/discord/welcome/welcome-settings.js';

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function isId(value) {
  return typeof value === 'string' && /^\d{17,20}$/.test(value);
}

function bits(value) {
  if (typeof value !== 'string' || !/^\d{1,100}$/.test(value)) {
    fail('O Discord retornou permissões inválidas.', 503);
  }

  return BigInt(value);
}

function has(permissions, required) {
  return (
    (permissions & P.Administrator) !== 0n ||
    (permissions & required) === required
  );
}

function memberAccess(guild, roles, member, id) {
  if (
    member?.user?.id !== id ||
    !Array.isArray(member.roles) ||
    !member.roles.every(isId)
  ) {
    fail('O Discord retornou dados de membro inválidos.', 503);
  }

  const ids = new Set([guild.id, ...member.roles]);
  const assigned = [];
  let permissions = 0n;

  for (const roleId of ids) {
    const role = roles.get(roleId);

    if (!role || !Number.isInteger(role.position)) {
      fail('Os cargos do servidor mudaram. Tente novamente.', 503);
    }

    assigned.push(role);
    permissions |= bits(role.permissions);
  }

  const owner = guild.owner_id === id;

  if (owner) permissions |= P.Administrator;

  return {
    id,
    ids,
    assigned,
    permissions,
    owner,
    timedOut:
      Date.parse(member.communication_disabled_until ?? '') > Date.now(),
  };
}

function permissionsInChannel(access, channel, guildId) {
  if (has(access.permissions, P.Administrator)) {
    return access.permissions;
  }

  if (!Array.isArray(channel.permission_overwrites)) {
    fail('O Discord retornou permissões de canal inválidas.', 503);
  }

  // Ordem do Discord: @everyone, cargos do membro, membro.
  const layers = [
    { allow: 0n, deny: 0n },
    { allow: 0n, deny: 0n },
    { allow: 0n, deny: 0n },
  ];

  for (const item of channel.permission_overwrites) {
    let layer;

    if (item.type === 0 && item.id === guildId) {
      layer = layers[0];
    } else if (item.type === 0 && access.ids.has(item.id)) {
      layer = layers[1];
    } else if (item.type === 1 && item.id === access.id) {
      layer = layers[2];
    } else {
      continue;
    }

    layer.allow |= bits(item.allow);
    layer.deny |= bits(item.deny);
  }

  return layers.reduce(
    (permissions, layer) => (permissions & ~layer.deny) | layer.allow,
    access.permissions,
  );
}

function canAssign(access, target, guildId) {
  if (access.timedOut || !has(access.permissions, P.ManageRoles)) {
    return false;
  }

  if (access.owner) return true;

  return access.assigned.some((role) => {
    if (role.id === guildId || role.id === target.id) return false;

    if (role.position !== target.position) {
      return role.position > target.position;
    }

    // Com a mesma posição, o cargo mais antigo fica acima.
    return BigInt(role.id) < BigInt(target.id);
  });
}

export function createDashboardWelcomeValidator(config) {
  const rest = new REST({
    version: '10',
    timeout: 10_000,
    retries: 1,
  }).setToken(config.botToken);

  async function read(route) {
    try {
      return await rest.get(route);
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        fail(
          'O servidor, canal ou membro não está acessível à Mabel.',
          403,
        );
      }

      fail('Não foi possível consultar o Discord. Tente novamente.', 503);
    }
  }

  async function validate({ guildId, actorId, settings }) {
    if (!isId(guildId) || !isId(actorId)) {
      fail('Servidor ou usuário inválido.');
    }

    const value = validateWelcomeSettings(settings, guildId);

    const [guild, actorMember] = await Promise.all([
      read(Routes.guild(guildId)),
      read(Routes.guildMember(guildId, actorId)),
    ]);

    if (
      guild?.id !== guildId ||
      !isId(guild.owner_id) ||
      !Array.isArray(guild.roles)
    ) {
      fail('O Discord retornou dados de servidor inválidos.', 503);
    }

    const roles = new Map(guild.roles.map((role) => [role.id, role]));
    const actor = memberAccess(guild, roles, actorMember, actorId);

    if (actor.timedOut || !has(actor.permissions, P.Administrator)) {
      fail(
        'Somente o dono ou um administrador pode alterar as boas-vindas.',
        403,
      );
    }

    // Permite desligar os recursos mesmo que o canal ou o cargo
    // anterior tenha sido removido do Discord.
    if (!value.enabled && !value.autoroleEnabled) return value;

    const botUser = await read(Routes.user('@me'));

    if (!isId(botUser?.id)) {
      fail('Não foi possível identificar a Mabel no Discord.', 503);
    }

    const [botMember, channel] = await Promise.all([
      read(Routes.guildMember(guildId, botUser.id)),
      value.enabled ? read(Routes.channel(value.channelId)) : null,
    ]);

    const bot = memberAccess(guild, roles, botMember, botUser.id);

    if (value.enabled) {
      if (
        channel?.id !== value.channelId ||
        channel.guild_id !== guildId ||
        ![ChannelType.GuildText, ChannelType.GuildAnnouncement]
          .includes(channel.type)
      ) {
        fail('Escolha um canal de texto ou de anúncios deste servidor.');
      }

      let required = P.ViewChannel | P.SendMessages;

      if (value.embedEnabled) required |= P.EmbedLinks;

      if (
        bot.timedOut ||
        !has(permissionsInChannel(bot, channel, guildId), required)
      ) {
        fail(
          value.embedEnabled
            ? 'A Mabel precisa poder ver o canal, enviar mensagens e inserir links.'
            : 'A Mabel precisa poder ver o canal e enviar mensagens.',
          403,
        );
      }
    }

    if (value.autoroleEnabled) {
      const role = roles.get(value.autoroleId);

      if (
        !role ||
        role.id === guildId ||
        role.managed !== false ||
        !Number.isInteger(role.position)
      ) {
        fail('Escolha um cargo comum deste servidor para a entrada.');
      }

      if (!canAssign(actor, role, guildId)) {
        fail('Você não pode atribuir esse cargo no Discord.', 403);
      }

      if (!canAssign(bot, role, guildId)) {
        fail(
          'A Mabel precisa de Gerenciar Cargos e de um cargo acima do cargo de entrada.',
          403,
        );
      }
    }

    return value;
  }

  return Object.freeze({ validate });
}
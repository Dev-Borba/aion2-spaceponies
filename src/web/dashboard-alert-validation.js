import {
  REST,
  Routes,
  ChannelType,
  PermissionFlagsBits,
} from 'discord.js';

import { shugoEventNames } from '../config/shugo.js';

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function isDiscordId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function permissionBits(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{1,100}$/.test(value)
  ) {
    fail('O Discord retornou permissões inválidas.', 503);
  }

  return BigInt(value);
}

function hasPermission(permissions, required) {
  return (
    (permissions & PermissionFlagsBits.Administrator) !== 0n ||
    (permissions & required) === required
  );
}

function basePermissions(guild, roles, member, userId) {
  if (guild.owner_id === userId) {
    return PermissionFlagsBits.Administrator;
  }

  if (
    !Array.isArray(member.roles) ||
    !member.roles.every(isDiscordId)
  ) {
    fail('O Discord retornou dados de membro inválidos.', 503);
  }

  const roleIds = new Set([guild.id, ...member.roles]);
  let permissions = 0n;

  for (const roleId of roleIds) {
    const role = roles.find((item) => item.id === roleId);

    if (!role) {
      fail(
        'Os cargos do servidor mudaram. Tente novamente.',
        503,
      );
    }

    permissions |= permissionBits(role.permissions);
  }

  return permissions;
}

function channelPermissions(base, channel, member, userId, guildId) {
  if (hasPermission(base, PermissionFlagsBits.Administrator)) {
    return base;
  }

  const overwrites = channel.permission_overwrites;

  if (!Array.isArray(overwrites)) {
    fail('O Discord retornou permissões de canal inválidas.', 503);
  }

  let permissions = base;

  const apply = (overwrite) => {
    permissions &= ~permissionBits(overwrite.deny);
    permissions |= permissionBits(overwrite.allow);
  };

  const everyone = overwrites.find(
    (item) => item.type === 0 && item.id === guildId,
  );

  if (everyone) {
    apply(everyone);
  }

  const memberRoles = new Set(member.roles);

  let allow = 0n;
  let deny = 0n;

  for (const overwrite of overwrites) {
    if (
      overwrite.type === 0 &&
      overwrite.id !== guildId &&
      memberRoles.has(overwrite.id)
    ) {
      allow |= permissionBits(overwrite.allow);
      deny |= permissionBits(overwrite.deny);
    }
  }

  permissions = (permissions & ~deny) | allow;

  const personal = overwrites.find(
    (item) => item.type === 1 && item.id === userId,
  );

  if (personal) {
    apply(personal);
  }

  return permissions;
}

function validateSetting(setting) {
  if (
    !setting ||
    typeof setting !== 'object' ||
    Array.isArray(setting)
  ) {
    fail('Configuração de alerta inválida.');
  }

  if (
    typeof setting.eventId !== 'string' ||
    !Object.hasOwn(shugoEventNames, setting.eventId)
  ) {
    fail('Evento Shugo desconhecido.');
  }

  if (typeof setting.enabled !== 'boolean') {
    fail('Escolha se o alerta ficará ativo ou pausado.');
  }

  if (
    !Number.isInteger(setting.leadMinutes) ||
    setting.leadMinutes < 0 ||
    setting.leadMinutes > 120
  ) {
    fail('Escolha uma antecedência de 0 a 120 minutos.');
  }

  for (const key of ['channelId', 'roleId']) {
    if (
      setting[key] !== null &&
      !isDiscordId(setting[key])
    ) {
      fail(
        key === 'channelId'
          ? 'Escolha um canal válido.'
          : 'Escolha um cargo válido.',
      );
    }
  }

  if (setting.enabled && setting.channelId === null) {
    fail('Escolha um canal para ativar o alerta.');
  }

  // Retorna apenas os campos aceitos pelo salvamento.
  return {
    eventId: setting.eventId,
    enabled: setting.enabled,
    channelId: setting.channelId,
    roleId: setting.roleId,
    leadMinutes: setting.leadMinutes,
  };
}

export function createDashboardAlertValidator(config) {
  const rest = new REST({
    version: '10',
    timeout: 10_000,
    retries: 1,
  }).setToken(config.botToken);

  async function readDiscord(route) {
    try {
      return await rest.get(route);
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        fail(
          'Não foi possível acessar o servidor, canal ou membro. ' +
          'Confira as permissões e tente novamente.',
          403,
        );
      }

      fail(
        'Não foi possível conferir os dados no Discord. Tente novamente.',
        503,
      );
    }
  }

  async function validate({ guildId, actorId, setting }) {
    if (!isDiscordId(guildId) || !isDiscordId(actorId)) {
      fail('Servidor ou usuário inválido.');
    }

    const validated = validateSetting(setting);

    const [guild, actor, botUser] = await Promise.all([
      readDiscord(Routes.guild(guildId)),
      readDiscord(Routes.guildMember(guildId, actorId)),
      readDiscord(Routes.user('@me')),
    ]);

    if (
      guild.id !== guildId ||
      !Array.isArray(guild.roles) ||
      !isDiscordId(botUser.id) ||
      actor.user?.id !== actorId
    ) {
      fail('O Discord retornou dados inválidos.', 503);
    }

    const roles = guild.roles;

    const actorBase = basePermissions(
      guild,
      roles,
      actor,
      actorId,
    );

    if (
      !hasPermission(
        actorBase,
        PermissionFlagsBits.ManageGuild,
      )
    ) {
      fail(
        'Você precisa da permissão Gerenciar Servidor.',
        403,
      );
    }

    if (validated.channelId !== null) {
      const [channel, botMember] = await Promise.all([
        readDiscord(Routes.channel(validated.channelId)),
        readDiscord(
          Routes.guildMember(guildId, botUser.id),
        ),
      ]);

      if (
        channel.guild_id !== guildId ||
        ![
          ChannelType.GuildText,
          ChannelType.GuildAnnouncement,
        ].includes(channel.type)
      ) {
        fail(
          'Escolha um canal de texto ou de anúncios deste servidor.',
        );
      }

      const actorPermissions = channelPermissions(
        actorBase,
        channel,
        actor,
        actorId,
        guildId,
      );

      if (
        !hasPermission(
          actorPermissions,
          PermissionFlagsBits.ViewChannel,
        )
      ) {
        fail(
          'Você precisa ter acesso ao canal escolhido.',
          403,
        );
      }

      const botBase = basePermissions(
        guild,
        roles,
        botMember,
        botUser.id,
      );

      const botPermissions = channelPermissions(
        botBase,
        channel,
        botMember,
        botUser.id,
        guildId,
      );

      const requiredPermissions =
        PermissionFlagsBits.ViewChannel |
        PermissionFlagsBits.SendMessages |
        PermissionFlagsBits.EmbedLinks;

      const botTimedOut =
        botMember.communication_disabled_until &&
        Date.parse(botMember.communication_disabled_until) > Date.now();

      if (
        botTimedOut ||
        !hasPermission(botPermissions, requiredPermissions)
      ) {
        fail(
          'A Mabel precisa poder Ver Canal, Enviar Mensagens ' +
          'e Inserir Links no canal escolhido.',
          403,
        );
      }
    }

    if (validated.roleId !== null) {
      const role = roles.find(
        (item) => item.id === validated.roleId,
      );

      if (
        !role ||
        role.id === guildId ||
        role.managed ||
        !role.mentionable
      ) {
        fail(
          'Escolha um cargo comum com menções permitidas. ' +
          'O cargo @everyone não pode ser usado.',
        );
      }
    }

    return validated;
  }

  return Object.freeze({ validate });
}
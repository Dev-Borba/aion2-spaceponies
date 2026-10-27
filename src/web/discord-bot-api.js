import { REST, Routes, ChannelType } from 'discord.js';

function serviceError(message, statusCode = 503) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function isDiscordId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function validateGuildId(guildId) {
  if (!isDiscordId(guildId)) {
    throw serviceError('Servidor inválido.', 400);
  }
}

function publicGuild(guild) {
  if (
    !guild ||
    !isDiscordId(guild.id) ||
    typeof guild.name !== 'string'
  ) {
    throw serviceError(
      'O Discord retornou dados de servidor inválidos.',
    );
  }

  return {
    id: guild.id,
    name: guild.name,
    icon: guild.icon ?? null,
  };
}

function comparePosition(a, b) {
  return (
    a.position - b.position ||
    a.name.localeCompare(b.name, 'pt-BR') ||
    a.id.localeCompare(b.id)
  );
}

export function createDiscordBotApi(config) {
  if (!config.botToken) {
    throw new Error('Configure DISCORD_TOKEN no serviço web.');
  }

  const rest = new REST({
    version: '10',
    timeout: 10_000,
    retries: 1,
  }).setToken(config.botToken);

  async function listGuilds() {
    const guilds = new Map();
    let after = '0';

    // Consulta por páginas para suportar mais de 200 servidores.
    for (let page = 0; page < 50; page += 1) {
      let result;

      try {
        result = await rest.get(Routes.userGuilds(), {
          query: new URLSearchParams({
            limit: '200',
            after,
          }),
        });
      } catch {
        throw serviceError(
          'Não foi possível consultar os servidores da Mabel.',
        );
      }

      if (!Array.isArray(result) || result.length > 200) {
        throw serviceError(
          'Resposta inválida ao consultar os servidores da Mabel.',
        );
      }

      let nextAfter = after;

      for (const item of result) {
        const guild = publicGuild(item);
        guilds.set(guild.id, guild);

        if (BigInt(guild.id) > BigInt(nextAfter)) {
          nextAfter = guild.id;
        }
      }

      if (result.length < 200) {
        return [...guilds.values()];
      }

      if (nextAfter === after) {
        throw serviceError(
          'Não foi possível continuar a consulta dos servidores.',
        );
      }

      after = nextAfter;
    }

    throw serviceError(
      'A consulta excedeu o limite de páginas. Tente novamente mais tarde.',
    );
  }

  async function getGuild(guildId) {
    validateGuildId(guildId);

    try {
      const guild = await rest.get(Routes.guild(guildId));

      return publicGuild(guild);
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        return null;
      }

      throw serviceError(
        'Não foi possível verificar o acesso da Mabel ao servidor.',
      );
    }
  }

  async function listChannels(guildId) {
    validateGuildId(guildId);

    let result;

    try {
      result = await rest.get(Routes.guildChannels(guildId));
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        throw serviceError(
          'A Mabel não conseguiu acessar os canais deste servidor.',
          403,
        );
      }

      throw serviceError(
        'Não foi possível consultar os canais do Discord.',
      );
    }

    if (!Array.isArray(result)) {
      throw serviceError(
        'O Discord retornou uma lista de canais inválida.',
      );
    }

    const channels = [];
    const categories = [];
    const seen = new Set();

    for (const item of result) {
      if (
        !item ||
        !isDiscordId(item.id) ||
        typeof item.name !== 'string' ||
        !Number.isInteger(item.type) ||
        (
          item.guild_id !== undefined &&
          item.guild_id !== guildId
        ) ||
        seen.has(item.id)
      ) {
        throw serviceError(
          'O Discord retornou dados de canal inválidos.',
        );
      }

      seen.add(item.id);

      const supportedTypes = [
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement,
        ChannelType.GuildCategory,
      ];

      if (!supportedTypes.includes(item.type)) {
        continue;
      }

      if (
        !Number.isInteger(item.position) ||
        (
          item.parent_id != null &&
          !isDiscordId(item.parent_id)
        )
      ) {
        throw serviceError(
          'O Discord retornou a organização dos canais inválida.',
        );
      }

      const channel = {
        id: item.id,
        name: item.name,
        type: item.type,
        position: item.position,
        parentId: item.parent_id ?? null,
      };

      if (item.type === ChannelType.GuildCategory) {
        categories.push(channel);
      } else {
        channels.push(channel);
      }
    }

    categories.sort(comparePosition);
    channels.sort(comparePosition);

    return {
      channels,
      categories,
    };
  }

  async function listRoles(guildId) {
    validateGuildId(guildId);

    let result;

    try {
      result = await rest.get(Routes.guildRoles(guildId));
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        throw serviceError(
          'A Mabel não conseguiu acessar os cargos deste servidor.',
          403,
        );
      }

      throw serviceError(
        'Não foi possível consultar os cargos do Discord.',
      );
    }

    if (!Array.isArray(result)) {
      throw serviceError(
        'O Discord retornou uma lista de cargos inválida.',
      );
    }

    const roles = [];
    const seen = new Set();

    for (const item of result) {
      if (
        !item ||
        !isDiscordId(item.id) ||
        typeof item.name !== 'string' ||
        !Number.isInteger(item.position) ||
        typeof item.managed !== 'boolean' ||
        typeof item.mentionable !== 'boolean' ||
        seen.has(item.id)
      ) {
        throw serviceError(
          'O Discord retornou dados de cargo inválidos.',
        );
      }

      seen.add(item.id);

      roles.push({
        id: item.id,
        name: item.name,
        position: item.position,
        managed: item.managed,
        mentionable: item.mentionable,
        isEveryone: item.id === guildId,

        // Regra atual dos alertas: cargo comum e mencionável.
        selectable:
          item.id !== guildId &&
          !item.managed &&
          item.mentionable,
      });
    }

    // Exibe primeiro os cargos mais altos.
    roles.sort((a, b) => (
      b.position - a.position ||
      a.name.localeCompare(b.name, 'pt-BR') ||
      a.id.localeCompare(b.id)
    ));

    return roles;
  }

  return Object.freeze({
    listGuilds,
    getGuild,
    listChannels,
    listRoles,
  });
}
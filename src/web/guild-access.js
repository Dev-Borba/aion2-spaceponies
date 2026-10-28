import { PermissionFlagsBits } from 'discord.js';

const USER_GUILDS_URL =
  'https://discord.com/api/v10/users/@me/guilds?limit=200';

const pendingRequests = new WeakMap();
const rateLimits = new WeakMap();

function accessError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function requireSession(session) {
  if (
    !session ||
    typeof session.accessToken !== 'string' ||
    !Number.isFinite(session.tokenExpiresAt) ||
    session.tokenExpiresAt <= Date.now()
  ) {
    throw accessError(
      'Sua sessão expirou. Entre novamente pelo Discord.',
      401,
    );
  }
}

function isGuildAdmin(guild) {
  if (guild.owner === true) {
    return true;
  }

  if (
    typeof guild.permissions !== 'string' ||
    !/^\d{1,100}$/.test(guild.permissions)
  ) {
    return false;
  }

  const permissions = BigInt(guild.permissions);

  return (
    permissions & PermissionFlagsBits.Administrator
  ) !== 0n;
}

function rateLimitError(until) {
  const seconds = Math.max(
    1,
    Math.ceil((until - Date.now()) / 1000),
  );

  return accessError(
    `O Discord limitou temporariamente as consultas. ` +
      `Aguarde ${seconds} segundos e recarregue a página.`,
    503,
  );
}

async function fetchUserGuilds(session) {
  const blockedUntil = rateLimits.get(session);

  if (blockedUntil && blockedUntil > Date.now()) {
    throw rateLimitError(blockedUntil);
  }

  rateLimits.delete(session);

  let response;

  try {
    response = await fetch(USER_GUILDS_URL, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${session.accessToken}`,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.warn(
      'Consulta de servidores Discord:',
      error.name,
    );

    throw accessError(
      'Não foi possível conectar ao Discord. Tente novamente em alguns instantes.',
      503,
    );
  }

  if (!response.ok) {
    console.warn(
      'Consulta de servidores Discord: HTTP',
      response.status,
    );

    if (response.status === 429) {
      let retrySeconds = Number(
        response.headers.get('retry-after'),
      );

      try {
        const data = await response.json();

        if (
          typeof data.retry_after === 'number' &&
          Number.isFinite(data.retry_after) &&
          data.retry_after > 0
        ) {
          retrySeconds = data.retry_after;
        }
      } catch {
        await response.body?.cancel().catch(() => {});
      }

      if (
        !Number.isFinite(retrySeconds) ||
        retrySeconds <= 0
      ) {
        retrySeconds = 5;
      }

      const until =
        Date.now() + Math.ceil(retrySeconds * 1000);

      rateLimits.set(session, until);
      throw rateLimitError(until);
    }

    await response.body?.cancel();

    if (response.status === 401) {
      throw accessError(
        'Sua autorização expirou ou foi revogada. Entre novamente pelo Discord.',
        401,
      );
    }

    if (response.status === 403) {
      throw accessError(
        'O Discord recusou a consulta dos seus servidores. ' +
          'Entre novamente e autorize o acesso à lista de servidores.',
        403,
      );
    }

    throw accessError(
      'O Discord não conseguiu verificar suas permissões agora. ' +
        'Tente novamente em alguns instantes.',
      503,
    );
  }

  let guilds;

  try {
    guilds = await response.json();
  } catch {
    throw accessError(
      'Resposta inválida ao consultar seus servidores.',
      502,
    );
  }

  if (
    !Array.isArray(guilds) ||
    guilds.length > 200 ||
    !guilds.every(
      (guild) =>
        guild &&
        typeof guild.id === 'string' &&
        /^\d{17,20}$/.test(guild.id) &&
        typeof guild.name === 'string',
    ) ||
    new Set(guilds.map((guild) => guild.id)).size !== guilds.length
  ) {
    throw accessError(
      'Dados de servidores recebidos em formato inválido.',
      502,
    );
  }

  return guilds;
}

async function listUserGuilds(session) {
  requireSession(session);

  const pending = pendingRequests.get(session);

  if (pending) {
    return pending;
  }

  const request = fetchUserGuilds(session);
  pendingRequests.set(session, request);

  try {
    return await request;
  } finally {
    if (pendingRequests.get(session) === request) {
      pendingRequests.delete(session);
    }
  }
}

export async function listDashboardGuilds(session, botApi) {
  requireSession(session);

  const [userGuilds, botGuilds] = await Promise.all([
    listUserGuilds(session),
    botApi.listGuilds(),
  ]);

  const installedGuildIds = new Set(
    botGuilds.map((guild) => guild.id),
  );

  // Retorna somente servidores administrados pelo usuário.
  // Inclui servidores nos quais a Mabel ainda não foi adicionada.
  return userGuilds
    .filter(isGuildAdmin)
    .map((guild) => ({
      id: guild.id,
      name: guild.name,
      icon: guild.icon ?? null,
      canManage: true,
      botInstalled: installedGuildIds.has(guild.id),
    }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR'),
    );
}

export async function listManagedGuilds(session, botApi) {
  const guilds = await listDashboardGuilds(
    session,
    botApi,
  );

  return guilds.filter((guild) => guild.botInstalled);
}

export async function requireGuildAccess(
  session,
  guildId,
  botApi,
  { requireInstalled = true } = {},
) {
  requireSession(session);

  if (
    typeof guildId !== 'string' ||
    !/^\d{17,20}$/.test(guildId)
  ) {
    throw accessError('Servidor inválido.', 400);
  }

  const userGuilds = await listUserGuilds(session);

  const guild = userGuilds.find(
    (item) => item.id === guildId,
  );

  // Aplica a mesma regra mesmo ao acessar uma URL diretamente.
  if (!guild || !isGuildAdmin(guild)) {
    throw accessError(
      'Você precisa ser dono do servidor ou ter a permissão Administrador para acessar este painel.',
      403,
    );
  }

  if (requireInstalled) {
    const installedGuild = await botApi.getGuild(guildId);

    if (!installedGuild) {
      throw accessError(
        'A Mabel não está instalada ou não tem acesso a este servidor.',
        403,
      );
    }
  }

  return {
    id: guild.id,
    name: guild.name,
    icon: guild.icon ?? null,
  };
}
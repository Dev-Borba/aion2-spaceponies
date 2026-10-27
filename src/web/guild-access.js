import { PermissionFlagsBits } from 'discord.js';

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

function canManageGuild(guild) {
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
    (permissions & PermissionFlagsBits.Administrator) !== 0n ||
    (permissions & PermissionFlagsBits.ManageGuild) !== 0n
  );
}

async function listUserGuilds(session) {
  requireSession(session);

  let response;

  try {
    response = await fetch(
      'https://discord.com/api/v10/users/@me/guilds?limit=200',
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch {
    throw accessError(
      'Não foi possível consultar seus servidores agora.',
      503,
    );
  }

  if (!response.ok) {
    await response.body?.cancel();

    if (response.status === 401) {
      throw accessError(
        'Entre novamente pelo Discord.',
        401,
      );
    }

    throw accessError(
      'Não foi possível verificar suas permissões agora.',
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
    )
  ) {
    throw accessError(
      'Dados de servidores recebidos em formato inválido.',
      502,
    );
  }

  return guilds;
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

  // A lista parte dos servidores do usuário.
  // Servidores exclusivos do bot não são retornados.
  return userGuilds
    .map((guild) => ({
      id: guild.id,
      name: guild.name,
      icon: guild.icon ?? null,
      canManage: canManageGuild(guild),
      botInstalled: installedGuildIds.has(guild.id),
    }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR'),
    );
}

// Mantém compatibilidade com as consultas anteriores.
export async function listManagedGuilds(session, botApi) {
  const guilds = await listDashboardGuilds(
    session,
    botApi,
  );

  return guilds.filter(
    (guild) => guild.canManage && guild.botInstalled,
  );
}

// Usado antes de abrir as configurações ou salvar alterações.
// A instalação não é exigida quando estamos apenas preparando
// a autorização para adicionar a Mabel.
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

  if (!guild || !canManageGuild(guild)) {
    throw accessError(
      'Você precisa da permissão Gerenciar Servidor para acessar as configurações.',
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
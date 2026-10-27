import { PermissionFlagsBits } from 'discord.js';

function accessError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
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

export async function requireGuildAccess(session, guildId) {
  if (
    !session ||
    session.tokenExpiresAt <= Date.now()
  ) {
    throw accessError(
      'Sua sessão expirou. Entre novamente pelo Discord.',
      401,
    );
  }

  if (
    typeof guildId !== 'string' ||
    !/^\d{17,20}$/.test(guildId)
  ) {
    throw accessError('Servidor inválido.', 400);
  }

  const response = await fetch(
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

  const guilds = await response.json();

  if (!Array.isArray(guilds)) {
    throw accessError(
      'Resposta inválida ao consultar os servidores.',
      502,
    );
  }

  const guild = guilds.find(
    (item) => item?.id === guildId,
  );

  if (!guild || !canManageGuild(guild)) {
    throw accessError(
      'Você precisa da permissão Gerenciar Servidor para acessar as configurações.',
      403,
    );
  }

  return {
    id: guild.id,
    name: guild.name,
    icon: guild.icon ?? null,
  };
}
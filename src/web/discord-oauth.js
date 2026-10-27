const API_URL = 'https://discord.com/api/v10';
const TOKEN_URL = 'https://discord.com/api/oauth2/token';
const TIMEOUT_MS = 10_000;

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    await response.body?.cancel();

    // Não inclui tokens ou respostas privadas nos erros.
    throw new Error(
      `Falha na comunicação com Discord: HTTP ${response.status}.`,
    );
  }

  return response.json();
}

export function createDiscordAuthorizationUrl(config, state) {
  const url = new URL('https://discord.com/oauth2/authorize');

  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'identify guilds',
    state,
  }).toString();

  return url.toString();
}

export async function exchangeDiscordCode(config, code) {
  if (
    typeof code !== 'string' ||
    code.length === 0 ||
    code.length > 2048
  ) {
    throw new Error('Código de autorização inválido.');
  }

  const data = await requestJson(TOKEN_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
    }),
  });

  const scopes = new Set(
    typeof data.scope === 'string'
      ? data.scope.split(/\s+/)
      : [],
  );

  if (
    typeof data.access_token !== 'string' ||
    !data.access_token ||
    data.token_type?.toLowerCase() !== 'bearer' ||
    !Number.isSafeInteger(data.expires_in) ||
    data.expires_in <= 0 ||
    !scopes.has('identify') ||
    !scopes.has('guilds')
  ) {
    throw new Error('Resposta de autorização inválida.');
  }

  return {
    accessToken: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
}

export async function getDiscordUser(accessToken) {
  const user = await requestJson(`${API_URL}/users/@me`, {
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (
    !/^\d{17,20}$/.test(user.id) ||
    typeof user.username !== 'string'
  ) {
    throw new Error('Dados da conta Discord inválidos.');
  }

  return {
    id: user.id,
    username: user.username,
    displayName: user.global_name || user.username,
    avatar: user.avatar ?? null,
  };
}
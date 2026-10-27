export function loadWebConfig(env = process.env) {
  const required = [
    'WEB_BASE_URL',
    'DISCORD_TOKEN',
    'DISCORD_CLIENT_ID',
    'DISCORD_CLIENT_SECRET',
    'DISCORD_GUILD_ID',
    'DATABASE_URL',
  ];

  for (const key of required) {
    if (!env[key]?.trim()) {
      throw new Error(`Configure ${key}.`);
    }
  }

  const port = Number(env.WEB_PORT ?? 3000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('WEB_PORT deve ser uma porta válida.');
  }

  let baseUrl;

  try {
    baseUrl = new URL(env.WEB_BASE_URL);
  } catch {
    throw new Error('WEB_BASE_URL deve ser uma URL válida.');
  }

  if (
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.pathname !== '/' ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new Error(
      'WEB_BASE_URL deve conter somente o protocolo, domínio e porta.',
    );
  }

  const localHttp =
    baseUrl.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(
      baseUrl.hostname,
    );

  if (baseUrl.protocol !== 'https:' && !localHttp) {
    throw new Error(
      'Use HTTPS em produção ou HTTP local durante os testes.',
    );
  }

  for (const key of [
    'DISCORD_CLIENT_ID',
    'DISCORD_GUILD_ID',
  ]) {
    if (!/^\d{17,20}$/.test(env[key])) {
      throw new Error(`${key} deve ser um ID válido do Discord.`);
    }
  }

  return Object.freeze({
    port,
    origin: baseUrl.origin,
    redirectUri: `${baseUrl.origin}/auth/discord/callback`,
    secureCookies: baseUrl.protocol === 'https:',

    botToken: env.DISCORD_TOKEN,
    clientId: env.DISCORD_CLIENT_ID,
    clientSecret: env.DISCORD_CLIENT_SECRET,

    // Mantido durante a adaptação para vários servidores.
    guildId: env.DISCORD_GUILD_ID,

    databaseUrl: env.DATABASE_URL,
  });
}
import { PermissionFlagsBits } from 'discord.js';
import { requireGuildAccess } from './guild-access.js';

const installPermissions =
  PermissionFlagsBits.ViewChannel |
  PermissionFlagsBits.SendMessages |
  PermissionFlagsBits.EmbedLinks |
  PermissionFlagsBits.ReadMessageHistory;

function sendText(response, statusCode, message) {
  response.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(message),
    'Cache-Control': 'no-store',
  });

  response.end(message);
}

export function createDiscordInstall({ config, auth }) {
  async function handle(request, response, url) {
    if (url.pathname !== '/auth/discord/install') {
      return false;
    }

    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      sendText(response, 405, 'Método não permitido.');
      return true;
    }

    const session = auth.getSession(request);

    if (!session) {
      response.writeHead(303, {
        Location: '/auth/discord',
        'Cache-Control': 'no-store',
      });

      response.end();
      return true;
    }

    const guildIds = url.searchParams.getAll('guild_id');

    if (
      guildIds.length !== 1 ||
      !/^\d{17,20}$/.test(guildIds[0])
    ) {
      sendText(response, 400, 'Escolha um servidor válido.');
      return true;
    }

    try {
      const guild = await requireGuildAccess(
        session,
        guildIds[0],
        null,
        { requireInstalled: false },
      );

      const authorizationUrl = new URL(
        'https://discord.com/oauth2/authorize',
      );

      authorizationUrl.search = new URLSearchParams({
        client_id: config.clientId,
        scope: 'bot applications.commands',
        permissions: installPermissions.toString(),
        guild_id: guild.id,
        disable_guild_select: 'true',
        integration_type: '0',
      }).toString();

      response.writeHead(303, {
        Location: authorizationUrl.toString(),
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      });

      response.end();
    } catch (error) {
      const statusCode = [400, 401, 403, 502, 503].includes(
        error.statusCode,
      )
        ? error.statusCode
        : 500;

      if (statusCode === 500) {
        console.error('Instalação Discord:', error.name);
      }

      sendText(
        response,
        statusCode,
        statusCode === 500
          ? 'Não foi possível iniciar a instalação. Volte ao dashboard e tente novamente.'
          : error.message,
      );
    }

    return true;
  }

  return { handle };
}
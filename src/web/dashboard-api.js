import { requireGuildAccess } from './guild-access.js';

import {
  getShugoAlertSettings,
} from '../services/shugo-settings.js';

function sendJson(request, response, status, data) {
  const body = JSON.stringify(data);

  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });

  response.end(
    request.method === 'HEAD' ? undefined : body,
  );
}

export function createDashboardApi({
  config,
  auth,
  db,
}) {
  async function handle(request, response, url) {
    if (url.pathname !== '/api/dashboard') {
      return false;
    }

    if (!['GET', 'HEAD'].includes(request.method)) {
      response.setHeader('Allow', 'GET, HEAD');

      sendJson(request, response, 405, {
        error: 'Método não permitido.',
      });

      return true;
    }

    try {
      const session = auth.getSession(request);

      if (!session) {
        sendJson(request, response, 401, {
          error: 'Entre novamente com sua conta Discord.',
        });

        return true;
      }

      // O servidor é definido pela configuração do serviço.
      // Não aceitamos um ID enviado pelo navegador nesta etapa.
      const guild = await requireGuildAccess(
        session,
        config.guildId,
      );

      const settings = await getShugoAlertSettings(
        db,
        guild.id,
      );

      sendJson(request, response, 200, {
        guild,
        events: settings,
        csrfToken: session.csrfToken,
      });
    } catch (error) {
      const expectedStatuses = [
        400,
        401,
        403,
        502,
        503,
      ];

      const isExpected = expectedStatuses.includes(
        error.statusCode,
      );

      if (!isExpected) {
        console.error('Dashboard:', error.name);
      }

      sendJson(
        request,
        response,
        isExpected ? error.statusCode : 500,
        {
          error: isExpected
            ? error.message
            : 'Não foi possível carregar as configurações.',
        },
      );
    }

    return true;
  }

  return Object.freeze({ handle });
}
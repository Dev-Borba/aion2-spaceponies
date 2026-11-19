import { timingSafeEqual } from 'node:crypto';

import {
  listDashboardGuilds,
  requireGuildAccess,
} from './guild-access.js';

import {
  createDiscordBotApi,
} from './discord-bot-api.js';

import {
  createDashboardAlertValidator,
} from './dashboard-alert-validation.js';

import {
  getShugoAlertSettings,
  saveShugoAlertSettings,
  deleteShugoAlertSettings,
} from '../modules/aion2/shugo/shugo-settings.js';

const MAX_BODY_BYTES = 16_384;
const BODY_TIMEOUT_MS = 10_000;

function apiError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function sendJson(
  request,
  response,
  statusCode,
  data,
) {
  const body = JSON.stringify(data);

  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });

  response.end(
    request.method === 'HEAD'
      ? undefined
      : body,
  );
}

function getGuildId(url) {
  const values =
    url.searchParams.getAll('guild_id');

  if (
    values.length !== 1 ||
    !/^\d{17,20}$/.test(values[0])
  ) {
    throw apiError(
      'Escolha um servidor válido.',
    );
  }

  return values[0];
}

function verifyWriteRequest(
  request,
  session,
  config,
) {
  if (
    request.headers.origin !== config.origin
  ) {
    throw apiError(
      'Origem da solicitação inválida. Reabra o dashboard.',
      403,
    );
  }

  const received =
    request.headers['x-csrf-token'];

  const expected = session.csrfToken;

  if (
    typeof received !== 'string' ||
    typeof expected !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(received) ||
    !/^[A-Za-z0-9_-]{43}$/.test(expected)
  ) {
    throw apiError(
      'Sua autorização expirou. Recarregue a página.',
      403,
    );
  }

  if (
    !timingSafeEqual(
      Buffer.from(received),
      Buffer.from(expected),
    )
  ) {
    throw apiError(
      'Sua autorização expirou. Recarregue a página.',
      403,
    );
  }
}

function readJson(request) {
  const contentType =
    request.headers['content-type']
      ?.split(';')[0]
      .trim()
      .toLowerCase();

  if (contentType !== 'application/json') {
    request.resume();

    throw apiError(
      'Envie os dados no formato JSON.',
      415,
    );
  }

  const encoding =
    request.headers['content-encoding'];

  if (
    encoding &&
    encoding !== 'identity'
  ) {
    request.resume();

    throw apiError(
      'Formato de envio não aceito.',
      415,
    );
  }

  return new Promise((resolve, reject) => {
    const chunks = [];

    let totalBytes = 0;
    let settled = false;
    let timer;

    function finish(error, value) {
      if (settled) return;

      settled = true;
      clearTimeout(timer);

      request.off('data', onData);
      request.off('end', onEnd);
      request.off('error', onError);
      request.off('aborted', onAborted);

      if (error) {
        request.resume();
        reject(error);
      } else {
        resolve(value);
      }
    }

    function onData(chunk) {
      const buffer = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk);

      totalBytes += buffer.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        finish(
          apiError(
            'Os dados enviados são muito grandes.',
            413,
          ),
        );

        return;
      }

      chunks.push(buffer);
    }

    function onEnd() {
      let value;

      try {
        value = JSON.parse(
          Buffer.concat(chunks)
            .toString('utf8'),
        );
      } catch {
        finish(
          apiError(
            'O JSON enviado é inválido.',
          ),
        );

        return;
      }

      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
      ) {
        finish(
          apiError(
            'Configuração inválida.',
          ),
        );

        return;
      }

      finish(null, value);
    }

    function onError() {
      finish(
        apiError(
          'Falha ao receber os dados.',
        ),
      );
    }

    function onAborted() {
      finish(
        apiError(
          'O envio dos dados foi interrompido.',
        ),
      );
    }

    request.on('data', onData);
    request.once('end', onEnd);
    request.once('error', onError);
    request.once('aborted', onAborted);

    timer = setTimeout(() => {
      finish(
        apiError(
          'O envio dos dados demorou demais.',
          408,
        ),
      );
    }, BODY_TIMEOUT_MS);

    timer.unref();
  });
}

export function createDashboardApi({
  config,
  auth,
  db,
}) {
  const botApi =
    createDiscordBotApi(config);

  const alertValidator =
    createDashboardAlertValidator(config);

  const supportedPaths = new Set([
    '/api/guilds',
    '/api/dashboard',
    '/api/dashboard/resources',
    '/api/dashboard/alerts',
  ]);

  async function handle(
    request,
    response,
    url,
  ) {
    if (!supportedPaths.has(url.pathname)) {
      return false;
    }

    const isWrite =
      url.pathname ===
      '/api/dashboard/alerts';

    const allowedMethods = isWrite
      ? ['POST', 'DELETE']
      : ['GET', 'HEAD'];

    if (
      !allowedMethods.includes(
        request.method,
      )
    ) {
      response.setHeader(
        'Allow',
        allowedMethods.join(', '),
      );

      request.resume();

      sendJson(
        request,
        response,
        405,
        {
          error: 'Método não permitido.',
        },
      );

      return true;
    }

    const session =
      auth.getSession(request);

    if (!session) {
      request.resume();

      sendJson(
        request,
        response,
        401,
        {
          error:
            'Entre com sua conta Discord para continuar.',
        },
      );

      return true;
    }

    try {
      if (url.pathname === '/api/guilds') {
        const guilds =
          await listDashboardGuilds(
            session,
            botApi,
          );

        sendJson(
          request,
          response,
          200,
          { guilds },
        );

        return true;
      }

      const guildId = getGuildId(url);

      let setting;

      if (isWrite) {
        verifyWriteRequest(
          request,
          session,
          config,
        );

        setting = await readJson(request);

        const acceptedFields =
          request.method === 'DELETE'
            ? ['eventId']
            : [
                'eventId',
                'enabled',
                'channelId',
                'roleId',
                'leadMinutes',
              ];

        if (
          Object.keys(setting).length !==
            acceptedFields.length ||
          acceptedFields.some(
            (key) =>
              !Object.hasOwn(setting, key),
          ) ||
          Object.keys(setting).some(
            (key) =>
              !acceptedFields.includes(key),
          )
        ) {
          throw apiError(
            'Envie somente os campos completos desta operação.',
          );
        }
      }

      // Confere o acesso ao servidor em cada operação.
      const guild =
        await requireGuildAccess(
          session,
          guildId,
          botApi,
        );

      if (
        isWrite &&
        request.method === 'DELETE'
      ) {
        // Confere a permissão sem depender do canal
        // ou cargo anterior, que pode ter sido removido.
        await alertValidator.validate({
          guildId: guild.id,
          actorId: session.user.id,

          setting: {
            eventId: setting.eventId,
            enabled: false,
            channelId: null,
            roleId: null,
            leadMinutes: 0,
          },
        });

        const result =
          await deleteShugoAlertSettings(
            db,
            {
              guildId: guild.id,
              actorId: session.user.id,
              eventId: setting.eventId,
            },
          );

        sendJson(
          request,
          response,
          200,
          result,
        );

        return true;
      }

      if (isWrite) {
        // A identidade vem da sessão.
        const actorId = session.user.id;

        const validated =
          await alertValidator.validate({
            guildId: guild.id,
            actorId,
            setting,
          });

        await saveShugoAlertSettings(
          db,
          {
            guildId: guild.id,
            actorId,
            ...validated,
          },
        );

        sendJson(
          request,
          response,
          200,
          {
            saved: true,

            event: {
              ...validated,
              configured: true,
            },
          },
        );

        return true;
      }

      if (
        url.pathname ===
        '/api/dashboard/resources'
      ) {
        const [channelData, roles] =
          await Promise.all([
            botApi.listChannels(guild.id),
            botApi.listRoles(guild.id),
          ]);

        sendJson(
          request,
          response,
          200,
          {
            guild,
            channels: channelData.channels,
            categories: channelData.categories,
            roles,
          },
        );

        return true;
      }

      const events =
        await getShugoAlertSettings(
          db,
          guild.id,
        );

      sendJson(
        request,
        response,
        200,
        {
          guild,
          events,
          csrfToken: session.csrfToken,
        },
      );

      return true;
    } catch (error) {
      const expectedStatusCodes = [
        400,
        401,
        403,
        404,
        408,
        413,
        415,
        502,
        503,
      ];

      const statusCode =
        expectedStatusCodes.includes(
          error.statusCode,
        )
          ? error.statusCode
          : 500;

      if (statusCode === 500) {
        console.error(
          'API do dashboard:',
          error.name,
        );
      }

      request.resume();

      if (
        !response.destroyed &&
        !response.writableEnded
      ) {
        sendJson(
          request,
          response,
          statusCode,
          {
            error:
              statusCode === 500
                ? 'Não foi possível concluir a solicitação.'
                : error.message,
          },
        );
      }

      return true;
    }
  }

  return Object.freeze({ handle });
}
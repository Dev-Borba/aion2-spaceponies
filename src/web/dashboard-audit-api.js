import {
  requireGuildAccess,
} from './guild-access.js';

import {
  createDiscordBotApi,
} from './discord-bot-api.js';

import {
  auditModules,
  listAuditLogs,
} from '../modules/discord/audit/audit-logs.js';

const PATH = '/api/dashboard/logs';

const QUERY_FIELDS = new Set([
  'guild_id',
  'module',
  'before',
]);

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

function singleValue(
  url,
  key,
  fallback = null,
) {
  const values =
    url.searchParams.getAll(key);

  if (values.length > 1) {
    fail(
      `O parâmetro ${key} não pode ser repetido.`,
    );
  }

  return values.length
    ? values[0]
    : fallback;
}

function readFilters(url) {
  for (
    const key of url.searchParams.keys()
  ) {
    if (!QUERY_FIELDS.has(key)) {
      fail(
        'A consulta contém um filtro desconhecido.',
      );
    }
  }

  const guildId = singleValue(
    url,
    'guild_id',
  );

  if (!isDiscordId(guildId)) {
    fail('Escolha um servidor válido.');
  }

  const module = singleValue(
    url,
    'module',
    'all',
  );

  if (
    !auditModules.some(
      (item) => item.id === module,
    )
  ) {
    fail(
      'Escolha um módulo válido para consultar os registros.',
    );
  }

  const before = singleValue(
    url,
    'before',
  );

  if (
    before !== null &&
    (
      !/^[1-9]\d{0,18}$/.test(before) ||
      BigInt(before) > 9223372036854775807n
    )
  ) {
    fail(
      'Paginação inválida. Atualize os registros.',
    );
  }

  return {
    guildId,
    module,
    before,
  };
}

export function createDashboardAuditApi({
  config,
  auth,
  db,
}) {
  const botApi =
    createDiscordBotApi(config);

  async function handle(
    request,
    response,
    url,
  ) {
    if (url.pathname !== PATH) {
      return false;
    }

    // Esta API não processa conteúdo no corpo
    // das solicitações.
    request.resume();

    try {
      if (
        !['GET', 'HEAD'].includes(
          request.method,
        )
      ) {
        response.setHeader(
          'Allow',
          'GET, HEAD',
        );

        fail(
          'Os registros permitem somente consultas.',
          405,
        );
      }

      const session =
        auth.getSession(request);

      if (
        !session ||
        !isDiscordId(session.user?.id)
      ) {
        fail(
          'Entre com sua conta Discord para continuar.',
          401,
        );
      }

      const filters = readFilters(url);

      const guild =
        await requireGuildAccess(
          session,
          filters.guildId,
          botApi,
        );

      const page = await listAuditLogs(
        db,
        {
          guildId: guild.id,
          module: filters.module,
          before: filters.before,
        },
      );

      sendJson(
        request,
        response,
        200,
        {
          guild,
          logs: page.logs,
          nextBefore: page.nextBefore,
          modules: auditModules,
          selectedModule: filters.module,
        },
      );
    } catch (error) {
      const statusCode = [
        400,
        401,
        403,
        405,
        502,
        503,
      ].includes(error.statusCode)
        ? error.statusCode
        : 500;

      if (statusCode === 500) {
        console.error(
          'API de registros:',
          error.name,
        );
      }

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
                ? 'Não foi possível consultar os registros.'
                : error.message,
          },
        );
      }
    }

    return true;
  }

  return Object.freeze({ handle });
}
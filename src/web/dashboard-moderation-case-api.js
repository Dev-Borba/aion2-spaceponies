import { timingSafeEqual } from 'node:crypto';

import { requireGuildAccess } from './guild-access.js';
import { createDiscordBotApi } from './discord-bot-api.js';

import {
  moderationCaseActions,
  moderationCaseStates,
  moderationCaseDefaults,
  validateModerationCaseSettings,
  listModerationCases,
  getModerationCase,
  createModerationCase,
  updateModerationCase,
  deleteModerationCase,
} from '../modules/discord/moderation/moderation-cases.js';

const PATH = '/api/dashboard/moderation-cases';

const MAX_ID = 9223372036854775807n;
const MAX_BODY_BYTES = 65_536;
const BODY_TIMEOUT_MS = 10_000;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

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

function validateCaseId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_ID
  ) {
    fail('Identificador ou paginação de caso inválido.');
  }
}

function sendJson(request, response, statusCode, data) {
  const body = JSON.stringify(data);

  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });

  response.end(
    request.method === 'HEAD' ? undefined : body,
  );
}

function getQuery(url, allowFilters) {
  const allowed = allowFilters
    ? [
        'guild_id',
        'before',
        'target_user_id',
        'action',
        'state',
      ]
    : ['guild_id'];

  for (const key of url.searchParams.keys()) {
    if (
      !allowed.includes(key) ||
      url.searchParams.getAll(key).length !== 1
    ) {
      fail(
        'A consulta contém parâmetros inválidos ou repetidos.',
      );
    }
  }

  const guildId = url.searchParams.get('guild_id');

  if (!isDiscordId(guildId)) {
    fail('Escolha um servidor válido.');
  }

  const before = url.searchParams.get('before');

  const targetUserId = url.searchParams.get(
    'target_user_id',
  );

  const action =
    url.searchParams.get('action') ?? 'all';

  const state =
    url.searchParams.get('state') ?? 'all';

  if (before !== null) {
    validateCaseId(before);
  }

  if (
    targetUserId !== null &&
    !isDiscordId(targetUserId)
  ) {
    fail('Informe um ID de membro válido.');
  }

  if (
    action !== 'all' &&
    !moderationCaseActions.some(
      (item) => item.action === action,
    )
  ) {
    fail('Escolha uma ação válida para filtrar os casos.');
  }

  if (
    state !== 'all' &&
    !moderationCaseStates.some(
      (item) => item.state === state,
    )
  ) {
    fail('Escolha um estado válido para filtrar os casos.');
  }

  return {
    guildId,
    before,
    targetUserId,
    action,
    state,
  };
}

function verifyWrite(request, session, config) {
  if (request.headers.origin !== config.origin) {
    fail(
      'Origem inválida. Reabra o dashboard.',
      403,
    );
  }

  const received = request.headers['x-csrf-token'];
  const expected = session.csrfToken;

  if (
    typeof received !== 'string' ||
    typeof expected !== 'string' ||
    !TOKEN_PATTERN.test(received) ||
    !TOKEN_PATTERN.test(expected) ||
    !timingSafeEqual(
      Buffer.from(received),
      Buffer.from(expected),
    )
  ) {
    fail(
      'Sua autorização expirou. Recarregue a página.',
      403,
    );
  }
}

function validateBody(body, collection, method) {
  const fields = collection
    ? ['settings']
    : method === 'DELETE'
      ? ['expectedRevision']
      : ['settings', 'expectedRevision'];

  if (
    Object.keys(body).length !== fields.length ||
    !fields.every(
      (key) => Object.hasOwn(body, key),
    )
  ) {
    fail(
      'Envie somente os campos completos desta operação.',
    );
  }

  if (
    !collection &&
    (
      !Number.isSafeInteger(body.expectedRevision) ||
      body.expectedRevision < 1 ||
      body.expectedRevision >= 2147483647
    )
  ) {
    fail('Versão inválida. Atualize a lista de casos.');
  }
}

function readJson(request) {
  const type = request.headers['content-type']
    ?.split(';')[0]
    .trim()
    .toLowerCase();

  if (type !== 'application/json') {
    fail(
      'Envie os dados no formato JSON.',
      415,
    );
  }

  const encoding = request.headers['content-encoding'];

  if (encoding && encoding !== 'identity') {
    fail(
      'Formato de envio não aceito.',
      415,
    );
  }

  if (
    Number(request.headers['content-length']) >
    MAX_BODY_BYTES
  ) {
    fail(
      'Os dados enviados são muito grandes.',
      413,
    );
  }

  return new Promise((resolve, reject) => {
    const chunks = [];

    let bytes = 0;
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
        error.statusCode ??= 400;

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

      bytes += buffer.byteLength;

      if (bytes > MAX_BODY_BYTES) {
        const error = new Error(
          'Os dados enviados são muito grandes.',
        );

        error.statusCode = 413;

        finish(error);
        return;
      }

      chunks.push(buffer);
    }

    function onEnd() {
      let value;

      try {
        value = JSON.parse(
          Buffer.concat(chunks).toString('utf8'),
        );
      } catch {
        finish(
          new Error('O JSON enviado é inválido.'),
        );

        return;
      }

      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
      ) {
        finish(
          new Error('Dados do caso inválidos.'),
        );

        return;
      }

      finish(null, value);
    }

    function onError() {
      finish(
        new Error('Falha ao receber os dados.'),
      );
    }

    function onAborted() {
      finish(
        new Error('O envio dos dados foi interrompido.'),
      );
    }

    request.on('data', onData);
    request.once('end', onEnd);
    request.once('error', onError);
    request.once('aborted', onAborted);

    timer = setTimeout(() => {
      const error = new Error(
        'O envio dos dados demorou demais.',
      );

      error.statusCode = 408;

      finish(error);
    }, BODY_TIMEOUT_MS);

    timer.unref();
  });
}

export function createDashboardModerationCaseApi({
  config,
  auth,
  db,
}) {
  const botApi = createDiscordBotApi(config);

  async function handle(request, response, url) {
    if (
      url.pathname !== PATH &&
      !url.pathname.startsWith(`${PATH}/`)
    ) {
      return false;
    }

    try {
      const collection = url.pathname === PATH;

      const match = collection
        ? null
        : url.pathname.match(
            /^\/api\/dashboard\/moderation-cases\/([1-9]\d{0,18})$/,
          );

      if (!collection && !match) {
        fail(
          'Rota de casos de moderação não encontrada.',
          404,
        );
      }

      const id = match?.[1] ?? null;

      if (id !== null) {
        validateCaseId(id);
      }

      const allowed = collection
        ? ['GET', 'HEAD', 'POST']
        : ['GET', 'HEAD', 'PATCH', 'DELETE'];

      if (!allowed.includes(request.method)) {
        response.setHeader(
          'Allow',
          allowed.join(', '),
        );

        fail('Método não permitido.', 405);
      }

      const session = auth.getSession(request);

      if (
        !session ||
        !isDiscordId(session.user?.id)
      ) {
        fail(
          'Entre com sua conta Discord para continuar.',
          401,
        );
      }

      const isWrite = !['GET', 'HEAD'].includes(
        request.method,
      );

      const query = getQuery(
        url,
        collection && !isWrite,
      );

      let body;

      if (isWrite) {
        verifyWrite(
          request,
          session,
          config,
        );

        body = await readJson(request);

        validateBody(
          body,
          collection,
          request.method,
        );
      } else {
        request.resume();
      }

      const guild = await requireGuildAccess(
        session,
        query.guildId,
        botApi,
      );

      const guildId = guild.id;
      const actorId = session.user.id;

      if (!isWrite) {
        if (!collection) {
          const value = await getModerationCase(db, {
            guildId,
            id,
          });

          sendJson(request, response, 200, {
            guild,
            case: value,
            csrfToken: session.csrfToken,
          });

          return true;
        }

        const page = await listModerationCases(db, {
          guildId,
          before: query.before,
          targetUserId: query.targetUserId,
          action: query.action,
          state: query.state,
        });

        sendJson(request, response, 200, {
          guild,
          cases: page.cases,
          nextBefore: page.nextBefore,
          actions: moderationCaseActions,
          states: moderationCaseStates,
          defaults: moderationCaseDefaults,
          csrfToken: session.csrfToken,
        });

        return true;
      }

      if (request.method === 'DELETE') {
        const result = await deleteModerationCase(db, {
          guildId,
          actorId,
          id,
          expectedRevision: body.expectedRevision,
        });

        sendJson(
          request,
          response,
          200,
          result,
        );

        return true;
      }

      // O serviço aceita apenas os campos do rascunho.
      // Estado de aplicação e revogação não vêm do cliente.
      const settings = validateModerationCaseSettings(
        body.settings,
      );

      const value = collection
        ? await createModerationCase(db, {
            guildId,
            actorId,
            settings,
          })
        : await updateModerationCase(db, {
            guildId,
            actorId,
            id,
            settings,
            expectedRevision: body.expectedRevision,
          });

      sendJson(
        request,
        response,
        collection ? 201 : 200,
        {
          saved: true,
          case: value,
        },
      );
    } catch (error) {
      request.resume();

      const knownStatusCodes = [
        400,
        401,
        403,
        404,
        405,
        408,
        409,
        413,
        415,
        429,
        502,
        503,
      ];

      const statusCode = knownStatusCodes.includes(
        error.statusCode,
      )
        ? error.statusCode
        : 500;

      if (statusCode === 500) {
        console.error(
          'API de casos de moderação:',
          error.name,
        );
      }

      if (
        !response.destroyed &&
        !response.writableEnded
      ) {
        sendJson(request, response, statusCode, {
          error:
            statusCode === 500
              ? 'Não foi possível concluir a solicitação.'
              : error.message,
        });
      }
    }

    return true;
  }

  return Object.freeze({ handle });
}
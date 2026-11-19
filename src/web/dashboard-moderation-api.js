import { timingSafeEqual } from 'node:crypto';

import { requireGuildAccess } from './guild-access.js';
import { createDiscordBotApi } from './discord-bot-api.js';

import {
  moderationRuleTypes,
  moderationActions,
  moderationDefaults,
  validateModerationSettings,
  listModerationRules,
  getModerationRule,
  createModerationRule,
  updateModerationRule,
  deleteModerationRule,
} from '../modules/discord/moderation/moderation-rules.js';

const PATH = '/api/dashboard/moderation';

const MAX_ID = 9223372036854775807n;
const MAX_BODY_BYTES = 65_536;
const BODY_TIMEOUT_MS = 10_000;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;

  throw error;
}

function isId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function validateRuleId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_ID
  ) {
    fail('Identificador ou paginação de regra inválido.');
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

function getQuery(url, allowBefore) {
  const guilds = url.searchParams.getAll('guild_id');
  const cursors = url.searchParams.getAll('before');

  if (
    guilds.length !== 1 ||
    !isId(guilds[0])
  ) {
    fail('Escolha um servidor válido.');
  }

  if (
    [...url.searchParams.keys()].some(
      (key) => !['guild_id', 'before'].includes(key),
    )
  ) {
    fail('A consulta contém parâmetros desconhecidos.');
  }

  if (
    cursors.length > 1 ||
    (cursors.length > 0 && !allowBefore)
  ) {
    fail('Paginação inválida. Atualize a lista de regras.');
  }

  const before = cursors[0] ?? null;

  if (before !== null) {
    validateRuleId(before);
  }

  return {
    guildId: guilds[0],
    before,
  };
}

function verifyWrite(request, session, config) {
  if (request.headers.origin !== config.origin) {
    fail('Origem inválida. Reabra o dashboard.', 403);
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
    fields.some((key) => !Object.hasOwn(body, key)) ||
    Object.keys(body).some(
      (key) => !fields.includes(key),
    )
  ) {
    fail('Envie somente os campos completos desta operação.');
  }

  if (
    !collection &&
    (
      !Number.isSafeInteger(body.expectedRevision) ||
      body.expectedRevision < 1 ||
      body.expectedRevision >= 2147483647
    )
  ) {
    fail('Versão inválida. Recarregue a regra de moderação.');
  }
}

function readJson(request) {
  const type = request.headers['content-type']
    ?.split(';')[0]
    .trim()
    .toLowerCase();

  if (type !== 'application/json') {
    fail('Envie os dados no formato JSON.', 415);
  }

  const encoding = request.headers['content-encoding'];

  if (encoding && encoding !== 'identity') {
    fail('Formato de envio não aceito.', 415);
  }

  if (
    Number(request.headers['content-length']) >
    MAX_BODY_BYTES
  ) {
    fail('A configuração enviada é muito grande.', 413);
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
          'A configuração enviada é muito grande.',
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
        finish(new Error('O JSON enviado é inválido.'));
        return;
      }

      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value)
      ) {
        finish(new Error('Regra de moderação inválida.'));
        return;
      }

      finish(null, value);
    }

    function onError() {
      finish(new Error('Falha ao receber os dados.'));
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

export function createDashboardModerationApi({
  config,
  auth,
  db,
}) {
  const botApi = createDiscordBotApi(config);

  async function validateExemptions(guildId, settings) {
    const [channelData, roles] = await Promise.all([
      settings.exemptChannelIds.length
        ? botApi.listChannels(guildId)
        : Promise.resolve({ channels: [] }),

      settings.exemptRoleIds.length
        ? botApi.listRoles(guildId)
        : Promise.resolve([]),
    ]);

    const availableChannels = new Set(
      channelData.channels.map((item) => item.id),
    );

    // As exceções não precisam de cargos mencionáveis.
    // Também podem usar cargos gerenciados por integrações.
    // O cargo @everyone continua proibido.
    const availableRoles = new Set(
      roles
        .filter((item) => item.id !== guildId)
        .map((item) => item.id),
    );

    if (
      settings.exemptChannelIds.some(
        (id) => !availableChannels.has(id),
      )
    ) {
      fail(
        'Uma exceção de canal não está disponível. Escolha canais de texto ou de anúncios deste servidor.',
      );
    }

    if (
      settings.exemptRoleIds.some(
        (id) => !availableRoles.has(id),
      )
    ) {
      fail(
        'Uma exceção de cargo não está disponível neste servidor. Atualize a lista de cargos.',
      );
    }
  }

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
            /^\/api\/dashboard\/moderation\/([1-9]\d{0,18})$/,
          );

      if (!collection && !match) {
        fail(
          'Rota de regras de moderação não encontrada.',
          404,
        );
      }

      const id = match?.[1] ?? null;

      if (id !== null) {
        validateRuleId(id);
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

      if (!session || !isId(session.user?.id)) {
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
        verifyWrite(request, session, config);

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
          const rule = await getModerationRule(db, {
            guildId,
            id,
          });

          sendJson(request, response, 200, {
            guild,
            rule,
            csrfToken: session.csrfToken,
          });

          return true;
        }

        const [page, channelData, roles] =
          await Promise.all([
            listModerationRules(db, {
              guildId,
              before: query.before,
            }),

            botApi.listChannels(guildId),

            botApi.listRoles(guildId),
          ]);

        sendJson(request, response, 200, {
          guild,
          rules: page.rules,
          nextBefore: page.nextBefore,
          channels: channelData.channels,
          categories: channelData.categories,
          ruleTypes: moderationRuleTypes,
          actions: moderationActions,

          roles: roles
            .filter((item) => item.id !== guildId)
            .map((item) => ({
              id: item.id,
              name: item.name,
              managed: item.managed,
            })),

          defaults: moderationDefaults,
          csrfToken: session.csrfToken,
        });

        return true;
      }

      if (request.method === 'DELETE') {
        // A exclusão não depende da existência atual
        // dos canais ou cargos usados como exceções.
        const result = await deleteModerationRule(db, {
          guildId,
          actorId,
          id,
          expectedRevision: body.expectedRevision,
        });

        sendJson(request, response, 200, result);

        return true;
      }

      const settings = validateModerationSettings(
        body.settings,
        guildId,
      );

      await validateExemptions(guildId, settings);

      const rule = collection
        ? await createModerationRule(db, {
            guildId,
            actorId,
            settings,
          })
        : await updateModerationRule(db, {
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
          rule,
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
          'API de moderação:',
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
import { timingSafeEqual } from 'node:crypto';

import { requireGuildAccess } from './guild-access.js';
import { createDiscordBotApi } from './discord-bot-api.js';

import {
  autoResponseDefaults,
  autoResponseMatchTypes,
  validateAutoResponseSettings,
  listAutoResponses,
  getAutoResponse,
  createAutoResponse,
  updateAutoResponse,
  deleteAutoResponse,
} from '../modules/discord/auto-responses/auto-responses.js';

const PATH = '/api/dashboard/auto-responses';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_BODY_BYTES = 65_536;
const BODY_TIMEOUT_MS = 10_000;

const PUBLIC_ERRORS = new Set([
  400, 401, 403, 404, 405, 408, 409, 413, 415, 502, 503,
]);

function httpError(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function isDiscordId(value) {
  return typeof value === 'string' && /^\d{17,20}$/.test(value);
}

function sendJson(request, response, statusCode, data) {
  const body = JSON.stringify(data);

  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });

  response.end(request.method === 'HEAD' ? undefined : body);
}

function readQuery(url, isList) {
  const allowed = isList
    ? ['guild_id', 'before', 'status']
    : ['guild_id'];

  const seen = new Set();

  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key) || seen.has(key)) {
      throw httpError('Parâmetro de consulta inválido ou repetido.');
    }

    seen.add(key);
  }

  const guildId = url.searchParams.get('guild_id');

  if (!isDiscordId(guildId)) {
    throw httpError('Escolha um servidor válido.');
  }

  return {
    guildId,
    before: url.searchParams.get('before'),
    status: url.searchParams.get('status') ?? 'all',
  };
}

function verifyWrite(request, session, config) {
  if (!config.origin || request.headers.origin !== config.origin) {
    throw httpError('Origem inválida. Reabra o dashboard.', 403);
  }

  const received = request.headers['x-csrf-token'];
  const expected = session.csrfToken;

  if (
    typeof received !== 'string' ||
    typeof expected !== 'string' ||
    !TOKEN_PATTERN.test(received) ||
    !TOKEN_PATTERN.test(expected) ||
    !timingSafeEqual(Buffer.from(received), Buffer.from(expected))
  ) {
    throw httpError('Sua autorização expirou. Recarregue a página.', 403);
  }
}

function requireFields(body, fields) {
  if (
    Object.keys(body).length !== fields.length ||
    fields.some((key) => !Object.hasOwn(body, key))
  ) {
    throw httpError('Envie somente os campos completos desta operação.');
  }
}

function readJson(request) {
  const type = request.headers['content-type']
    ?.split(';')[0]
    .trim()
    .toLowerCase();

  if (type !== 'application/json') {
    throw httpError('Envie os dados no formato JSON.', 415);
  }

  const encoding = request.headers['content-encoding'];

  if (encoding && encoding !== 'identity') {
    throw httpError('Formato de envio não aceito.', 415);
  }

  if (Number(request.headers['content-length']) > MAX_BODY_BYTES) {
    throw httpError('A configuração enviada é muito grande.', 413);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let settled = false;

    const timer = setTimeout(() => {
      finish(httpError('O envio dos dados demorou demais.', 408));
    }, BODY_TIMEOUT_MS);

    timer.unref();

    function finish(error, value) {
      if (settled) return;
      settled = true;

      clearTimeout(timer);
      request.off('data', onData);
      request.off('end', onEnd);
      request.off('error', onError);
      request.off('aborted', onAborted);

      if (error) {
        reject(error);
      } else {
        resolve(value);
      }
    }

    function onData(chunk) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;

      if (bytes > MAX_BODY_BYTES) {
        finish(httpError('A configuração enviada é muito grande.', 413));
        return;
      }

      chunks.push(buffer);
    }

    function onEnd() {
      let body;

      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        finish(httpError('O JSON enviado é inválido.'));
        return;
      }

      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        finish(httpError('Configuração de resposta automática inválida.'));
        return;
      }

      finish(null, body);
    }

    function onError() {
      finish(httpError('Falha ao receber os dados.'));
    }

    function onAborted() {
      finish(httpError('O envio dos dados foi interrompido.'));
    }

    request.once('error', onError);
    request.once('aborted', onAborted);
    request.once('end', onEnd);
    request.on('data', onData);
  });
}

export function createDashboardAutoResponseApi({ config, auth, db }) {
  const botApi = createDiscordBotApi(config);

  async function validateChannel(guildId, channelId) {
    if (channelId === null) return;

    const { channels } = await botApi.listChannels(guildId);

    if (!channels.some((channel) => channel.id === channelId)) {
      throw httpError(
        'Escolha um canal de texto ou de anúncios deste servidor.',
      );
    }
  }

  async function handle(request, response, url) {
    const collection = url.pathname === PATH;

    if (!collection && !url.pathname.startsWith(`${PATH}/`)) {
      return false;
    }

    try {
      const id = collection ? null : url.pathname.slice(PATH.length + 1);

      if (!collection && !/^[1-9]\d{0,18}$/.test(id)) {
        throw httpError('Rota de respostas automáticas não encontrada.', 404);
      }

      const method = request.method;
      const allowed = collection
        ? ['GET', 'HEAD', 'POST']
        : ['GET', 'HEAD', 'PATCH', 'DELETE'];

      if (!allowed.includes(method)) {
        response.setHeader('Allow', allowed.join(', '));
        throw httpError('Método não permitido.', 405);
      }

      const session = auth.getSession(request);

      if (!isDiscordId(session?.user?.id)) {
        throw httpError('Entre com sua conta Discord para continuar.', 401);
      }

      const reading = method === 'GET' || method === 'HEAD';
      const query = readQuery(url, collection && reading);
      let body;

      if (!reading) {
        verifyWrite(request, session, config);
        body = await readJson(request);

        if (method === 'POST') {
          requireFields(body, ['settings']);
        } else if (method === 'PATCH') {
          requireFields(body, ['settings', 'expectedRevision']);
        } else {
          requireFields(body, ['expectedRevision']);
        }
      }

      const guild = await requireGuildAccess(session, query.guildId, botApi);
      const guildId = guild.id;
      const actorId = session.user.id;

      if (reading && collection) {
        const [page, channelData] = await Promise.all([
          listAutoResponses(db, {
            guildId,
            before: query.before,
            status: query.status,
          }),
          botApi.listChannels(guildId),
        ]);

        sendJson(request, response, 200, {
          guild,
          responses: page.responses,
          nextBefore: page.nextBefore,
          channels: channelData.channels,
          categories: channelData.categories,
          defaults: autoResponseDefaults,
          matchTypes: autoResponseMatchTypes,
          csrfToken: session.csrfToken,
        });

        return true;
      }

      if (reading) {
        const autoResponse = await getAutoResponse(db, { guildId, id });

        sendJson(request, response, 200, {
          guild,
          autoResponse,
          csrfToken: session.csrfToken,
        });

        return true;
      }

      if (method === 'DELETE') {
        const result = await deleteAutoResponse(db, {
          guildId,
          actorId,
          id,
          expectedRevision: body.expectedRevision,
        });

        sendJson(request, response, 200, result);
        return true;
      }

      const settings = validateAutoResponseSettings(body.settings);
      await validateChannel(guildId, settings.channelId);

      const autoResponse = collection
        ? await createAutoResponse(db, { guildId, actorId, settings })
        : await updateAutoResponse(db, {
            guildId,
            actorId,
            id,
            settings,
            expectedRevision: body.expectedRevision,
          });

      sendJson(request, response, collection ? 201 : 200, {
        saved: true,
        autoResponse,
      });
    } catch (error) {
      request.resume();

      const status = PUBLIC_ERRORS.has(error.statusCode)
        ? error.statusCode
        : 500;

      if (status === 500) {
        console.error('API de respostas automáticas:', error.name);
      }

      if (!response.destroyed && !response.writableEnded) {
        sendJson(request, response, status, {
          error: status === 500
            ? 'Não foi possível concluir a solicitação.'
            : error.message,
        });
      }
    }

    return true;
  }

  return Object.freeze({ handle });
}
import { timingSafeEqual } from 'node:crypto';

import { requireGuildAccess } from './guild-access.js';
import { createDiscordBotApi } from './discord-bot-api.js';

import {
  getShugoEmbedTemplate,
  saveShugoEmbedTemplate,
} from '../modules/aion2/shugo/shugo-embed-templates.js';

import {
  createShugoEmbedPreview,
} from '../modules/aion2/shugo/shugo-embed-renderer.js';

const MAX_BODY_BYTES = 65_536;

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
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

function getQueryValue(url, name, pattern) {
  const values = url.searchParams.getAll(name);

  if (
    values.length !== 1 ||
    !pattern.test(values[0])
  ) {
    fail(`Parâmetro inválido: ${name}.`);
  }

  return values[0];
}

function verifyWriteRequest(request, session, config) {
  if (request.headers.origin !== config.origin) {
    fail(
      'Origem da solicitação inválida. Reabra o dashboard.',
      403,
    );
  }

  const received = request.headers['x-csrf-token'];
  const expected = session.csrfToken;

  if (
    typeof received !== 'string' ||
    typeof expected !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(received) ||
    !/^[A-Za-z0-9_-]{43}$/.test(expected) ||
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

function readJson(request) {
  const contentType = request.headers['content-type']
    ?.split(';')[0]
    .trim()
    .toLowerCase();

  if (contentType !== 'application/json') {
    request.resume();
    fail('Envie os dados no formato JSON.', 415);
  }

  const encoding = request.headers['content-encoding'];

  if (encoding && encoding !== 'identity') {
    request.resume();
    fail('Formato de envio não aceito.', 415);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let finished = false;
    let timer;

    function finish(error, data) {
      if (finished) return;

      finished = true;
      clearTimeout(timer);

      request.off('data', onData);
      request.off('end', onEnd);
      request.off('error', onError);
      request.off('aborted', onAborted);

      if (error) {
        request.resume();
        reject(error);
      } else {
        resolve(data);
      }
    }

    function onData(chunk) {
      const buffer = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk);

      bytes += buffer.byteLength;

      if (bytes > MAX_BODY_BYTES) {
        const error = new Error(
          'O modelo enviado é muito grande.',
        );

        error.statusCode = 413;
        finish(error);
        return;
      }

      chunks.push(buffer);
    }

    function onEnd() {
      let data;

      try {
        data = JSON.parse(
          Buffer.concat(chunks).toString('utf8'),
        );
      } catch {
        finish(new Error('O JSON enviado é inválido.'));
        return;
      }

      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data)
      ) {
        finish(new Error('Modelo enviado inválido.'));
        return;
      }

      finish(null, data);
    }

    function onError() {
      finish(new Error('Falha ao receber o modelo.'));
    }

    function onAborted() {
      finish(new Error('O envio foi interrompido.'));
    }

    // Os erros de leitura sem código são erros de entrada.
    function rejectInput(error) {
      if (!error.statusCode) {
        error.statusCode = 400;
      }

      reject(error);
    }

    // Mantém o tratamento dos erros concentrado em finish.
    const originalReject = reject;
    reject = (error) => {
      if (!error.statusCode) {
        error.statusCode = 400;
      }

      originalReject(error);
    };

    request.on('data', onData);
    request.once('end', onEnd);
    request.once('error', onError);
    request.once('aborted', onAborted);

    timer = setTimeout(() => {
      const error = new Error(
        'O envio do modelo demorou demais.',
      );

      error.statusCode = 408;
      finish(error);
    }, 10_000);

    timer.unref();
  });
}

function validateBodyFields(body, allowedFields) {
  if (
    Object.keys(body).some(
      (key) => !allowedFields.includes(key),
    )
  ) {
    fail('A solicitação contém campos não reconhecidos.');
  }
}

export function createDashboardEmbedApi({
  config,
  auth,
  db,
}) {
  const botApi = createDiscordBotApi(config);

  const templatePath = '/api/dashboard/embeds';
  const previewPath = '/api/dashboard/embeds/preview';

  async function handle(request, response, url) {
    if (
      url.pathname !== templatePath &&
      url.pathname !== previewPath
    ) {
      return false;
    }

    const isPreview = url.pathname === previewPath;

    const allowedMethods = isPreview
      ? ['POST']
      : ['GET', 'HEAD', 'POST'];

    if (!allowedMethods.includes(request.method)) {
      request.resume();

      response.setHeader(
        'Allow',
        allowedMethods.join(', '),
      );

      sendJson(request, response, 405, {
        error: 'Método não permitido.',
      });

      return true;
    }

    const session = auth.getSession(request);

    if (!session) {
      request.resume();

      sendJson(request, response, 401, {
        error: 'Entre com sua conta Discord para continuar.',
      });

      return true;
    }

    try {
      const guildId = getQueryValue(
        url,
        'guild_id',
        /^\d{17,20}$/,
      );

      const eventId = getQueryValue(
        url,
        'event_id',
        /^[a-z0-9-]{1,100}$/,
      );

      let body = null;

      if (request.method === 'POST') {
        verifyWriteRequest(request, session, config);
        body = await readJson(request);

        validateBodyFields(
          body,
          isPreview
            ? ['template', 'leadMinutes']
            : ['template', 'expectedRevision'],
        );
      }

      // Confere a conta conectada e o servidor escolhido.
      const guild = await requireGuildAccess(
        session,
        guildId,
        botApi,
      );

      if (isPreview) {
        const preview = createShugoEmbedPreview({
          template: body.template,
          eventId,
          leadMinutes: body.leadMinutes ?? 10,
        });

        sendJson(request, response, 200, preview);
        return true;
      }

      if (request.method === 'POST') {
        // Valida também a expansão dos textos antes de salvar.
        createShugoEmbedPreview({
          template: body.template,
          eventId,
        });

        const saved = await saveShugoEmbedTemplate(db, {
          guildId: guild.id,
          actorId: session.user.id,
          eventId,
          template: body.template,
          expectedRevision: body.expectedRevision,
        });

        sendJson(request, response, 200, {
          saved: true,
          ...saved,
        });

        return true;
      }

      const saved = await getShugoEmbedTemplate(
        db,
        guild.id,
        eventId,
      );

      sendJson(request, response, 200, {
        ...saved,
        csrfToken: session.csrfToken,
      });

      return true;
    } catch (error) {
      const expectedCodes = [
        400,
        401,
        403,
        408,
        409,
        413,
        415,
        502,
        503,
      ];

      const statusCode = expectedCodes.includes(
        error.statusCode,
      )
        ? error.statusCode
        : 500;

      if (statusCode === 500) {
        console.error('API de embeds:', error.name);
      }

      request.resume();

      if (!response.destroyed && !response.writableEnded) {
        sendJson(request, response, statusCode, {
          error:
            statusCode === 500
              ? 'Não foi possível concluir a operação do embed.'
              : error.message,
        });
      }

      return true;
    }
  }

  return Object.freeze({ handle });
}
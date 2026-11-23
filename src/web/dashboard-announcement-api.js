import { timingSafeEqual } from 'node:crypto';

import {
  requireGuildAccess,
} from './guild-access.js';

import {
  createDiscordBotApi,
} from './discord-bot-api.js';

import {
  announcementDefaults,
  validateAnnouncementSettings,
  listAnnouncements,
  getAnnouncement,
  createAnnouncement,
  updateAnnouncement,
  duplicateAnnouncement,
  deleteAnnouncement,
} from '../modules/discord/announcements/announcements.js';

const PATH = '/api/dashboard/announcements';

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
    !isDiscordId(values[0])
  ) {
    fail('Escolha um servidor válido.');
  }

  return values[0];
}

function verifyWrite(
  request,
  session,
  config,
) {
  if (
    request.headers.origin !== config.origin
  ) {
    fail(
      'Origem inválida. Reabra o dashboard.',
      403,
    );
  }

  const received =
    request.headers['x-csrf-token'];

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

function exactBody(body, keys) {
  if (
    Object.keys(body).length !== keys.length ||
    keys.some(
      (key) => !Object.hasOwn(body, key),
    ) ||
    Object.keys(body).some(
      (key) => !keys.includes(key),
    )
  ) {
    fail(
      'Envie somente os campos completos desta operação.',
    );
  }
}

function readJson(request) {
  const type =
    request.headers['content-type']
      ?.split(';')[0]
      .trim()
      .toLowerCase();

  if (type !== 'application/json') {
    fail(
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
      'O anúncio enviado é muito grande.',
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
          'O anúncio enviado é muito grande.',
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
          Buffer.concat(chunks)
            .toString('utf8'),
        );
      } catch {
        finish(
          new Error(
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
          new Error(
            'Configuração de anúncio inválida.',
          ),
        );

        return;
      }

      finish(null, value);
    }

    function onError() {
      finish(
        new Error(
          'Falha ao receber os dados.',
        ),
      );
    }

    function onAborted() {
      finish(
        new Error(
          'O envio dos dados foi interrompido.',
        ),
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

export function createDashboardAnnouncementApi({
  config,
  auth,
  db,
}) {
  const botApi =
    createDiscordBotApi(config);

  async function validateChannel(
    guildId,
    channelId,
  ) {
    if (channelId === null) return;

    const { channels } =
      await botApi.listChannels(guildId);

    if (
      !channels.some(
        (channel) => channel.id === channelId,
      )
    ) {
      fail(
        'Escolha um canal de texto ou de anúncios deste servidor.',
      );
    }
  }

  async function handle(
    request,
    response,
    url,
  ) {
    if (
      url.pathname !== PATH &&
      !url.pathname.startsWith(`${PATH}/`)
    ) {
      return false;
    }

    try {
      const collection =
        url.pathname === PATH;

      const match = collection
        ? null
        : url.pathname.match(
            /^\/api\/dashboard\/announcements\/([1-9]\d{0,18})(\/duplicate)?$/,
          );

      if (!collection && !match) {
        fail(
          'Rota de anúncios não encontrada.',
          404,
        );
      }

      const id = match?.[1] ?? null;
      const duplicate = Boolean(match?.[2]);

      const allowed = collection
        ? ['GET', 'HEAD', 'POST']
        : duplicate
          ? ['POST']
          : ['GET', 'HEAD', 'PATCH', 'DELETE'];

      if (
        !allowed.includes(request.method)
      ) {
        response.setHeader(
          'Allow',
          allowed.join(', '),
        );

        fail('Método não permitido.', 405);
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

      const guildId = getGuildId(url);
      const actorId = session.user.id;

      const isWrite =
        !['GET', 'HEAD'].includes(
          request.method,
        );

      const beforeValues =
        url.searchParams.getAll('before');

      if (
        beforeValues.length > 1 ||
        (
          beforeValues.length &&
          (!collection || isWrite)
        )
      ) {
        fail(
          'Paginação inválida. Atualize a lista de anúncios.',
        );
      }

      let body;

      if (isWrite) {
        verifyWrite(
          request,
          session,
          config,
        );

        body = await readJson(request);

        if (collection) {
          exactBody(body, ['settings']);
        } else if (
          duplicate ||
          request.method === 'DELETE'
        ) {
          exactBody(
            body,
            ['expectedRevision'],
          );
        } else {
          exactBody(
            body,
            [
              'settings',
              'expectedRevision',
            ],
          );
        }
      }

      const guild =
        await requireGuildAccess(
          session,
          guildId,
          botApi,
        );

      if (!isWrite) {
        if (!collection) {
          const announcement =
            await getAnnouncement(db, {
              guildId: guild.id,
              id,
            });

          sendJson(
            request,
            response,
            200,
            {
              guild,
              announcement,
              csrfToken: session.csrfToken,
            },
          );

          return true;
        }

        const [page, channelData] =
          await Promise.all([
            listAnnouncements(db, {
              guildId: guild.id,
              before:
                beforeValues[0] ?? null,
            }),

            botApi.listChannels(guild.id),
          ]);

        sendJson(
          request,
          response,
          200,
          {
            guild,
            announcements:
              page.announcements,
            nextBefore:
              page.nextBefore,
            channels:
              channelData.channels,
            categories:
              channelData.categories,
            defaults:
              announcementDefaults,
            csrfToken:
              session.csrfToken,
          },
        );

        return true;
      }

      if (duplicate) {
        const announcement =
          await duplicateAnnouncement(
            db,
            {
              guildId: guild.id,
              actorId,
              id,
              expectedRevision:
                body.expectedRevision,
            },
          );

        sendJson(
          request,
          response,
          201,
          {
            duplicated: true,
            announcement,
          },
        );

        return true;
      }

      if (request.method === 'DELETE') {
        const result =
          await deleteAnnouncement(
            db,
            {
              guildId: guild.id,
              actorId,
              id,
              expectedRevision:
                body.expectedRevision,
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

      const settings =
        validateAnnouncementSettings(
          body.settings,
        );

      await validateChannel(
        guild.id,
        settings.publishChannelId,
      );

      const announcement = collection
        ? await createAnnouncement(
            db,
            {
              guildId: guild.id,
              actorId,
              settings,
            },
          )
        : await updateAnnouncement(
            db,
            {
              guildId: guild.id,
              actorId,
              id,
              settings,
              expectedRevision:
                body.expectedRevision,
            },
          );

      sendJson(
        request,
        response,
        collection ? 201 : 200,
        {
          saved: true,
          announcement,
        },
      );
    } catch (error) {
      request.resume();

      const statusCode = [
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
      ].includes(error.statusCode)
        ? error.statusCode
        : 500;

      if (statusCode === 500) {
        console.error(
          'API de anúncios:',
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
                ? 'Não foi possível concluir a solicitação.'
                : error.message,
          },
        );
      }
    }

    return true;
  }

  return Object.freeze({ handle });
}
export {fail,sendJson,getGuildId,verifyWrite,readJson};

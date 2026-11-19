import { timingSafeEqual } from 'node:crypto';
import { REST, Routes } from 'discord.js';

import {
  requireGuildAccess,
} from './guild-access.js';

import {
  createDiscordBotApi,
} from './discord-bot-api.js';

import {
  createDashboardWelcomeValidator,
} from './dashboard-welcome-validation.js';

import {
  welcomeDefaults,
} from '../modules/discord/welcome/welcome-settings.js';

import {
  leaveDefaults,
  validateLeaveSettings,
  getLeaveSettings,
  saveLeaveSettings,
  deleteLeaveSettings,
} from '../modules/discord/leave/leave-settings.js';

const PATH = '/api/dashboard/leave';
const MAX_BODY_BYTES = 65_536;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const VARIABLES = Object.freeze([
  {
    key: '{membro}',
    description:
      'Identifica o membro que saiu, sem notificá-lo.',
  },
  {
    key: '{nome}',
    description: 'Nome exibido do membro.',
  },
  {
    key: '{usuario}',
    description: 'Nome de usuário no Discord.',
  },
  {
    key: '{servidor}',
    description: 'Nome do servidor.',
  },
  {
    key: '{total_membros}',
    description:
      'Quantidade de membros após a saída.',
  },
]);

function apiError(message, statusCode = 400) {
  const error = new Error(message);

  error.statusCode = statusCode;

  return error;
}

function fail(message, statusCode = 400) {
  throw apiError(message, statusCode);
}

function isId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function getGuildId(url) {
  if (
    [...url.searchParams.keys()].some(
      (key) => key !== 'guild_id',
    )
  ) {
    fail('Parâmetro de consulta inválido.');
  }

  const values = url.searchParams.getAll(
    'guild_id',
  );

  if (
    values.length !== 1 ||
    !isId(values[0])
  ) {
    fail('Escolha um servidor válido.');
  }

  return values[0];
}

function sendJson(
  request,
  response,
  status,
  data,
) {
  const body = JSON.stringify(data);

  response.writeHead(status, {
    'Content-Type':
      'application/json; charset=utf-8',

    'Content-Length':
      Buffer.byteLength(body),

    'Cache-Control': 'no-store',
  });

  response.end(
    request.method === 'HEAD'
      ? undefined
      : body,
  );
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

async function readBody(request) {
  const contentType =
    request.headers['content-type'];

  if (
    typeof contentType !== 'string' ||
    contentType
      .split(';')[0]
      .trim()
      .toLowerCase() !== 'application/json'
  ) {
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
    Number(
      request.headers['content-length'],
    ) > MAX_BODY_BYTES
  ) {
    fail(
      'A configuração enviada é muito grande.',
      413,
    );
  }

  const raw = await new Promise(
    (resolve, reject) => {
      const chunks = [];

      let bytes = 0;
      let settled = false;

      const timer = setTimeout(() => {
        finish(
          apiError(
            'O envio excedeu o tempo limite.',
            408,
          ),
        );
      }, 10_000);

      timer.unref();

      function finish(error) {
        if (settled) return;

        settled = true;

        clearTimeout(timer);

        request.removeListener(
          'data',
          onData,
        );

        request.removeListener(
          'end',
          onEnd,
        );

        request.removeListener(
          'aborted',
          onAborted,
        );

        request.removeListener(
          'error',
          onError,
        );

        if (error) {
          reject(error);
        } else {
          resolve(
            Buffer.concat(chunks)
              .toString('utf8'),
          );
        }
      }

      function onData(chunk) {
        const buffer = Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(chunk);

        bytes += buffer.length;

        if (bytes > MAX_BODY_BYTES) {
          finish(
            apiError(
              'A configuração enviada é muito grande.',
              413,
            ),
          );

          return;
        }

        chunks.push(buffer);
      }

      function onEnd() {
        finish();
      }

      function onAborted() {
        finish(
          apiError(
            'O envio foi interrompido.',
            400,
          ),
        );
      }

      function onError() {
        finish(
          apiError(
            'Não foi possível ler os dados enviados.',
            400,
          ),
        );
      }

      request.on('data', onData);
      request.once('end', onEnd);
      request.once('aborted', onAborted);
      request.once('error', onError);

      if (
        request.aborted ||
        request.destroyed
      ) {
        onAborted();
      } else if (request.readableEnded) {
        onEnd();
      }
    },
  );

  let body;

  try {
    body = JSON.parse(raw);
  } catch {
    fail('O JSON enviado é inválido.');
  }

  const fields =
    request.method === 'DELETE'
      ? ['expectedRevision']
      : [
          'settings',
          'expectedRevision',
        ];

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== fields.length ||
    !fields.every(
      (field) => Object.hasOwn(body, field),
    ) ||
    !Number.isInteger(body.expectedRevision) ||
    body.expectedRevision < 0 ||
    body.expectedRevision >= 2147483647
  ) {
    fail(
      'Configuração ou revisão inválida. Atualize a página.',
    );
  }

  return body;
}

function avatarUrl(guildId, member) {
  const pattern =
    /^(?:a_)?[a-f0-9]{32}$/i;

  if (
    typeof member.avatar === 'string' &&
    pattern.test(member.avatar)
  ) {
    return (
      `https://cdn.discordapp.com/guilds/${guildId}` +
      `/users/${member.user.id}` +
      `/avatars/${member.avatar}.png?size=256`
    );
  }

  if (
    typeof member.user.avatar === 'string' &&
    pattern.test(member.user.avatar)
  ) {
    return (
      'https://cdn.discordapp.com/avatars/' +
      `${member.user.id}/` +
      `${member.user.avatar}.png?size=256`
    );
  }

  return null;
}

export function createDashboardLeaveApi({
  config,
  auth,
  db,
}) {
  const botApi = createDiscordBotApi(config);

  // Reaproveita a conferência de administrador
  // e das permissões do canal.
  //
  // Os campos de cargo automático ficam
  // desativados pelos valores padrão.
  const destinationValidator =
    createDashboardWelcomeValidator(config);

  const rest = new REST({
    version: '10',
    timeout: 10_000,
    retries: 1,
  }).setToken(config.botToken);

  async function validateDestination(
    guildId,
    actorId,
    settings,
  ) {
    try {
      await destinationValidator.validate({
        guildId,
        actorId,

        settings: {
          ...welcomeDefaults,
          ...settings,
        },
      });
    } catch (error) {
      if (
        error.statusCode === 403 &&
        error.message ===
          'Somente o dono ou um administrador pode alterar as boas-vindas.'
      ) {
        fail(
          'Somente o dono ou um administrador pode alterar as mensagens de saída.',
          403,
        );
      }

      throw error;
    }
  }

  async function previewContext(
    guild,
    actorId,
  ) {
    let info;
    let member;

    try {
      [info, member] = await Promise.all([
        rest.get(
          Routes.guild(guild.id),
          {
            query: new URLSearchParams({
              with_counts: 'true',
            }),
          },
        ),

        rest.get(
          Routes.guildMember(
            guild.id,
            actorId,
          ),
        ),
      ]);
    } catch {
      fail(
        'Não foi possível carregar os dados da prévia do Discord.',
        503,
      );
    }

    if (
      info?.id !== guild.id ||
      member?.user?.id !== actorId ||
      typeof member.user.username !== 'string' ||
      !Number.isSafeInteger(
        info.approximate_member_count,
      ) ||
      info.approximate_member_count < 0
    ) {
      fail(
        'O Discord retornou dados inválidos para a prévia.',
        502,
      );
    }

    return {
      guildId: guild.id,
      guildName: guild.name,
      memberId: actorId,

      memberName:
        member.nick ||
        member.user.global_name ||
        member.user.username,

      username: member.user.username,

      memberCount:
        info.approximate_member_count,

      avatarUrl: avatarUrl(
        guild.id,
        member,
      ),

      illustrative: true,
    };
  }

  async function handle(
    request,
    response,
    url,
  ) {
    if (url.pathname !== PATH) {
      return false;
    }

    try {
      if (
        ![
          'GET',
          'HEAD',
          'POST',
          'DELETE',
        ].includes(request.method)
      ) {
        response.setHeader(
          'Allow',
          'GET, HEAD, POST, DELETE',
        );

        fail(
          'Método não permitido.',
          405,
        );
      }

      const session = auth.getSession(
        request,
      );

      if (
        !isId(session?.user?.id) ||
        !TOKEN_PATTERN.test(
          session.csrfToken ?? '',
        )
      ) {
        fail(
          'Entre com sua conta Discord para continuar.',
          401,
        );
      }

      const guildId = getGuildId(url);
      const actorId = session.user.id;

      const isWrite = [
        'POST',
        'DELETE',
      ].includes(request.method);

      let input;

      if (isWrite) {
        verifyWrite(
          request,
          session,
          config,
        );

        input = await readBody(request);
      }

      const guild = await requireGuildAccess(
        session,
        guildId,
        botApi,
      );

      if (request.method === 'DELETE') {
        // Permite excluir mesmo que o canal antigo
        // já não exista ou esteja inacessível.
        await validateDestination(
          guild.id,
          actorId,
          { ...leaveDefaults },
        );

        const settings =
          await deleteLeaveSettings(db, {
            guildId: guild.id,
            actorId,

            expectedRevision:
              input.expectedRevision,
          });

        sendJson(
          request,
          response,
          200,
          {
            deleted: true,
            settings,
          },
        );

        return true;
      }

      if (request.method === 'POST') {
        const selected =
          validateLeaveSettings(
            input.settings,
          );

        await validateDestination(
          guild.id,
          actorId,
          selected,
        );

        const settings =
          await saveLeaveSettings(db, {
            guildId: guild.id,
            actorId,
            settings: selected,

            expectedRevision:
              input.expectedRevision,
          });

        sendJson(
          request,
          response,
          200,
          {
            saved: true,
            settings,
          },
        );

        return true;
      }

      const [
        settings,
        context,
        destinations,
      ] = await Promise.all([
        getLeaveSettings(db, {
          guildId: guild.id,
        }),

        previewContext(
          guild,
          actorId,
        ),

        botApi.listChannels(
          guild.id,
        ),
      ]);

      sendJson(
        request,
        response,
        200,
        {
          guild,
          settings,
          defaults: leaveDefaults,

          channels:
            destinations.channels,

          categories:
            destinations.categories,

          previewContext: context,
          variables: VARIABLES,
          csrfToken: session.csrfToken,
        },
      );
    } catch (error) {
      request.resume();

      const status = [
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
      ].includes(error.statusCode)
        ? error.statusCode
        : 500;

      if (status === 500) {
        console.error(
          'API de mensagens de saída:',
          error.name,
        );
      }

      if (
        !response.destroyed &&
        !response.writableEnded &&
        !response.headersSent
      ) {
        sendJson(
          request,
          response,
          status,
          {
            error:
              status === 500
                ? 'Não foi possível concluir a solicitação.'
                : error.message,
          },
        );
      }
    }

    return true;
  }

  return Object.freeze({
    handle,
  });
}
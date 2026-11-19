import { timingSafeEqual } from 'node:crypto';
import { REST, Routes } from 'discord.js';

import { requireGuildAccess } from './guild-access.js';
import { createDiscordBotApi } from './discord-bot-api.js';

import {
  createDashboardWelcomeValidator,
} from './dashboard-welcome-validation.js';

import {
  getWelcomeSettings,
  saveWelcomeSettings,
  deleteWelcomeSettings,
  welcomeDefaults,
  welcomeModuleFields,
  validateWelcomeModuleSettings,
} from '../modules/discord/welcome/welcome-settings.js';

const PATH = '/api/dashboard/welcome';
const MAX_BODY_BYTES = 65_536;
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

function getGuildId(url) {
  const values = url.searchParams.getAll('guild_id');

  if (values.length !== 1 || !isId(values[0])) {
    fail('Escolha um servidor válido.');
  }

  return values[0];
}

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

async function readBody(request) {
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
    fail(
      'A configuração enviada é muito grande.',
      413,
    );
  }

  const chunks = [];
  let bytes = 0;

  for await (
    const chunk of request.iterator({
      destroyOnReturn: false,
    })
  ) {
    bytes += chunk.length;

    if (bytes > MAX_BODY_BYTES) {
      fail(
        'A configuração enviada é muito grande.',
        413,
      );
    }

    chunks.push(chunk);
  }

  let body;

  try {
    body = JSON.parse(
      Buffer.concat(chunks).toString('utf8'),
    );
  } catch {
    fail('O JSON enviado é inválido.');
  }

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    !Object.hasOwn(body, 'expectedRevision') ||
    !Number.isSafeInteger(body.expectedRevision) ||
    body.expectedRevision < 0 ||
    body.expectedRevision >= 2147483647
  ) {
    fail(
      'Configuração ou versão inválida. Recarregue a página.',
    );
  }

  const fields =
    request.method === 'DELETE'
      ? ['module', 'expectedRevision']
      : [
          'module',
          'action',
          'settings',
          'expectedRevision',
        ];

  if (
    Object.keys(body).length !== fields.length ||
    fields.some(
      (key) => !Object.hasOwn(body, key),
    ) ||
    Object.keys(body).some(
      (key) => !fields.includes(key),
    ) ||
    !['welcome', 'autorole'].includes(body.module)
  ) {
    fail('Categoria ou campos da configuração inválidos.');
  }

  if (
    request.method === 'POST' &&
    !['create', 'update'].includes(body.action)
  ) {
    fail('Escolha criar ou editar a configuração.');
  }

  return body;
}

function avatarUrl(guildId, member) {
  const user = member.user;
  const hashPattern = /^(?:a_)?[a-f0-9]{32}$/i;

  if (
    typeof member.avatar === 'string' &&
    hashPattern.test(member.avatar)
  ) {
    return (
      `https://cdn.discordapp.com/guilds/${guildId}` +
      `/users/${user.id}/avatars/${member.avatar}.png?size=256`
    );
  }

  if (
    typeof user.avatar === 'string' &&
    hashPattern.test(user.avatar)
  ) {
    return (
      `https://cdn.discordapp.com/avatars/${user.id}` +
      `/${user.avatar}.png?size=256`
    );
  }

  return null;
}

export function createDashboardWelcomeApi({
  config,
  auth,
  db,
}) {
  const botApi = createDiscordBotApi(config);
  const validator =
    createDashboardWelcomeValidator(config);

  const rest = new REST({
    version: '10',
    timeout: 10_000,
    retries: 1,
  }).setToken(config.botToken);

  async function getPreviewContext(guild, userId) {
    let info;
    let member;

    try {
      [info, member] = await Promise.all([
        rest.get(Routes.guild(guild.id), {
          query: new URLSearchParams({
            with_counts: 'true',
          }),
        }),

        rest.get(
          Routes.guildMember(guild.id, userId),
        ),
      ]);
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        fail(
          'A Mabel não conseguiu consultar este servidor ou membro.',
          403,
        );
      }

      fail(
        'Não foi possível carregar os dados da prévia do Discord.',
        503,
      );
    }

    if (
      info?.id !== guild.id ||
      member?.user?.id !== userId ||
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
      memberId: userId,

      memberName:
        member.nick ||
        member.user.global_name ||
        member.user.username,

      username: member.user.username,
      memberCount: info.approximate_member_count,
      avatarUrl: avatarUrl(guild.id, member),
    };
  }

  async function handle(request, response, url) {
    if (url.pathname !== PATH) return false;

    try {
      if (
        !['GET', 'HEAD', 'POST', 'DELETE'].includes(
          request.method,
        )
      ) {
        response.setHeader(
          'Allow',
          'GET, HEAD, POST, DELETE',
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

      const guildId = getGuildId(url);
      const actorId = session.user.id;

      const isWrite = ['POST', 'DELETE'].includes(
        request.method,
      );

      let input;

      if (isWrite) {
        verifyWrite(request, session, config);
        input = await readBody(request);
      }

      const guild = await requireGuildAccess(
        session,
        guildId,
        botApi,
      );

      if (request.method === 'DELETE') {
        // Confere a permissão administrativa sem depender
        // do canal ou cargo que será removido da configuração.
        await validator.validate({
          guildId: guild.id,
          actorId,
          settings: { ...welcomeDefaults },
        });

        const saved = await deleteWelcomeSettings(db, {
          guildId: guild.id,
          actorId,
          module: input.module,
          expectedRevision: input.expectedRevision,
        });

        sendJson(request, response, 200, {
          deleted: true,
          module: input.module,
          settings: saved,
        });

        return true;
      }

      if (request.method === 'POST') {
        const selected =
          validateWelcomeModuleSettings(
            input.module,
            input.settings,
            guild.id,
          );

        // Valida somente a categoria enviada.
        // O serviço preserva a outra dentro da transação.
        const checked = await validator.validate({
          guildId: guild.id,
          actorId,

          settings: {
            ...welcomeDefaults,
            ...selected,
          },
        });

        const settings = Object.fromEntries(
          welcomeModuleFields[input.module].map(
            (key) => [key, checked[key]],
          ),
        );

        const saved = await saveWelcomeSettings(db, {
          guildId: guild.id,
          actorId,
          module: input.module,
          action: input.action,
          settings,
          expectedRevision: input.expectedRevision,
        });

        sendJson(request, response, 200, {
          saved: true,
          module: input.module,
          action: input.action,
          settings: saved,
        });

        return true;
      }

      const [settings, previewContext] =
        await Promise.all([
          getWelcomeSettings(db, guild.id),
          getPreviewContext(guild, actorId),
        ]);

      sendJson(request, response, 200, {
        guild,
        settings,
        previewContext,
        csrfToken: session.csrfToken,
      });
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
        502,
        503,
      ].includes(error.statusCode)
        ? error.statusCode
        : 500;

      if (status === 500) {
        console.error(
          'API de boas-vindas:',
          error.name,
        );
      }

      if (
        !response.destroyed &&
        !response.writableEnded
      ) {
        sendJson(request, response, status, {
          error:
            status === 500
              ? 'Não foi possível concluir a solicitação.'
              : error.message,
        });
      }
    }

    return true;
  }

  return Object.freeze({ handle });
}
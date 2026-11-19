import { timingSafeEqual } from 'node:crypto';

import { requireGuildAccess } from './guild-access.js';
import { createDiscordBotApi } from './discord-bot-api.js';

import {
  createRolePanel,
  getRolePanel,
  listRolePanels,
  updateRolePanel,
  duplicateRolePanel,
  deleteRolePanel,
} from '../modules/discord/roles/role-panels.js';

import {
  validateRolePanelDatabaseId,
  validateRolePanelRevision,
  validateRolePanelDraft,
} from '../modules/discord/roles/role-panel-validation.js';

const BASE_PATH = '/api/dashboard/role-panels';

const MAX_BODY_BYTES = 32_768;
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

function getGuildId(url) {
  const values = url.searchParams.getAll('guild_id');

  if (
    values.length !== 1 ||
    !isDiscordId(values[0])
  ) {
    fail('Escolha um servidor válido.');
  }

  return values[0];
}

function getBeforeId(url) {
  const values = url.searchParams.getAll('before');

  if (!values.length) {
    return null;
  }

  if (values.length !== 1) {
    fail('Página de painéis inválida.');
  }

  return validateRolePanelDatabaseId(
    values[0],
    'página',
  );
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
      'Os dados do painel são muito grandes.',
      413,
    );
  }

  let size = 0;
  const chunks = [];

  for await (
    const chunk of request.iterator({
      destroyOnReturn: false,
    })
  ) {
    size += chunk.length;

    if (size > MAX_BODY_BYTES) {
      fail(
        'Os dados do painel são muito grandes.',
        413,
      );
    }

    chunks.push(chunk);
  }

  let value;

  try {
    value = JSON.parse(
      Buffer.concat(chunks).toString('utf8'),
    );
  } catch {
    fail('O JSON enviado é inválido.');
  }

  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    fail('Os dados enviados são inválidos.');
  }

  return value;
}

function checkBodyFields(body, fields) {
  if (
    Object.keys(body).length !== fields.length ||
    fields.some(
      (field) => !Object.hasOwn(body, field),
    )
  ) {
    fail(
      'A solicitação contém campos ausentes ou não reconhecidos.',
    );
  }
}

function validateActionBody(body) {
  checkBodyFields(body, ['expectedRevision']);

  validateRolePanelRevision(
    body.expectedRevision,
  );
}

function validateWriteBody(body, editing) {
  checkBodyFields(
    body,
    editing
      ? ['draft', 'expectedRevision']
      : ['draft'],
  );

  if (
    !body.draft ||
    typeof body.draft !== 'object' ||
    Array.isArray(body.draft)
  ) {
    fail('Informe os dados do rascunho.');
  }

  if (editing) {
    validateRolePanelRevision(
      body.expectedRevision,
      { incrementing: true },
    );
  }
}

async function validateDestinations(
  botApi,
  guildId,
  draft,
) {
  const roleIds = draft.options
    .map((option) => option.roleId)
    .filter((roleId) => roleId !== null);

  const [channelData, roles] = await Promise.all([
    draft.publishChannelId !== null
      ? botApi.listChannels(guildId)
      : null,

    roleIds.length > 0
      ? botApi.listRoles(guildId)
      : [],
  ]);

  if (
    draft.publishChannelId !== null &&
    !channelData.channels.some(
      (channel) =>
        channel.id === draft.publishChannelId,
    )
  ) {
    fail(
      'Escolha um canal de texto ou de anúncios deste servidor.',
    );
  }

  const rolesById = new Map(
    roles.map((role) => [role.id, role]),
  );

  for (const roleId of roleIds) {
    const role = rolesById.get(roleId);

    if (
      !role ||
      role.id === guildId ||
      role.managed
    ) {
      fail(
        'Um dos cargos escolhidos não está disponível. ' +
        'Escolha cargos comuns deste servidor, ' +
        'sem usar @everyone ou cargos de integrações.',
      );
    }
  }
}

export function createDashboardRolePanelApi({
  config,
  auth,
  db,
}) {
  const botApi = createDiscordBotApi(config);

  async function handle(request, response, url) {
    const isCollection = url.pathname === BASE_PATH;

    const match =
      /^\/api\/dashboard\/role-panels\/([1-9]\d{0,18})(\/duplicate)?$/
        .exec(url.pathname);

    if (!isCollection && !match) {
      return false;
    }

    const panelId = match?.[1] ?? null;
    const duplicating = match?.[2] === '/duplicate';
    const editing = panelId !== null;

    const methods = duplicating
      ? ['POST']
      : editing
        ? ['GET', 'HEAD', 'PUT', 'DELETE']
        : ['GET', 'HEAD', 'POST'];

    try {
      if (!methods.includes(request.method)) {
        response.setHeader(
          'Allow',
          methods.join(', '),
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

      const guildId = getGuildId(url);

      if (panelId !== null) {
        validateRolePanelDatabaseId(panelId);
      }

      const isWrite = [
        'POST',
        'PUT',
        'DELETE',
      ].includes(request.method);

      let input;

      if (isWrite) {
        verifyWrite(request, session, config);

        input = await readBody(request);

        if (
          duplicating ||
          request.method === 'DELETE'
        ) {
          validateActionBody(input);
        } else {
          validateWriteBody(input, editing);
        }
      }

      const guild = await requireGuildAccess(
        session,
        guildId,
        botApi,
      );

      const actorId = session.user.id;

      if (duplicating) {
        const panel = await duplicateRolePanel(db, {
          guildId: guild.id,
          actorId,
          panelId,
          expectedRevision: input.expectedRevision,
        });

        sendJson(request, response, 201, {
          saved: true,
          duplicated: true,
          panel,
        });

        return true;
      }

      if (request.method === 'DELETE') {
        const result = await deleteRolePanel(db, {
          guildId: guild.id,
          actorId,
          panelId,
          expectedRevision: input.expectedRevision,
        });

        sendJson(request, response, 200, result);

        return true;
      }

      if (isWrite) {
        // Valida e normaliza antes de consultar canais
        // e cargos usando os dados recebidos.
        const validated = await validateRolePanelDraft(
          input.draft,
          {
            guildId: guild.id,
            creating: !editing,
          },
        );

        await validateDestinations(
          botApi,
          guild.id,
          validated,
        );

        const panel = editing
          ? await updateRolePanel(db, {
              guildId: guild.id,
              actorId,
              panelId,
              expectedRevision: input.expectedRevision,
              draft: input.draft,
            })
          : await createRolePanel(db, {
              guildId: guild.id,
              actorId,
              draft: input.draft,
            });

        sendJson(
          request,
          response,
          editing ? 200 : 201,
          {
            saved: true,
            panel,
          },
        );

        return true;
      }

      if (editing) {
        const panel = await getRolePanel(
          db,
          guild.id,
          panelId,
        );

        if (!panel) {
          fail(
            'Painel de cargos não encontrado neste servidor.',
            404,
          );
        }

        sendJson(request, response, 200, {
          guild,
          panel,
          csrfToken: session.csrfToken,
        });

        return true;
      }

      const page = await listRolePanels(
        db,
        guild.id,
        getBeforeId(url),
      );

      sendJson(request, response, 200, {
        guild,
        panels: page.panels,
        nextBefore: page.nextBefore,
        csrfToken: session.csrfToken,
      });
    } catch (error) {
      request.resume();

      const knownStatuses = [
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

      const statusCode = knownStatuses.includes(
        error.statusCode,
      )
        ? error.statusCode
        : 500;

      if (statusCode === 500) {
        console.error(
          'API de painéis de cargos:',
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
              ? 'Não foi possível concluir a solicitação de painéis de cargos.'
              : error.message,
        });
      }
    }

    return true;
  }

  return Object.freeze({ handle });
}
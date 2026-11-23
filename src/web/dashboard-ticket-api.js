import { timingSafeEqual } from 'node:crypto';
import { REST, Routes } from 'discord.js';

import { requireGuildAccess } from './guild-access.js';
import { createDiscordBotApi } from './discord-bot-api.js';

import {
  createTicketPanel,
  duplicateTicketPanel,
  deleteTicketPanel,
  getTicketPanel,
  listTicketPanels,
  updateTicketPanel,
} from '../modules/discord/tickets/ticket-panels.js';

const BASE_PATH = '/api/dashboard/tickets';
const EMOJIS_PATH = `${BASE_PATH}/emojis`;

const MAX_BODY_BYTES = 32_768;
const MAX_BIGINT = 9223372036854775807n;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const CUSTOM_EMOJI =
  /^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;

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

  if (
    values.length !== 1 ||
    !/^[1-9]\d{0,18}$/.test(values[0]) ||
    BigInt(values[0]) > MAX_BIGINT
  ) {
    fail('Página de painéis inválida.');
  }

  return values[0];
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
    fail('Os dados do painel são muito grandes.', 413);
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
      fail('Os dados do painel são muito grandes.', 413);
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

function validateWriteBody(body, editing) {
  const fields = editing
    ? ['draft', 'expectedRevision']
    : ['draft'];

  if (
    Object.keys(body).length !== fields.length ||
    fields.some((key) => !Object.hasOwn(body, key))
  ) {
    fail(
      'A solicitação contém campos ausentes ou não reconhecidos.',
    );
  }

  if (
    !body.draft ||
    typeof body.draft !== 'object' ||
    Array.isArray(body.draft)
  ) {
    fail('Informe os dados do rascunho.');
  }

  if (
    editing &&
    (
      !Number.isSafeInteger(body.expectedRevision) ||
      body.expectedRevision < 1 ||
      body.expectedRevision >= 2147483647
    )
  ) {
    fail(
      'Versão do painel inválida. Recarregue a página.',
    );
  }

  if (
    Object.hasOwn(body.draft, 'options') &&
    (
      !Array.isArray(body.draft.options) ||
      body.draft.options.length > 5
    )
  ) {
    fail('Um painel pode ter até cinco botões.');
  }
}

function validateActionBody(body) {
  if (
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, 'expectedRevision') ||
    !Number.isSafeInteger(body.expectedRevision) ||
    body.expectedRevision < 1 ||
    body.expectedRevision > 2147483647
  ) {
    fail(
      'Envie somente uma versão válida do painel. ' +
      'Recarregue a página.',
    );
  }
}

async function validateDestinations(botApi, guildId, draft) {
  const {
    publishChannelId,
    ticketCategoryId,
    staffRoleId,
  } = draft;

  for (const [value, message] of [
    [
      publishChannelId,
      'Selecione um canal de publicação válido.',
    ],
    [
      ticketCategoryId,
      'Selecione uma categoria de tickets válida.',
    ],
    [
      staffRoleId,
      'Selecione um cargo da equipe válido.',
    ],
  ]) {
    if (value != null && !isDiscordId(value)) {
      fail(message);
    }
  }

  const needsChannels =
    publishChannelId != null ||
    ticketCategoryId != null;

  const [channelData, roles] = await Promise.all([
    needsChannels
      ? botApi.listChannels(guildId)
      : null,

    staffRoleId != null
      ? botApi.listRoles(guildId)
      : null,
  ]);

  if (
    publishChannelId != null &&
    !channelData.channels.some(
      (channel) => channel.id === publishChannelId,
    )
  ) {
    fail(
      'Escolha um canal de texto ou de anúncios deste servidor.',
    );
  }

  if (
    ticketCategoryId != null &&
    !channelData.categories.some(
      (category) => category.id === ticketCategoryId,
    )
  ) {
    fail(
      'Escolha uma categoria deste servidor para os tickets.',
    );
  }

  if (staffRoleId != null) {
    const role = roles.find(
      (item) => item.id === staffRoleId,
    );

    if (
      !role ||
      role.id === guildId ||
      role.managed
    ) {
      fail(
        'Escolha um cargo comum deste servidor para a equipe.',
      );
    }
  }
}

export function createDashboardTicketApi({
  config,
  auth,
  db,
}) {
  const botApi = createDiscordBotApi(config);

  const rest = new REST({
    version: '10',
    timeout: 10_000,
    retries: 1,
  }).setToken(config.botToken);

  async function readDiscord(route) {
    try {
      return await rest.get(route);
    } catch (error) {
      if ([403, 404].includes(error.status)) {
        fail(
          'A Mabel não conseguiu acessar os emojis ' +
          'ou os dados do servidor. Confira as permissões.',
          403,
        );
      }

      fail(
        'Não foi possível consultar os emojis no Discord. ' +
        'Tente novamente.',
        503,
      );
    }
  }

  async function listAvailableEmojis(guildId) {
    const result = await readDiscord(
      Routes.guildEmojis(guildId),
    );

    if (
      !Array.isArray(result) ||
      result.some(
        (item) =>
          !item ||
          !isDiscordId(item.id) ||
          (
            item.name !== null &&
            typeof item.name !== 'string'
          ) ||
          (
            item.roles !== undefined &&
            (
              !Array.isArray(item.roles) ||
              !item.roles.every(isDiscordId)
            )
          ),
      )
    ) {
      fail(
        'O Discord retornou uma lista de emojis inválida.',
        503,
      );
    }

    const candidates = result.filter(
      (item) =>
        typeof item.name === 'string' &&
        /^[A-Za-z0-9_]{2,32}$/.test(item.name) &&
        item.available !== false,
    );

    let botRoles = new Set([guildId]);

    if (
      candidates.some(
        (item) => item.roles?.length > 0,
      )
    ) {
      const botUser = await readDiscord(
        Routes.user('@me'),
      );

      if (!isDiscordId(botUser?.id)) {
        fail(
          'Não foi possível identificar a Mabel no Discord.',
          503,
        );
      }

      const botMember = await readDiscord(
        Routes.guildMember(guildId, botUser.id),
      );

      if (
        botMember?.user?.id !== botUser.id ||
        !Array.isArray(botMember.roles) ||
        !botMember.roles.every(isDiscordId)
      ) {
        fail(
          'O Discord retornou dados inválidos da Mabel.',
          503,
        );
      }

      botRoles = new Set([
        guildId,
        ...botMember.roles,
      ]);
    }

    return candidates
      .filter(
        (item) =>
          !item.roles?.length ||
          item.roles.some((id) => botRoles.has(id)),
      )
      .map((item) => {
        const animated = item.animated === true;

        return {
          id: item.id,
          name: item.name,
          animated,
          value:
            `<${animated ? 'a' : ''}:${item.name}:${item.id}>`,
          imageUrl:
            `https://cdn.discordapp.com/emojis/${item.id}` +
            `.${animated ? 'gif' : 'png'}`,
        };
      })
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, 'pt-BR') ||
          a.id.localeCompare(b.id),
      );
  }

  async function validateCustomEmojis(guildId, draft) {
    const selected = [];

    for (const option of draft.options ?? []) {
      if (
        !option ||
        typeof option.emoji !== 'string'
      ) {
        continue;
      }

      const value = option.emoji.trim();
      const match = CUSTOM_EMOJI.exec(value);

      if (match) {
        selected.push({
          id: match[3],
          value,
        });
      }
    }

    if (!selected.length) {
      return;
    }

    const emojis = await listAvailableEmojis(guildId);

    const allowed = new Map(
      emojis.map((emoji) => [emoji.id, emoji.value]),
    );

    for (const emoji of selected) {
      if (allowed.get(emoji.id) !== emoji.value) {
        fail(
          'Um dos emojis personalizados não está disponível ' +
          'para a Mabel neste servidor. Escolha outro emoji.',
        );
      }
    }
  }

  async function handle(request, response, url) {
    const isCollection = url.pathname === BASE_PATH;
    const isEmojis = url.pathname === EMOJIS_PATH;

    const match =
      /^\/api\/dashboard\/tickets\/([1-9]\d{0,18})(\/duplicate)?$/
        .exec(url.pathname);

    if (!isCollection && !isEmojis && !match) {
      return false;
    }

    const panelId = match?.[1] ?? null;
    const duplicating = match?.[2] === '/duplicate';
    const editing = panelId !== null;

    const methods = isEmojis
      ? ['GET', 'HEAD']
      : duplicating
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

      if (
        panelId !== null &&
        BigInt(panelId) > MAX_BIGINT
      ) {
        fail('ID de painel inválido.');
      }

      const isWrite =
        request.method === 'POST' ||
        request.method === 'PUT' ||
        request.method === 'DELETE';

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

      if (isEmojis) {
        const emojis = await listAvailableEmojis(
          guild.id,
        );

        sendJson(request, response, 200, {
          guild,
          emojis,
        });

        return true;
      }

      if (duplicating) {
        const panel = await duplicateTicketPanel(db, {
          guildId: guild.id,
          actorId: session.user.id,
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
        const result = await deleteTicketPanel(db, {
          guildId: guild.id,
          actorId: session.user.id,
          panelId,
          expectedRevision: input.expectedRevision,
        });

        sendJson(request, response, 200, result);

        return true;
      }

      if (isWrite) {
        await validateDestinations(
          botApi,
          guild.id,
          input.draft,
        );

        await validateCustomEmojis(
          guild.id,
          input.draft,
        );

        const actorId = session.user.id;

        const panel = editing
          ? await updateTicketPanel(db, {
              guildId: guild.id,
              actorId,
              panelId,
              expectedRevision: input.expectedRevision,
              draft: input.draft,
            })
          : await createTicketPanel(db, {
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
        const panel = await getTicketPanel(
          db,
          guild.id,
          panelId,
        );

        if (!panel) {
          fail(
            'Painel não encontrado neste servidor.',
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

      const page = await listTicketPanels(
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

      const status = knownStatuses.includes(
        error.statusCode,
      )
        ? error.statusCode
        : 500;

      if (status === 500) {
        console.error('API de tickets:', error.name);
      }

      if (
        !response.destroyed &&
        !response.writableEnded
      ) {
        sendJson(request, response, status, {
          error:
            status === 500
              ? 'Não foi possível concluir a solicitação de tickets.'
              : error.message,
        });
      }
    }

    return true;
  }

  return Object.freeze({ handle, validateCustomEmojis });
}
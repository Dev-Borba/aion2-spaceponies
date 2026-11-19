import { normalizeTicketEmoji } from '../../../shared/discord/ticket-emojis.js';

const MAX_BIGINT = 9223372036854775807n;

const PANEL_FIELDS = [
  'name',
  'title',
  'description',
  'embedColor',
  'embedImageUrl',
  'embedThumbnailUrl',
  'embedFooterText',
  'embedFooterIconUrl',
  'publishChannelId',
  'selectionMode',
  'allowRemoval',
  'options',
];

const OPTION_FIELDS = [
  'id',
  'label',
  'emoji',
  'buttonStyle',
  'roleId',
];

export const rolePanelDefaults = Object.freeze({
  title: 'Escolha seus cargos',
  description:
    'Use os botões abaixo para escolher seus cargos.',
  embedColor: 0x006400,
  embedImageUrl: null,
  embedThumbnailUrl: null,
  embedFooterText: null,
  embedFooterIconUrl: null,
  publishChannelId: null,
  selectionMode: 'multiple',
  allowRemoval: true,
});

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.name = 'RolePanelError';
  error.statusCode = statusCode;
  throw error;
}

function checkObject(value, allowed, label) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    fail(`${label}: informe dados válidos.`);
  }

  if (
    Object.keys(value).some(
      (key) => !allowed.includes(key),
    )
  ) {
    fail(
      `${label}: a solicitação contém campos não reconhecidos.`,
    );
  }
}

function cleanText(
  value,
  label,
  maximum,
  required = true,
) {
  if (
    typeof value !== 'string' ||
    value.includes('\u0000')
  ) {
    fail(`${label}: informe um texto válido.`);
  }

  const content = value
    .replace(/\r\n?/g, '\n')
    .trim();

  if (required && !content) {
    fail(`${label}: este campo é obrigatório.`);
  }

  if (content.length > maximum) {
    fail(
      `${label}: use no máximo ${maximum} caracteres.`,
    );
  }

  return content;
}

function optionalText(value, label, maximum) {
  if (value === null) {
    return null;
  }

  return cleanText(
    value,
    label,
    maximum,
    false,
  ) || null;
}

export function validateRolePanelGuildId(guildId) {
  if (
    typeof guildId !== 'string' ||
    !/^\d{17,20}$/.test(guildId)
  ) {
    fail('Escolha um servidor válido.');
  }

  return guildId;
}

export function validateRolePanelDatabaseId(
  value,
  label = 'painel',
) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_BIGINT
  ) {
    fail(`ID de ${label} inválido.`);
  }

  return value;
}

export function validateRolePanelRevision(
  value,
  { incrementing = false } = {},
) {
  const maximum = incrementing
    ? 2147483646
    : 2147483647;

  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > maximum
  ) {
    fail(
      'Versão do painel inválida. Recarregue a página.',
    );
  }

  return value;
}

function nullableDiscordId(value, label) {
  if (value === null) {
    return null;
  }

  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    fail(`${label}: escolha uma opção válida.`);
  }

  return value;
}

function imageUrl(value, label) {
  if (value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    fail(`${label}: informe um endereço válido.`);
  }

  const input = value.trim();

  if (!input) {
    return null;
  }

  if (
    input.length > 2048 ||
    /[\u0000-\u0020\u007f]/u.test(input)
  ) {
    fail(
      `${label}: use um endereço HTTPS válido, sem espaços.`,
    );
  }

  let parsed;

  try {
    parsed = new URL(input);
  } catch {
    fail(`${label}: informe um endereço válido.`);
  }

  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.href.length > 2048
  ) {
    fail(
      `${label}: use um endereço HTTPS válido, sem usuário ou senha.`,
    );
  }

  return parsed.href;
}

async function validateOptions(
  options,
  guildId,
  creating,
) {
  if (
    !Array.isArray(options) ||
    options.length > 5
  ) {
    fail('Um painel pode ter até cinco botões.');
  }

  const seenIds = new Set();
  const seenRoles = new Set();

  const prepared = options.map((option, index) => {
    const label = `Botão ${index + 1}`;

    checkObject(option, OPTION_FIELDS, label);

    const id = option.id ?? null;

    if (id !== null) {
      validateRolePanelDatabaseId(id, 'botão');

      if (creating || seenIds.has(id)) {
        fail(
          'A lista contém um botão inválido ou repetido.',
        );
      }

      seenIds.add(id);
    }

    const buttonStyle = Object.hasOwn(
      option,
      'buttonStyle',
    )
      ? option.buttonStyle
      : 1;

    if (
      !Number.isInteger(buttonStyle) ||
      ![1, 2, 3, 4].includes(buttonStyle)
    ) {
      fail(
        `${label}: escolha azul, cinza, verde ou vermelho.`,
      );
    }

    const roleId = nullableDiscordId(
      option.roleId ?? null,
      `${label} — cargo`,
    );

    if (roleId === guildId) {
      fail(
        `${label}: o cargo @everyone não pode ser usado.`,
      );
    }

    if (roleId !== null) {
      if (seenRoles.has(roleId)) {
        fail(
          'Escolha um cargo diferente para cada botão do painel.',
        );
      }

      seenRoles.add(roleId);
    }

    return {
      id,
      position: index + 1,
      label: cleanText(
        option.label,
        `${label} — texto`,
        80,
      ),
      emoji: Object.hasOwn(option, 'emoji')
        ? option.emoji
        : null,
      buttonStyle,
      roleId,
    };
  });

  return Promise.all(
    prepared.map(async (option) => ({
      ...option,
      emoji: await normalizeTicketEmoji(
        option.emoji,
        `Botão ${option.position} — emoji`,
      ),
    })),
  );
}

export async function validateRolePanelDraft(
  draft,
  {
    guildId,
    creating = false,
  },
) {
  validateRolePanelGuildId(guildId);
  checkObject(draft, PANEL_FIELDS, 'Painel de cargos');

  if (
    !creating &&
    PANEL_FIELDS.some(
      (key) => !Object.hasOwn(draft, key),
    )
  ) {
    fail(
      'Envie todos os campos do painel antes de salvar.',
    );
  }

  const data = {
    ...rolePanelDefaults,
    options: [],
    ...draft,
  };

  const name = cleanText(
    data.name,
    'Nome do painel',
    100,
  );

  const title = cleanText(
    data.title,
    'Título da embed',
    256,
  );

  const description = cleanText(
    data.description,
    'Descrição da embed',
    4096,
    false,
  );

  if (
    !Number.isInteger(data.embedColor) ||
    data.embedColor < 0 ||
    data.embedColor > 0xffffff
  ) {
    fail('Escolha uma cor válida para a embed.');
  }

  if (
    !['multiple', 'single'].includes(data.selectionMode)
  ) {
    fail(
      'Escolha se os membros poderão selecionar um ou vários cargos.',
    );
  }

  if (typeof data.allowRemoval !== 'boolean') {
    fail(
      'Escolha se o membro poderá remover o cargo ao clicar novamente.',
    );
  }

  const embedImageUrl = imageUrl(
    data.embedImageUrl,
    'Imagem principal',
  );

  const embedThumbnailUrl = imageUrl(
    data.embedThumbnailUrl,
    'Miniatura',
  );

  const embedFooterText = optionalText(
    data.embedFooterText,
    'Texto do rodapé',
    2048,
  );

  const embedFooterIconUrl = imageUrl(
    data.embedFooterIconUrl,
    'Ícone do rodapé',
  );

  if (embedFooterIconUrl && !embedFooterText) {
    fail(
      'Preencha o texto do rodapé para usar um ícone nele.',
    );
  }

  const total =
    title.length +
    description.length +
    (embedFooterText?.length ?? 0);

  if (total > 6000) {
    fail(
      'O título, a descrição e o rodapé juntos ' +
      'podem ter no máximo 6000 caracteres.',
    );
  }

  const publishChannelId = nullableDiscordId(
    data.publishChannelId,
    'Canal do painel',
  );

  const options = await validateOptions(
    data.options,
    guildId,
    creating,
  );

  return {
    name,
    title,
    description,
    embedColor: data.embedColor,
    embedImageUrl,
    embedThumbnailUrl,
    embedFooterText,
    embedFooterIconUrl,
    publishChannelId,
    selectionMode: data.selectionMode,
    allowRemoval: data.allowRemoval,
    options,
  };
}
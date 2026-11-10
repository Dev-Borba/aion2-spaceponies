function welcomeError(message, statusCode = 400) {
  const error = new Error(message);
  error.name = 'WelcomeValidationError';
  error.statusCode = statusCode;
  return error;
}

function validateDiscordId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    throw welcomeError(`ID de ${label} inválido.`);
  }
}

export const welcomeDefaults = Object.freeze({
  enabled: false,
  channelId: null,
  messageContent: '👋 {membro}',
  embedEnabled: true,
  embedColor: 0x006400,
  embedTitle: 'Bem-vindo(a) ao {servidor}!',
  embedDescription:
    'Olá, {membro}! Que bom ter você por aqui. ' +
    'Confira as regras e aproveite a comunidade.',
  embedFooter: '',
  imageUrl: null,
  thumbnailUrl: null,
  showMemberAvatar: true,
  autoroleEnabled: false,
  autoroleId: null,
});

const SETTING_FIELDS = Object.keys(welcomeDefaults);

export const welcomeModuleFields = Object.freeze({
  welcome: Object.freeze(
    SETTING_FIELDS.filter(
      (key) =>
        !['autoroleEnabled', 'autoroleId'].includes(key),
    ),
  ),

  autorole: Object.freeze([
    'autoroleEnabled',
    'autoroleId',
  ]),
});

function moduleFields(module) {
  if (!Object.hasOwn(welcomeModuleFields, module)) {
    throw welcomeError(
      'Escolha Boas-vindas ou Cargo automático.',
    );
  }

  return welcomeModuleFields[module];
}

function validateRevision(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value >= 2147483647
  ) {
    throw welcomeError(
      'Versão da configuração inválida. Recarregue a página.',
    );
  }
}

function validateText(value, label, maximum) {
  if (typeof value !== 'string') {
    throw welcomeError(
      `${label}: informe um texto válido.`,
    );
  }

  const normalized = value.replace(/\r\n?/g, '\n');

  if (normalized.includes('\u0000')) {
    throw welcomeError(
      `${label}: o texto contém caracteres inválidos.`,
    );
  }

  if (normalized.length > maximum) {
    throw welcomeError(
      `${label}: use no máximo ${maximum} caracteres.`,
    );
  }

  return normalized;
}

function validateImageUrl(value, label) {
  if (value === null || value === '') return null;

  if (typeof value !== 'string') {
    throw welcomeError(
      `${label}: informe uma URL válida.`,
    );
  }

  const trimmed = value.trim();

  if (trimmed.length > 2048) {
    throw welcomeError(
      `${label}: use uma URL com até 2048 caracteres.`,
    );
  }

  let url;

  try {
    url = new URL(trimmed);
  } catch {
    throw welcomeError(
      `${label}: informe uma URL válida.`,
    );
  }

  if (
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password
  ) {
    throw welcomeError(
      `${label}: use um endereço HTTPS sem usuário ou senha.`,
    );
  }

  return trimmed;
}

export function validateWelcomeSettings(
  settings,
  guildId,
) {
  validateDiscordId(guildId, 'servidor');

  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    Object.keys(settings).length !==
      SETTING_FIELDS.length ||
    SETTING_FIELDS.some(
      (field) => !Object.hasOwn(settings, field),
    ) ||
    Object.keys(settings).some(
      (field) => !SETTING_FIELDS.includes(field),
    )
  ) {
    throw welcomeError(
      'Envie todos os campos da configuração de boas-vindas.',
    );
  }

  for (const field of [
    'enabled',
    'embedEnabled',
    'showMemberAvatar',
    'autoroleEnabled',
  ]) {
    if (typeof settings[field] !== 'boolean') {
      throw welcomeError(
        'Escolha quais opções da configuração ficarão ativas.',
      );
    }
  }

  if (
    !Number.isInteger(settings.embedColor) ||
    settings.embedColor < 0 ||
    settings.embedColor > 0xffffff
  ) {
    throw welcomeError(
      'Escolha uma cor válida para o embed.',
    );
  }

  if (settings.channelId !== null) {
    validateDiscordId(settings.channelId, 'canal');
  }

  if (settings.autoroleId !== null) {
    validateDiscordId(settings.autoroleId, 'cargo');

    if (settings.autoroleId === guildId) {
      throw welcomeError(
        'O cargo padrão do servidor não pode ser usado como cargo automático.',
      );
    }
  }

  const validated = {
    enabled: settings.enabled,
    channelId: settings.channelId,

    messageContent: validateText(
      settings.messageContent,
      'Mensagem',
      2000,
    ),

    embedEnabled: settings.embedEnabled,
    embedColor: settings.embedColor,

    embedTitle: validateText(
      settings.embedTitle,
      'Título',
      256,
    ),

    embedDescription: validateText(
      settings.embedDescription,
      'Descrição',
      4096,
    ),

    embedFooter: validateText(
      settings.embedFooter,
      'Rodapé',
      2048,
    ),

    imageUrl: validateImageUrl(
      settings.imageUrl,
      'Imagem',
    ),

    thumbnailUrl: validateImageUrl(
      settings.thumbnailUrl,
      'Miniatura',
    ),

    showMemberAvatar: settings.showMemberAvatar,
    autoroleEnabled: settings.autoroleEnabled,
    autoroleId: settings.autoroleId,
  };

  const embedLength =
    validated.embedTitle.length +
    validated.embedDescription.length +
    validated.embedFooter.length;

  if (embedLength > 6000) {
    throw welcomeError(
      'Os textos do embed devem somar no máximo 6000 caracteres.',
    );
  }

  if (validated.enabled && !validated.channelId) {
    throw welcomeError(
      'Escolha um canal para ativar as boas-vindas.',
    );
  }

  if (
    validated.autoroleEnabled &&
    !validated.autoroleId
  ) {
    throw welcomeError(
      'Escolha um cargo para ativar o cargo automático.',
    );
  }

  const hasMessage =
    validated.messageContent.trim().length > 0;

  const hasEmbed =
    validated.embedEnabled &&
    (
      validated.embedTitle.trim().length > 0 ||
      validated.embedDescription.trim().length > 0
    );

  if (
    validated.enabled &&
    !hasMessage &&
    !hasEmbed
  ) {
    throw welcomeError(
      'Escreva uma mensagem ou preencha o título ou a descrição do embed.',
    );
  }

  return validated;
}

export function validateWelcomeModuleSettings(
  module,
  settings,
  guildId,
) {
  const fields = moduleFields(module);

  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    Object.keys(settings).length !== fields.length ||
    fields.some(
      (key) => !Object.hasOwn(settings, key),
    ) ||
    Object.keys(settings).some(
      (key) => !fields.includes(key),
    )
  ) {
    throw welcomeError(
      'Envie somente os campos completos da categoria selecionada.',
    );
  }

  const validated = validateWelcomeSettings(
    {
      ...welcomeDefaults,
      ...settings,
    },
    guildId,
  );

  return Object.fromEntries(
    fields.map((key) => [key, validated[key]]),
  );
}

function emptySettings(guildId) {
  return {
    guildId,
    revision: 0,
    ...welcomeDefaults,
    welcomeCreated: false,
    autoroleCreated: false,
    updatedBy: null,
    updatedAt: null,
  };
}

function publicSettings(row) {
  return {
    guildId: row.guild_id,
    revision: row.revision,

    welcomeCreated: row.welcome_created,
    autoroleCreated: row.autorole_created,

    enabled: row.enabled,
    channelId: row.channel_id,
    messageContent: row.message_content,
    embedEnabled: row.embed_enabled,
    embedColor: row.embed_color,
    embedTitle: row.embed_title,
    embedDescription: row.embed_description,
    embedFooter: row.embed_footer,
    imageUrl: row.image_url,
    thumbnailUrl: row.thumbnail_url,
    showMemberAvatar: row.show_member_avatar,

    autoroleEnabled: row.autorole_enabled,
    autoroleId: row.autorole_id,

    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

export async function getWelcomeSettings(
  db,
  guildId,
) {
  validateDiscordId(guildId, 'servidor');

  const { rows } = await db.query(
    `
      SELECT *
      FROM welcome_settings
      WHERE guild_id = $1
    `,
    [guildId],
  );

  return rows[0]
    ? publicSettings(rows[0])
    : emptySettings(guildId);
}

async function mutateModule(
  db,
  {
    guildId,
    actorId,
    module,
    action,
    settings,
    expectedRevision,
  },
) {
  validateDiscordId(guildId, 'servidor');
  validateDiscordId(actorId, 'usuário');
  validateRevision(expectedRevision);

  const fields = moduleFields(module);

  if (!['create', 'update', 'delete'].includes(action)) {
    throw welcomeError(
      'Ação de configuração inválida.',
    );
  }

  const changes =
    action === 'delete'
      ? Object.fromEntries(
          fields.map((key) => [
            key,
            welcomeDefaults[key],
          ]),
        )
      : validateWelcomeModuleSettings(
          module,
          settings,
          guildId,
        );

  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    await connection.query(
      `
        SELECT pg_advisory_xact_lock(
          hashtextextended($1::text, 0)
        )
      `,
      [`mabel:welcome:${guildId}`],
    );

    const { rows } = await connection.query(
      `
        SELECT *
        FROM welcome_settings
        WHERE guild_id = $1
        FOR UPDATE
      `,
      [guildId],
    );

    const current = rows[0]
      ? publicSettings(rows[0])
      : emptySettings(guildId);

    if (current.revision !== expectedRevision) {
      throw welcomeError(
        'Esta configuração foi alterada em outra sessão. Recarregue a página.',
        409,
      );
    }

    const flag =
      module === 'welcome'
        ? 'welcomeCreated'
        : 'autoroleCreated';

    if (action === 'create' && current[flag]) {
      throw welcomeError(
        'Esta categoria permite somente uma configuração por servidor.',
        409,
      );
    }

    if (action !== 'create' && !current[flag]) {
      throw welcomeError(
        'A configuração não existe mais. Atualize a página.',
        404,
      );
    }

    const data = {
      ...current,
      ...changes,
      [flag]: action !== 'delete',
    };

    // Mantém a linha e avança a revisão mesmo ao excluir.
    // Assim, uma sessão antiga não sobrescreve uma recriação.
    const result = await connection.query(
      `
        INSERT INTO welcome_settings (
          guild_id,
          enabled,
          channel_id,
          message_content,
          embed_enabled,
          embed_color,
          embed_title,
          embed_description,
          embed_footer,
          image_url,
          thumbnail_url,
          show_member_avatar,
          autorole_enabled,
          autorole_id,
          updated_by,
          revision,
          welcome_created,
          autorole_created
        )
        VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, $14, $15, $16, $17, $18
        )
        ON CONFLICT (guild_id)
        DO UPDATE SET
          enabled = EXCLUDED.enabled,
          channel_id = EXCLUDED.channel_id,
          message_content = EXCLUDED.message_content,
          embed_enabled = EXCLUDED.embed_enabled,
          embed_color = EXCLUDED.embed_color,
          embed_title = EXCLUDED.embed_title,
          embed_description = EXCLUDED.embed_description,
          embed_footer = EXCLUDED.embed_footer,
          image_url = EXCLUDED.image_url,
          thumbnail_url = EXCLUDED.thumbnail_url,
          show_member_avatar = EXCLUDED.show_member_avatar,
          autorole_enabled = EXCLUDED.autorole_enabled,
          autorole_id = EXCLUDED.autorole_id,
          updated_by = EXCLUDED.updated_by,
          revision = EXCLUDED.revision,
          welcome_created = EXCLUDED.welcome_created,
          autorole_created = EXCLUDED.autorole_created,
          updated_at = NOW()
        RETURNING *
      `,
      [
        guildId,
        data.enabled,
        data.channelId,
        data.messageContent,
        data.embedEnabled,
        data.embedColor,
        data.embedTitle,
        data.embedDescription,
        data.embedFooter,
        data.imageUrl,
        data.thumbnailUrl,
        data.showMemberAvatar,
        data.autoroleEnabled,
        data.autoroleId,
        actorId,
        current.revision + 1,
        data.welcomeCreated,
        data.autoroleCreated,
      ],
    );

    await connection.query(
      `
        INSERT INTO audit (
          guild_id,
          actor,
          action,
          detail
        )
        VALUES ($1, $2, $3, $4)
      `,
      [
        guildId,
        actorId,
        `${module}.settings.${action}`,
        JSON.stringify({
          module,
          revision: current.revision + 1,
          created: action !== 'delete',
          settings: changes,
        }),
      ],
    );

    await connection.query('COMMIT');

    return publicSettings(result.rows[0]);
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function saveWelcomeSettings(
  db,
  {
    guildId,
    actorId,
    module,
    action,
    settings,
    expectedRevision,
  },
) {
  if (!['create', 'update'].includes(action)) {
    throw welcomeError(
      'Escolha criar ou editar a configuração.',
    );
  }

  return mutateModule(db, {
    guildId,
    actorId,
    module,
    action,
    settings,
    expectedRevision,
  });
}

export async function deleteWelcomeSettings(
  db,
  {
    guildId,
    actorId,
    module,
    expectedRevision,
  },
) {
  return mutateModule(db, {
    guildId,
    actorId,
    module,
    action: 'delete',
    expectedRevision,
  });
}
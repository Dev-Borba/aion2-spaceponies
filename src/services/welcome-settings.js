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

function validateText(value, label, maximum) {
  if (typeof value !== 'string') {
    throw welcomeError(`${label}: informe um texto válido.`);
  }

  const normalized = value.replace(/\r\n?/g, '\n');

  if (normalized.includes('\u0000')) {
    throw welcomeError(`${label}: o texto contém caracteres inválidos.`);
  }

  // O Discord conta os limites de texto em unidades UTF-16.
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
    throw welcomeError(`${label}: informe uma URL válida.`);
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
    throw welcomeError(`${label}: informe uma URL válida.`);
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

export function validateWelcomeSettings(settings, guildId) {
  validateDiscordId(guildId, 'servidor');

  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    Object.keys(settings).length !== SETTING_FIELDS.length ||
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
        'Escolha quais opções de boas-vindas ficarão ativas.',
      );
    }
  }

  if (
    !Number.isInteger(settings.embedColor) ||
    settings.embedColor < 0 ||
    settings.embedColor > 0xffffff
  ) {
    throw welcomeError('Escolha uma cor válida para o embed.');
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

  const hasMessage = validated.messageContent.trim().length > 0;

  const hasEmbed =
    validated.embedEnabled &&
    (
      validated.embedTitle.trim().length > 0 ||
      validated.embedDescription.trim().length > 0
    );

  if (validated.enabled && !hasMessage && !hasEmbed) {
    throw welcomeError(
      'Escreva uma mensagem ou preencha o título ou a descrição do embed.',
    );
  }

  return validated;
}

function publicSettings(row) {
  return {
    guildId: row.guild_id,
    revision: row.revision,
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

export async function getWelcomeSettings(db, guildId) {
  validateDiscordId(guildId, 'servidor');

  const { rows } = await db.query(
    `
      SELECT *
      FROM welcome_settings
      WHERE guild_id = $1
    `,
    [guildId],
  );

  if (rows.length === 0) {
    return {
      guildId,
      revision: 0,
      ...welcomeDefaults,
      updatedBy: null,
      updatedAt: null,
    };
  }

  return publicSettings(rows[0]);
}

export async function saveWelcomeSettings(
  db,
  {
    guildId,
    actorId,
    settings,
    expectedRevision,
  },
) {
  validateDiscordId(guildId, 'servidor');
  validateDiscordId(actorId, 'usuário');

  if (
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 0 ||
    expectedRevision >= 2147483647
  ) {
    throw welcomeError(
      'Versão da configuração inválida. Recarregue a página.',
    );
  }

  const validated = validateWelcomeSettings(
    settings,
    guildId,
  );

  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    // Serializa a primeira criação e as atualizações
    // da configuração deste servidor.
    await connection.query(
      `
        SELECT pg_advisory_xact_lock(
          hashtextextended($1::text, 0)
        )
      `,
      [`mabel:welcome:${guildId}`],
    );

    const current = await connection.query(
      `
        SELECT revision
        FROM welcome_settings
        WHERE guild_id = $1
        FOR UPDATE
      `,
      [guildId],
    );

    const currentRevision = current.rows[0]?.revision ?? 0;

    if (currentRevision !== expectedRevision) {
      throw welcomeError(
        'Esta configuração foi alterada em outra sessão. ' +
        'Recarregue a página antes de salvar novamente.',
        409,
      );
    }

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
          revision
        )
        VALUES (
          $1, $2, $3, $4,
          $5, $6, $7, $8,
          $9, $10, $11, $12,
          $13, $14, $15, $16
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
          updated_at = NOW()

        RETURNING *
      `,
      [
        guildId,
        validated.enabled,
        validated.channelId,
        validated.messageContent,
        validated.embedEnabled,
        validated.embedColor,
        validated.embedTitle,
        validated.embedDescription,
        validated.embedFooter,
        validated.imageUrl,
        validated.thumbnailUrl,
        validated.showMemberAvatar,
        validated.autoroleEnabled,
        validated.autoroleId,
        actorId,
        currentRevision + 1,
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
        'welcome.settings.configure',
        JSON.stringify({
          revision: currentRevision + 1,
          settings: validated,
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
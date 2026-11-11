export const leaveDefaults = Object.freeze({
  enabled: false,
  channelId: null,
  messageContent: '',
  embedEnabled: true,
  embedColor: 25600,
  embedTitle: 'Até a próxima, {nome}!',
  embedDescription:
    '{nome} saiu do servidor. Agora somos {total_membros} membros.',
  embedFooter: '',
  imageUrl: null,
  thumbnailUrl: null,
  showMemberAvatar: true,
});

const COLUMNS = Object.freeze({
  enabled: 'enabled',
  channelId: 'channel_id',
  messageContent: 'message_content',
  embedEnabled: 'embed_enabled',
  embedColor: 'embed_color',
  embedTitle: 'embed_title',
  embedDescription: 'embed_description',
  embedFooter: 'embed_footer',
  imageUrl: 'image_url',
  thumbnailUrl: 'thumbnail_url',
  showMemberAvatar: 'show_member_avatar',
});

const FIELDS = Object.keys(COLUMNS);

function fail(message, statusCode = 400) {
  const error = new Error(message);

  error.name = 'LeaveSettingsError';
  error.statusCode = statusCode;

  throw error;
}

function validateId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    fail(`${label} inválido.`);
  }
}

function validateRevision(value) {
  if (
    !Number.isInteger(value) ||
    value < 0 ||
    value >= 2147483647
  ) {
    fail(
      'Revisão inválida. Atualize a configuração.',
    );
  }
}

function text(value, max, label) {
  if (typeof value !== 'string') {
    fail(`${label} inválido.`);
  }

  const result = value
    .replace(/\r\n?/g, '\n')
    .trim();

  if (
    result.length > max ||
    result.includes('\0')
  ) {
    fail(
      `${label} deve ter até ${max} caracteres válidos.`,
    );
  }

  return result;
}

function imageUrl(value, label) {
  if (value === null) return null;

  const normalized = text(value, 2048, label);

  if (!normalized) return null;

  let url;

  try {
    url = new URL(normalized);
  } catch {
    fail(
      `${label} deve ser uma URL HTTPS válida.`,
    );
  }

  if (
    !normalized.startsWith('https://') ||
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password
  ) {
    fail(
      `${label} deve ser uma URL HTTPS sem usuário ou senha.`,
    );
  }

  return normalized;
}

export function validateLeaveSettings(settings) {
  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    Object.keys(settings).length !== FIELDS.length ||
    !FIELDS.every(
      (key) => Object.hasOwn(settings, key),
    )
  ) {
    fail(
      'Envie todos os campos da configuração de saída, sem campos extras.',
    );
  }

  for (
    const key of [
      'enabled',
      'embedEnabled',
      'showMemberAvatar',
    ]
  ) {
    if (typeof settings[key] !== 'boolean') {
      fail(
        'As opções de ativação devem ser verdadeiras ou falsas.',
      );
    }
  }

  if (settings.channelId !== null) {
    validateId(settings.channelId, 'Canal');
  }

  if (
    !Number.isInteger(settings.embedColor) ||
    settings.embedColor < 0 ||
    settings.embedColor > 16777215
  ) {
    fail('Escolha uma cor de embed válida.');
  }

  const result = {
    enabled: settings.enabled,
    channelId: settings.channelId,

    messageContent: text(
      settings.messageContent,
      2000,
      'Mensagem',
    ),

    embedEnabled: settings.embedEnabled,
    embedColor: settings.embedColor,

    embedTitle: text(
      settings.embedTitle,
      256,
      'Título',
    ),

    embedDescription: text(
      settings.embedDescription,
      4096,
      'Descrição',
    ),

    embedFooter: text(
      settings.embedFooter,
      2048,
      'Rodapé',
    ),

    imageUrl: imageUrl(
      settings.imageUrl,
      'Imagem principal',
    ),

    thumbnailUrl: imageUrl(
      settings.thumbnailUrl,
      'Miniatura',
    ),

    showMemberAvatar: settings.showMemberAvatar,
  };

  if (
    result.embedTitle.length +
    result.embedDescription.length +
    result.embedFooter.length > 6000
  ) {
    fail(
      'Os textos da embed devem somar até 6000 caracteres.',
    );
  }

  if (
    result.enabled &&
    !result.channelId
  ) {
    fail(
      'Escolha um canal para ativar a mensagem de saída.',
    );
  }

  if (
    result.enabled &&
    !result.messageContent &&
    !(
      result.embedEnabled &&
      (
        result.embedTitle ||
        result.embedDescription
      )
    )
  ) {
    fail(
      'Preencha a mensagem ou o título ou a descrição da embed.',
    );
  }

  return result;
}

function isoDate(value) {
  return value instanceof Date
    ? value.toISOString()
    : value ?? null;
}

function publicSettings(guildId, row = null) {
  const settings = {
    ...leaveDefaults,
  };

  if (row?.configured) {
    for (const key of FIELDS) {
      settings[key] = row[COLUMNS[key]];
    }
  }

  return {
    guildId,
    configured: row?.configured ?? false,

    ...settings,

    revision: row?.revision ?? 0,
    createdBy: row?.created_by ?? null,
    updatedBy: row?.updated_by ?? null,

    createdAt: isoDate(row?.created_at),
    updatedAt: isoDate(row?.updated_at),
  };
}

async function transaction(db, operation) {
  const connection = await db.connect();

  let discard = false;

  try {
    await connection.query('BEGIN');

    const result = await operation(connection);

    await connection.query('COMMIT');

    return result;
  } catch (error) {
    try {
      await connection.query('ROLLBACK');
    } catch {
      discard = true;
    }

    throw error;
  } finally {
    connection.release(discard);
  }
}

async function audit(
  connection,
  actorId,
  action,
  record,
) {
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
      record.guildId,
      actorId,
      action,
      JSON.stringify(record),
    ],
  );
}

export async function getLeaveSettings(
  db,
  { guildId },
) {
  validateId(guildId, 'Servidor');

  const { rows } = await db.query(
    `
      SELECT *
      FROM leave_settings
      WHERE guild_id = $1
    `,
    [guildId],
  );

  return publicSettings(
    guildId,
    rows[0],
  );
}

// Os nomes das colunas vêm de constantes internas.
// Os valores enviados pelo usuário usam parâmetros SQL.
export async function saveLeaveSettings(
  db,
  {
    guildId,
    actorId,
    settings,
    expectedRevision,
  },
) {
  validateId(guildId, 'Servidor');
  validateId(actorId, 'Responsável');
  validateRevision(expectedRevision);

  const validated = validateLeaveSettings(settings);

  return transaction(db, async (connection) => {
    let row;
    let action;

    if (expectedRevision === 0) {
      const values = [
        guildId,
        actorId,

        ...FIELDS.map(
          (key) => validated[key],
        ),
      ];

      const { rows } = await connection.query(
        `
          INSERT INTO leave_settings (
            guild_id,
            created_by,
            updated_by,
            configured,
            ${
              FIELDS.map(
                (key) => COLUMNS[key],
              ).join(', ')
            }
          )
          VALUES (
            $1,
            $2,
            $2,
            TRUE,
            ${
              FIELDS.map(
                (_, index) => `$${index + 3}`,
              ).join(', ')
            }
          )
          ON CONFLICT (guild_id) DO NOTHING
          RETURNING *
        `,
        values,
      );

      row = rows[0];

      if (!row) {
        fail(
          'A configuração mudou. Atualize a página antes de salvar.',
          409,
        );
      }

      action = 'leave.settings.create';
    } else {
      const { rows } = await connection.query(
        `
          SELECT *
          FROM leave_settings
          WHERE guild_id = $1
          FOR UPDATE
        `,
        [guildId],
      );

      const current = rows[0];

      if (
        !current ||
        current.revision !== expectedRevision
      ) {
        fail(
          'A configuração mudou. Atualize a página antes de salvar.',
          409,
        );
      }

      const result = await connection.query(
        `
          UPDATE leave_settings
          SET
            ${
              FIELDS.map(
                (key, index) =>
                  `${COLUMNS[key]} = $${index + 3}`,
              ).join(', ')
            },

            created_by = CASE
              WHEN configured THEN created_by
              ELSE $2
            END,

            created_at = CASE
              WHEN configured THEN created_at
              ELSE NOW()
            END,

            configured = TRUE,
            updated_by = $2,
            updated_at = NOW(),
            revision = revision + 1

          WHERE guild_id = $1
          RETURNING *
        `,
        [
          guildId,
          actorId,

          ...FIELDS.map(
            (key) => validated[key],
          ),
        ],
      );

      row = result.rows[0];

      action = current.configured
        ? 'leave.settings.update'
        : 'leave.settings.create';
    }

    if (!row) {
      throw new Error(
        'O banco não confirmou o salvamento.',
      );
    }

    const record = publicSettings(
      guildId,
      row,
    );

    await audit(
      connection,
      actorId,
      action,
      record,
    );

    return record;
  });
}

export async function deleteLeaveSettings(
  db,
  {
    guildId,
    actorId,
    expectedRevision,
  },
) {
  validateId(guildId, 'Servidor');
  validateId(actorId, 'Responsável');
  validateRevision(expectedRevision);

  return transaction(db, async (connection) => {
    const { rows } = await connection.query(
      `
        SELECT *
        FROM leave_settings
        WHERE guild_id = $1
        FOR UPDATE
      `,
      [guildId],
    );

    const current = rows[0];

    if (
      !current ||
      current.revision !== expectedRevision
    ) {
      fail(
        'A configuração mudou. Atualize a lista antes de excluir.',
        409,
      );
    }

    if (!current.configured) {
      fail(
        'Não existe configuração de saída salva.',
        404,
      );
    }

    const result = await connection.query(
      `
        UPDATE leave_settings
        SET
          ${
            FIELDS.map(
              (key, index) =>
                `${COLUMNS[key]} = $${index + 3}`,
            ).join(', ')
          },

          configured = FALSE,
          updated_by = $2,
          updated_at = NOW(),
          revision = revision + 1

        WHERE guild_id = $1
        RETURNING *
      `,
      [
        guildId,
        actorId,

        ...FIELDS.map(
          (key) => leaveDefaults[key],
        ),
      ],
    );

    if (!result.rows[0]) {
      throw new Error(
        'O banco não confirmou a exclusão.',
      );
    }

    const record = publicSettings(
      guildId,
      result.rows[0],
    );

    await audit(
      connection,
      actorId,
      'leave.settings.delete',
      {
        ...publicSettings(guildId, current),
        deleted: true,
        revision: record.revision,
      },
    );

    return record;
  });
}
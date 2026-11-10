const PAGE_SIZE = 25;
const MAX_DATABASE_ID = 9223372036854775807n;

export const announcementDefaults = Object.freeze({
  name: '',
  publishChannelId: null,
  messageContent: '',
  embedEnabled: true,
  embedTitle: 'Novo anúncio',
  embedDescription: '',
  embedColor: 0x006400,
  embedImageUrl: null,
  embedThumbnailUrl: null,
  embedFooterText: null,
  embedFooterIconUrl: null,
});

const COLUMNS = Object.freeze({
  name: 'name',
  publishChannelId: 'publish_channel_id',
  messageContent: 'message_content',
  embedEnabled: 'embed_enabled',
  embedTitle: 'embed_title',
  embedDescription: 'embed_description',
  embedColor: 'embed_color',
  embedImageUrl: 'embed_image_url',
  embedThumbnailUrl: 'embed_thumbnail_url',
  embedFooterText: 'embed_footer_text',
  embedFooterIconUrl: 'embed_footer_icon_url',
});

const FIELDS = Object.keys(COLUMNS);

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.name = 'AnnouncementError';
  error.statusCode = statusCode;
  throw error;
}

function discordId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    fail(`ID de ${label} inválido.`);
  }
}

function databaseId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_DATABASE_ID
  ) {
    fail('Identificador de anúncio inválido.');
  }
}

function revision(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value >= 2147483647
  ) {
    fail('Versão inválida. Recarregue o anúncio.');
  }
}

function text(
  value,
  label,
  maximum,
  trim = false,
) {
  if (
    typeof value !== 'string' ||
    value.includes('\u0000')
  ) {
    fail(`${label}: informe um texto válido.`);
  }

  const normalized = value.replace(/\r\n?/g, '\n');

  const result = trim
    ? normalized.trim()
    : normalized;

  if (result.length > maximum) {
    fail(
      `${label}: use no máximo ${maximum} caracteres.`,
    );
  }

  return result;
}

function imageUrl(value, label) {
  if (value === null) return null;

  const trimmed = text(
    value,
    label,
    2048,
    true,
  );

  if (!trimmed) return null;

  let url;

  try {
    url = new URL(trimmed);
  } catch {
    fail(`${label}: informe uma URL válida.`);
  }

  if (
    url.protocol !== 'https:' ||
    !url.hostname ||
    url.username ||
    url.password ||
    /[\s\p{Cc}]/u.test(trimmed)
  ) {
    fail(
      `${label}: use uma URL HTTPS sem espaços, usuário ou senha.`,
    );
  }

  return trimmed;
}

export function validateAnnouncementSettings(
  settings,
) {
  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    Object.keys(settings).length !== FIELDS.length ||
    FIELDS.some(
      (key) => !Object.hasOwn(settings, key),
    ) ||
    Object.keys(settings).some(
      (key) => !FIELDS.includes(key),
    )
  ) {
    fail(
      'Envie todos os campos do anúncio e somente os campos permitidos.',
    );
  }

  const name = text(
    settings.name,
    'Nome do anúncio',
    100,
    true,
  );

  if (!name) {
    fail(
      'Informe um nome para identificar o anúncio no dashboard.',
    );
  }

  if (settings.publishChannelId !== null) {
    discordId(
      settings.publishChannelId,
      'canal',
    );
  }

  if (typeof settings.embedEnabled !== 'boolean') {
    fail('Escolha se o anúncio terá uma embed.');
  }

  if (
    !Number.isInteger(settings.embedColor) ||
    settings.embedColor < 0 ||
    settings.embedColor > 0xffffff
  ) {
    fail('Escolha uma cor válida para a embed.');
  }

  const footer =
    settings.embedFooterText === null
      ? null
      : text(
          settings.embedFooterText,
          'Rodapé',
          2048,
          true,
        ) || null;

  const value = {
    name,
    publishChannelId: settings.publishChannelId,

    messageContent: text(
      settings.messageContent,
      'Mensagem',
      2000,
    ),

    embedEnabled: settings.embedEnabled,

    embedTitle: text(
      settings.embedTitle,
      'Título',
      256,
    ),

    embedDescription: text(
      settings.embedDescription,
      'Descrição',
      4096,
    ),

    embedColor: settings.embedColor,

    embedImageUrl: imageUrl(
      settings.embedImageUrl,
      'Imagem principal',
    ),

    embedThumbnailUrl: imageUrl(
      settings.embedThumbnailUrl,
      'Miniatura',
    ),

    embedFooterText: footer,

    embedFooterIconUrl: imageUrl(
      settings.embedFooterIconUrl,
      'Ícone do rodapé',
    ),
  };

  const totalText =
    value.embedTitle.length +
    value.embedDescription.length +
    (value.embedFooterText?.length ?? 0);

  if (totalText > 6000) {
    fail(
      'Os textos da embed devem somar no máximo 6000 caracteres.',
    );
  }

  if (
    value.embedFooterIconUrl &&
    !value.embedFooterText
  ) {
    fail(
      'Escreva o rodapé para usar um ícone nele.',
    );
  }

  return value;
}

function publicAnnouncement(row) {
  return {
    id: String(row.id),
    guildId: row.guild_id,

    ...Object.fromEntries(
      FIELDS.map(
        (key) => [key, row[COLUMNS[key]]],
      ),
    ),

    state: row.state,
    revision: row.revision,
    publishedChannelId: row.published_channel_id,
    publishedMessageId: row.published_message_id,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function transaction(db, operation) {
  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    const result = await operation(connection);

    await connection.query('COMMIT');

    return result;
  } catch (error) {
    await connection
      .query('ROLLBACK')
      .catch(() => {});

    throw error;
  } finally {
    connection.release();
  }
}

async function audit(
  connection,
  guildId,
  actorId,
  action,
  detail,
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
      guildId,
      actorId,
      action,
      JSON.stringify(detail),
    ],
  );
}

async function insertDraft(
  connection,
  guildId,
  actorId,
  settings,
) {
  // Os nomes das colunas vêm exclusivamente
  // do mapeamento fixo COLUMNS.
  const columns = FIELDS.map(
    (key) => COLUMNS[key],
  );

  const values = FIELDS.map(
    (key) => settings[key],
  );

  const placeholders = values.map(
    (_, index) => `$${index + 3}`,
  );

  const { rows } = await connection.query(
    `
      INSERT INTO announcements (
        guild_id,
        created_by,
        updated_by,
        ${columns.join(', ')}
      )
      VALUES (
        $1,
        $2,
        $2,
        ${placeholders.join(', ')}
      )
      RETURNING *
    `,
    [
      guildId,
      actorId,
      ...values,
    ],
  );

  return publicAnnouncement(rows[0]);
}

async function lockedDraft(
  connection,
  guildId,
  id,
  expectedRevision,
) {
  const { rows } = await connection.query(
    `
      SELECT *
      FROM announcements
      WHERE guild_id = $1
        AND id = $2
      FOR UPDATE
    `,
    [guildId, id],
  );

  const row = rows[0];

  if (!row) {
    fail(
      'Anúncio não encontrado neste servidor.',
      404,
    );
  }

  if (
    row.state !== 'draft' ||
    row.published_channel_id !== null ||
    row.published_message_id !== null
  ) {
    fail(
      'Esta operação está disponível somente para rascunhos não publicados.',
      409,
    );
  }

  if (row.revision !== expectedRevision) {
    fail(
      'Este anúncio foi alterado em outra sessão. Recarregue antes de continuar.',
      409,
    );
  }

  return row;
}

function mutationIds(
  guildId,
  actorId,
  id,
  expectedRevision,
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');
  databaseId(id);
  revision(expectedRevision);
}

export async function listAnnouncements(
  db,
  {
    guildId,
    before = null,
  },
) {
  discordId(guildId, 'servidor');

  if (before !== null) {
    databaseId(before);
  }

  const values = before === null
    ? [guildId]
    : [guildId, before];

  const { rows } = await db.query(
    `
      SELECT *
      FROM announcements
      WHERE guild_id = $1
        ${before === null ? '' : 'AND id < $2'}
      ORDER BY id DESC
      LIMIT ${PAGE_SIZE + 1}
    `,
    values,
  );

  const page = rows.slice(0, PAGE_SIZE);

  return {
    announcements: page.map(publicAnnouncement),

    nextBefore:
      rows.length > PAGE_SIZE
        ? String(page[page.length - 1].id)
        : null,
  };
}

export async function getAnnouncement(
  db,
  {
    guildId,
    id,
  },
) {
  discordId(guildId, 'servidor');
  databaseId(id);

  const { rows } = await db.query(
    `
      SELECT *
      FROM announcements
      WHERE guild_id = $1
        AND id = $2
    `,
    [guildId, id],
  );

  if (!rows[0]) {
    fail(
      'Anúncio não encontrado neste servidor.',
      404,
    );
  }

  return publicAnnouncement(rows[0]);
}

export async function createAnnouncement(
  db,
  {
    guildId,
    actorId,
    settings,
  },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');

  const value =
    validateAnnouncementSettings(settings);

  return transaction(
    db,
    async (connection) => {
      const created = await insertDraft(
        connection,
        guildId,
        actorId,
        value,
      );

      await audit(
        connection,
        guildId,
        actorId,
        'announcement.create',
        {
          id: created.id,
          revision: created.revision,
        },
      );

      return created;
    },
  );
}

export async function updateAnnouncement(
  db,
  {
    guildId,
    actorId,
    id,
    expectedRevision,
    settings,
  },
) {
  mutationIds(
    guildId,
    actorId,
    id,
    expectedRevision,
  );

  const value =
    validateAnnouncementSettings(settings);

  return transaction(
    db,
    async (connection) => {
      await lockedDraft(
        connection,
        guildId,
        id,
        expectedRevision,
      );

      const assignments = FIELDS.map(
        (key, index) =>
          `${COLUMNS[key]} = $${index + 4}`,
      );

      const { rows } = await connection.query(
        `
          UPDATE announcements
          SET
            ${assignments.join(', ')},
            updated_by = $3,
            updated_at = NOW(),
            revision = revision + 1
          WHERE guild_id = $1
            AND id = $2
          RETURNING *
        `,
        [
          guildId,
          id,
          actorId,

          ...FIELDS.map(
            (key) => value[key],
          ),
        ],
      );

      const updated =
        publicAnnouncement(rows[0]);

      await audit(
        connection,
        guildId,
        actorId,
        'announcement.update',
        {
          id: updated.id,
          revision: updated.revision,
        },
      );

      return updated;
    },
  );
}

export async function duplicateAnnouncement(
  db,
  {
    guildId,
    actorId,
    id,
    expectedRevision,
  },
) {
  mutationIds(
    guildId,
    actorId,
    id,
    expectedRevision,
  );

  return transaction(
    db,
    async (connection) => {
      const row = await lockedDraft(
        connection,
        guildId,
        id,
        expectedRevision,
      );

      const source =
        publicAnnouncement(row);

      const suffix = ' (cópia)';

      const name =
        source.name
          .slice(0, 100 - suffix.length)
          .replace(/[\uD800-\uDBFF]$/, '')
          .trimEnd() +
        suffix;

      const value =
        validateAnnouncementSettings({
          ...Object.fromEntries(
            FIELDS.map(
              (key) => [key, source[key]],
            ),
          ),

          name,
        });

      const created = await insertDraft(
        connection,
        guildId,
        actorId,
        value,
      );

      await audit(
        connection,
        guildId,
        actorId,
        'announcement.duplicate',
        {
          sourceId: id,
          id: created.id,
          revision: created.revision,
        },
      );

      return created;
    },
  );
}

export async function deleteAnnouncement(
  db,
  {
    guildId,
    actorId,
    id,
    expectedRevision,
  },
) {
  mutationIds(
    guildId,
    actorId,
    id,
    expectedRevision,
  );

  return transaction(
    db,
    async (connection) => {
      await lockedDraft(
        connection,
        guildId,
        id,
        expectedRevision,
      );

      await connection.query(
        `
          DELETE FROM announcements
          WHERE guild_id = $1
            AND id = $2
        `,
        [guildId, id],
      );

      await audit(
        connection,
        guildId,
        actorId,
        'announcement.delete',
        {
          id,
          revision: expectedRevision,
        },
      );

      return {
        id,
        deleted: true,
      };
    },
  );
}
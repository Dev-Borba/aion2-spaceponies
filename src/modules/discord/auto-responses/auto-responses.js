const PAGE_SIZE = 25;
const MAX_DATABASE_ID = 9223372036854775807n;

export const autoResponseDefaults = Object.freeze({
  name: '',
  enabled: false,
  triggerText: '',
  matchType: 'exact',
  caseSensitive: false,
  channelId: null,
  responseContent: '',
  replyToMessage: false,
  cooldownSeconds: 30,
});

export const autoResponseMatchTypes = Object.freeze([
  Object.freeze({
    id: 'exact',
    name: 'Mensagem igual ao gatilho',
  }),
  Object.freeze({
    id: 'contains',
    name: 'Mensagem contém o gatilho',
  }),
]);

const COLUMNS = Object.freeze({
  name: 'name',
  enabled: 'enabled',
  triggerText: 'trigger_text',
  matchType: 'match_type',
  caseSensitive: 'case_sensitive',
  channelId: 'channel_id',
  responseContent: 'response_content',
  replyToMessage: 'reply_to_message',
  cooldownSeconds: 'cooldown_seconds',
});

const FIELDS = Object.freeze(
  Object.keys(COLUMNS),
);

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.name = 'AutoResponseError';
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
    fail(
      'Identificador de resposta automática inválido.',
    );
  }
}

function revision(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value >= 2147483647
  ) {
    fail(
      'Versão inválida. Recarregue a configuração.',
    );
  }
}

function requiredText(value, label, maximum) {
  if (
    typeof value !== 'string' ||
    value.includes('\u0000')
  ) {
    fail(`${label}: informe um texto válido.`);
  }

  const normalized = value
    .replace(/\r\n?/g, '\n')
    .trim();

  if (!normalized) {
    fail(`${label}: preencha este campo.`);
  }

  if (normalized.length > maximum) {
    fail(
      `${label}: use no máximo ${maximum} caracteres.`,
    );
  }

  return normalized;
}

export function validateAutoResponseSettings(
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
      'Envie todos os campos da resposta automática e somente os campos permitidos.',
    );
  }

  for (const key of [
    'enabled',
    'caseSensitive',
    'replyToMessage',
  ]) {
    if (typeof settings[key] !== 'boolean') {
      fail(
        'As opções de ativação devem ser verdadeiras ou falsas.',
      );
    }
  }

  if (
    !['exact', 'contains'].includes(
      settings.matchType,
    )
  ) {
    fail(
      'Escolha como a mensagem será comparada ao gatilho.',
    );
  }

  const channelId = settings.channelId === ''
    ? null
    : settings.channelId;

  if (channelId !== null) {
    discordId(channelId, 'canal');
  }

  if (
    !Number.isInteger(settings.cooldownSeconds) ||
    settings.cooldownSeconds < 5 ||
    settings.cooldownSeconds > 86400
  ) {
    fail(
      'Escolha um intervalo entre 5 e 86400 segundos.',
    );
  }

  return {
    name: requiredText(
      settings.name,
      'Nome da configuração',
      100,
    ),

    enabled: settings.enabled,

    triggerText: requiredText(
      settings.triggerText,
      'Gatilho',
      200,
    ),

    matchType: settings.matchType,
    caseSensitive: settings.caseSensitive,
    channelId,

    responseContent: requiredText(
      settings.responseContent,
      'Texto da resposta',
      2000,
    ),

    replyToMessage: settings.replyToMessage,
    cooldownSeconds: settings.cooldownSeconds,
  };
}

function publicResponse(row) {
  return {
    id: String(row.id),
    guildId: row.guild_id,

    ...Object.fromEntries(
      FIELDS.map(
        (key) => [key, row[COLUMNS[key]]],
      ),
    ),

    revision: row.revision,
    createdBy: row.created_by,
    updatedBy: row.updated_by,

    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : row.created_at,

    updatedAt:
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : row.updated_at,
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

async function lockedResponse(
  connection,
  guildId,
  id,
  expectedRevision,
) {
  const { rows } = await connection.query(
    `
      SELECT *
      FROM auto_responses
      WHERE guild_id = $1
        AND id = $2
      FOR UPDATE
    `,
    [guildId, id],
  );

  if (!rows[0]) {
    fail(
      'Resposta automática não encontrada neste servidor.',
      404,
    );
  }

  if (rows[0].revision !== expectedRevision) {
    fail(
      'Esta configuração foi alterada em outra sessão. Recarregue antes de continuar.',
      409,
    );
  }

  return rows[0];
}

export async function listAutoResponses(
  db,
  {
    guildId,
    before = null,
    status = 'all',
  },
) {
  discordId(guildId, 'servidor');

  if (before !== null) {
    databaseId(before);
  }

  if (
    !['all', 'enabled', 'disabled'].includes(status)
  ) {
    fail(
      'Escolha um filtro válido para as respostas automáticas.',
    );
  }

  const values = [guildId];
  const conditions = ['guild_id = $1'];

  if (before !== null) {
    values.push(before);

    conditions.push(
      `id < $${values.length}`,
    );
  }

  if (status !== 'all') {
    values.push(status === 'enabled');

    conditions.push(
      `enabled = $${values.length}`,
    );
  }

  const { rows } = await db.query(
    `
      SELECT *
      FROM auto_responses
      WHERE ${conditions.join(' AND ')}
      ORDER BY id DESC
      LIMIT ${PAGE_SIZE + 1}
    `,
    values,
  );

  const page = rows.slice(0, PAGE_SIZE);

  return {
    responses: page.map(publicResponse),

    nextBefore:
      rows.length > PAGE_SIZE
        ? String(page[page.length - 1].id)
        : null,
  };
}

export async function getAutoResponse(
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
      FROM auto_responses
      WHERE guild_id = $1
        AND id = $2
    `,
    [guildId, id],
  );

  if (!rows[0]) {
    fail(
      'Resposta automática não encontrada neste servidor.',
      404,
    );
  }

  return publicResponse(rows[0]);
}

export async function createAutoResponse(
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
    validateAutoResponseSettings(settings);

  return transaction(
    db,
    async (connection) => {
      // Os nomes das colunas vêm exclusivamente
      // do mapeamento fixo COLUMNS.
      const columns = FIELDS.map(
        (key) => COLUMNS[key],
      );

      const placeholders = FIELDS.map(
        (_, index) => `$${index + 3}`,
      );

      const { rows } = await connection.query(
        `
          INSERT INTO auto_responses (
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
          ...FIELDS.map(
            (key) => value[key],
          ),
        ],
      );

      const created = publicResponse(rows[0]);

      await audit(
        connection,
        guildId,
        actorId,
        'autoresponse.create',
        {
          response: created,
        },
      );

      return created;
    },
  );
}

export async function updateAutoResponse(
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
    validateAutoResponseSettings(settings);

  return transaction(
    db,
    async (connection) => {
      const previous = await lockedResponse(
        connection,
        guildId,
        id,
        expectedRevision,
      );

      const assignments = FIELDS.map(
        (key, index) =>
          `${COLUMNS[key]} = $${index + 5}`,
      );

      const { rows } = await connection.query(
        `
          UPDATE auto_responses
          SET
            ${assignments.join(', ')},
            revision = revision + 1,
            updated_by = $3,
            updated_at = NOW()
          WHERE guild_id = $1
            AND id = $2
            AND revision = $4
          RETURNING *
        `,
        [
          guildId,
          id,
          actorId,
          expectedRevision,
          ...FIELDS.map(
            (key) => value[key],
          ),
        ],
      );

      if (!rows[0]) {
        fail(
          'A configuração mudou. Recarregue antes de salvar.',
          409,
        );
      }

      const updated = publicResponse(rows[0]);

      await audit(
        connection,
        guildId,
        actorId,
        'autoresponse.update',
        {
          before: publicResponse(previous),
          after: updated,
        },
      );

      return updated;
    },
  );
}

export async function deleteAutoResponse(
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
      const previous = await lockedResponse(
        connection,
        guildId,
        id,
        expectedRevision,
      );

      const { rows } = await connection.query(
        `
          DELETE FROM auto_responses
          WHERE guild_id = $1
            AND id = $2
            AND revision = $3
          RETURNING id
        `,
        [
          guildId,
          id,
          expectedRevision,
        ],
      );

      if (!rows[0]) {
        fail(
          'A configuração mudou. Recarregue antes de excluir.',
          409,
        );
      }

      await audit(
        connection,
        guildId,
        actorId,
        'autoresponse.delete',
        {
          response: publicResponse(previous),
        },
      );

      return {
        id: String(rows[0].id),
        deleted: true,
      };
    },
  );
}
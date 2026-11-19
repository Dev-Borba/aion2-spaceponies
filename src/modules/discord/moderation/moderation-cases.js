const PAGE_SIZE = 25;
const MAX_ID = 9223372036854775807n;

export const moderationCaseActions = Object.freeze([
  {
    action: 'warn',
    label: 'Advertência',
  },
  {
    action: 'timeout',
    label: 'Castigo temporário',
  },
  {
    action: 'kick',
    label: 'Expulsão',
  },
  {
    action: 'ban',
    label: 'Banimento',
  },
  {
    action: 'unban',
    label: 'Remoção de banimento',
  },
].map((item) => Object.freeze(item)));

export const moderationCaseStates = Object.freeze([
  {
    state: 'draft',
    label: 'Rascunho',
  },
  {
    state: 'applied',
    label: 'Aplicado',
  },
  {
    state: 'revoked',
    label: 'Revogado',
  },
].map((item) => Object.freeze(item)));

export const moderationCaseDefaults = Object.freeze({
  targetUserId: '',
  action: 'warn',
  reason: '',
  timeoutSeconds: null,
});

function fail(message, statusCode = 400) {
  const error = new Error(message);

  error.name = 'ModerationCaseError';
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

function caseId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_ID
  ) {
    fail('Identificador de caso inválido.');
  }
}

function validateRevision(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value >= 2147483647
  ) {
    fail('Versão inválida. Atualize a lista de casos.');
  }
}

export function validateModerationCaseSettings(settings) {
  const fields = [
    'targetUserId',
    'action',
    'reason',
    'timeoutSeconds',
  ];

  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    Object.keys(settings).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(settings, key))
  ) {
    fail(
      'Envie somente o membro, a ação, o motivo e a duração do castigo.',
    );
  }

  discordId(settings.targetUserId, 'membro');

  if (
    !moderationCaseActions.some(
      (item) => item.action === settings.action,
    )
  ) {
    fail('Escolha uma ação de moderação válida.');
  }

  if (
    typeof settings.reason !== 'string' ||
    settings.reason.includes('\u0000')
  ) {
    fail('Informe um motivo válido para o caso.');
  }

  const reason = settings.reason
    .replace(/\r\n?/g, '\n')
    .trim();

  if (!reason || reason.length > 2000) {
    fail('O motivo deve ter entre 1 e 2000 caracteres.');
  }

  if (settings.action === 'timeout') {
    if (
      !Number.isInteger(settings.timeoutSeconds) ||
      settings.timeoutSeconds < 60 ||
      settings.timeoutSeconds > 2419200
    ) {
      fail(
        'O castigo deve durar entre 60 e 2419200 segundos (28 dias).',
      );
    }
  } else if (settings.timeoutSeconds !== null) {
    fail(
      'Informe duração somente para o castigo temporário.',
    );
  }

  return {
    targetUserId: settings.targetUserId,
    action: settings.action,
    reason,
    timeoutSeconds: settings.timeoutSeconds,
  };
}

function publicCase(row) {
  return {
    id: String(row.id),
    guildId: row.guild_id,
    targetUserId: row.target_user_id,
    action: row.action,
    reason: row.reason,
    timeoutSeconds: row.timeout_seconds,
    state: row.state,
    revision: row.revision,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    appliedBy: row.applied_by,
    appliedAt: row.applied_at,
    revokedBy: row.revoked_by,
    revokedAt: row.revoked_at,
    revocationReason: row.revocation_reason,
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
    await connection.query('ROLLBACK').catch(() => {});

    throw error;
  } finally {
    connection.release();
  }
}

async function recordAudit(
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
      `moderation.case.${action}`,
      JSON.stringify(detail),
    ],
  );
}

function validateMutation(
  guildId,
  actorId,
  id,
  expectedRevision,
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');
  caseId(id);
  validateRevision(expectedRevision);
}

async function lockDraft(
  connection,
  guildId,
  id,
  expectedRevision,
) {
  const { rows } = await connection.query(
    `
      SELECT *
      FROM moderation_cases
      WHERE guild_id = $1
        AND id = $2
      FOR UPDATE
    `,
    [guildId, id],
  );

  const row = rows[0];

  if (!row) {
    fail(
      'Caso de moderação não encontrado neste servidor.',
      404,
    );
  }

  if (row.state !== 'draft') {
    fail(
      'Somente rascunhos podem ser editados ou excluídos nesta etapa.',
      409,
    );
  }

  if (row.revision !== expectedRevision) {
    fail(
      'Este caso foi alterado em outra sessão. Atualize a lista antes de continuar.',
      409,
    );
  }

  return row;
}

export async function listModerationCases(
  db,
  {
    guildId,
    before = null,
    targetUserId = null,
    action = 'all',
    state = 'all',
  },
) {
  discordId(guildId, 'servidor');

  if (before !== null) {
    caseId(before);
  }

  if (targetUserId !== null) {
    discordId(targetUserId, 'membro');
  }

  if (
    action !== 'all' &&
    !moderationCaseActions.some(
      (item) => item.action === action,
    )
  ) {
    fail('Escolha uma ação válida para filtrar os casos.');
  }

  if (
    state !== 'all' &&
    !moderationCaseStates.some(
      (item) => item.state === state,
    )
  ) {
    fail('Escolha um estado válido para filtrar os casos.');
  }

  const values = [guildId];
  const conditions = ['guild_id = $1'];

  // Os nomes das colunas vêm desta lista fixa.
  // Os valores recebidos são enviados como parâmetros.
  const filters = [
    ['id', before],
    ['target_user_id', targetUserId],
    ['action', action === 'all' ? null : action],
    ['state', state === 'all' ? null : state],
  ];

  for (const [column, value] of filters) {
    if (value === null) continue;

    values.push(value);

    const operator = column === 'id' ? '<' : '=';

    conditions.push(
      `${column} ${operator} $${values.length}`,
    );
  }

  const { rows } = await db.query(
    `
      SELECT *
      FROM moderation_cases
      WHERE ${conditions.join(' AND ')}
      ORDER BY id DESC
      LIMIT ${PAGE_SIZE + 1}
    `,
    values,
  );

  const page = rows.slice(0, PAGE_SIZE);

  return {
    cases: page.map(publicCase),

    nextBefore:
      rows.length > PAGE_SIZE
        ? String(page.at(-1).id)
        : null,
  };
}

export async function getModerationCase(
  db,
  {
    guildId,
    id,
  },
) {
  discordId(guildId, 'servidor');
  caseId(id);

  const { rows } = await db.query(
    `
      SELECT *
      FROM moderation_cases
      WHERE guild_id = $1
        AND id = $2
    `,
    [guildId, id],
  );

  if (!rows[0]) {
    fail(
      'Caso de moderação não encontrado neste servidor.',
      404,
    );
  }

  return publicCase(rows[0]);
}

export async function createModerationCase(
  db,
  {
    guildId,
    actorId,
    settings,
  },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');

  const value = validateModerationCaseSettings(
    settings,
  );

  return transaction(db, async (connection) => {
    const { rows } = await connection.query(
      `
        INSERT INTO moderation_cases (
          guild_id,
          target_user_id,
          action,
          reason,
          timeout_seconds,
          state,
          created_by,
          updated_by
        )
        VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          'draft',
          $6,
          $6
        )
        RETURNING *
      `,
      [
        guildId,
        value.targetUserId,
        value.action,
        value.reason,
        value.timeoutSeconds,
        actorId,
      ],
    );

    const created = publicCase(rows[0]);

    await recordAudit(
      connection,
      guildId,
      actorId,
      'create',
      created,
    );

    return created;
  });
}

export async function updateModerationCase(
  db,
  {
    guildId,
    actorId,
    id,
    settings,
    expectedRevision,
  },
) {
  validateMutation(
    guildId,
    actorId,
    id,
    expectedRevision,
  );

  const value = validateModerationCaseSettings(
    settings,
  );

  return transaction(db, async (connection) => {
    await lockDraft(
      connection,
      guildId,
      id,
      expectedRevision,
    );

    const { rows } = await connection.query(
      `
        UPDATE moderation_cases
        SET
          target_user_id = $3,
          action = $4,
          reason = $5,
          timeout_seconds = $6,
          updated_by = $7,
          updated_at = NOW(),
          revision = revision + 1
        WHERE guild_id = $1
          AND id = $2
          AND state = 'draft'
        RETURNING *
      `,
      [
        guildId,
        id,
        value.targetUserId,
        value.action,
        value.reason,
        value.timeoutSeconds,
        actorId,
      ],
    );

    if (!rows[0]) {
      fail(
        'O rascunho não está mais disponível. Atualize a lista.',
        409,
      );
    }

    const updated = publicCase(rows[0]);

    await recordAudit(
      connection,
      guildId,
      actorId,
      'update',
      updated,
    );

    return updated;
  });
}

export async function deleteModerationCase(
  db,
  {
    guildId,
    actorId,
    id,
    expectedRevision,
  },
) {
  validateMutation(
    guildId,
    actorId,
    id,
    expectedRevision,
  );

  return transaction(db, async (connection) => {
    const current = await lockDraft(
      connection,
      guildId,
      id,
      expectedRevision,
    );

    const result = await connection.query(
      `
        DELETE FROM moderation_cases
        WHERE guild_id = $1
          AND id = $2
          AND state = 'draft'
        RETURNING id
      `,
      [guildId, id],
    );

    if (!result.rows[0]) {
      fail(
        'O rascunho não está mais disponível. Atualize a lista.',
        409,
      );
    }

    await recordAudit(
      connection,
      guildId,
      actorId,
      'delete',
      publicCase(current),
    );

    return {
      id,
      deleted: true,
    };
  });
}
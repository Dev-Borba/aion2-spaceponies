const MAX_ID = 9223372036854775807n;

function fail(message, statusCode = 400) {
  const error = new Error(message);

  error.name = 'ModerationWarningError';
  error.statusCode = statusCode;

  throw error;
}

function validateDiscordId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    fail(`${label} inválido.`);
  }
}

function validateCaseId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_ID
  ) {
    fail('Informe um ID de caso válido.');
  }
}

function normalizeReason(value) {
  if (typeof value !== 'string') {
    fail('Informe o motivo.');
  }

  const reason = value
    .replace(/\r\n?/g, '\n')
    .trim();

  if (
    !reason ||
    reason.length > 2000 ||
    reason.includes('\0')
  ) {
    fail(
      'O motivo deve conter entre 1 e 2000 caracteres válidos.',
    );
  }

  return reason;
}

function isoDate(value) {
  return value instanceof Date
    ? value.toISOString()
    : value;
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

    createdAt: isoDate(row.created_at),
    updatedAt: isoDate(row.updated_at),

    appliedBy: row.applied_by,
    appliedAt: isoDate(row.applied_at),

    revokedBy: row.revoked_by,
    revokedAt: isoDate(row.revoked_at),
    revocationReason: row.revocation_reason,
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

async function writeAudit(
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

// A autorização e a identificação do membro
// serão conferidas no handler.
//
// Esta função registra apenas uma advertência no banco.
// Ela não envia mensagens nem aplica punições
// pela API do Discord.
export async function recordModerationWarning(
  db,
  {
    guildId,
    actorId,
    targetUserId,
    reason,
  },
) {
  validateDiscordId(guildId, 'Servidor');
  validateDiscordId(actorId, 'Responsável');
  validateDiscordId(targetUserId, 'Membro');

  const normalizedReason = normalizeReason(reason);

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
          updated_by,
          applied_by,
          applied_at
        )
        VALUES (
          $1,
          $2,
          'warn',
          $3,
          NULL,
          'applied',
          $4,
          $4,
          $4,
          NOW()
        )
        RETURNING *
      `,
      [
        guildId,
        targetUserId,
        normalizedReason,
        actorId,
      ],
    );

    if (rows.length !== 1) {
      throw new Error(
        'O banco não confirmou o registro da advertência.',
      );
    }

    const record = publicCase(rows[0]);

    await writeAudit(
      connection,
      actorId,
      'moderation.case.apply',
      record,
    );

    return record;
  });
}

// Revogar preserva o motivo original e
// o responsável pela advertência.
//
// Somente advertências aplicadas podem
// ser revogadas aqui.
export async function revokeModerationWarning(
  db,
  {
    guildId,
    actorId,
    id,
    reason,
    expectedRevision,
  },
) {
  validateDiscordId(guildId, 'Servidor');
  validateDiscordId(actorId, 'Responsável');
  validateCaseId(id);

  const normalizedReason = normalizeReason(reason);

  if (
    !Number.isInteger(expectedRevision) ||
    expectedRevision < 1 ||
    expectedRevision >= 2147483647
  ) {
    fail(
      'A revisão do caso é inválida. Consulte o caso novamente.',
    );
  }

  return transaction(db, async (connection) => {
    const { rows } = await connection.query(
      `
        SELECT *
        FROM moderation_cases
        WHERE guild_id = $1
        AND id = $2
        FOR UPDATE
      `,
      [
        guildId,
        id,
      ],
    );

    const current = rows[0];

    if (!current) {
      fail(
        'Caso não encontrado neste servidor.',
        404,
      );
    }

    if (
      current.action !== 'warn' ||
      current.state !== 'applied'
    ) {
      fail(
        'Somente advertências aplicadas podem ser revogadas aqui.',
        409,
      );
    }

    if (current.revision !== expectedRevision) {
      fail(
        'O caso foi alterado. Consulte-o novamente antes de revogar.',
        409,
      );
    }

    const result = await connection.query(
      `
        UPDATE moderation_cases
        SET
          state = 'revoked',
          revoked_by = $3,
          revoked_at = NOW(),
          revocation_reason = $4,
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
        normalizedReason,
      ],
    );

    if (result.rows.length !== 1) {
      throw new Error(
        'O banco não confirmou a revogação da advertência.',
      );
    }

    const record = publicCase(result.rows[0]);

    await writeAudit(
      connection,
      actorId,
      'moderation.case.revoke',
      record,
    );

    return record;
  });
}
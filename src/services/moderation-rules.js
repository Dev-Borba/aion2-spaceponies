const PAGE_SIZE = 25;
const MAX_ID = 9223372036854775807n;
const MAX_EXEMPTIONS = 100;

export const moderationRuleTypes = Object.freeze([
  {
    ruleType: 'message_spam',
    label: 'Excesso de mensagens',
  },
  {
    ruleType: 'mention_spam',
    label: 'Excesso de menções',
  },
  {
    ruleType: 'invite_links',
    label: 'Convites para servidores',
  },
  {
    ruleType: 'external_links',
    label: 'Links externos',
  },
].map((item) => Object.freeze(item)));

export const moderationActions = Object.freeze([
  {
    action: 'warn',
    label: 'Advertir',
  },
  {
    action: 'delete',
    label: 'Excluir mensagem',
  },
  {
    action: 'timeout',
    label: 'Aplicar castigo temporário',
  },
].map((item) => Object.freeze(item)));

export const moderationDefaults = Object.freeze({
  name: '',
  ruleType: 'message_spam',
  enabled: false,
  action: 'warn',
  timeoutSeconds: null,
  messageLimit: 5,
  windowSeconds: 10,
  mentionLimit: null,
  exemptChannelIds: Object.freeze([]),
  exemptRoleIds: Object.freeze([]),
});

const SELECT_RULE = `
  SELECT rule.*,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'targetType', entry.target_type,
          'targetId', entry.target_id
        )
        ORDER BY entry.target_type, entry.target_id
      )
      FROM moderation_rule_exemptions AS entry
      WHERE entry.guild_id = rule.guild_id
        AND entry.rule_id = rule.id
    ), '[]'::jsonb) AS exemptions
  FROM moderation_rules AS rule
`;

function fail(message, statusCode = 400) {
  const error = new Error(message);

  error.name = 'ModerationError';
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

function ruleId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_ID
  ) {
    fail('Identificador de regra inválido.');
  }
}

function revision(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value >= 2147483647
  ) {
    fail('Versão inválida. Atualize a lista de regras.');
  }
}

function integer(value, minimum, maximum, label) {
  if (
    !Number.isInteger(value) ||
    value < minimum ||
    value > maximum
  ) {
    fail(
      `${label}: informe um número inteiro entre ${minimum} e ${maximum}.`,
    );
  }
}

function idList(value, label, guildId = null) {
  if (
    !Array.isArray(value) ||
    value.length > MAX_EXEMPTIONS
  ) {
    fail(
      `Escolha no máximo ${MAX_EXEMPTIONS} exceções de ${label}.`,
    );
  }

  for (const id of value) {
    discordId(id, label);

    if (guildId !== null && id === guildId) {
      fail('O cargo @everyone não pode ser uma exceção.');
    }
  }

  if (new Set(value).size !== value.length) {
    fail(`A lista de ${label} contém IDs repetidos.`);
  }

  return [...value].sort();
}

export function validateModerationSettings(
  settings,
  guildId,
) {
  discordId(guildId, 'servidor');

  const fields = [
    'name',
    'ruleType',
    'enabled',
    'action',
    'timeoutSeconds',
    'messageLimit',
    'windowSeconds',
    'mentionLimit',
    'exemptChannelIds',
    'exemptRoleIds',
  ];

  if (
    !settings ||
    typeof settings !== 'object' ||
    Array.isArray(settings) ||
    Object.keys(settings).length !== fields.length ||
    !fields.every((key) => Object.hasOwn(settings, key))
  ) {
    fail('Envie todos os campos da configuração de moderação.');
  }

  if (
    typeof settings.name !== 'string' ||
    /[\u0000\r\n]/.test(settings.name)
  ) {
    fail('Informe um nome válido em uma única linha.');
  }

  const name = settings.name.trim();

  if (!name || name.length > 100) {
    fail('O nome deve ter entre 1 e 100 caracteres.');
  }

  if (
    !moderationRuleTypes.some(
      (item) => item.ruleType === settings.ruleType,
    )
  ) {
    fail('Escolha um tipo de regra válido.');
  }

  if (
    !moderationActions.some(
      (item) => item.action === settings.action,
    )
  ) {
    fail('Escolha uma ação válida.');
  }

  if (typeof settings.enabled !== 'boolean') {
    fail('Informe se a regra está ativada.');
  }

  if (settings.action === 'timeout') {
    integer(
      settings.timeoutSeconds,
      60,
      2419200,
      'Duração do castigo em segundos',
    );
  } else if (settings.timeoutSeconds !== null) {
    fail(
      'A duração deve ficar vazia quando a ação não for castigo temporário.',
    );
  }

  if (settings.ruleType === 'message_spam') {
    integer(
      settings.messageLimit,
      2,
      100,
      'Limite de mensagens',
    );

    integer(
      settings.windowSeconds,
      1,
      300,
      'Intervalo em segundos',
    );
  } else if (
    settings.messageLimit !== null ||
    settings.windowSeconds !== null
  ) {
    fail(
      'Limite de mensagens e intervalo são exclusivos da regra de excesso de mensagens.',
    );
  }

  if (settings.ruleType === 'mention_spam') {
    integer(
      settings.mentionLimit,
      2,
      100,
      'Limite de menções',
    );
  } else if (settings.mentionLimit !== null) {
    fail(
      'O limite de menções é exclusivo da regra de excesso de menções.',
    );
  }

  return {
    name,
    ruleType: settings.ruleType,
    enabled: settings.enabled,
    action: settings.action,
    timeoutSeconds: settings.timeoutSeconds,
    messageLimit: settings.messageLimit,
    windowSeconds: settings.windowSeconds,
    mentionLimit: settings.mentionLimit,

    exemptChannelIds: idList(
      settings.exemptChannelIds,
      'canais',
    ),

    exemptRoleIds: idList(
      settings.exemptRoleIds,
      'cargos',
      guildId,
    ),
  };
}

function publicRule(row) {
  const exemptions = row.exemptions ?? [];

  return {
    id: String(row.id),
    guildId: row.guild_id,
    name: row.name,
    ruleType: row.rule_type,
    enabled: row.enabled,
    action: row.action,
    timeoutSeconds: row.timeout_seconds,
    messageLimit: row.message_limit,
    windowSeconds: row.window_seconds,
    mentionLimit: row.mention_limit,

    exemptChannelIds: exemptions
      .filter((item) => item.targetType === 'channel')
      .map((item) => item.targetId)
      .sort(),

    exemptRoleIds: exemptions
      .filter((item) => item.targetType === 'role')
      .map((item) => item.targetId)
      .sort(),

    revision: row.revision,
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
    await connection.query('ROLLBACK').catch(() => {});

    throw error;
  } finally {
    connection.release();
  }
}

async function lockRule(
  connection,
  guildId,
  id,
  expectedRevision,
) {
  const { rows } = await connection.query(
    `
      SELECT *
      FROM moderation_rules
      WHERE guild_id = $1
        AND id = $2
      FOR UPDATE
    `,
    [guildId, id],
  );

  if (!rows[0]) {
    fail('Regra não encontrada neste servidor.', 404);
  }

  if (rows[0].revision !== expectedRevision) {
    fail(
      'Esta regra foi alterada em outra sessão. Atualize a lista antes de continuar.',
      409,
    );
  }

  return rows[0];
}

async function writeExemptions(
  connection,
  guildId,
  id,
  settings,
) {
  const entries = [
    ...settings.exemptChannelIds.map((targetId) => ({
      targetType: 'channel',
      targetId,
    })),

    ...settings.exemptRoleIds.map((targetId) => ({
      targetType: 'role',
      targetId,
    })),
  ];

  await connection.query(
    `
      DELETE FROM moderation_rule_exemptions
      WHERE guild_id = $1
        AND rule_id = $2
    `,
    [guildId, id],
  );

  if (entries.length) {
    await connection.query(
      `
        INSERT INTO moderation_rule_exemptions (
          guild_id,
          rule_id,
          target_type,
          target_id
        )
        SELECT
          $1,
          $2,
          entry."targetType",
          entry."targetId"
        FROM jsonb_to_recordset($3::jsonb)
        AS entry(
          "targetType" TEXT,
          "targetId" TEXT
        )
      `,
      [
        guildId,
        id,
        JSON.stringify(entries),
      ],
    );
  }

  return entries;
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
      `moderation.rule.${action}`,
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
  ruleId(id);
  revision(expectedRevision);
}

export async function listModerationRules(
  db,
  {
    guildId,
    before = null,
  },
) {
  discordId(guildId, 'servidor');

  if (before !== null) ruleId(before);

  const { rows } = await db.query(
    `
      ${SELECT_RULE}

      WHERE rule.guild_id = $1
      ${before === null ? '' : 'AND rule.id < $2'}

      ORDER BY rule.id DESC

      LIMIT ${PAGE_SIZE + 1}
    `,
    before === null
      ? [guildId]
      : [guildId, before],
  );

  const page = rows.slice(0, PAGE_SIZE);

  return {
    rules: page.map(publicRule),

    nextBefore:
      rows.length > PAGE_SIZE
        ? String(page.at(-1).id)
        : null,
  };
}

export async function getModerationRule(
  db,
  {
    guildId,
    id,
  },
) {
  discordId(guildId, 'servidor');
  ruleId(id);

  const { rows } = await db.query(
    `
      ${SELECT_RULE}

      WHERE rule.guild_id = $1
        AND rule.id = $2
    `,
    [guildId, id],
  );

  if (!rows[0]) {
    fail('Regra não encontrada neste servidor.', 404);
  }

  return publicRule(rows[0]);
}

export async function createModerationRule(
  db,
  {
    guildId,
    actorId,
    settings,
  },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');

  const value = validateModerationSettings(
    settings,
    guildId,
  );

  return transaction(db, async (connection) => {
    const { rows } = await connection.query(
      `
        INSERT INTO moderation_rules (
          guild_id,
          name,
          rule_type,
          enabled,
          action,
          timeout_seconds,
          message_limit,
          window_seconds,
          mention_limit,
          created_by,
          updated_by
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10, $10
        )
        RETURNING *
      `,
      [
        guildId,
        value.name,
        value.ruleType,
        value.enabled,
        value.action,
        value.timeoutSeconds,
        value.messageLimit,
        value.windowSeconds,
        value.mentionLimit,
        actorId,
      ],
    );

    const id = String(rows[0].id);

    const exemptions = await writeExemptions(
      connection,
      guildId,
      id,
      value,
    );

    const created = publicRule({
      ...rows[0],
      exemptions,
    });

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

export async function updateModerationRule(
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

  const value = validateModerationSettings(
    settings,
    guildId,
  );

  return transaction(db, async (connection) => {
    await lockRule(
      connection,
      guildId,
      id,
      expectedRevision,
    );

    const { rows } = await connection.query(
      `
        UPDATE moderation_rules
        SET
          name = $3,
          rule_type = $4,
          enabled = $5,
          action = $6,
          timeout_seconds = $7,
          message_limit = $8,
          window_seconds = $9,
          mention_limit = $10,
          updated_by = $11,
          updated_at = NOW(),
          revision = revision + 1
        WHERE guild_id = $1
          AND id = $2
        RETURNING *
      `,
      [
        guildId,
        id,
        value.name,
        value.ruleType,
        value.enabled,
        value.action,
        value.timeoutSeconds,
        value.messageLimit,
        value.windowSeconds,
        value.mentionLimit,
        actorId,
      ],
    );

    const exemptions = await writeExemptions(
      connection,
      guildId,
      id,
      value,
    );

    const updated = publicRule({
      ...rows[0],
      exemptions,
    });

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

export async function deleteModerationRule(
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
    const current = await lockRule(
      connection,
      guildId,
      id,
      expectedRevision,
    );

    await connection.query(
      `
        DELETE FROM moderation_rules
        WHERE guild_id = $1
          AND id = $2
      `,
      [guildId, id],
    );

    await recordAudit(
      connection,
      guildId,
      actorId,
      'delete',
      {
        id,
        name: current.name,
        ruleType: current.rule_type,
        revision: current.revision,
      },
    );

    return {
      id,
      deleted: true,
    };
  });
}
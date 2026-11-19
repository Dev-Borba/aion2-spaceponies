const PAGE_SIZE = 25;
const MAX_ID = 9223372036854775807n;

export const eventLogTypes = Object.freeze([
  {
    eventType: 'member_join',
    label: 'Entrada de membros',
    group: 'members',
  },
  {
    eventType: 'member_leave',
    label: 'Saída de membros',
    group: 'members',
  },
  {
    eventType: 'member_ban',
    label: 'Banimentos',
    group: 'members',
  },
  {
    eventType: 'member_unban',
    label: 'Desbanimentos',
    group: 'members',
  },
  {
    eventType: 'member_kick',
    label: 'Expulsões de membros',
    group: 'members',
  },
  {
    eventType: 'member_nickname_update',
    label: 'Alterações de apelido',
    group: 'members',
  },
  {
    eventType: 'member_avatar_update',
    label: 'Alterações de avatar de membros',
    group: 'members',
  },
  {
    eventType: 'member_roles_update',
    label: 'Alterações de cargos dos membros',
    group: 'members',
  },
  {
    eventType: 'member_timeout_add',
    label: 'Castigos temporários aplicados',
    group: 'members',
  },
  {
    eventType: 'member_timeout_remove',
    label: 'Castigos temporários removidos',
    group: 'members',
  },
  {
    eventType: 'message_edit',
    label: 'Mensagens editadas',
    group: 'messages',
  },
  {
    eventType: 'message_delete',
    label: 'Mensagens excluídas',
    group: 'messages',
  },
  {
    eventType: 'message_bulk_delete',
    label: 'Mensagens excluídas em lote',
    group: 'messages',
  },
  {
    eventType: 'role_create',
    label: 'Cargos criados',
    group: 'roles',
  },
  {
    eventType: 'role_update',
    label: 'Cargos alterados',
    group: 'roles',
  },
  {
    eventType: 'role_delete',
    label: 'Cargos excluídos',
    group: 'roles',
  },
  {
    eventType: 'channel_create',
    label: 'Canais criados',
    group: 'channels',
  },
  {
    eventType: 'channel_update',
    label: 'Canais alterados',
    group: 'channels',
  },
  {
    eventType: 'channel_delete',
    label: 'Canais excluídos',
    group: 'channels',
  },
  {
    eventType: 'voice_join',
    label: 'Entrada em canais de voz',
    group: 'voice',
  },
  {
    eventType: 'voice_leave',
    label: 'Saída de canais de voz',
    group: 'voice',
  },
  {
    eventType: 'voice_move',
    label: 'Movimentações entre canais de voz',
    group: 'voice',
  },
  {
    eventType: 'voice_mute_update',
    label: 'Alterações de microfone em voz',
    group: 'voice',
  },
  {
    eventType: 'voice_deaf_update',
    label: 'Alterações de áudio em voz',
    group: 'voice',
  },
  {
    eventType: 'guild_update',
    label: 'Alterações no servidor',
    group: 'server',
  },
  {
    eventType: 'emoji_create',
    label: 'Emojis criados',
    group: 'emojis',
  },
  {
    eventType: 'emoji_update',
    label: 'Emojis alterados',
    group: 'emojis',
  },
  {
    eventType: 'emoji_delete',
    label: 'Emojis excluídos',
    group: 'emojis',
  },
].map((item) => Object.freeze(item)));

export const eventLogDefaults = Object.freeze({
  name: '',
  defaultChannelId: null,

  events: Object.freeze(
    eventLogTypes.map(({ eventType }) =>
      Object.freeze({
        eventType,
        enabled: false,
        channelId: null,
      }),
    ),
  ),
});

const SELECT_CONFIG = `
  SELECT config.*,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'eventType', entry.event_type,
          'enabled', entry.enabled,
          'channelId', entry.channel_id
        )
        ORDER BY entry.event_type
      )
      FROM event_log_config_events AS entry
      WHERE entry.guild_id = config.guild_id
        AND entry.config_id = config.id
    ), '[]'::jsonb) AS events
  FROM event_log_configs AS config
`;

function fail(message, statusCode = 400) {
  const error = new Error(message);

  error.name = 'EventLogError';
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

function configId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_ID
  ) {
    fail('Identificador de configuração inválido.');
  }
}

function validateRevision(value) {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value >= 2147483647
  ) {
    fail(
      'Versão inválida. Recarregue a configuração de logs.',
    );
  }
}

function exactFields(value, fields) {
  return (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every(
      (key) => Object.hasOwn(value, key),
    ) &&
    Object.keys(value).every(
      (key) => fields.includes(key),
    )
  );
}

export function validateEventLogSettings(settings) {
  if (
    !exactFields(
      settings,
      ['name', 'defaultChannelId', 'events'],
    )
  ) {
    fail(
      'Envie o nome, o canal padrão e todas as opções dos eventos.',
    );
  }

  if (
    typeof settings.name !== 'string' ||
    settings.name.includes('\u0000')
  ) {
    fail('Informe um nome válido para a configuração.');
  }

  const name = settings.name
    .replace(/\r\n?/g, '\n')
    .trim();

  if (!name || name.length > 100) {
    fail(
      'O nome da configuração deve ter entre 1 e 100 caracteres.',
    );
  }

  if (settings.defaultChannelId !== null) {
    discordId(
      settings.defaultChannelId,
      'canal padrão',
    );
  }

  if (
    !Array.isArray(settings.events) ||
    settings.events.length !== eventLogTypes.length
  ) {
    fail(
      'Envie todos os tipos de eventos. Recarregue a página para atualizar o catálogo de logs.',
    );
  }

  const received = new Map();

  for (const event of settings.events) {
    if (
      !exactFields(
        event,
        ['eventType', 'enabled', 'channelId'],
      ) ||
      !eventLogTypes.some(
        (item) => item.eventType === event.eventType,
      ) ||
      received.has(event.eventType)
    ) {
      fail('A lista contém um evento inválido ou repetido.');
    }

    if (typeof event.enabled !== 'boolean') {
      fail('Escolha quais eventos ficarão ativados.');
    }

    if (event.channelId !== null) {
      discordId(
        event.channelId,
        'canal do evento',
      );
    }

    if (
      event.enabled &&
      event.channelId === null &&
      settings.defaultChannelId === null
    ) {
      const type = eventLogTypes.find(
        (item) => item.eventType === event.eventType,
      );

      fail(
        `Escolha um canal padrão ou um canal específico para: ${type.label}.`,
      );
    }

    received.set(event.eventType, {
      eventType: event.eventType,
      enabled: event.enabled,
      channelId: event.channelId,
    });
  }

  return {
    name,
    defaultChannelId: settings.defaultChannelId,

    events: eventLogTypes.map(
      ({ eventType }) => received.get(eventType),
    ),
  };
}

function publicConfig(row) {
  const options = new Map(
    (row.events ?? []).map(
      (event) => [event.eventType, event],
    ),
  );

  return {
    id: String(row.id),
    guildId: row.guild_id,
    name: row.name,
    defaultChannelId: row.default_channel_id,
    revision: row.revision,

    // Eventos novos ainda não salvos aparecem desativados.
    // As escolhas existentes são preservadas.
    events: eventLogTypes.map(({ eventType }) => ({
      eventType,
      enabled: options.get(eventType)?.enabled ?? false,
      channelId: options.get(eventType)?.channelId ?? null,
    })),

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

async function lockConfig(
  connection,
  guildId,
  id,
  expectedRevision,
) {
  const { rows } = await connection.query(
    `
      SELECT *
      FROM event_log_configs
      WHERE guild_id = $1
        AND id = $2
      FOR UPDATE
    `,
    [guildId, id],
  );

  const row = rows[0];

  if (!row) {
    fail(
      'Configuração de logs não encontrada neste servidor.',
      404,
    );
  }

  if (row.revision !== expectedRevision) {
    fail(
      'Esta configuração foi alterada em outra sessão. Recarregue antes de continuar.',
      409,
    );
  }

  return row;
}

async function writeEvents(
  connection,
  guildId,
  id,
  events,
) {
  await connection.query(
    `
      DELETE FROM event_log_config_events
      WHERE guild_id = $1
        AND config_id = $2
    `,
    [guildId, id],
  );

  await connection.query(
    `
      INSERT INTO event_log_config_events (
        guild_id,
        config_id,
        event_type,
        enabled,
        channel_id
      )
      SELECT
        $1,
        $2,
        entry."eventType",
        entry.enabled,
        entry."channelId"
      FROM jsonb_to_recordset($3::jsonb)
      AS entry(
        "eventType" TEXT,
        enabled BOOLEAN,
        "channelId" TEXT
      )
    `,
    [
      guildId,
      id,
      JSON.stringify(events),
    ],
  );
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
      `eventlog.settings.${action}`,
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
  configId(id);
  validateRevision(expectedRevision);
}

export async function listEventLogConfigs(
  db,
  {
    guildId,
    before = null,
  },
) {
  discordId(guildId, 'servidor');

  if (before !== null) {
    configId(before);
  }

  const { rows } = await db.query(
    `
      ${SELECT_CONFIG}

      WHERE config.guild_id = $1
      ${before === null ? '' : 'AND config.id < $2'}

      ORDER BY config.id DESC

      LIMIT ${PAGE_SIZE + 1}
    `,
    before === null
      ? [guildId]
      : [guildId, before],
  );

  const page = rows.slice(0, PAGE_SIZE);

  return {
    configs: page.map(publicConfig),

    nextBefore:
      rows.length > PAGE_SIZE
        ? String(page.at(-1).id)
        : null,
  };
}

export async function getEventLogConfig(
  db,
  {
    guildId,
    id,
  },
) {
  discordId(guildId, 'servidor');
  configId(id);

  const { rows } = await db.query(
    `
      ${SELECT_CONFIG}

      WHERE config.guild_id = $1
        AND config.id = $2
    `,
    [guildId, id],
  );

  if (!rows[0]) {
    fail(
      'Configuração de logs não encontrada neste servidor.',
      404,
    );
  }

  return publicConfig(rows[0]);
}

export async function createEventLogConfig(
  db,
  {
    guildId,
    actorId,
    settings,
  },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');

  const value = validateEventLogSettings(settings);

  return transaction(db, async (connection) => {
    const { rows } = await connection.query(
      `
        INSERT INTO event_log_configs (
          guild_id,
          name,
          default_channel_id,
          created_by,
          updated_by
        )
        VALUES ($1, $2, $3, $4, $4)
        RETURNING *
      `,
      [
        guildId,
        value.name,
        value.defaultChannelId,
        actorId,
      ],
    );

    const id = String(rows[0].id);

    await writeEvents(
      connection,
      guildId,
      id,
      value.events,
    );

    const created = publicConfig({
      ...rows[0],
      events: value.events,
    });

    await recordAudit(
      connection,
      guildId,
      actorId,
      'create',
      {
        id,
        name: created.name,
        revision: created.revision,
        defaultChannelId: created.defaultChannelId,
        events: created.events,
      },
    );

    return created;
  });
}

export async function updateEventLogConfig(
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

  const value = validateEventLogSettings(settings);

  return transaction(db, async (connection) => {
    await lockConfig(
      connection,
      guildId,
      id,
      expectedRevision,
    );

    const { rows } = await connection.query(
      `
        UPDATE event_log_configs
        SET
          name = $3,
          default_channel_id = $4,
          updated_by = $5,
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
        value.defaultChannelId,
        actorId,
      ],
    );

    await writeEvents(
      connection,
      guildId,
      id,
      value.events,
    );

    const updated = publicConfig({
      ...rows[0],
      events: value.events,
    });

    await recordAudit(
      connection,
      guildId,
      actorId,
      'update',
      {
        id,
        name: updated.name,
        revision: updated.revision,
        defaultChannelId: updated.defaultChannelId,
        events: updated.events,
      },
    );

    return updated;
  });
}

export async function deleteEventLogConfig(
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
    const current = await lockConfig(
      connection,
      guildId,
      id,
      expectedRevision,
    );

    await connection.query(
      `
        DELETE FROM event_log_configs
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
        revision: current.revision,
      },
    );

    return {
      id,
      deleted: true,
    };
  });
}
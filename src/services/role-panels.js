import {
  validateRolePanelDraft,
  validateRolePanelGuildId,
  validateRolePanelDatabaseId,
  validateRolePanelRevision,
} from './role-panel-validation.js';

const PAGE_SIZE = 25;

const PANEL_SELECT = `
  SELECT
    p.id::text AS "id",
    p.guild_id AS "guildId",
    p.name,
    p.title,
    p.description,
    p.embed_color AS "embedColor",
    p.embed_image_url AS "embedImageUrl",
    p.embed_thumbnail_url AS "embedThumbnailUrl",
    p.embed_footer_text AS "embedFooterText",
    p.embed_footer_icon_url AS "embedFooterIconUrl",
    p.publish_channel_id AS "publishChannelId",
    p.selection_mode AS "selectionMode",
    p.allow_removal AS "allowRemoval",
    p.state,
    p.published_channel_id AS "publishedChannelId",
    p.published_message_id AS "publishedMessageId",
    p.revision,
    p.created_at AS "createdAt",
    p.updated_at AS "updatedAt",
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', o.id::text,
          'position', o.position,
          'label', o.label,
          'emoji', o.emoji,
          'buttonStyle', o.button_style,
          'roleId', o.role_id
        )
        ORDER BY o.position
      )
      FROM role_panel_options AS o
      WHERE o.guild_id = p.guild_id
        AND o.panel_id = p.id
    ), '[]'::jsonb) AS options
  FROM role_panels AS p
`;

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.name = 'RolePanelError';
  error.statusCode = statusCode;
  throw error;
}

function validateActor(actorId) {
  if (
    typeof actorId !== 'string' ||
    !/^\d{17,20}$/.test(actorId)
  ) {
    fail('Usuário inválido.');
  }
}

function validateContext(guildId, actorId, panelId) {
  validateRolePanelGuildId(guildId);
  validateActor(actorId);

  if (panelId !== undefined) {
    validateRolePanelDatabaseId(panelId);
  }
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

async function writeAudit(
  connection,
  guildId,
  actorId,
  action,
  panel,
  extra = {},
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
      JSON.stringify({
        panelId: panel.id,
        name: panel.name,
        revision: panel.revision,
        optionCount: panel.options.length,
        selectionMode: panel.selectionMode,
        ...extra,
      }),
    ],
  );
}

export async function getRolePanel(
  db,
  guildId,
  panelId,
) {
  validateRolePanelGuildId(guildId);
  validateRolePanelDatabaseId(panelId);

  const { rows } = await db.query(
    `
      ${PANEL_SELECT}
      WHERE p.guild_id = $1
        AND p.id = $2
    `,
    [guildId, panelId],
  );

  return rows[0] ?? null;
}

export async function listRolePanels(
  db,
  guildId,
  beforeId = null,
) {
  validateRolePanelGuildId(guildId);

  if (beforeId !== null) {
    validateRolePanelDatabaseId(beforeId, 'página');
  }

  const { rows } = await db.query(
    `
      ${PANEL_SELECT}
      WHERE p.guild_id = $1
        AND ($2::bigint IS NULL OR p.id < $2::bigint)
      ORDER BY p.id DESC
      LIMIT $3
    `,
    [guildId, beforeId, PAGE_SIZE + 1],
  );

  const panels = rows.slice(0, PAGE_SIZE);

  return {
    panels,
    nextBefore:
      rows.length > PAGE_SIZE
        ? panels.at(-1).id
        : null,
  };
}

async function lockDraft(
  connection,
  guildId,
  panelId,
  expectedRevision,
) {
  validateRolePanelRevision(expectedRevision);

  const { rows } = await connection.query(
    `
      SELECT
        state,
        revision,
        published_channel_id,
        published_message_id
      FROM role_panels
      WHERE guild_id = $1
        AND id = $2
      FOR UPDATE
    `,
    [guildId, panelId],
  );

  const current = rows[0];

  if (!current) {
    fail(
      'Painel de cargos não encontrado neste servidor.',
      404,
    );
  }

  if (
    current.state !== 'draft' ||
    current.published_channel_id !== null ||
    current.published_message_id !== null
  ) {
    fail(
      'Esta ação está disponível somente para rascunhos não publicados.',
      409,
    );
  }

  if (current.revision !== expectedRevision) {
    fail(
      'Este painel foi alterado. ' +
      'Atualize a lista antes de continuar.',
      409,
    );
  }

  return current;
}

async function insertOption(
  connection,
  guildId,
  panelId,
  option,
) {
  await connection.query(
    `
      INSERT INTO role_panel_options (
        guild_id,
        panel_id,
        position,
        label,
        emoji,
        button_style,
        role_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    `,
    [
      guildId,
      panelId,
      option.position,
      option.label,
      option.emoji,
      option.buttonStyle,
      option.roleId,
    ],
  );
}

async function insertPanel(
  connection,
  guildId,
  actorId,
  data,
) {
  const { rows } = await connection.query(
    `
      INSERT INTO role_panels (
        guild_id,
        name,
        title,
        description,
        embed_color,
        embed_image_url,
        embed_thumbnail_url,
        embed_footer_text,
        embed_footer_icon_url,
        publish_channel_id,
        selection_mode,
        allow_removal,
        created_by,
        updated_by,
        state,
        revision,
        published_channel_id,
        published_message_id
      )
      VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $13,
        'draft', 1, NULL, NULL
      )
      RETURNING id::text AS id
    `,
    [
      guildId,
      data.name,
      data.title,
      data.description,
      data.embedColor,
      data.embedImageUrl,
      data.embedThumbnailUrl,
      data.embedFooterText,
      data.embedFooterIconUrl,
      data.publishChannelId,
      data.selectionMode,
      data.allowRemoval,
      actorId,
    ],
  );

  const panelId = rows[0].id;

  for (const option of data.options) {
    await insertOption(
      connection,
      guildId,
      panelId,
      option,
    );
  }

  return getRolePanel(connection, guildId, panelId);
}

export async function createRolePanel(
  db,
  { guildId, actorId, draft },
) {
  validateContext(guildId, actorId);

  const data = await validateRolePanelDraft(draft, {
    guildId,
    creating: true,
  });

  return transaction(db, async (connection) => {
    const panel = await insertPanel(
      connection,
      guildId,
      actorId,
      data,
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'role.panel.create',
      panel,
    );

    return panel;
  });
}

export async function updateRolePanel(
  db,
  {
    guildId,
    actorId,
    panelId,
    expectedRevision,
    draft,
  },
) {
  validateContext(guildId, actorId, panelId);

  validateRolePanelRevision(expectedRevision, {
    incrementing: true,
  });

  const data = await validateRolePanelDraft(draft, {
    guildId,
    creating: false,
  });

  return transaction(db, async (connection) => {
    await lockDraft(
      connection,
      guildId,
      panelId,
      expectedRevision,
    );

    const existing = await connection.query(
      `
        SELECT id::text AS id
        FROM role_panel_options
        WHERE guild_id = $1
          AND panel_id = $2
      `,
      [guildId, panelId],
    );

    const existingIds = new Set(
      existing.rows.map((row) => row.id),
    );

    const keepIds = data.options
      .filter((option) => option.id !== null)
      .map((option) => option.id);

    if (
      keepIds.some((id) => !existingIds.has(id))
    ) {
      fail(
        'Um dos botões não pertence a este painel de cargos.',
      );
    }

    // Permite trocar posições e cargos entre botões.
    // As restrições são conferidas ao concluir a transação.
    await connection.query(
      `
        SET CONSTRAINTS
          role_panel_options_position_unique,
          role_panel_options_role_unique
        DEFERRED
      `,
    );

    await connection.query(
      `
        DELETE FROM role_panel_options
        WHERE guild_id = $1
          AND panel_id = $2
          AND NOT (id = ANY($3::bigint[]))
      `,
      [guildId, panelId, keepIds],
    );

    for (const option of data.options) {
      if (option.id === null) {
        await insertOption(
          connection,
          guildId,
          panelId,
          option,
        );

        continue;
      }

      await connection.query(
        `
          UPDATE role_panel_options
          SET position = $4,
              label = $5,
              emoji = $6,
              button_style = $7,
              role_id = $8
          WHERE guild_id = $1
            AND panel_id = $2
            AND id = $3
        `,
        [
          guildId,
          panelId,
          option.id,
          option.position,
          option.label,
          option.emoji,
          option.buttonStyle,
          option.roleId,
        ],
      );
    }

    await connection.query(
      `
        UPDATE role_panels
        SET name = $3,
            title = $4,
            description = $5,
            embed_color = $6,
            embed_image_url = $7,
            embed_thumbnail_url = $8,
            embed_footer_text = $9,
            embed_footer_icon_url = $10,
            publish_channel_id = $11,
            selection_mode = $12,
            allow_removal = $13,
            updated_by = $14,
            updated_at = NOW(),
            revision = revision + 1
        WHERE guild_id = $1
          AND id = $2
      `,
      [
        guildId,
        panelId,
        data.name,
        data.title,
        data.description,
        data.embedColor,
        data.embedImageUrl,
        data.embedThumbnailUrl,
        data.embedFooterText,
        data.embedFooterIconUrl,
        data.publishChannelId,
        data.selectionMode,
        data.allowRemoval,
        actorId,
      ],
    );

    const panel = await getRolePanel(
      connection,
      guildId,
      panelId,
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'role.panel.update',
      panel,
    );

    return panel;
  });
}

export async function duplicateRolePanel(
  db,
  {
    guildId,
    actorId,
    panelId,
    expectedRevision,
  },
) {
  validateContext(guildId, actorId, panelId);
  validateRolePanelRevision(expectedRevision);

  return transaction(db, async (connection) => {
    await lockDraft(
      connection,
      guildId,
      panelId,
      expectedRevision,
    );

    const source = await getRolePanel(
      connection,
      guildId,
      panelId,
    );

    const suffix = ' (cópia)';

    const copiedName =
      Array.from(source.name)
        .slice(0, 100 - suffix.length)
        .join('') + suffix;

    const panel = await insertPanel(
      connection,
      guildId,
      actorId,
      {
        ...source,
        name: copiedName,
      },
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'role.panel.duplicate',
      panel,
      {
        sourcePanelId: source.id,
        sourceRevision: source.revision,
      },
    );

    return panel;
  });
}

export async function deleteRolePanel(
  db,
  {
    guildId,
    actorId,
    panelId,
    expectedRevision,
  },
) {
  validateContext(guildId, actorId, panelId);
  validateRolePanelRevision(expectedRevision);

  return transaction(db, async (connection) => {
    await lockDraft(
      connection,
      guildId,
      panelId,
      expectedRevision,
    );

    const panel = await getRolePanel(
      connection,
      guildId,
      panelId,
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'role.panel.delete',
      panel,
    );

    // Os botões são removidos por ON DELETE CASCADE.
    await connection.query(
      `
        DELETE FROM role_panels
        WHERE guild_id = $1
          AND id = $2
      `,
      [guildId, panelId],
    );

    return {
      id: panelId,
      guildId,
      revision: panel.revision,
      deleted: true,
    };
  });
}
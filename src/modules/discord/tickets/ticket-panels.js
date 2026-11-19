import { normalizeTicketEmoji } from '../../../shared/discord/ticket-emojis.js';

const PAGE_SIZE = 25;
const MAX_BIGINT = 9223372036854775807n;

const REQUIRED_PANEL_FIELDS = [
  'name',
  'title',
  'description',
  'embedColor',
  'publishChannelId',
  'ticketCategoryId',
  'staffRoleId',
  'options',
];

const EXTRA_PANEL_FIELDS = [
  'embedImageUrl',
  'embedThumbnailUrl',
  'embedFooterText',
  'embedFooterIconUrl',
];

const PANEL_FIELDS = [
  ...REQUIRED_PANEL_FIELDS,
  ...EXTRA_PANEL_FIELDS,
];

export const ticketPanelDefaults = Object.freeze({
  title: 'Central de atendimento',
  description:
    'Escolha abaixo o tipo de atendimento que você precisa.',
  embedColor: 0x006400,
  embedImageUrl: null,
  embedThumbnailUrl: null,
  embedFooterText: null,
  embedFooterIconUrl: null,
});

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.name = 'TicketPanelError';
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

  return value;
}

function databaseId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{0,18}$/.test(value) ||
    BigInt(value) > MAX_BIGINT
  ) {
    fail(`ID de ${label} inválido.`);
  }

  return value;
}

function cleanText(
  value,
  label,
  maximum,
  required = true,
) {
  if (
    typeof value !== 'string' ||
    value.includes('\u0000')
  ) {
    fail(`${label}: informe um texto válido.`);
  }

  const content = value
    .replace(/\r\n?/g, '\n')
    .trim();

  if (required && !content) {
    fail(`${label}: este campo é obrigatório.`);
  }

  if (content.length > maximum) {
    fail(`${label}: use no máximo ${maximum} caracteres.`);
  }

  return content;
}

function optionalText(value, label, maximum) {
  if (value === null) {
    return null;
  }

  return cleanText(value, label, maximum, false) || null;
}

function imageUrl(value, label) {
  if (value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    fail(`${label}: informe um endereço válido.`);
  }

  const input = value.trim();

  if (!input) {
    return null;
  }

  if (
    input.length > 2048 ||
    /[\u0000-\u0020\u007f]/u.test(input)
  ) {
    fail(
      `${label}: informe um endereço HTTPS válido, sem espaços.`,
    );
  }

  let parsed;

  try {
    parsed = new URL(input);
  } catch {
    fail(`${label}: informe um endereço válido.`);
  }

  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.href.length > 2048
  ) {
    fail(
      `${label}: use um endereço HTTPS válido, sem usuário ou senha.`,
    );
  }

  return parsed.href;
}

function checkFields(value, allowed, label) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some(
      (key) => !allowed.includes(key),
    )
  ) {
    fail(`${label}: os dados enviados são inválidos.`);
  }
}

function validateEmbedContent(data, extras) {
  const total =
    data.title.length +
    data.description.length +
    (extras.embedFooterText?.length ?? 0);

  if (total > 6000) {
    fail(
      'O título, a descrição e o rodapé juntos ' +
      'podem ter no máximo 6000 caracteres.',
    );
  }

  if (
    extras.embedFooterIconUrl &&
    !extras.embedFooterText
  ) {
    fail(
      'Preencha o texto do rodapé para usar um ícone nele.',
    );
  }
}

async function validateDraft(draft, guildId, creating) {
  checkFields(draft, PANEL_FIELDS, 'Painel');

  if (
    !creating &&
    REQUIRED_PANEL_FIELDS.some(
      (field) => !Object.hasOwn(draft, field),
    )
  ) {
    fail(
      'Envie todos os campos do painel antes de salvar.',
    );
  }

  const data = {
    ...ticketPanelDefaults,
    publishChannelId: null,
    ticketCategoryId: null,
    staffRoleId: null,
    options: [],
    ...draft,
  };

  const name = cleanText(
    data.name,
    'Nome do painel',
    100,
  );

  const title = cleanText(
    data.title,
    'Título da mensagem',
    256,
  );

  const description = cleanText(
    data.description,
    'Descrição',
    4096,
    false,
  );

  if (
    !Number.isInteger(data.embedColor) ||
    data.embedColor < 0 ||
    data.embedColor > 0xffffff
  ) {
    fail('Escolha uma cor válida para o painel.');
  }

  if (data.publishChannelId !== null) {
    discordId(
      data.publishChannelId,
      'canal de publicação',
    );
  }

  if (data.ticketCategoryId !== null) {
    discordId(
      data.ticketCategoryId,
      'categoria de tickets',
    );
  }

  if (data.staffRoleId !== null) {
    discordId(data.staffRoleId, 'cargo da equipe');

    if (data.staffRoleId === guildId) {
      fail(
        'O cargo @everyone não pode ser a equipe de atendimento.',
      );
    }
  }

  if (
    data.publishChannelId !== null &&
    data.publishChannelId === data.ticketCategoryId
  ) {
    fail(
      'O canal de publicação e a categoria dos tickets ' +
      'devem ser diferentes.',
    );
  }

  if (
    !Array.isArray(data.options) ||
    data.options.length > 5
  ) {
    fail('Um painel pode ter até cinco botões.');
  }

  const extras = {};

  for (const [key, label] of [
    ['embedImageUrl', 'Imagem principal'],
    ['embedThumbnailUrl', 'Miniatura'],
    ['embedFooterIconUrl', 'Ícone do rodapé'],
  ]) {
    if (creating || Object.hasOwn(draft, key)) {
      extras[key] = imageUrl(data[key], label);
    }
  }

  if (
    creating ||
    Object.hasOwn(draft, 'embedFooterText')
  ) {
    extras.embedFooterText = optionalText(
      data.embedFooterText,
      'Texto do rodapé',
      2048,
    );
  }

  const seen = new Set();

  const preparedOptions = data.options.map(
    (item, index) => {
      const label = `Botão ${index + 1}`;

      checkFields(
        item,
        ['id', 'label', 'emoji', 'buttonStyle'],
        label,
      );

      const id = item.id ?? null;

      if (id !== null) {
        databaseId(id, 'botão');

        if (creating || seen.has(id)) {
          fail(
            'A lista contém um botão inválido ou repetido.',
          );
        }

        seen.add(id);
      }

      const hasStyle = Object.hasOwn(
        item,
        'buttonStyle',
      );

      if (
        hasStyle &&
        (
          !Number.isInteger(item.buttonStyle) ||
          ![1, 2, 3, 4].includes(item.buttonStyle)
        )
      ) {
        fail(
          `${label}: escolha azul, cinza, verde ou vermelho.`,
        );
      }

      return {
        id,
        label: cleanText(item.label, label, 80),
        position: index + 1,
        hasEmoji: Object.hasOwn(item, 'emoji'),
        emoji: item.emoji,
        buttonStyle: hasStyle
          ? item.buttonStyle
          : undefined,
      };
    },
  );

  const options = await Promise.all(
    preparedOptions.map(async (item) => ({
      id: item.id,
      label: item.label,
      position: item.position,
      buttonStyle: item.buttonStyle,
      emoji: item.hasEmoji
        ? await normalizeTicketEmoji(
            item.emoji,
            `Botão ${item.position} — emoji`,
          )
        : undefined,
    })),
  );

  return {
    name,
    title,
    description,
    embedColor: data.embedColor,
    publishChannelId: data.publishChannelId,
    ticketCategoryId: data.ticketCategoryId,
    staffRoleId: data.staffRoleId,
    ...extras,
    options,
  };
}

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
    p.ticket_category_id AS "ticketCategoryId",
    p.staff_role_id AS "staffRoleId",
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
          'label', o.label,
          'emoji', o.emoji,
          'buttonStyle', o.button_style,
          'position', o.position
        )
        ORDER BY o.position
      )
      FROM ticket_panel_options AS o
      WHERE o.guild_id = p.guild_id
        AND o.panel_id = p.id
    ), '[]'::jsonb) AS options
  FROM ticket_panels AS p
`;

export async function getTicketPanel(
  db,
  guildId,
  panelId,
) {
  discordId(guildId, 'servidor');
  databaseId(panelId, 'painel');

  const { rows } = await db.query(
    `${PANEL_SELECT}
     WHERE p.guild_id = $1 AND p.id = $2`,
    [guildId, panelId],
  );

  return rows[0] ?? null;
}

export async function listTicketPanels(
  db,
  guildId,
  beforeId = null,
) {
  discordId(guildId, 'servidor');

  if (beforeId !== null) {
    databaseId(beforeId, 'página');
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
      }),
    ],
  );
}

async function insertOption(
  connection,
  guildId,
  panelId,
  option,
) {
  await connection.query(
    `
      INSERT INTO ticket_panel_options (
        guild_id,
        panel_id,
        position,
        label,
        emoji,
        button_style
      )
      VALUES ($1, $2, $3, $4, $5, $6)
    `,
    [
      guildId,
      panelId,
      option.position,
      option.label,
      option.emoji ?? null,
      option.buttonStyle ?? 1,
    ],
  );
}

export async function createTicketPanel(
  db,
  { guildId, actorId, draft },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');

  const data = await validateDraft(
    draft,
    guildId,
    true,
  );

  validateEmbedContent(data, data);

  return transaction(db, async (connection) => {
    const { rows } = await connection.query(
      `
        INSERT INTO ticket_panels (
          guild_id,
          name,
          title,
          description,
          embed_color,
          publish_channel_id,
          ticket_category_id,
          staff_role_id,
          created_by,
          updated_by,
          embed_image_url,
          embed_thumbnail_url,
          embed_footer_text,
          embed_footer_icon_url
        )
        VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $9,
          $10, $11, $12, $13
        )
        RETURNING id::text AS id
      `,
      [
        guildId,
        data.name,
        data.title,
        data.description,
        data.embedColor,
        data.publishChannelId,
        data.ticketCategoryId,
        data.staffRoleId,
        actorId,
        data.embedImageUrl,
        data.embedThumbnailUrl,
        data.embedFooterText,
        data.embedFooterIconUrl,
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

    const panel = await getTicketPanel(
      connection,
      guildId,
      panelId,
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'ticket.panel.create',
      panel,
    );

    return panel;
  });
}

export async function updateTicketPanel(
  db,
  {
    guildId,
    actorId,
    panelId,
    expectedRevision,
    draft,
  },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');
  databaseId(panelId, 'painel');

  if (
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 1 ||
    expectedRevision >= 2147483647
  ) {
    fail(
      'Versão do painel inválida. Recarregue a página.',
    );
  }

  const data = await validateDraft(
    draft,
    guildId,
    false,
  );

  return transaction(db, async (connection) => {
    const { rows } = await connection.query(
      `
        SELECT
          state,
          revision,
          embed_image_url AS "embedImageUrl",
          embed_thumbnail_url AS "embedThumbnailUrl",
          embed_footer_text AS "embedFooterText",
          embed_footer_icon_url AS "embedFooterIconUrl"
        FROM ticket_panels
        WHERE guild_id = $1 AND id = $2
        FOR UPDATE
      `,
      [guildId, panelId],
    );

    const current = rows[0];

    if (!current) {
      fail(
        'Painel não encontrado neste servidor.',
        404,
      );
    }

    if (current.state !== 'draft') {
      fail(
        'Somente painéis em rascunho podem ser editados nesta etapa.',
        409,
      );
    }

    if (current.revision !== expectedRevision) {
      fail(
        'Outra pessoa alterou este painel. ' +
        'Recarregue antes de salvar.',
        409,
      );
    }

    // Preserva campos novos que editores antigos não enviam.
    const extras = {};

    for (const key of EXTRA_PANEL_FIELDS) {
      extras[key] = Object.hasOwn(data, key)
        ? data[key]
        : current[key];
    }

    validateEmbedContent(data, extras);

    const existing = await connection.query(
      `
        SELECT
          id::text AS id,
          emoji,
          button_style AS "buttonStyle"
        FROM ticket_panel_options
        WHERE guild_id = $1 AND panel_id = $2
      `,
      [guildId, panelId],
    );

    const existingOptions = new Map(
      existing.rows.map((row) => [row.id, row]),
    );

    const keepIds = data.options
      .filter((item) => item.id !== null)
      .map((item) => item.id);

    if (
      keepIds.some(
        (id) => !existingOptions.has(id),
      )
    ) {
      fail(
        'Um dos botões não pertence a este painel.',
      );
    }

    await connection.query(
      'SET CONSTRAINTS ALL DEFERRED',
    );

    await connection.query(
      `
        DELETE FROM ticket_panel_options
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

      const previous = existingOptions.get(option.id);

      const emoji =
        option.emoji === undefined
          ? previous.emoji
          : option.emoji;

      const buttonStyle =
        option.buttonStyle === undefined
          ? previous.buttonStyle
          : option.buttonStyle;

      await connection.query(
        `
          UPDATE ticket_panel_options
          SET position = $4,
              label = $5,
              emoji = $6,
              button_style = $7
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
          emoji,
          buttonStyle,
        ],
      );
    }

    await connection.query(
      `
        UPDATE ticket_panels
        SET name = $3,
            title = $4,
            description = $5,
            embed_color = $6,
            publish_channel_id = $7,
            ticket_category_id = $8,
            staff_role_id = $9,
            updated_by = $10,
            embed_image_url = $11,
            embed_thumbnail_url = $12,
            embed_footer_text = $13,
            embed_footer_icon_url = $14,
            updated_at = NOW(),
            revision = revision + 1
        WHERE guild_id = $1 AND id = $2
      `,
      [
        guildId,
        panelId,
        data.name,
        data.title,
        data.description,
        data.embedColor,
        data.publishChannelId,
        data.ticketCategoryId,
        data.staffRoleId,
        actorId,
        extras.embedImageUrl,
        extras.embedThumbnailUrl,
        extras.embedFooterText,
        extras.embedFooterIconUrl,
      ],
    );

    const panel = await getTicketPanel(
      connection,
      guildId,
      panelId,
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'ticket.panel.update',
      panel,
    );

    return panel;
  });
}

async function lockDraft(
  connection,
  guildId,
  panelId,
  expectedRevision,
) {
  if (
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 1 ||
    expectedRevision > 2147483647
  ) {
    fail(
      'Versão do painel inválida. Recarregue a página.',
    );
  }

  const { rows } = await connection.query(
    `
      SELECT
        state,
        revision,
        published_channel_id,
        published_message_id
      FROM ticket_panels
      WHERE guild_id = $1 AND id = $2
      FOR UPDATE
    `,
    [guildId, panelId],
  );

  const current = rows[0];

  if (!current) {
    fail(
      'Painel não encontrado neste servidor.',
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
}

export async function duplicateTicketPanel(
  db,
  {
    guildId,
    actorId,
    panelId,
    expectedRevision,
  },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');
  databaseId(panelId, 'painel');

  return transaction(db, async (connection) => {
    await lockDraft(
      connection,
      guildId,
      panelId,
      expectedRevision,
    );

    // A cópia começa como rascunho e não herda publicação.
    const { rows } = await connection.query(
      `
        INSERT INTO ticket_panels (
          guild_id,
          name,
          title,
          description,
          embed_color,
          publish_channel_id,
          ticket_category_id,
          staff_role_id,
          created_by,
          updated_by,
          embed_image_url,
          embed_thumbnail_url,
          embed_footer_text,
          embed_footer_icon_url,
          state,
          revision,
          published_channel_id,
          published_message_id
        )
        SELECT
          guild_id,
          left(name, 92) || ' (cópia)',
          title,
          description,
          embed_color,
          publish_channel_id,
          ticket_category_id,
          staff_role_id,
          $3,
          $3,
          embed_image_url,
          embed_thumbnail_url,
          embed_footer_text,
          embed_footer_icon_url,
          'draft',
          1,
          NULL,
          NULL
        FROM ticket_panels
        WHERE guild_id = $1 AND id = $2
        RETURNING id::text AS id
      `,
      [guildId, panelId, actorId],
    );

    const newPanelId = rows[0].id;

    // O banco gera novos IDs para os botões da cópia.
    await connection.query(
      `
        INSERT INTO ticket_panel_options (
          guild_id,
          panel_id,
          position,
          label,
          emoji,
          button_style
        )
        SELECT
          guild_id,
          $3,
          position,
          label,
          emoji,
          button_style
        FROM ticket_panel_options
        WHERE guild_id = $1 AND panel_id = $2
        ORDER BY position
      `,
      [guildId, panelId, newPanelId],
    );

    const panel = await getTicketPanel(
      connection,
      guildId,
      newPanelId,
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'ticket.panel.duplicate',
      panel,
    );

    return panel;
  });
}

export async function deleteTicketPanel(
  db,
  {
    guildId,
    actorId,
    panelId,
    expectedRevision,
  },
) {
  discordId(guildId, 'servidor');
  discordId(actorId, 'usuário');
  databaseId(panelId, 'painel');

  return transaction(db, async (connection) => {
    await lockDraft(
      connection,
      guildId,
      panelId,
      expectedRevision,
    );

    const panel = await getTicketPanel(
      connection,
      guildId,
      panelId,
    );

    await writeAudit(
      connection,
      guildId,
      actorId,
      'ticket.panel.delete',
      panel,
    );

    // Os botões são removidos pela chave estrangeira
    // configurada com ON DELETE CASCADE.
    await connection.query(
      `
        DELETE FROM ticket_panels
        WHERE guild_id = $1 AND id = $2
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
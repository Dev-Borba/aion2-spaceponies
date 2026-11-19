import { mutate } from '../../../db/index.js';
import { shugoEventNames } from '../../../config/shugo.js';

export const shugoEmbedVariables = Object.freeze([
  'evento',
  'horario',
  'tempo_relativo',
  'antecedencia',
  'regiao',
  'duracao',
]);

const acceptedFields = new Set([
  'enabled',
  'color',
  'title',
  'description',
  'authorName',
  'footerText',
  'thumbnailUrl',
  'imageUrl',
  'fields',
  'showTimestamp',
]);

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
}

function validateDiscordId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    fail(`ID de ${label} inválido.`);
  }
}

function validateEventId(eventId) {
  if (
    typeof eventId !== 'string' ||
    !Object.hasOwn(shugoEventNames, eventId)
  ) {
    fail('Evento Shugo desconhecido.');
  }
}

export function createDefaultShugoEmbedTemplate() {
  return {
    enabled: false,
    color: '#006400',
    title: '{evento}',
    description:
      '🔔 Prepare-se! {evento} começa {tempo_relativo}.',
    authorName: 'Mabel • AION 2',
    footerText:
      'Cronograma previsto • Não confirma o evento ao vivo',
    thumbnailUrl: null,
    imageUrl: null,
    fields: [],
    showTimestamp: true,
  };
}

function validateText(value, label, maxLength, required = false) {
  if (typeof value !== 'string' || value.includes('\0')) {
    fail(`${label} inválido.`);
  }

  const text = value.replace(/\r\n?/g, '\n').trim();

  if (required && text.length === 0) {
    fail(`Preencha ${label.toLocaleLowerCase('pt-BR')}.`);
  }

  if (text.length > maxLength) {
    fail(`${label} deve ter até ${maxLength} caracteres.`);
  }

  for (const match of text.matchAll(/\{([a-z_]+)\}/g)) {
    if (!shugoEmbedVariables.includes(match[1])) {
      fail(`Variável não reconhecida: ${match[0]}.`);
    }
  }

  return text;
}

function validateImageUrl(value, label) {
  if (value === null || value === '') {
    return null;
  }

  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    /[\s\u0000-\u001f\u007f]/.test(value)
  ) {
    fail(`${label}: informe um endereço HTTPS válido.`);
  }

  let url;

  try {
    url = new URL(value);
  } catch {
    fail(`${label}: informe um endereço HTTPS válido.`);
  }

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.href.length > 2048
  ) {
    fail(`${label}: informe um endereço HTTPS sem credenciais.`);
  }

  // Apenas armazena o endereço.
  // Este serviço não baixa a imagem.
  return url.href;
}

export function validateShugoEmbedTemplate(input) {
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input)
  ) {
    fail('Modelo de embed inválido.');
  }

  if (
    Object.keys(input).some(
      (key) => !acceptedFields.has(key),
    )
  ) {
    fail('O modelo contém campos não reconhecidos.');
  }

  if (
    typeof input.enabled !== 'boolean' ||
    typeof input.showTimestamp !== 'boolean'
  ) {
    fail('Escolha as opções de personalização e horário.');
  }

  if (
    typeof input.color !== 'string' ||
    !/^#[0-9a-fA-F]{6}$/.test(input.color)
  ) {
    fail('Escolha uma cor válida no formato #006400.');
  }

  if (!Array.isArray(input.fields) || input.fields.length > 25) {
    fail('O embed pode ter até 25 campos extras.');
  }

  const fields = input.fields.map((field, index) => {
    if (
      !field ||
      typeof field !== 'object' ||
      Array.isArray(field) ||
      Object.keys(field).some(
        (key) => !['name', 'value', 'inline'].includes(key),
      ) ||
      typeof field.inline !== 'boolean'
    ) {
      fail(`Campo extra ${index + 1} inválido.`);
    }

    return {
      name: validateText(
        field.name,
        `Nome do campo ${index + 1}`,
        256,
        true,
      ),
      value: validateText(
        field.value,
        `Texto do campo ${index + 1}`,
        1024,
        true,
      ),
      inline: field.inline,
    };
  });

  const template = {
    enabled: input.enabled,
    color: input.color.toUpperCase(),
    title: validateText(input.title, 'Título', 256, true),
    description: validateText(
      input.description,
      'Mensagem',
      4096,
    ),
    authorName: validateText(
      input.authorName,
      'Nome do autor',
      256,
    ),
    footerText: validateText(
      input.footerText,
      'Rodapé',
      2048,
    ),
    thumbnailUrl: validateImageUrl(
      input.thumbnailUrl,
      'Miniatura',
    ),
    imageUrl: validateImageUrl(input.imageUrl, 'Imagem'),
    fields,
    showTimestamp: input.showTimestamp,
  };

  const textLength =
    template.title.length +
    template.description.length +
    template.authorName.length +
    template.footerText.length +
    fields.reduce(
      (total, field) =>
        total + field.name.length + field.value.length,
      0,
    );

  if (textLength > 6000) {
    fail('O texto total do embed deve ter até 6000 caracteres.');
  }

  return template;
}

function mapRow(row) {
  return {
    eventId: row.event_id,
    template: {
      enabled: row.enabled,
      color: row.color,
      title: row.title,
      description: row.description,
      authorName: row.author_name,
      footerText: row.footer_text,
      thumbnailUrl: row.thumbnail_url,
      imageUrl: row.image_url,
      fields: row.fields,
      showTimestamp: row.show_timestamp,
    },
    revision: row.revision,
    updatedAt: row.updated_at,
  };
}

export async function getShugoEmbedTemplate(
  db,
  guildId,
  eventId,
) {
  validateDiscordId(guildId, 'servidor');
  validateEventId(eventId);

  const { rows } = await db.query(
    `
      SELECT *
      FROM shugo_embed_templates
      WHERE guild_id = $1
        AND event_id = $2
    `,
    [guildId, eventId],
  );

  if (rows[0]) {
    return mapRow(rows[0]);
  }

  return {
    eventId,
    template: createDefaultShugoEmbedTemplate(),
    revision: 0,
    updatedAt: null,
  };
}

export async function saveShugoEmbedTemplate(
  db,
  {
    guildId,
    actorId,
    eventId,
    template: input,
    expectedRevision,
  },
) {
  validateDiscordId(guildId, 'servidor');
  validateDiscordId(actorId, 'usuário');
  validateEventId(eventId);

  if (
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0 ||
    expectedRevision >= 2_147_483_647
  ) {
    fail('Versão do modelo inválida. Recarregue a página.');
  }

  const template = validateShugoEmbedTemplate(input);

  let result;

  try {
    result = await mutate(
      db,
      guildId,
      actorId,
      'shugo.embed.configure',
      {
        eventId,
        expectedRevision,
        template,
      },
      `
        INSERT INTO shugo_embed_templates (
          guild_id,
          event_id,
          enabled,
          color,
          title,
          description,
          author_name,
          footer_text,
          thumbnail_url,
          image_url,
          fields,
          show_timestamp,
          updated_by
        )
        SELECT
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11::jsonb, $12, $13
        WHERE
          $14::integer = 0
          OR EXISTS (
            SELECT 1
            FROM shugo_embed_templates
            WHERE guild_id = $1
              AND event_id = $2
              AND revision = $14::integer
          )

        ON CONFLICT (guild_id, event_id)
        DO UPDATE SET
          enabled = EXCLUDED.enabled,
          color = EXCLUDED.color,
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          author_name = EXCLUDED.author_name,
          footer_text = EXCLUDED.footer_text,
          thumbnail_url = EXCLUDED.thumbnail_url,
          image_url = EXCLUDED.image_url,
          fields = EXCLUDED.fields,
          show_timestamp = EXCLUDED.show_timestamp,
          updated_by = EXCLUDED.updated_by,
          revision = shugo_embed_templates.revision + 1,
          updated_at = NOW()
        WHERE shugo_embed_templates.revision = $14::integer

        RETURNING *
      `,
      [
        guildId,
        eventId,
        template.enabled,
        template.color,
        template.title,
        template.description,
        template.authorName,
        template.footerText,
        template.thumbnailUrl,
        template.imageUrl,
        JSON.stringify(template.fields),
        template.showTimestamp,
        actorId,
        expectedRevision,
      ],
    );
  } catch (error) {
    if (error.message === 'Evento não encontrado neste servidor.') {
      fail(
        'Este modelo foi alterado por outra pessoa. ' +
          'Recarregue a página antes de salvar novamente.',
        409,
      );
    }

    throw error;
  }

  return mapRow(result.rows[0]);
}
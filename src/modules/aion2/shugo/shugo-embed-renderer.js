import { EmbedBuilder } from 'discord.js';
import { DateTime } from 'luxon';

import { shugoEventNames } from '../../../config/shugo.js';

import {
  validateShugoEmbedTemplate,
} from './shugo-embed-templates.js';

function fail(message) {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
}

function validateMinutes(value, label, maximum) {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > maximum
  ) {
    fail(`${label} inválida.`);
  }
}

function createVariables({
  eventId,
  startsAt,
  durationMinutes,
  leadMinutes,
}) {
  if (
    typeof eventId !== 'string' ||
    !Object.hasOwn(shugoEventNames, eventId)
  ) {
    fail('Evento Shugo desconhecido.');
  }

  if (
    !DateTime.isDateTime(startsAt) ||
    !startsAt.isValid
  ) {
    fail('Horário do evento inválido.');
  }

  validateMinutes(leadMinutes, 'Antecedência', 120);
  validateMinutes(
    durationMinutes,
    'Duração',
    Number.MAX_SAFE_INTEGER,
  );

  const timestamp = Math.floor(startsAt.toSeconds());

  if (!Number.isSafeInteger(timestamp)) {
    fail('Horário do evento inválido.');
  }

  return {
    evento: shugoEventNames[eventId],
    horario: `<t:${timestamp}:F>`,
    tempo_relativo: `<t:${timestamp}:R>`,
    antecedencia: String(leadMinutes),
    regiao: 'América do Sul (SA)',
    duracao:
      durationMinutes > 0
        ? `${durationMinutes} minutos`
        : 'Não informada',
  };
}

function replaceVariables(text, variables) {
  return text.replace(
    /\{([a-z_]+)\}/g,
    (match, name) =>
      Object.hasOwn(variables, name)
        ? variables[name]
        : match,
  );
}

export function renderShugoEmbedTemplate({
  template: input,
  eventId,
  startsAt,
  durationMinutes = 0,
  leadMinutes = 10,
}) {
  const template = validateShugoEmbedTemplate(input);

  const variables = createVariables({
    eventId,
    startsAt,
    durationMinutes,
    leadMinutes,
  });

  const replace = (text) =>
    replaceVariables(text, variables);

  const rendered = {
    ...template,
    title: replace(template.title),
    description: replace(template.description),
    authorName: replace(template.authorName),
    footerText: replace(template.footerText),
    fields: template.fields.map((field) => ({
      name: replace(field.name),
      value: replace(field.value),
      inline: field.inline,
    })),
  };

  // Confere os limites novamente após expandir as variáveis.
  // Um título curto no editor pode crescer com {evento}.
  return validateShugoEmbedTemplate(rendered);
}

export function createCustomShugoAlertEmbed({
  template,
  eventId,
  startsAt,
  durationMinutes = 0,
  leadMinutes = 10,
  now = DateTime.utc(),
}) {
  if (!DateTime.isDateTime(now) || !now.isValid) {
    fail('Data de geração do embed inválida.');
  }

  const rendered = renderShugoEmbedTemplate({
    template,
    eventId,
    startsAt,
    durationMinutes,
    leadMinutes,
  });

  const embed = new EmbedBuilder()
    .setColor(Number.parseInt(rendered.color.slice(1), 16))
    .setTitle(rendered.title);

  if (rendered.description) {
    embed.setDescription(rendered.description);
  }

  if (rendered.authorName) {
    embed.setAuthor({
      name: rendered.authorName,
    });
  }

  if (rendered.footerText) {
    embed.setFooter({
      text: rendered.footerText,
    });
  }

  if (rendered.thumbnailUrl) {
    embed.setThumbnail(rendered.thumbnailUrl);
  }

  if (rendered.imageUrl) {
    embed.setImage(rendered.imageUrl);
  }

  if (rendered.fields.length > 0) {
    embed.addFields(rendered.fields);
  }

  if (rendered.showTimestamp) {
    embed.setTimestamp(now.toJSDate());
  }

  return embed;
}

export function createShugoEmbedPreview({
  template,
  eventId,
  leadMinutes = 10,
  durationMinutes = 30,
  now = DateTime.utc(),
}) {
  if (!DateTime.isDateTime(now) || !now.isValid) {
    fail('Data da prévia inválida.');
  }

  validateMinutes(leadMinutes, 'Antecedência', 120);

  // Horário fictício apenas para demonstrar a aparência.
  const startsAt = now.plus({
    minutes: leadMinutes,
  });

  const embed = createCustomShugoAlertEmbed({
    template,
    eventId,
    startsAt,
    durationMinutes,
    leadMinutes,
    now,
  });

  return {
    embed: embed.toJSON(),
    example: true,
    startsAt: startsAt.toISO(),
  };
}
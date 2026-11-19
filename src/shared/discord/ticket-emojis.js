import { readFile } from 'node:fs/promises';

const CUSTOM_EMOJI =
  /^<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>$/;

const catalogUrl = new URL(
  '../../web/public/shared/emoji/emoji-test.txt',
  import.meta.url,
);

let catalogPromise;

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.name = 'TicketEmojiError';
  error.statusCode = statusCode;
  throw error;
}

function withoutVariationSelectors(value) {
  return value.replace(/[\uFE0E\uFE0F]/gu, '');
}

function parseCatalog(source) {
  if (
    !source.includes('# emoji-test.txt') ||
    !source.includes('# Version:')
  ) {
    fail(
      'O catálogo de emojis está inválido.',
      503,
    );
  }

  const values = new Set();
  const canonical = new Map();

  for (const line of source.split(/\r?\n/)) {
    const match = line.match(
      /^([0-9A-F ]+)\s*;\s*fully-qualified\s*#/,
    );

    if (!match) {
      continue;
    }

    const codePoints = match[1]
      .trim()
      .split(/\s+/)
      .map((code) => Number.parseInt(code, 16));

    if (
      codePoints.some(
        (code) =>
          !Number.isInteger(code) ||
          code < 0 ||
          code > 0x10ffff ||
          (code >= 0xd800 && code <= 0xdfff),
      )
    ) {
      fail(
        'O catálogo contém dados de emoji inválidos.',
        503,
      );
    }

    const emoji = String.fromCodePoint(...codePoints);

    values.add(emoji);

    canonical.set(
      withoutVariationSelectors(emoji),
      emoji,
    );
  }

  if (values.size < 1000) {
    fail(
      'O catálogo de emojis está incompleto.',
      503,
    );
  }

  return {
    values,
    canonical,
  };
}

async function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      let source;

      try {
        source = await readFile(catalogUrl, 'utf8');
      } catch {
        fail(
          'O catálogo de emojis não está disponível. ' +
          'Confira o arquivo emoji-test.txt e reconstrua o serviço web.',
          503,
        );
      }

      return parseCatalog(source);
    })().catch((error) => {
      catalogPromise = null;
      throw error;
    });
  }

  return catalogPromise;
}

export async function normalizeTicketEmoji(
  value,
  label = 'Emoji do botão',
) {
  if (value === null) {
    return null;
  }

  if (typeof value !== 'string') {
    fail(`${label}: informe um emoji válido.`);
  }

  const emoji = value.trim();

  if (!emoji) {
    return null;
  }

  if (
    emoji.length > 128 ||
    emoji.includes('\u0000')
  ) {
    fail(`${label}: o emoji informado é inválido.`);
  }

  // A API de tickets confere se o personalizado
  // está disponível para a Mabel no servidor.
  if (CUSTOM_EMOJI.test(emoji)) {
    return emoji;
  }

  // Usa o mesmo catálogo disponibilizado ao seletor.
  const catalog = await loadCatalog();

  if (catalog.values.has(emoji)) {
    return emoji;
  }

  // Converte formas sem seletor de apresentação
  // para a sequência completa do catálogo.
  const canonical = catalog.canonical.get(
    withoutVariationSelectors(emoji),
  );

  if (canonical) {
    return canonical;
  }

  fail(
    `${label}: escolha um único emoji do catálogo ` +
    'ou um emoji personalizado disponível no servidor.',
  );
}
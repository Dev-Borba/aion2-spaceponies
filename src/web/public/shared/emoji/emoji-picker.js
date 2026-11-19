const PAGE_SIZE = 120;

const CUSTOM_EMOJI =
  /^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;

const CATEGORY_NAMES = {
  'Smileys & Emotion': 'Carinhas e emoções',
  'People & Body': 'Pessoas e corpo',
  'Component': 'Componentes',
  'Animals & Nature': 'Animais e natureza',
  'Food & Drink': 'Comidas e bebidas',
  'Travel & Places': 'Viagens e lugares',
  'Activities': 'Atividades',
  'Objects': 'Objetos',
  'Symbols': 'Símbolos',
  'Flags': 'Bandeiras',
};

const CATEGORY_KEYWORDS = {
  'Smileys & Emotion':
    'rosto cara sorriso feliz triste amor coração sentimento',
  'People & Body':
    'pessoa gente corpo mão gesto profissão família pele',
  'Animals & Nature':
    'animal bicho planta flor árvore natureza',
  'Food & Drink':
    'comida bebida fruta alimento',
  'Travel & Places':
    'viagem transporte carro lugar cidade',
  'Activities':
    'atividade jogo esporte festa prêmio',
  'Objects':
    'objeto ferramenta suporte atendimento computador',
  'Symbols':
    'símbolo sinal seta número',
  'Flags':
    'bandeira país',
};

let catalogPromise;
let stylesheetPromise;

function node(tag, className = '', content) {
  const item = document.createElement(tag);
  item.className = className;

  if (content !== undefined) {
    item.textContent = content;
  }

  return item;
}

function makeButton(label, className) {
  const item = node('button', className, label);
  item.type = 'button';
  return item;
}

function normalize(value) {
  return String(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

function withoutVariationSelectors(value) {
  return value.replace(/[\uFE0E\uFE0F]/gu, '');
}

function ensureStyles() {
  if (stylesheetPromise) {
    return stylesheetPromise;
  }

  stylesheetPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(
      'link[data-mabel-emoji-picker]',
    );

    if (existing?.sheet) {
      resolve();
      return;
    }

    const link = existing ?? document.createElement('link');

    link.addEventListener('load', () => resolve(), {
      once: true,
    });

    link.addEventListener(
      'error',
      () => {
        link.remove();
        reject(
          new Error(
            'Não foi possível carregar a aparência do seletor.',
          ),
        );
      },
      { once: true },
    );

    if (!existing) {
      link.rel = 'stylesheet';
      link.href = '/emoji-picker.css';
      link.dataset.mabelEmojiPicker = 'true';
      document.head.append(link);
    }
  }).catch((error) => {
    stylesheetPromise = null;
    throw error;
  });

  return stylesheetPromise;
}

function parseCatalog(source) {
  if (
    !source.includes('# emoji-test.txt') ||
    !source.includes('# Version:')
  ) {
    throw new Error('O catálogo de emojis recebido é inválido.');
  }

  const entries = [];
  const seen = new Set();
  let group = '';
  let subgroup = '';

  for (const line of source.split(/\r?\n/)) {
    if (line.startsWith('# group:')) {
      group = line.slice('# group:'.length).trim();
      continue;
    }

    if (line.startsWith('# subgroup:')) {
      subgroup = line.slice('# subgroup:'.length).trim();
      continue;
    }

    const match = line.match(
      /^([0-9A-F ]+)\s*;\s*fully-qualified\s*#\s*(\S+)\s+E[\d.]+\s+(.+)$/u,
    );

    if (!match) continue;

    const value = String.fromCodePoint(
      ...match[1]
        .trim()
        .split(/\s+/)
        .map((code) => Number.parseInt(code, 16)),
    );

    if (seen.has(value)) continue;
    seen.add(value);

    const categoryName = CATEGORY_NAMES[group] ?? group;
    const name = match[3].trim();

    entries.push({
      value,
      name,
      category: group,
      categoryName,
      search: normalize(
        [
          name,
          group,
          subgroup,
          categoryName,
          CATEGORY_KEYWORDS[group] ?? '',
          value,
        ].join(' '),
      ),
      custom: false,
    });
  }

  if (entries.length < 1000) {
    throw new Error(
      'O catálogo de emojis está incompleto. Confira emoji-test.txt.',
    );
  }

  return {
    entries,
    values: new Set(entries.map((item) => item.value)),
    canonical: new Map(
      entries.map((item) => [
        withoutVariationSelectors(item.value),
        item.value,
      ]),
    ),
  };
}

export async function loadEmojiCatalog() {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      const response = await fetch('/emoji-test.txt', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(20_000),
      });

      if (!response.ok) {
        throw new Error(
          'Não foi possível carregar /emoji-test.txt.',
        );
      }

      return parseCatalog(await response.text());
    })().catch((error) => {
      catalogPromise = null;
      throw error;
    });
  }

  return catalogPromise;
}

function normalizeServerEmojis(emojis) {
  if (!Array.isArray(emojis)) return [];

  const result = [];
  const seen = new Set();

  for (const emoji of emojis) {
    if (
      !emoji ||
      typeof emoji.value !== 'string'
    ) {
      continue;
    }

    const match = CUSTOM_EMOJI.exec(emoji.value);

    if (
      !match ||
      match[3] !== emoji.id ||
      match[2] !== emoji.name ||
      Boolean(match[1]) !== emoji.animated ||
      seen.has(emoji.id)
    ) {
      continue;
    }

    seen.add(emoji.id);

    result.push({
      value: emoji.value,
      name: emoji.name,
      category: 'server',
      categoryName: 'Emojis do servidor',
      custom: true,
      imageUrl:
        `https://cdn.discordapp.com/emojis/${emoji.id}.` +
        `${emoji.animated ? 'gif' : 'png'}`,
      search: normalize(
        `${emoji.name} servidor personalizado ${emoji.value}`,
      ),
    });
  }

  return result;
}

function renderEmoji(container, value) {
  const match = CUSTOM_EMOJI.exec(value ?? '');

  if (!match) {
    container.append(
      node('span', '', value || '☺'),
    );

    return;
  }

  const image = node('img');
  image.alt = `:${match[2]}:`;
  image.width = 26;
  image.height = 26;
  image.loading = 'lazy';
  image.referrerPolicy = 'no-referrer';

  image.src =
    `https://cdn.discordapp.com/emojis/${match[3]}.` +
    `${match[1] ? 'gif' : 'png'}`;

  image.addEventListener(
    'error',
    () => {
      image.replaceWith(
        node('span', '', `:${match[2]}:`),
      );
    },
    { once: true },
  );

  container.append(image);
}

export function createEmojiPicker({
  value = null,
  emojis = [],
  onChange,
} = {}) {
  const root = node('div');
  const trigger = makeButton(
    '',
    'mabel-emoji-trigger',
  );

  const dialog = node('dialog', 'mabel-emoji-dialog');

  const uniqueId = crypto.randomUUID();
  dialog.id = `emoji-dialog-${uniqueId}`;
  dialog.setAttribute(
    'aria-labelledby',
    `emoji-title-${uniqueId}`,
  );

  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', dialog.id);
  trigger.setAttribute('aria-expanded', 'false');

  const header = node('div', 'mabel-emoji-header');
  const heading = node(
    'h2',
    'mabel-emoji-heading',
    'Escolher emoji',
  );

  heading.id = `emoji-title-${uniqueId}`;

  const close = makeButton('×', 'mabel-emoji-close');
  close.setAttribute('aria-label', 'Fechar seletor de emojis');

  header.append(heading, close);

  const tools = node('div', 'mabel-emoji-tools');

  const search = node('input', 'mabel-emoji-search');
  search.type = 'search';
  search.id = `emoji-search-${uniqueId}`;
  search.placeholder = 'Buscar por nome, categoria ou emoji…';
  search.autocomplete = 'off';
  search.maxLength = 100;

  const searchLabel = node(
    'label',
    'mabel-emoji-label',
    'Buscar emoji',
  );

  searchLabel.htmlFor = search.id;

  const category = node('select', 'mabel-emoji-category');
  category.id = `emoji-category-${uniqueId}`;

  const categoryLabel = node(
    'label',
    'mabel-emoji-label',
    'Categoria',
  );

  categoryLabel.htmlFor = category.id;

  tools.append(
    searchLabel,
    search,
    categoryLabel,
    category,
  );

  const status = node('p', 'mabel-emoji-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const choices = node('div', 'mabel-emoji-grid');
  choices.setAttribute('aria-label', 'Emojis disponíveis');

  const more = makeButton(
    'Mostrar mais emojis',
    'mabel-emoji-more',
  );

  more.hidden = true;

  const footer = node('div', 'mabel-emoji-footer');

  const manualLabel = node(
    'label',
    'mabel-emoji-label',
    'Ou cole um emoji',
  );

  const manualRow = node('div', 'mabel-emoji-manual-row');
  const manual = node('input', 'mabel-emoji-manual');

  manual.type = 'text';
  manual.id = `emoji-manual-${uniqueId}`;
  manual.maxLength = 128;
  manual.placeholder = '🎫 ou <:nome:ID>';
  manual.spellcheck = false;

  manualLabel.htmlFor = manual.id;

  const apply = makeButton(
    'Usar emoji',
    'mabel-emoji-apply',
  );

  const clear = makeButton(
    'Remover emoji',
    'mabel-emoji-clear',
  );

  const errorBox = node('p', 'mabel-emoji-error');
  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;

  const note = node(
    'p',
    'mabel-emoji-note',
    'Os emojis padrão usam a aparência disponível no seu sistema. ' +
    'Os nomes do catálogo estão em inglês; as categorias estão em português. ' +
    'As variações de tom de pele aparecem na grade.',
  );

  manualRow.append(manual, apply);

  footer.append(
    manualLabel,
    manualRow,
    errorBox,
    clear,
    note,
  );

  dialog.append(
    header,
    tools,
    status,
    choices,
    more,
    footer,
  );

  root.append(trigger, dialog);

  let selected = value || null;
  let serverEntries = normalizeServerEmojis(emojis);
  let catalog = null;
  let visibleCount = PAGE_SIZE;
  let destroyed = false;

  function disabled() {
    return (
      destroyed ||
      trigger.disabled ||
      trigger.matches(':disabled')
    );
  }

  function updateTrigger() {
    trigger.replaceChildren();
    renderEmoji(trigger, selected);

    trigger.append(
      node(
        'span',
        '',
        selected ? 'Alterar emoji' : 'Selecionar emoji',
      ),
    );
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function updateCategories() {
    const previous = category.value;
    const items = [
      new Option('Todos os emojis', 'all'),
      new Option('Emojis do servidor', 'server'),
    ];

    const categories = new Map();

    for (const item of catalog?.entries ?? []) {
      categories.set(item.category, item.categoryName);
    }

    for (const [key, label] of categories) {
      items.push(new Option(label, key));
    }

    category.replaceChildren(...items);

    category.value = items.some(
      (option) => option.value === previous,
    )
      ? previous
      : 'all';
  }

  function choose(nextValue) {
    if (disabled()) return;

    selected = nextValue || null;
    updateTrigger();
    dialog.close();

    onChange?.(selected);
  }

  function renderResults() {
    if (destroyed) return;

    const terms = normalize(search.value)
      .split(/\s+/)
      .filter(Boolean);

    const allEntries = [
      ...serverEntries,
      ...(catalog?.entries ?? []),
    ];

    const filtered = allEntries.filter((item) => {
      const matchesCategory =
        category.value === 'all' ||
        item.category === category.value;

      return (
        matchesCategory &&
        terms.every((term) => item.search.includes(term))
      );
    });

    const fragment = document.createDocumentFragment();

    for (const item of filtered.slice(0, visibleCount)) {
      const choice = makeButton(
        '',
        'mabel-emoji-choice',
      );

      choice.title = item.name;
      choice.setAttribute('aria-label', item.name);
      choice.setAttribute(
        'aria-pressed',
        String(item.value === selected),
      );

      renderEmoji(choice, item.value);

      choice.addEventListener('click', () => {
        choose(item.value);
      });

      fragment.append(choice);
    }

    if (!filtered.length) {
      fragment.append(
        node(
          'p',
          'mabel-emoji-empty',
          'Nenhum emoji encontrado.',
        ),
      );
    }

    choices.replaceChildren(fragment);

    status.textContent =
      `${filtered.length} emoji(s) encontrado(s). ` +
      `${Math.min(visibleCount, filtered.length)} exibido(s).`;

    more.hidden = visibleCount >= filtered.length;
  }

  function resetResults() {
    visibleCount = PAGE_SIZE;
    choices.scrollTop = 0;
    renderResults();
  }

  async function open() {
    if (disabled() || dialog.open) return;

    try {
      await ensureStyles();
    } catch (error) {
      window.alert(error.message);
      return;
    }

    if (disabled() || !trigger.isConnected) return;
    if (dialog.open) return;

    manual.value = selected ?? '';
    errorBox.hidden = true;
    search.value = '';

    updateCategories();
    category.value = 'all';
    visibleCount = PAGE_SIZE;

    dialog.showModal();
    trigger.setAttribute('aria-expanded', 'true');

    renderResults();
    search.focus();

    if (catalog) return;

    status.textContent = 'Carregando catálogo completo…';

    try {
      const result = await loadEmojiCatalog();

      if (destroyed) return;

      catalog = result;
      updateCategories();

      if (dialog.open) {
        resetResults();
      }
    } catch (error) {
      if (destroyed || !dialog.open) return;

      renderResults();
      showError(
        `${error.message} Os emojis do servidor continuam disponíveis.`,
      );
    }
  }

  async function applyManual() {
    if (disabled()) return;

    const input = manual.value.trim();

    if (!input) {
      choose(null);
      return;
    }

    const customMatch = CUSTOM_EMOJI.exec(input);

    if (customMatch) {
      const available = serverEntries.find(
        (item) => item.value === input,
      );

      if (!available) {
        showError(
          'Esse emoji personalizado não está disponível na lista deste servidor.',
        );
        return;
      }

      choose(available.value);
      return;
    }

    errorBox.hidden = true;
    apply.disabled = true;

    try {
      catalog ??= await loadEmojiCatalog();

      if (disabled() || !dialog.open) return;

      const canonical = catalog.values.has(input)
        ? input
        : catalog.canonical.get(
            withoutVariationSelectors(input),
          );

      if (!canonical) {
        showError(
          'Cole um único emoji presente no catálogo.',
        );
        return;
      }

      choose(canonical);
    } catch (error) {
      showError(error.message);
    } finally {
      apply.disabled = false;
    }
  }

  trigger.addEventListener('click', () => void open());

  close.addEventListener('click', () => {
    dialog.close();
  });

  dialog.addEventListener('close', () => {
    trigger.setAttribute('aria-expanded', 'false');

    if (trigger.isConnected && !disabled()) {
      trigger.focus();
    }
  });

  // Impede Enter nos campos da janela de enviar o painel.
  dialog.addEventListener('keydown', (event) => {
    if (
      event.key === 'Enter' &&
      event.target instanceof HTMLInputElement
    ) {
      event.preventDefault();

      if (event.target === manual) {
        void applyManual();
      }
    }
  });

  search.addEventListener('input', resetResults);
  category.addEventListener('change', resetResults);

  more.addEventListener('click', () => {
    visibleCount += PAGE_SIZE;
    renderResults();
  });

  apply.addEventListener('click', () => {
    void applyManual();
  });

  clear.addEventListener('click', () => {
    choose(null);
  });

  updateTrigger();
  updateCategories();

  return {
    element: root,

    getValue() {
      return selected;
    },

    setValue(nextValue) {
      selected = nextValue || null;
      manual.value = selected ?? '';
      updateTrigger();

      if (dialog.open) {
        renderResults();
      }
    },

    setDisabled(nextDisabled) {
      trigger.disabled = Boolean(nextDisabled);

      if (trigger.disabled && dialog.open) {
        dialog.close();
      }
    },

    setEmojis(nextEmojis) {
      serverEntries = normalizeServerEmojis(nextEmojis);

      if (dialog.open) {
        resetResults();
      }
    },

    destroy() {
      destroyed = true;

      if (dialog.open) {
        dialog.close();
      }

      root.remove();
    },
  };
}
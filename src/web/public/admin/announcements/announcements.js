const FIELDS = [
  'name',
  'publishChannelId',
  'messageContent',
  'embedEnabled',
  'embedTitle',
  'embedDescription',
  'embedColor',
  'embedImageUrl',
  'embedThumbnailUrl',
  'embedFooterText',
  'embedFooterIconUrl',
];

const OPTIONAL = new Set([
  'publishChannelId',
  'embedImageUrl',
  'embedThumbnailUrl',
  'embedFooterText',
  'embedFooterIconUrl',
]);

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function node(tag, className = '', text) {
  const item = document.createElement(tag);
  item.className = className;

  if (text !== undefined) {
    item.textContent = text;
  }

  return item;
}

function button(
  text,
  className = 'button button-outline',
) {
  const item = node('button', className, text);
  item.type = 'button';
  return item;
}

function isId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function isRecordId(value) {
  return (
    typeof value === 'string' &&
    /^[1-9]\d{0,18}$/.test(value) &&
    BigInt(value) <= 9223372036854775807n
  );
}

function safeUrl(value) {
  if (
    typeof value !== 'string' ||
    !value.trim()
  ) {
    return null;
  }

  const trimmed = value.trim();

  try {
    const url = new URL(trimmed);

    return (
      url.protocol === 'https:' &&
      url.hostname &&
      !url.username &&
      !url.password &&
      !/[\s\p{Cc}]/u.test(trimmed)
    )
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function validSettings(value) {
  return (
    value &&
    typeof value === 'object' &&
    [
      'name',
      'messageContent',
      'embedTitle',
      'embedDescription',
    ].every(
      (key) => typeof value[key] === 'string',
    ) &&
    typeof value.embedEnabled === 'boolean' &&
    Number.isInteger(value.embedColor) &&
    value.embedColor >= 0 &&
    value.embedColor <= 0xffffff &&
    (
      value.publishChannelId === null ||
      isId(value.publishChannelId)
    ) &&
    (
      value.embedFooterText === null ||
      typeof value.embedFooterText === 'string'
    ) &&
    [
      'embedImageUrl',
      'embedThumbnailUrl',
      'embedFooterIconUrl',
    ].every(
      (key) =>
        value[key] === null ||
        Boolean(safeUrl(value[key])),
    )
  );
}

function validAnnouncement(value, guildId) {
  return (
    validSettings(value) &&
    isRecordId(value.id) &&
    value.guildId === guildId &&
    Number.isSafeInteger(value.revision) &&
    value.revision >= 1 &&
    [
      'draft',
      'published',
      'archived',
    ].includes(value.state) &&
    [
      value.publishedChannelId,
      value.publishedMessageId,
    ].every(
      (id) => id === null || isId(id),
    ) &&
    (
      (value.publishedChannelId === null) ===
      (value.publishedMessageId === null)
    )
  );
}

function editable(value) {
  return (
    value.state === 'draft' &&
    value.publishedChannelId === null &&
    value.publishedMessageId === null
  );
}

function pick(value) {
  return Object.fromEntries(
    FIELDS.map(
      (key) => [key, value[key]],
    ),
  );
}

function normalized(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,

    headers: {
      Accept: 'application/json',
      ...options.headers,
    },

    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });

  const data = await response
    .json()
    .catch(() => null);

  if (!response.ok || !data) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'O servidor não confirmou a solicitação.',
    );

    error.statusCode = response.status;
    throw error;
  }

  return data;
}

let stylePromise;

function loadStyles() {
  if (stylePromise) return stylePromise;

  stylePromise = new Promise((resolve, reject) => {
    let link = document.querySelector(
      'link[data-mabel-announcements]',
    );

    if (link?.sheet) {
      resolve();
      return;
    }

    const fresh = !link;

    if (!link) {
      link = node('link');
      link.rel = 'stylesheet';
      link.href = '/announcements.css';
      link.dataset.mabelAnnouncements = 'true';
    }

    let timer;

    const finish = (error) => {
      clearTimeout(timer);

      link.removeEventListener('load', loaded);
      link.removeEventListener('error', failed);

      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };

    const loaded = () => finish();

    const failed = () => finish(
      new Error(
        'Não foi possível carregar o visual de Anúncios. Recarregue a página.',
      ),
    );

    link.addEventListener('load', loaded);
    link.addEventListener('error', failed);

    timer = setTimeout(failed, 15_000);

    if (fresh) {
      document.head.append(link);
    }
  });

  return stylePromise;
}

export async function initializeAnnouncements({
  guildId,
  onSessionExpired = () => {},
}) {
  const section = document.getElementById(
    'mensagens',
  );

  if (
    !section ||
    section.dataset.announcementsInitialized
  ) {
    return;
  }

  section.dataset.announcementsInitialized = 'true';

  const heading = node(
    'div',
    'dashboard-section-heading',
  );

  const headingText = node('div');

  const title = node(
    'h2',
    '',
    'Anúncios',
  );

  title.id = 'messages-title';

  headingText.append(
    node('p', 'eyebrow', 'MENSAGENS'),
    title,
    node(
      'p',
      'dashboard-description',
      'Prepare anúncios com mensagem e embed para os canais do servidor.',
    ),
  );

  heading.append(headingText);

  const status = node(
    'p',
    '',
    'Carregando anúncios…',
  );

  status.setAttribute('role', 'status');

  const errorBox = node(
    'p',
    'dashboard-notice dashboard-notice-error',
  );

  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;

  section.replaceChildren(
    heading,
    status,
    errorBox,
  );

  try {
    await loadStyles();
  } catch (error) {
    status.textContent =
      'Anúncios indisponíveis.';

    errorBox.textContent = error.message;
    errorBox.hidden = false;
    return;
  }

  const root = node(
    'div',
    'announcement-module',
  );

  section.append(root);

  const base = '/api/dashboard/announcements';
  const records = new Map();
  const controls = {};

  let channels = [];
  let categories = [];
  let defaults = null;
  let csrfToken = null;
  let nextBefore = null;

  let busy = false;
  let ready = false;
  let stale = false;
  let sessionDead = false;

  let editorOpen = false;
  let currentId = null;
  let currentRevision = null;
  let baseline = null;
  let previewTimer;

  const list = node(
    'section',
    'mabel-panel-list',
  );

  list.setAttribute(
    'aria-label',
    'Lista de anúncios',
  );

  const toolbar = node(
    'div',
    'mabel-panel-list__toolbar',
  );

  const searchField = node(
    'div',
    'mabel-panel-list__search-field',
  );

  const searchLabel = node(
    'label',
    'mabel-panel-list__search-label',
    'Buscar nos anúncios carregados',
  );

  const search = node(
    'input',
    'mabel-panel-list__search',
  );

  search.id = 'announcements-search';
  search.type = 'search';
  search.maxLength = 100;
  search.placeholder =
    'Digite o nome do anúncio ou do canal…';

  searchLabel.htmlFor = search.id;
  searchField.append(searchLabel, search);

  const count = node(
    'p',
    'mabel-panel-list__count',
  );

  count.setAttribute('role', 'status');
  toolbar.append(searchField, count);

  const create = button(
    '',
    'mabel-panel-list__create',
  );

  const plus = node(
    'span',
    'mabel-panel-list__plus',
    '+',
  );

  plus.setAttribute('aria-hidden', 'true');

  create.append(
    plus,
    node('span', '', 'Criar anúncio'),
  );

  const items = node(
    'div',
    'mabel-panel-list__items',
  );

  const footer = node(
    'div',
    'mabel-panel-list__footer',
  );

  const more = button('Carregar mais');
  const refresh = button('Atualizar lista');

  footer.append(more, refresh);

  list.append(
    toolbar,
    create,
    items,
    footer,
  );

  const editor = node(
    'div',
    'announcement-editor',
  );

  editor.hidden = true;

  const card = node(
    'article',
    'announcement-card',
  );

  const editorTitle = node(
    'h3',
    '',
    'Novo anúncio',
  );

  const form = node(
    'form',
    'announcement-form',
  );

  const fields = node(
    'fieldset',
    'announcement-form__fields',
  );

  fields.append(
    node(
      'legend',
      'announcement-form__legend',
      'Configuração do anúncio',
    ),
  );

  const result = node(
    'p',
    'announcement-save-status',
  );

  result.setAttribute('role', 'status');

  function addControl(
    parent,
    key,
    label,
    {
      type = 'text',
      multiline = false,
      maxLength,
      required = false,
    } = {},
  ) {
    const wrapper = node(
      'div',
      'announcement-field',
    );

    const control = node(
      multiline
        ? 'textarea'
        : type === 'select'
          ? 'select'
          : 'input',
    );

    if (!multiline && type !== 'select') {
      control.type = type;
    }

    control.id = `announcement-${key}`;
    control.name = key;
    control.required = required;

    if (maxLength) {
      control.maxLength = maxLength;
    }

    if (type === 'url') {
      control.placeholder =
        'https://exemplo.com/imagem.png';
    }

    const labelNode = node(
      'label',
      '',
      label,
    );

    labelNode.htmlFor = control.id;

    wrapper.append(labelNode, control);
    parent.append(wrapper);

    controls[key] = control;

    return control;
  }

  function group(label, open = false) {
    const details = node(
      'details',
      'announcement-group',
    );

    details.open = open;

    const body = node(
      'div',
      'announcement-group__body',
    );

    details.append(
      node('summary', '', label),
      body,
    );

    fields.append(details);

    return body;
  }

  addControl(
    fields,
    'name',
    'Nome do anúncio no site',
    {
      maxLength: 100,
      required: true,
    },
  );

  controls.name.placeholder =
    'Ex.: Recrutamento da legião';

  addControl(
    fields,
    'publishChannelId',
    'Canal para futura publicação',
    { type: 'select' },
  );

  fields.append(
    node(
      'p',
      'announcement-help',
      'Nesta etapa, o anúncio será salvo somente como rascunho no dashboard.',
    ),
  );

  const messageGroup = group(
    'Mensagem',
    true,
  );

  addControl(
    messageGroup,
    'messageContent',
    'Texto fora da embed',
    {
      multiline: true,
      maxLength: 2000,
    },
  );

  const embedGroup = group(
    'Embed',
    true,
  );

  const toggle = node(
    'label',
    'announcement-toggle',
  );

  const enabled = node('input');
  enabled.type = 'checkbox';
  enabled.name = 'embedEnabled';

  controls.embedEnabled = enabled;

  toggle.append(
    enabled,
    node(
      'span',
      '',
      'Usar embed neste anúncio',
    ),
  );

  embedGroup.append(toggle);

  addControl(
    embedGroup,
    'embedTitle',
    'Título',
    { maxLength: 256 },
  );

  addControl(
    embedGroup,
    'embedDescription',
    'Descrição',
    {
      multiline: true,
      maxLength: 4096,
    },
  ).classList.add('announcement-description');

  const color = addControl(
    embedGroup,
    'embedColor',
    'Cor da embed',
    { type: 'color' },
  );

  const colorRow = node(
    'div',
    'announcement-color-row',
  );

  const colorValue = node(
    'output',
    'announcement-color-value',
  );

  colorValue.htmlFor = color.id;

  color.before(colorRow);
  colorRow.append(color, colorValue);

  const imagesGroup = group('Imagens');

  addControl(
    imagesGroup,
    'embedImageUrl',
    'URL da imagem principal',
    {
      type: 'url',
      maxLength: 2048,
    },
  );

  addControl(
    imagesGroup,
    'embedThumbnailUrl',
    'URL da miniatura',
    {
      type: 'url',
      maxLength: 2048,
    },
  );

  imagesGroup.append(
    node(
      'p',
      'announcement-help',
      'Use links HTTPS. As imagens são carregadas pelo navegador ao atualizar a prévia.',
    ),
  );

  const footerGroup = group('Rodapé');

  addControl(
    footerGroup,
    'embedFooterText',
    'Texto do rodapé',
    { maxLength: 2048 },
  );

  addControl(
    footerGroup,
    'embedFooterIconUrl',
    'URL do ícone do rodapé',
    {
      type: 'url',
      maxLength: 2048,
    },
  );

  const actions = node(
    'div',
    'announcement-actions',
  );

  const save = button(
    'Salvar rascunho',
    'button button-primary',
  );

  save.type = 'submit';

  const close = button(
    'Voltar para a lista',
  );

  actions.append(save, close);
  fields.append(actions);

  form.append(fields, result);
  card.append(editorTitle, form);

  const previewCard = node(
    'article',
    'announcement-card announcement-preview-card',
  );

  const preview = node(
    'div',
    'announcement-preview',
  );

  preview.setAttribute(
    'aria-label',
    'Prévia ilustrativa do anúncio',
  );

  previewCard.append(
    node(
      'p',
      'announcement-preview-label',
      'PRÉVIA',
    ),

    node(
      'h3',
      '',
      'Aparência do anúncio',
    ),

    preview,

    node(
      'p',
      'announcement-help announcement-preview-note',
      'Prévia ilustrativa. O Discord pode apresentar o Markdown e as imagens de forma diferente.',
    ),
  );

  editor.append(card, previewCard);
  root.append(list, editor);

  function url(
    id = null,
    duplicate = false,
    before = null,
  ) {
    const suffix = id
      ? `/${id}${duplicate ? '/duplicate' : ''}`
      : '';

    const query = new URLSearchParams({
      guild_id: guildId,
    });

    if (before !== null) {
      query.set('before', before);
    }

    return `${base}${suffix}?${query}`;
  }

  function collect() {
    return Object.fromEntries(
      FIELDS.map((key) => {
        const control = controls[key];

        const value =
          key === 'embedEnabled'
            ? control.checked
            : key === 'embedColor'
              ? Number.parseInt(
                  control.value.slice(1),
                  16,
                )
              : OPTIONAL.has(key)
                ? control.value.trim() || null
                : control.value;

        return [key, value];
      }),
    );
  }

  function dirty() {
    return (
      editorOpen &&
      baseline !== null &&
      JSON.stringify(collect()) !== baseline
    );
  }

  function fill(value) {
    const select = controls.publishChannelId;

    select.replaceChildren(
      new Option('Escolher depois', ''),
    );

    const groups = new Map(
      categories.map((category) => {
        const item = node('optgroup');
        item.label = category.name;
        return [category.id, item];
      }),
    );

    const others = node('optgroup');
    others.label = 'Outros canais';

    for (const channel of channels) {
      (
        groups.get(channel.parentId) ??
        others
      ).append(
        new Option(
          `# ${channel.name}`,
          channel.id,
        ),
      );
    }

    for (
      const item of
      [...groups.values(), others]
    ) {
      if (item.children.length) {
        select.append(item);
      }
    }

    if (
      value.publishChannelId &&
      !channels.some(
        (item) =>
          item.id === value.publishChannelId,
      )
    ) {
      select.append(
        new Option(
          `Canal indisponível (${value.publishChannelId}) — escolha outro`,
          value.publishChannelId,
        ),
      );
    }

    for (const key of FIELDS) {
      const control = controls[key];

      if (key === 'embedEnabled') {
        control.checked = value[key];
      } else if (key === 'embedColor') {
        control.value =
          `#${value[key]
            .toString(16)
            .padStart(6, '0')}`;
      } else {
        control.value = value[key] ?? '';
      }
    }

    baseline = JSON.stringify(collect());
    renderPreview();
  }

  function previewImage(
    parent,
    value,
    className,
    alt,
  ) {
    const src = safeUrl(value);
    if (!src) return;

    const image = node('img', className);

    image.alt = alt;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';

    image.addEventListener(
      'error',
      () => image.remove(),
      { once: true },
    );

    image.src = src;
    parent.append(image);
  }

  function renderPreview() {
    clearTimeout(previewTimer);

    const value = collect();

    colorValue.textContent =
      controls.embedColor.value.toUpperCase();

    const fragment =
      document.createDocumentFragment();

    if (value.messageContent.trim()) {
      fragment.append(
        node(
          'p',
          'announcement-preview__content',
          value.messageContent,
        ),
      );
    }

    if (value.embedEnabled) {
      const embed = node(
        'div',
        'announcement-preview__embed',
      );

      embed.style.setProperty(
        '--announcement-color',
        controls.embedColor.value,
      );

      previewImage(
        embed,
        value.embedThumbnailUrl,
        'announcement-preview__thumbnail',
        'Miniatura',
      );

      if (value.embedTitle.trim()) {
        embed.append(
          node(
            'h4',
            'announcement-preview__title',
            value.embedTitle,
          ),
        );
      }

      if (value.embedDescription.trim()) {
        embed.append(
          node(
            'p',
            'announcement-preview__description',
            value.embedDescription,
          ),
        );
      }

      previewImage(
        embed,
        value.embedImageUrl,
        'announcement-preview__image',
        'Imagem do anúncio',
      );

      if (value.embedFooterText) {
        const footer = node(
          'div',
          'announcement-preview__footer',
        );

        previewImage(
          footer,
          value.embedFooterIconUrl,
          'announcement-preview__footer-icon',
          'Ícone do rodapé',
        );

        footer.append(
          node(
            'span',
            'announcement-preview__footer-text',
            value.embedFooterText,
          ),
        );

        embed.append(footer);
      }

      if (embed.childNodes.length) {
        fragment.append(embed);
      }
    }

    if (!fragment.childNodes.length) {
      fragment.append(
        node(
          'p',
          'announcement-preview__empty',
          'Escreva uma mensagem ou preencha a embed para ver a prévia.',
        ),
      );
    }

    preview.replaceChildren(fragment);
  }

  function channelText(record) {
    if (!record.publishChannelId) {
      return 'Canal não escolhido';
    }

    const channel = channels.find(
      (item) =>
        item.id === record.publishChannelId,
    );

    return channel
      ? `em # ${channel.name}`
      : 'Canal indisponível';
  }

  function blocked() {
    return (
      busy ||
      !ready ||
      stale ||
      sessionDead
    );
  }

  function listRow(record) {
    const row = node(
      'article',
      'mabel-panel-list__row',
    );

    const info = node(
      'div',
      'mabel-panel-list__info',
    );

    const name = editable(record)
      ? button(
          record.name,
          'mabel-panel-list__name',
        )
      : node(
          'span',
          'mabel-panel-list__name',
          record.name,
        );

    if (editable(record)) {
      name.disabled = blocked();

      name.addEventListener('click', () => {
        void openExisting(record);
      });
    }

    const stateNames = {
      draft: 'Rascunho',
      published: 'Publicado',
      archived: 'Arquivado',
    };

    const badge = node(
      'span',
      'mabel-panel-list__badge',
      stateNames[record.state],
    );

    badge.dataset.state = record.state;

    info.append(
      name,

      node(
        'span',
        'mabel-panel-list__channel',
        channelText(record),
      ),

      badge,
    );

    row.append(info);

    if (!editable(record)) return row;

    const menu = node(
      'details',
      'mabel-panel-list__menu',
    );

    const trigger = node(
      'summary',
      'mabel-panel-list__menu-trigger',
      '⋯',
    );

    trigger.setAttribute(
      'aria-label',
      `Ações do anúncio ${record.name}`,
    );

    trigger.setAttribute(
      'aria-disabled',
      String(blocked()),
    );

    trigger.tabIndex = blocked() ? -1 : 0;

    trigger.addEventListener(
      'click',
      (event) => {
        if (blocked()) {
          event.preventDefault();
          return;
        }

        for (
          const other of
          items.querySelectorAll('details[open]')
        ) {
          if (other !== menu) {
            other.open = false;
          }
        }
      },
    );

    const menuContent = node(
      'div',
      'mabel-panel-list__menu-content',
    );

    const operations = [
      [
        'Editar anúncio',
        openExisting,
        false,
      ],
      [
        'Duplicar anúncio',
        duplicateRecord,
        false,
      ],
      [
        'Excluir rascunho',
        deleteRecord,
        true,
      ],
    ];

    for (
      const [label, operation, danger]
      of operations
    ) {
      const action = button(
        label,
        'mabel-panel-list__menu-action' +
        (
          danger
            ? ' mabel-panel-list__menu-action--danger'
            : ''
        ),
      );

      action.disabled = blocked();

      action.addEventListener(
        'click',
        () => {
          menu.open = false;
          void operation(record);
        },
      );

      menuContent.append(action);
    }

    menu.append(trigger, menuContent);

    menu.addEventListener(
      'keydown',
      (event) => {
        if (
          event.key === 'Escape' &&
          menu.open
        ) {
          event.preventDefault();
          menu.open = false;
          trigger.focus();
        }
      },
    );

    row.append(menu);

    return row;
  }

  function sync() {
    list.hidden = editorOpen;
    editor.hidden = !editorOpen;

    fields.disabled =
      busy || !ready || sessionDead;

    save.disabled = blocked();
    close.disabled = busy;

    form.setAttribute(
      'aria-busy',
      String(busy),
    );

    search.disabled = blocked();
    create.disabled = blocked();
    refresh.disabled = busy || sessionDead;

    more.hidden = nextBefore === null;
    more.disabled = blocked();

    list.setAttribute(
      'aria-busy',
      String(busy),
    );

    const terms = normalized(search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const sorted = [
      ...records.values(),
    ].sort((a, b) =>
      BigInt(a.id) > BigInt(b.id)
        ? -1
        : BigInt(a.id) < BigInt(b.id)
          ? 1
          : 0
    );

    const filtered = sorted.filter(
      (record) => {
        const content = normalized(
          `${record.name} ${channelText(record)}`,
        );

        return terms.every(
          (term) => content.includes(term),
        );
      },
    );

    const fragment =
      document.createDocumentFragment();

    for (const record of filtered) {
      fragment.append(listRow(record));
    }

    if (!filtered.length) {
      fragment.append(
        node(
          'p',
          'mabel-panel-list__empty',
          !ready
            ? 'Carregando anúncios…'
            : terms.length
              ? 'Nenhum anúncio carregado corresponde à busca.'
              : 'Nenhum anúncio criado neste servidor.',
        ),
      );
    }

    items.replaceChildren(fragment);

    count.textContent = terms.length
      ? `${filtered.length} de ${records.size} anúncios carregados`
      : `${records.size} anúncio(s) carregado(s)`;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  async function run(
    operation,
    write = false,
  ) {
    if (busy || sessionDead) return;

    busy = true;
    errorBox.hidden = true;

    sync();

    try {
      return await operation();
    } catch (error) {
      if (error.statusCode === 401) {
        sessionDead = true;
        status.textContent = 'Sessão expirada.';

        showError(
          'Entre novamente com o Discord para continuar.',
        );

        onSessionExpired();
      } else if (error.statusCode === 409) {
        stale = true;

        showError(
          error.message +
          ' Copie o que quiser manter antes de atualizar a lista.',
        );
      } else if (
        write &&
        ![400, 403, 404, 413, 415].includes(
          error.statusCode,
        )
      ) {
        stale = true;

        showError(
          'Não foi possível confirmar a operação. ' +
          'Volte e atualize a lista para conferir o resultado antes de tentar novamente.',
        );
      } else {
        showError(
          error.message ||
          'Não foi possível concluir a operação.',
        );
      }

      return null;
    } finally {
      busy = false;
      sync();
    }
  }

  function writeOptions(method, body) {
    return {
      method,

      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken,
      },

      body: JSON.stringify(body),
    };
  }

  function openValue(
    value,
    record = null,
  ) {
    currentId = record?.id ?? null;
    currentRevision = record?.revision ?? null;

    editorTitle.textContent = record
      ? `Editar: ${record.name}`
      : 'Novo anúncio';

    result.textContent = '';
    result.dataset.state = '';

    fill(value);

    editorOpen = true;

    sync();
    controls.name.focus();
  }

  async function openExisting(record) {
    if (blocked() || editorOpen) return;

    await run(async () => {
      const data = await requestJson(
        url(record.id),
      );

      if (sessionDead) return;

      if (
        data?.guild?.id !== guildId ||
        !validAnnouncement(
          data.announcement,
          guildId,
        ) ||
        data.announcement.id !== record.id ||
        !TOKEN.test(data.csrfToken ?? '')
      ) {
        throw new Error(
          'O anúncio recebido é inválido. Atualize a lista.',
        );
      }

      if (!editable(data.announcement)) {
        throw new Error(
          'Somente rascunhos não publicados podem ser editados.',
        );
      }

      records.set(
        record.id,
        data.announcement,
      );

      csrfToken = data.csrfToken;

      openValue(
        pick(data.announcement),
        data.announcement,
      );
    });

    if (editorOpen) {
      controls.name.focus();
    }
  }

  function closeEditor() {
    if (busy) return;

    if (
      dirty() &&
      !window.confirm(
        'Descartar as alterações não salvas deste anúncio?',
      )
    ) {
      return;
    }

    editorOpen = false;
    currentId = null;
    currentRevision = null;
    baseline = null;

    clearTimeout(previewTimer);
    result.textContent = '';

    sync();

    if (!blocked()) {
      create.focus();
    } else {
      refresh.focus();
    }
  }

  function validSaved(record) {
    return (
      validAnnouncement(record, guildId) &&
      editable(record)
    );
  }

  async function duplicateRecord(record) {
    if (
      blocked() ||
      editorOpen ||
      !editable(record)
    ) {
      return;
    }

    await run(async () => {
      const data = await requestJson(
        url(record.id, true),

        writeOptions('POST', {
          expectedRevision: record.revision,
        }),
      );

      if (sessionDead) return;

      if (
        data.duplicated !== true ||
        !validSaved(data.announcement) ||
        data.announcement.id === record.id ||
        data.announcement.revision !== 1
      ) {
        throw new Error(
          'A cópia não foi confirmada.',
        );
      }

      records.set(
        data.announcement.id,
        data.announcement,
      );

      search.value = '';

      status.textContent =
        `Rascunho “${data.announcement.name}” criado.`;
    }, true);
  }

  async function deleteRecord(record) {
    if (
      blocked() ||
      editorOpen ||
      !editable(record)
    ) {
      return;
    }

    if (
      !window.confirm(
        `Excluir o rascunho “${record.name}”?`,
      )
    ) {
      return;
    }

    await run(async () => {
      const data = await requestJson(
        url(record.id),

        writeOptions('DELETE', {
          expectedRevision: record.revision,
        }),
      );

      if (sessionDead) return;

      if (
        data.deleted !== true ||
        data.id !== record.id
      ) {
        throw new Error(
          'A exclusão não foi confirmada.',
        );
      }

      records.delete(record.id);

      status.textContent =
        `Rascunho “${record.name}” excluído.`;
    }, true);
  }

  function validatePage(data, before) {
    if (
      data?.guild?.id !== guildId ||
      !Array.isArray(data.announcements) ||
      data.announcements.length > 25 ||
      !data.announcements.every(
        (record) =>
          validAnnouncement(record, guildId),
      ) ||

      new Set(
        data.announcements.map(
          (record) => record.id,
        ),
      ).size !== data.announcements.length ||

      (
        data.nextBefore !== null &&
        !isRecordId(data.nextBefore)
      ) ||

      !TOKEN.test(data.csrfToken ?? '') ||
      !validSettings(data.defaults) ||
      !Array.isArray(data.channels) ||
      !Array.isArray(data.categories) ||

      !data.channels.every(
        (channel) =>
          isId(channel?.id) &&
          typeof channel.name === 'string' &&
          [0, 5].includes(channel.type) &&
          (
            channel.parentId === null ||
            isId(channel.parentId)
          ),
      ) ||

      !data.categories.every(
        (category) =>
          isId(category?.id) &&
          typeof category.name === 'string',
      )
    ) {
      throw new Error(
        'A lista de anúncios recebida é inválida.',
      );
    }

    let previous = before;

    for (
      const record of data.announcements
    ) {
      if (
        previous !== null &&
        BigInt(record.id) >= BigInt(previous)
      ) {
        throw new Error(
          'A paginação recebida é inválida.',
        );
      }

      previous = record.id;
    }

    if (
      data.nextBefore !== null &&
      (
        data.announcements.length !== 25 ||
        data.nextBefore !== previous
      )
    ) {
      throw new Error(
        'A continuação da lista é inválida.',
      );
    }
  }

  async function loadPage(
    append = false,
  ) {
    if (
      busy ||
      sessionDead ||
      editorOpen ||
      (append && blocked())
    ) {
      return;
    }

    const before = append
      ? nextBefore
      : null;

    if (append && before === null) return;

    await run(async () => {
      const data = await requestJson(
        url(null, false, before),
      );

      if (sessionDead) return;

      validatePage(data, before);

      if (!append) {
        records.clear();
      }

      for (
        const record of data.announcements
      ) {
        records.set(record.id, record);
      }

      channels = data.channels;
      categories = data.categories;
      defaults = pick(data.defaults);
      csrfToken = data.csrfToken;
      nextBefore = data.nextBefore;

      ready = true;
      stale = false;

      status.textContent =
        `${records.size} anúncio(s) carregado(s).`;
    });
  }

  form.addEventListener(
    'submit',
    async (event) => {
      event.preventDefault();

      if (
        blocked() ||
        !editorOpen ||
        !form.reportValidity()
      ) {
        return;
      }

      if (currentId && !dirty()) {
        result.textContent =
          'Nenhuma alteração para salvar.';

        return;
      }

      const settings = collect();
      const id = currentId;
      const expectedRevision = currentRevision;

      result.textContent =
        'Salvando rascunho…';

      result.dataset.state = '';

      const ok = await run(async () => {
        const payload = id
          ? {
              settings,
              expectedRevision,
            }
          : { settings };

        const data = await requestJson(
          url(id),

          writeOptions(
            id ? 'PATCH' : 'POST',
            payload,
          ),
        );

        if (sessionDead) return false;

        if (
          data.saved !== true ||
          !validSaved(data.announcement) ||
          (
            id
              ? data.announcement.id !== id ||
                data.announcement.revision !==
                  expectedRevision + 1
              : data.announcement.revision !== 1
          )
        ) {
          throw new Error(
            'O salvamento não foi confirmado.',
          );
        }

        records.set(
          data.announcement.id,
          data.announcement,
        );

        search.value = '';
        editorOpen = false;
        baseline = null;
        currentId = null;
        currentRevision = null;

        clearTimeout(previewTimer);

        status.textContent =
          `Rascunho “${data.announcement.name}” salvo.`;

        return true;
      }, true);

      result.textContent = '';

      if (ok) {
        create.focus();
      }
    },
  );

  const edited = () => {
    if (busy || sessionDead) return;

    result.textContent = dirty()
      ? 'Alterações não salvas.'
      : '';

    result.dataset.state = '';

    colorValue.textContent =
      controls.embedColor.value.toUpperCase();

    clearTimeout(previewTimer);

    previewTimer = setTimeout(
      renderPreview,
      300,
    );
  };

  form.addEventListener(
    'input',
    edited,
  );

  form.addEventListener(
    'change',
    edited,
  );

  create.addEventListener(
    'click',
    () => {
      if (!blocked() && !editorOpen) {
        openValue(defaults);
      }
    },
  );

  close.addEventListener(
    'click',
    closeEditor,
  );

  search.addEventListener(
    'input',
    sync,
  );

  refresh.addEventListener(
    'click',
    () => {
      void loadPage();
    },
  );

  more.addEventListener(
    'click',
    () => {
      void loadPage(true);
    },
  );

  document.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Node)) {
        return;
      }

      for (
        const menu of
        items.querySelectorAll('details[open]')
      ) {
        if (!menu.contains(event.target)) {
          menu.open = false;
        }
      }
    },
  );

  window.addEventListener(
    'beforeunload',
    (event) => {
      if (!busy && !dirty()) return;

      event.preventDefault();
      event.returnValue = '';
    },
  );

  sync();
  await loadPage();
}
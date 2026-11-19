const GROUPS = [
  ['members', 'Membros'],
  ['messages', 'Mensagens'],
  ['roles', 'Cargos'],
  ['channels', 'Canais'],
  ['voice', 'Voz'],
  ['server', 'Servidor'],
  ['emojis', 'Emojis'],
];

const MAX_ID = 9223372036854775807n;

const validId = (value) =>
  typeof value === 'string' &&
  /^[1-9]\d{0,18}$/.test(value) &&
  BigInt(value) <= MAX_ID;

const discordId = (value) =>
  typeof value === 'string' &&
  /^\d{17,20}$/.test(value);

const validChannel = (value) =>
  value === null || discordId(value);

const validToken = (value) =>
  typeof value === 'string' &&
  /^[A-Za-z0-9_-]{43}$/.test(value);

const normalize = (value) =>
  String(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');

const instances = new WeakMap();

function element(tag, className = '', text = '') {
  const item = document.createElement(tag);

  item.className = className;
  item.textContent = text;

  return item;
}

function button(text, action, primary = false) {
  const item = element(
    'button',
    `button ${primary ? 'button-primary' : 'button-outline'}`,
    text,
  );

  item.type = 'button';
  item.addEventListener('click', action);

  return item;
}

function loadStyles() {
  const existing = document.querySelector(
    'link[data-mabel-event-logs]',
  );

  if (existing?.sheet) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const link =
      existing || document.createElement('link');

    link.addEventListener('load', resolve, {
      once: true,
    });

    link.addEventListener(
      'error',
      () => {
        link.remove();

        reject(
          new Error(
            'Não foi possível carregar o CSS dos logs. Recarregue a página.',
          ),
        );
      },
      { once: true },
    );

    if (!existing) {
      link.rel = 'stylesheet';
      link.href = '/event-logs.css';
      link.dataset.mabelEventLogs = 'true';

      document.head.append(link);
    }
  });
}

export function mountEventLogs() {
  const content = document.querySelector(
    '#conteudo .dashboard-content',
  );

  const sidebar = document.getElementById(
    'dashboard-sidebar',
  );

  if (!content || !sidebar) return null;

  let section = document.getElementById(
    'logs-servidor',
  );

  if (!section) {
    section = element(
      'section',
      'dashboard-section',
    );

    section.id = 'logs-servidor';
    section.hidden = true;

    section.setAttribute(
      'aria-labelledby',
      'event-logs-title',
    );

    const title = element(
      'h2',
      '',
      'Logs do servidor',
    );

    title.id = 'event-logs-title';

    section.append(
      title,
      element(
        'p',
        '',
        'Carregando configurações de logs…',
      ),
    );

    const footer = content.querySelector(
      '.dashboard-footer',
    );

    if (footer) {
      footer.before(section);
    } else {
      content.append(section);
    }
  }

  const nav = sidebar.querySelector('nav');

  if (
    nav &&
    !nav.querySelector('a[href="#logs-servidor"]')
  ) {
    const group = element(
      'details',
      'dashboard-nav-group',
    );

    const summary = element(
      'summary',
      'sidebar-caption',
      'LOGS',
    );

    const link = element(
      'a',
      'dashboard-nav-link',
      '☷ Logs do servidor',
    );

    link.href = '#logs-servidor';

    group.append(summary, link);

    const administration = [
      ...nav.querySelectorAll('details'),
    ].find(
      (item) =>
        item
          .querySelector('summary')
          ?.textContent.trim()
          .toUpperCase() === 'ADMINISTRAÇÃO',
    );

    if (administration) {
      administration.before(group);
    } else {
      nav.append(group);
    }
  }

  return section;
}

export async function initializeEventLogs({
  guildId,
  onSessionExpired = () => {},
}) {
  if (!discordId(guildId)) {
    throw new Error('Servidor inválido.');
  }

  const section = mountEventLogs();

  if (!section) return;

  if (instances.has(section)) {
    return instances.get(section);
  }

  await loadStyles();

  const title = element(
    'h2',
    '',
    'Logs do servidor',
  );

  title.id = 'event-logs-title';

  const status = element(
    'p',
    'event-log-save-status',
  );

  status.setAttribute('role', 'status');

  const error = element(
    'p',
    'dashboard-notice dashboard-notice-error',
  );

  error.setAttribute('role', 'alert');
  error.hidden = true;

  const module = element(
    'div',
    'event-log-module',
  );

  const listView = element(
    'div',
    'mabel-panel-list',
  );

  const editor = element(
    'div',
    'event-log-editor',
  );

  editor.hidden = true;

  module.append(listView, editor);

  section.replaceChildren(
    element('p', 'eyebrow', 'LOGS'),
    title,
    element(
      'p',
      'dashboard-description',
      'Escolha os eventos e os canais de cada configuração de logs.',
    ),
    status,
    error,
    module,
  );

  let configs = [];
  let channels = [];
  let catalog = [];

  let csrfToken = '';
  let nextBefore = null;

  let busy = false;
  let expired = false;
  let stale = false;

  let current = null;
  let readDraft = null;
  let snapshot = null;
  let baseline = '';

  const endpoint = '/api/dashboard/event-logs';

  function address(id = null, before = null) {
    const query = new URLSearchParams({
      guild_id: guildId,
    });

    if (before) query.set('before', before);

    return `${endpoint}${id ? `/${id}` : ''}?${query}`;
  }

  function channelName(id) {
    return (
      channels.find((item) => item.id === id)?.name ||
      `Canal indisponível (${id})`
    );
  }

  function dirty() {
    return (
      !editor.hidden &&
      snapshot &&
      snapshot() !== baseline
    );
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function clearError() {
    error.textContent = '';
    error.hidden = true;
  }

  function closeMenus() {
    rows
      .querySelectorAll('details[open]')
      .forEach((menu) => {
        menu.open = false;
      });
  }

  function controls() {
    module.setAttribute(
      'aria-busy',
      String(busy),
    );

    module
      .querySelectorAll('button, input, select')
      .forEach((item) => {
        item.disabled = busy || expired;
      });

    create.disabled = busy || expired || stale;

    rows.querySelectorAll('button').forEach((item) => {
      item.disabled = busy || expired || stale;
    });

    rows.querySelectorAll('summary').forEach((item) => {
      item.setAttribute(
        'aria-disabled',
        String(busy || expired || stale),
      );

      item.tabIndex =
        busy || expired || stale ? -1 : 0;
    });

    editor
      .querySelectorAll('[data-write="true"]')
      .forEach((item) => {
        item.disabled = busy || expired || stale;
      });

    if (busy || expired || stale) {
      closeMenus();
    }
  }

  function disable() {
    expired = true;
    controls();
  }

  async function request(
    url,
    method = 'GET',
    body,
  ) {
    if (expired) {
      throw new Error(
        'Entre novamente com o Discord.',
      );
    }

    let response;

    try {
      response = await fetch(url, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),

        headers: {
          Accept: 'application/json',

          ...(body
            ? {
                'Content-Type': 'application/json',
                'X-CSRF-Token': csrfToken,
              }
            : {}),
        },

        ...(body
          ? { body: JSON.stringify(body) }
          : {}),
      });
    } catch {
      if (method !== 'GET') stale = true;

      throw new Error(
        'Falha de conexão. Atualize a lista antes de tentar novamente.',
      );
    }

    if (response.status === 401) {
      disable();
      onSessionExpired();

      throw new Error(
        'Sua sessão expirou. Entre novamente com o Discord.',
      );
    }

    let data;

    try {
      data = await response.json();
    } catch {
      if (method !== 'GET') stale = true;

      throw new Error(
        'Resposta inválida. Atualize a lista antes de continuar.',
      );
    }

    if (!response.ok) {
      if (
        [404, 409].includes(response.status) ||
        (
          method !== 'GET' &&
          ![400, 403, 413, 415].includes(response.status)
        )
      ) {
        stale = true;
      }

      throw new Error(
        [404, 409].includes(response.status)
          ? 'A configuração mudou ou foi excluída. Feche o editor e atualize a lista.'
          : typeof data?.error === 'string'
            ? data.error
            : 'Não foi possível concluir a solicitação.',
      );
    }

    if (expired) {
      throw new Error(
        'Entre novamente com o Discord.',
      );
    }

    return data;
  }

  async function run(action) {
    if (busy || expired) return;

    busy = true;

    clearError();
    controls();

    try {
      await action();
    } catch (failure) {
      showError(failure.message);
    } finally {
      busy = false;
      controls();
    }
  }

  function checkCatalog(value) {
    if (
      !Array.isArray(value) ||
      !value.length ||
      value.length > 100 ||

      !value.every(
        (item) =>
          item &&
          typeof item.eventType === 'string' &&
          /^[a-z][a-z0-9_]{0,63}$/.test(item.eventType) &&
          typeof item.label === 'string' &&
          item.label.trim() &&
          item.label.length <= 150 &&
          GROUPS.some(
            ([id]) => id === item.group,
          ),
      ) ||

      new Set(
        value.map((item) => item.eventType),
      ).size !== value.length
    ) {
      throw new Error(
        'Catálogo de logs inválido ou desatualizado. Reconstrua o serviço web e recarregue a página.',
      );
    }

    return value.map(
      ({ eventType, label, group }) => ({
        eventType,
        label,
        group,
      }),
    );
  }

  function checkConfig(value, types = catalog) {
    if (
      !value ||
      !validId(value.id) ||
      value.guildId !== guildId ||
      typeof value.name !== 'string' ||
      !value.name.trim() ||
      value.name.length > 100 ||
      !Number.isInteger(value.revision) ||
      value.revision < 1 ||
      !validChannel(value.defaultChannelId) ||
      !Array.isArray(value.events) ||
      value.events.length !== types.length ||

      new Set(
        value.events.map((item) => item?.eventType),
      ).size !== types.length ||

      !value.events.every(
        (item) =>
          item &&
          types.some(
            (type) => type.eventType === item.eventType,
          ) &&
          typeof item.enabled === 'boolean' &&
          validChannel(item.channelId),
      )
    ) {
      throw new Error(
        'O servidor retornou uma configuração inválida. Atualize a lista.',
      );
    }

    return value;
  }

  const searchLabel = element(
    'label',
    '',
    'Buscar nas configurações carregadas',
  );

  searchLabel.htmlFor = 'event-log-search';

  const search = element('input');

  search.id = 'event-log-search';
  search.type = 'search';
  search.placeholder = 'Digite o nome ou o canal…';

  const searchField = element(
    'div',
    'event-log-field',
  );

  searchField.append(searchLabel, search);

  const count = element(
    'p',
    'event-log-help',
  );

  const create = button(
    '＋ Criar configuração de logs',
    () => {
      if (busy || expired || stale) return;

      openEditor(null);
    },
  );

  create.classList.add(
    'mabel-panel-list__create',
  );

  const rows = element(
    'div',
    'mabel-panel-list__items',
  );

  const more = button(
    'Carregar mais',
    () => void run(() => loadPage(true)),
  );

  more.hidden = true;

  const refresh = button(
    'Atualizar lista',
    () => void run(() => loadPage(false)),
  );

  listView.append(
    searchField,
    count,
    create,
    rows,
    more,
    refresh,
    element(
      'p',
      'event-log-note',
      'As configurações ficam salvas no dashboard. O envio ao Discord será integrado depois.',
    ),
  );

  function renderList() {
    rows.replaceChildren();

    const terms = normalize(search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const filtered = configs.filter((item) => {
      const text = normalize(
        `${item.name} ${
          item.defaultChannelId
            ? channelName(item.defaultChannelId)
            : ''
        }`,
      );

      return terms.every(
        (term) => text.includes(term),
      );
    });

    count.textContent = terms.length
      ? `${filtered.length} de ${configs.length} configurações`
      : `${configs.length} configuração(ões) carregada(s).`;

    create.hidden = false;
    more.hidden = !nextBefore;

    for (const item of filtered) {
      const row = element(
        'article',
        'mabel-panel-list__item',
      );

      const info = element(
        'div',
        'mabel-panel-list__content',
      );

      info.append(
        element('strong', '', item.name),

        element(
          'p',
          'event-log-help',
          item.defaultChannelId
            ? `Canal padrão: #${channelName(item.defaultChannelId)}`
            : 'Sem canal padrão',
        ),

        element(
          'span',
          'mabel-panel-list__badge',
          `${item.events.filter((entry) => entry.enabled).length} evento(s) selecionado(s)`,
        ),
      );

      const menu = element(
        'details',
        'mabel-panel-list__menu',
      );

      const summary = element(
        'summary',
        'mabel-panel-list__menu-trigger',
        '⋯',
      );

      summary.setAttribute(
        'aria-label',
        `Ações de ${item.name}`,
      );

      summary.addEventListener('click', (event) => {
        if (busy || expired || stale) {
          event.preventDefault();
          return;
        }

        rows
          .querySelectorAll('details[open]')
          .forEach((other) => {
            if (other !== menu) {
              other.open = false;
            }
          });
      });

      const actions = element(
        'div',
        'mabel-panel-list__menu-content',
      );

      const edit = button(
        'Editar configuração',
        () => {
          menu.open = false;

          if (stale) return;

          void run(async () => {
            const data = await request(
              address(item.id),
            );

            if (
              data?.guild?.id !== guildId ||
              !validToken(data.csrfToken)
            ) {
              throw new Error(
                'Resposta inválida. Atualize a lista.',
              );
            }

            const config = checkConfig(data.config);

            if (config.id !== item.id) {
              throw new Error(
                'Configuração inválida.',
              );
            }

            csrfToken = data.csrfToken;

            openEditor(config);
          });
        },
      );

      edit.className =
        'mabel-panel-list__menu-action';

      const remove = button(
        'Excluir configuração',
        () => {
          menu.open = false;

          if (stale) return;

          void run(async () => {
            if (
              !window.confirm(
                `Excluir a configuração “${item.name}”?`,
              )
            ) {
              return;
            }

            const data = await request(
              address(item.id),
              'DELETE',
              {
                expectedRevision: item.revision,
              },
            );

            if (
              data?.deleted !== true ||
              data.id !== item.id
            ) {
              stale = true;

              throw new Error(
                'Confirme o resultado atualizando a lista.',
              );
            }

            configs = configs.filter(
              (entry) => entry.id !== item.id,
            );

            renderList();

            status.textContent =
              `Configuração “${item.name}” excluída.`;
          });
        },
      );

      remove.className =
        'mabel-panel-list__menu-action ' +
        'mabel-panel-list__menu-action--danger';

      actions.append(edit, remove);
      menu.append(summary, actions);

      menu.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && menu.open) {
          event.preventDefault();

          menu.open = false;
          summary.focus();
        }
      });

      row.append(info, menu);
      rows.append(row);
    }

    if (!filtered.length) {
      rows.append(
        element(
          'p',
          'mabel-panel-list__empty',
          configs.length
            ? 'Nenhuma configuração encontrada na busca.'
            : 'Nenhuma configuração de logs salva neste servidor.',
        ),
      );
    }

    controls();
  }

  search.addEventListener('input', renderList);

  async function loadPage(append) {
    const cursor = append ? nextBefore : null;

    if (append && !cursor) return;

    const data = await request(
      address(null, cursor),
    );

    if (
      data?.guild?.id !== guildId ||
      !validToken(data.csrfToken) ||
      !Array.isArray(data.configs) ||
      data.configs.length > 25 ||

      !Array.isArray(data.channels) ||
      !data.channels.every(
        (item) =>
          item &&
          discordId(item.id) &&
          typeof item.name === 'string' &&
          [0, 5].includes(item.type),
      ) ||

      !(
        data.nextBefore === null ||
        validId(data.nextBefore)
      )
    ) {
      throw new Error(
        'Lista inválida. Recarregue a página.',
      );
    }

    const types = checkCatalog(data.eventTypes);

    if (
      append &&
      JSON.stringify(types) !== JSON.stringify(catalog)
    ) {
      throw new Error(
        'O catálogo de eventos mudou. Atualize a lista antes de continuar.',
      );
    }

    const page = data.configs.map(
      (item) => checkConfig(item, types),
    );

    if (
      page.some(
        (item, index) =>
          (
            index > 0 &&
            BigInt(item.id) >= BigInt(page[index - 1].id)
          ) ||
          (
            cursor &&
            BigInt(item.id) >= BigInt(cursor)
          ),
      ) ||

      (
        data.nextBefore &&
        (
          page.length !== 25 ||
          data.nextBefore !== page.at(-1).id
        )
      )
    ) {
      throw new Error(
        'Paginação inválida. Atualize a lista.',
      );
    }

    configs = append
      ? [
          ...configs,
          ...page.filter(
            (item) =>
              !configs.some(
                (entry) => entry.id === item.id,
              ),
          ),
        ]
      : page;

    catalog = types;
    channels = data.channels;
    csrfToken = data.csrfToken;
    nextBefore = data.nextBefore;
    stale = false;

    renderList();

    status.textContent =
      'Configurações de logs atualizadas.';
  }

  function field(labelText, input, container) {
    const wrapper = element(
      'div',
      'event-log-field',
    );

    const label = element(
      'label',
      '',
      labelText,
    );

    label.htmlFor = input.id;

    wrapper.append(label, input);
    container.append(wrapper);
  }

  function channelSelect(id, value, fallback) {
    const select = element('select');

    select.id = id;
    select.append(new Option(fallback, ''));

    for (const channel of channels) {
      select.append(
        new Option(
          `#${channel.name}`,
          channel.id,
        ),
      );
    }

    if (
      value &&
      !channels.some((item) => item.id === value)
    ) {
      select.append(
        new Option(channelName(value), value),
      );
    }

    select.value = value || '';

    return select;
  }

  function closeEditor(force = false) {
    if (!force && (busy || expired)) return;

    if (
      !force &&
      dirty() &&
      !window.confirm(
        'Descartar as alterações não salvas?',
      )
    ) {
      return;
    }

    editor.hidden = true;
    listView.hidden = false;

    editor.replaceChildren();

    current = null;
    readDraft = null;
    snapshot = null;

    renderList();
    refresh.focus();
  }

  function openEditor(config) {
    current = config;

    closeMenus();
    clearError();

    listView.hidden = true;
    editor.hidden = false;
    editor.replaceChildren();

    const form = element(
      'form',
      'event-log-form',
    );

    const name = element('input');

    name.id = 'event-log-name';
    name.type = 'text';
    name.maxLength = 100;
    name.required = true;
    name.value = config?.name || '';
    name.placeholder =
      'Ex.: Moderação ou entrada de membros';

    const general = element(
      'div',
      'event-log-channel-block',
    );

    general.append(
      element(
        'h3',
        '',
        config
          ? 'Editar configuração'
          : 'Nova configuração',
      ),
    );

    field(
      'Nome da configuração',
      name,
      general,
    );

    const defaultChannel = channelSelect(
      'event-log-default',
      config?.defaultChannelId,
      'Escolher depois',
    );

    field(
      'Canal padrão dos registros',
      defaultChannel,
      general,
    );

    general.append(
      element(
        'p',
        'event-log-help',
        'Cada evento pode usar este canal ou um canal específico. Abra uma categoria para escolher os eventos.',
      ),
    );

    const tools = element(
      'div',
      'event-log-catalog-tools',
    );

    const eventSearch = element('input');

    eventSearch.id = 'event-log-event-search';
    eventSearch.type = 'search';
    eventSearch.placeholder =
      'Busque um evento ou uma categoria…';

    field(
      'Buscar eventos',
      eventSearch,
      tools,
    );

    const eventCount = element(
      'p',
      'event-log-catalog-count',
    );

    eventCount.setAttribute('role', 'status');

    const catalogActions = element(
      'div',
      'event-log-catalog-actions',
    );

    const categories = element(
      'div',
      'event-log-categories',
    );

    const empty = element(
      'p',
      'event-log-catalog-empty',
      'Nenhum evento corresponde à busca.',
    );

    empty.hidden = true;

    const groups = GROUPS
      .filter(
        ([id]) =>
          catalog.some(
            (type) => type.group === id,
          ),
      )
      .map(([id, label]) => {
        const details = element(
          'details',
          'event-log-category',
        );

        details.dataset.group = id;

        const summary = element('summary');

        const heading = element(
          'span',
          'event-log-category-heading',
        );

        const counter = element(
          'span',
          'event-log-category-count',
        );

        heading.append(
          element(
            'span',
            'event-log-category-name',
            label,
          ),
          counter,
        );

        summary.append(heading);

        const body = element(
          'div',
          'event-log-category-body',
        );

        details.append(summary, body);
        categories.append(details);

        return {
          id,
          label,
          details,
          counter,
          body,
        };
      });

    const inputs = catalog.map(
      ({ eventType, label, group }) => {
        const saved = config?.events.find(
          (entry) => entry.eventType === eventType,
        );

        const category = groups.find(
          (item) => item.id === group,
        );

        const card = element(
          'div',
          'event-log-event',
        );

        card.dataset.eventType = eventType;

        const header = element(
          'div',
          'event-log-event__header',
        );

        const heading = element(
          'h3',
          'event-log-event__title',
          label,
        );

        heading.id =
          `event-log-title-${eventType}`;

        const toggle = element(
          'label',
          'event-log-switch',
        );

        const enabled = element(
          'input',
          'event-log-switch__input',
        );

        enabled.id =
          `event-log-enabled-${eventType}`;

        enabled.type = 'checkbox';
        enabled.checked = saved?.enabled || false;

        enabled.setAttribute('role', 'switch');

        enabled.setAttribute(
          'aria-labelledby',
          heading.id,
        );

        const track = element(
          'span',
          'event-log-switch__track',
        );

        track.setAttribute(
          'aria-hidden',
          'true',
        );

        toggle.append(enabled, track);
        header.append(heading, toggle);

        const body = element(
          'div',
          'event-log-event__body',
        );

        const channel = channelSelect(
          `event-log-channel-${eventType}`,
          saved?.channelId,
          'Usar canal padrão',
        );

        const hint = element(
          'p',
          'event-log-help',
        );

        field(
          'Canal onde este evento será registrado',
          channel,
          body,
        );

        body.append(hint);
        card.append(header, body);
        category.body.append(card);

        function updateHint() {
          const destination =
            channel.value || defaultChannel.value;

          hint.textContent = !enabled.checked
            ? 'Evento desativado nesta configuração.'
            : destination
              ? `Destino selecionado: #${channelName(destination)}.`
              : 'Escolha um canal padrão ou um canal específico para este evento.';
        }

        [
          enabled,
          channel,
          defaultChannel,
        ].forEach((input) => {
          input.addEventListener(
            'change',
            updateHint,
          );
        });

        enabled.addEventListener(
          'change',
          () => updateCatalog(),
        );

        updateHint();

        return {
          eventType,
          label,
          group,
          enabled,
          channel,
          card,
          category,
        };
      },
    );

    let filterActive = false;

    const previousOpen = new Map();

    function updateCatalog(searchChanged = false) {
      const terms = normalize(eventSearch.value)
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      if (terms.length && !filterActive) {
        groups.forEach((item) => {
          previousOpen.set(
            item.id,
            item.details.open,
          );
        });

        filterActive = true;
      } else if (!terms.length && filterActive) {
        groups.forEach((item) => {
          item.details.open =
            previousOpen.get(item.id) || false;
        });

        filterActive = false;
        previousOpen.clear();
      }

      let visible = 0;

      for (const input of inputs) {
        const text = normalize(
          `${input.label} ${input.category.label}`,
        );

        input.card.hidden = !terms.every(
          (term) => text.includes(term),
        );

        if (!input.card.hidden) {
          visible++;
        }
      }

      for (const category of groups) {
        const members = inputs.filter(
          (input) => input.group === category.id,
        );

        category.details.hidden = members.every(
          (input) => input.card.hidden,
        );

        const enabledCount = members.filter(
          (input) => input.enabled.checked,
        ).length;

        category.counter.textContent =
          `${enabledCount} de ${members.length} ativados`;

        if (
          terms.length &&
          searchChanged &&
          !category.details.hidden
        ) {
          category.details.open = true;
        }
      }

      const enabledCount = inputs.filter(
        (input) => input.enabled.checked,
      ).length;

      eventCount.textContent =
        `${visible} de ${inputs.length} eventos • ` +
        `${enabledCount} ativado(s) nesta configuração`;

      empty.hidden = visible > 0;
    }

    catalogActions.append(
      button(
        'Expandir categorias',
        () => {
          groups.forEach((item) => {
            if (!item.details.hidden) {
              item.details.open = true;
            }
          });
        },
      ),

      button(
        'Recolher categorias',
        () => {
          groups.forEach((item) => {
            item.details.open = false;
          });
        },
      ),
    );

    tools.append(
      eventCount,
      catalogActions,
    );

    eventSearch.addEventListener(
      'input',
      () => updateCatalog(true),
    );

    updateCatalog();

    readDraft = () => ({
      name: name.value.trim(),

      defaultChannelId:
        defaultChannel.value || null,

      events: inputs.map((item) => ({
        eventType: item.eventType,
        enabled: item.enabled.checked,
        channelId: item.channel.value || null,
      })),
    });

    snapshot = () =>
      JSON.stringify({
        ...readDraft(),
        name: name.value,
      });

    baseline = snapshot();

    const actions = element(
      'div',
      'event-log-actions',
    );

    const save = element(
      'button',
      'button button-primary',
      'Salvar configuração',
    );

    save.type = 'submit';
    save.dataset.write = 'true';

    actions.append(
      save,
      button(
        'Fechar editor',
        () => closeEditor(),
      ),
    );

    form.append(
      general,
      tools,
      categories,
      empty,
      element(
        'p',
        'event-log-note',
        'Nesta etapa, salvar não envia registros ao Discord.',
      ),
      actions,
    );

    form.addEventListener('submit', (event) => {
      event.preventDefault();

      if (
        busy ||
        expired ||
        stale ||
        !form.reportValidity()
      ) {
        return;
      }

      const settings = readDraft();

      if (!settings.name) {
        showError(
          'Informe o nome da configuração.',
        );

        name.focus();
        return;
      }

      const missing = inputs.find(
        (item) =>
          item.enabled.checked &&
          !item.channel.value &&
          !defaultChannel.value,
      );

      if (missing) {
        eventSearch.value = '';

        updateCatalog(true);

        missing.category.details.open = true;

        showError(
          `Escolha um canal padrão ou específico para: ${missing.label}.`,
        );

        missing.channel.focus();
        return;
      }

      void run(async () => {
        const previous = current;

        const data = await request(
          address(previous?.id),
          previous ? 'PATCH' : 'POST',
          previous
            ? {
                settings,
                expectedRevision: previous.revision,
              }
            : { settings },
        );

        let saved;

        try {
          saved = checkConfig(data?.config);

          if (
            data.saved !== true ||
            saved.revision !== (
              previous
                ? previous.revision + 1
                : 1
            ) ||
            (
              previous &&
              saved.id !== previous.id
            )
          ) {
            throw new Error();
          }
        } catch {
          stale = true;

          throw new Error(
            'Confirme o resultado fechando o editor e atualizando a lista.',
          );
        }

        configs = [
          saved,
          ...configs.filter(
            (entry) => entry.id !== saved.id,
          ),
        ].sort(
          (a, b) =>
            BigInt(a.id) > BigInt(b.id) ? -1 : 1,
        );

        search.value = '';

        closeEditor(true);

        status.textContent =
          `Configuração “${saved.name}” salva no dashboard.`;
      });
    });

    editor.append(form);

    status.textContent = '';

    controls();
    name.focus();
  }

  busy = true;
  controls();

  try {
    await loadPage(false);
  } finally {
    busy = false;
    controls();
  }

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Node)) return;

    rows
      .querySelectorAll('details[open]')
      .forEach((menu) => {
        if (!menu.contains(event.target)) {
          menu.open = false;
        }
      });
  });

  window.addEventListener('beforeunload', (event) => {
    if (busy || dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  const controller = Object.freeze({
    disable,
  });

  instances.set(section, controller);
  section.dataset.eventLogsReady = guildId;

  return controller;
}
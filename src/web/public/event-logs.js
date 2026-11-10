const EVENTS = [
  ['member_join', 'Entrada de membros'],
  ['member_leave', 'Saída de membros'],
  ['member_ban', 'Banimentos'],
  ['member_unban', 'Desbanimentos'],
  ['message_edit', 'Mensagens editadas'],
  ['message_delete', 'Mensagens excluídas'],
];

function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function button(text, action, primary = false) {
  const node = element(
    'button',
    `button ${primary ? 'button-primary' : 'button-outline'}`,
    text,
  );

  node.type = 'button';
  node.addEventListener('click', action);

  return node;
}

function loadStyles() {
  const existing = document.querySelector(
    'link[data-mabel-event-logs]',
  );

  if (existing?.sheet) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const link = existing || document.createElement('link');

    link.addEventListener('load', resolve, { once: true });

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

  const sidebar = document.getElementById('dashboard-sidebar');

  if (!content || !sidebar) return null;

  let section = document.getElementById('logs-servidor');

  if (!section) {
    section = element('section', 'dashboard-section');
    section.id = 'logs-servidor';
    section.hidden = true;

    section.setAttribute(
      'aria-labelledby',
      'event-logs-title',
    );

    const title = element('h2', '', 'Logs do servidor');
    title.id = 'event-logs-title';

    section.append(
      title,
      element('p', '', 'Carregando configurações de logs...'),
    );

    const footer = content.querySelector('.dashboard-footer');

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
    const group = element('details', 'dashboard-nav-group');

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

const validId = (value) =>
  typeof value === 'string' &&
  /^[1-9]\d{0,18}$/.test(value) &&
  BigInt(value) <= 9223372036854775807n;

const validChannel = (value) =>
  value === null ||
  (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );

export async function initializeEventLogs({
  guildId,
  onSessionExpired = () => {},
}) {
  const section = mountEventLogs();

  if (!section) return;

  if (section.dataset.eventLogsReady === guildId) return;

  await loadStyles();

  const title = element('h2', '', 'Logs do servidor');
  title.id = 'event-logs-title';

  const status = element('p', 'event-log-save-status');
  status.setAttribute('role', 'status');

  const module = element('div', 'event-log-module');
  const listView = element('div');
  const editor = element('div', 'event-log-editor');

  editor.hidden = true;

  module.append(listView, editor);

  section.replaceChildren(
    element('p', 'eyebrow', 'LOGS'),
    title,
    element(
      'p',
      '',
      'Escolha os eventos e os canais de cada configuração de logs.',
    ),
    status,
    module,
  );

  let configs = [];
  let channels = [];
  let csrfToken = '';
  let nextBefore = null;

  let busy = false;
  let expired = false;
  let stale = false;

  let current = null;
  let baseline = '';
  let readDraft = null;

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
      readDraft &&
      JSON.stringify(readDraft()) !== baseline
    );
  }

  function checkConfig(value) {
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
      value.events.length !== EVENTS.length ||
      new Set(
        value.events.map((entry) => entry.eventType),
      ).size !== EVENTS.length ||
      !value.events.every(
        (entry) =>
          EVENTS.some(
            ([type]) => type === entry.eventType,
          ) &&
          typeof entry.enabled === 'boolean' &&
          validChannel(entry.channelId),
      )
    ) {
      throw new Error(
        'O servidor retornou uma configuração inválida. Atualize a lista.',
      );
    }

    return value;
  }

  function controls() {
    module
      .querySelectorAll('button, input, select')
      .forEach((node) => {
        node.disabled =
          busy ||
          expired ||
          (
            stale &&
            !editor.hidden &&
            node.dataset.write === 'true'
          );
      });
  }

  async function request(url, method = 'GET', body) {
    let response;

    try {
      response = await fetch(url, {
        method,
        credentials: 'same-origin',

        headers: body
          ? {
              'Content-Type': 'application/json',
              'X-CSRF-Token': csrfToken,
            }
          : {},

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
      expired = true;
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
          response.status >= 500
        )
      ) {
        stale = true;
      }

      throw new Error(
        [404, 409].includes(response.status)
          ? 'A configuração mudou ou foi excluída. Feche o editor e atualize a lista.'
          : data.error ||
            'Não foi possível concluir a solicitação.',
      );
    }

    return data;
  }

  async function run(action) {
    if (busy || expired) return;

    busy = true;
    controls();

    try {
      await action();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      controls();
    }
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
  search.placeholder = 'Digite o nome ou o canal...';

  const searchField = element('div', 'event-log-field');
  searchField.append(searchLabel, search);

  const count = element('p', 'event-log-help');

  const create = button(
    '＋ Criar configuração de logs',
    () => {
      if (stale) {
        status.textContent =
          'Atualize a lista antes de criar outra configuração.';

        return;
      }

      openEditor(null);
    },
  );

  create.classList.add('mabel-panel-list__create');

  const rows = element(
    'div',
    'mabel-panel-list__items',
  );

  const more = button(
    'Carregar mais',
    () => void run(() => loadPage(true)),
  );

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

    const term = search.value
      .trim()
      .toLocaleLowerCase('pt-BR');

    const filtered = configs.filter((item) => {
      const text = [
        item.name,
        item.defaultChannelId
          ? channelName(item.defaultChannelId)
          : '',
      ].join(' ');

      return text
        .toLocaleLowerCase('pt-BR')
        .includes(term);
    });

    count.textContent =
      `${configs.length} configuração(ões) carregada(s).`;

    // Logs permite várias configurações por servidor.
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

      const summary = element('summary', '', '⋯');

      summary.setAttribute(
        'aria-label',
        `Ações de ${item.name}`,
      );

      menu.append(
        summary,

        button(
          'Editar configuração',
          () => void run(async () => {
            const data = await request(address(item.id));

            if (
              data.guild?.id !== guildId ||
              !/^[\w-]{43}$/.test(data.csrfToken)
            ) {
              throw new Error(
                'Resposta inválida. Atualize a lista.',
              );
            }

            const config = checkConfig(data.config);

            if (config.id !== item.id) {
              throw new Error('Configuração inválida.');
            }

            csrfToken = data.csrfToken;
            stale = false;

            openEditor(config);
          }),
        ),

        button(
          'Excluir configuração',
          () => void run(async () => {
            if (stale) {
              throw new Error(
                'Atualize a lista antes de excluir.',
              );
            }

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
              data.deleted !== true ||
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
          }),
        ),
      );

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
      data.guild?.id !== guildId ||
      !Array.isArray(data.configs) ||
      data.configs.length > 25 ||
      !Array.isArray(data.channels) ||
      !data.channels.every(
        (item) =>
          validChannel(item.id) &&
          item.id !== null &&
          typeof item.name === 'string' &&
          [0, 5].includes(item.type),
      ) ||
      !/^[\w-]{43}$/.test(data.csrfToken) ||
      !(
        data.nextBefore === null ||
        validId(data.nextBefore)
      )
    ) {
      throw new Error(
        'Lista inválida. Recarregue a página.',
      );
    }

    const page = data.configs.map(checkConfig);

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

    channels = data.channels;
    csrfToken = data.csrfToken;
    nextBefore = data.nextBefore;
    stale = false;

    renderList();

    status.textContent =
      'Configurações de logs atualizadas.';
  }

  function field(labelText, input, container) {
    const wrapper = element('div', 'event-log-field');
    const label = element('label', '', labelText);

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
        new Option(`#${channel.name}`, channel.id),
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
    if (
      !force &&
      dirty() &&
      !window.confirm('Descartar as alterações não salvas?')
    ) {
      return;
    }

    editor.hidden = true;
    listView.hidden = false;

    editor.replaceChildren();

    current = null;
    readDraft = null;

    renderList();
  }

  function openEditor(config) {
    current = config;

    listView.hidden = true;
    editor.hidden = false;

    editor.replaceChildren();

    const form = element('form', 'event-log-form');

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

    form.append(general);

    const events = element(
      'div',
      'event-log-events',
    );

    const inputs = EVENTS.map(([eventType, label]) => {
      const saved = config?.events.find(
        (entry) => entry.eventType === eventType,
      );

      const card = element(
        'div',
        'event-log-event',
      );

      const header = element(
        'div',
        'event-log-event__header',
      );

      const heading = element(
        'h3',
        'event-log-event__title',
        label,
      );

      heading.id = `event-log-title-${eventType}`;

      const toggle = element(
        'label',
        'event-log-switch',
      );

      const enabled = element(
        'input',
        'event-log-switch__input',
      );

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

      track.setAttribute('aria-hidden', 'true');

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

      const hint = element('p', 'event-log-help');

      field(
        'Canal onde este evento será registrado',
        channel,
        body,
      );

      body.append(hint);
      card.append(header, body);
      events.append(card);

      function updateHint() {
        const destination =
          channel.value || defaultChannel.value;

        hint.textContent = !enabled.checked
          ? 'Evento desativado nesta configuração.'
          : destination
            ? `Destino selecionado: #${channelName(destination)}.`
            : 'Escolha um canal padrão ou um canal específico para este evento.';
      }

      [enabled, channel, defaultChannel].forEach(
        (input) => {
          input.addEventListener('change', updateHint);
        },
      );

      updateHint();

      return {
        eventType,
        enabled,
        channel,
      };
    });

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

    baseline = JSON.stringify(readDraft());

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
      events,
      element(
        'p',
        'event-log-note',
        'Nesta etapa, salvar não envia registros ao Discord.',
      ),
      actions,
    );

    form.addEventListener('submit', (event) => {
      event.preventDefault();

      void run(async () => {
        if (stale) {
          throw new Error(
            'Feche o editor e atualize a lista antes de salvar.',
          );
        }

        const settings = readDraft();

        if (!settings.name) {
          throw new Error(
            'Informe o nome da configuração.',
          );
        }

        if (
          settings.events.some(
            (entry) =>
              entry.enabled &&
              !entry.channelId &&
              !settings.defaultChannelId,
          )
        ) {
          throw new Error(
            'Escolha um canal para cada evento ativado.',
          );
        }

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
          saved = checkConfig(data.config);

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

  window.addEventListener('beforeunload', (event) => {
    if (busy || dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  await run(() => loadPage(false));

  section.dataset.eventLogsReady = guildId;
}
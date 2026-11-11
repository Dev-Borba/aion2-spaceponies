const ACTIONS = [
  ['warn', 'Advertência'],
  ['timeout', 'Castigo temporário'],
  ['kick', 'Expulsão'],
  ['ban', 'Banimento'],
  ['unban', 'Remoção de banimento'],
];

const STATES = [
  ['draft', 'Rascunho'],
  ['applied', 'Aplicado'],
  ['revoked', 'Revogado'],
];

const MAX_ID = 9223372036854775807n;
const instances = new WeakMap();

const isDiscordId = (value) =>
  typeof value === 'string' &&
  /^\d{17,20}$/.test(value);

const isCaseId = (value) =>
  typeof value === 'string' &&
  /^[1-9]\d{0,18}$/.test(value) &&
  BigInt(value) <= MAX_ID;

const isToken = (value) =>
  typeof value === 'string' &&
  /^[A-Za-z0-9_-]{43}$/.test(value);

const isDate = (value) =>
  typeof value === 'string' &&
  Number.isFinite(Date.parse(value));

const normalize = (value) =>
  String(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');

const actionLabel = (value) =>
  ACTIONS.find(([id]) => id === value)?.[1] || value;

const stateLabel = (value) =>
  STATES.find(([id]) => id === value)?.[1] || value;

function dateLabel(value) {
  if (!value) return 'Não informado';

  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function element(tag, className = '', text = '') {
  const item = document.createElement(tag);

  item.className = className;
  item.textContent = text;

  return item;
}

function button(text, className, action) {
  const item = element('button', className, text);

  item.type = 'button';

  if (action) {
    item.addEventListener('click', action);
  }

  return item;
}

function loadStyles() {
  const existing = document.querySelector(
    'link[data-mabel-moderation-cases]',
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
            'Não foi possível carregar o estilo dos casos. Recarregue a página.',
          ),
        );
      },
      { once: true },
    );

    if (!existing) {
      link.rel = 'stylesheet';
      link.href = '/moderation-cases.css';
      link.dataset.mabelModerationCases = 'true';

      document.head.append(link);
    }
  });
}

export function mountModerationCases() {
  const content = document.querySelector(
    '#conteudo .dashboard-content',
  );

  const sidebar = document.getElementById(
    'dashboard-sidebar',
  );

  if (!content || !sidebar) return null;

  let section = document.getElementById(
    'casos-moderacao',
  );

  if (!section) {
    section = element('section', 'dashboard-section');

    section.id = 'casos-moderacao';
    section.hidden = true;

    section.setAttribute(
      'aria-labelledby',
      'moderation-cases-title',
    );

    const title = element(
      'h2',
      '',
      'Advertências e casos',
    );

    title.id = 'moderation-cases-title';

    section.append(
      title,
      element(
        'p',
        '',
        'Carregando casos de moderação…',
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
    !nav.querySelector('a[href="#casos-moderacao"]')
  ) {
    let group = [
      ...nav.querySelectorAll('details.dashboard-nav-group'),
    ].find(
      (item) =>
        item
          .querySelector('summary')
          ?.textContent.trim()
          .toUpperCase() === 'ADMINISTRAÇÃO',
    );

    if (!group) {
      group = element(
        'details',
        'dashboard-nav-group',
      );

      group.append(
        element(
          'summary',
          'sidebar-caption',
          'ADMINISTRAÇÃO',
        ),
      );

      nav.append(group);
    }

    const link = element(
      'a',
      'dashboard-nav-link',
    );

    link.href = '#casos-moderacao';

    const icon = element('span', '', '⚖');
    icon.setAttribute('aria-hidden', 'true');

    link.append(
      icon,
      document.createTextNode(' Advertências e casos'),
    );

    const logs = group.querySelector(
      'a[href="#registros"]',
    );

    if (logs) {
      logs.before(link);
    } else {
      group.append(link);
    }
  }

  return section;
}

export async function initializeModerationCases({
  guildId,
  onSessionExpired = () => {},
}) {
  if (!isDiscordId(guildId)) {
    throw new Error('Servidor inválido.');
  }

  const section = mountModerationCases();

  if (!section) return;

  if (instances.has(section)) {
    return instances.get(section);
  }

  await loadStyles();

  let cases = [];
  let nextBefore = null;
  let csrfToken = '';

  let busy = false;
  let expired = false;
  let stale = false;

  let current = null;
  let snapshot = null;
  let baseline = '';
  let syncEditor = null;

  let appliedFilters = {
    targetUserId: null,
    action: 'all',
    state: 'all',
  };

  const endpoint = '/api/dashboard/moderation-cases';

  const heading = element(
    'div',
    'dashboard-section-heading',
  );

  const copy = element('div');

  const title = element(
    'h2',
    '',
    'Advertências e casos',
  );

  title.id = 'moderation-cases-title';

  copy.append(
    element('p', 'eyebrow', 'ADMINISTRAÇÃO'),
    title,
    element(
      'p',
      'dashboard-description',
      'Prepare rascunhos de advertências e ações de moderação e consulte o histórico dos casos.',
    ),
  );

  heading.append(copy);

  const status = element(
    'p',
    'moderation-case-status',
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
    'moderation-case-module',
  );

  const root = element(
    'div',
    'mabel-panel-list',
  );

  const editor = element(
    'div',
    'moderation-case-editor',
  );

  editor.hidden = true;

  const details = element(
    'div',
    'moderation-case-details',
  );

  details.hidden = true;

  module.append(root, editor, details);

  section.replaceChildren(
    heading,
    status,
    error,
    module,
    element(
      'p',
      'moderation-case-note',
      'Nesta etapa, salvar cria somente um rascunho. Nenhuma advertência, castigo, expulsão ou alteração de banimento será enviada ao Discord.',
    ),
  );

  function address(
    id = null,
    before = null,
    filters = null,
  ) {
    const query = new URLSearchParams({
      guild_id: guildId,
    });

    if (id === null && filters !== null) {
      if (before) {
        query.set('before', before);
      }

      if (filters.targetUserId) {
        query.set(
          'target_user_id',
          filters.targetUserId,
        );
      }

      if (filters.action !== 'all') {
        query.set('action', filters.action);
      }

      if (filters.state !== 'all') {
        query.set('state', filters.state);
      }
    }

    return `${endpoint}${id ? `/${id}` : ''}?${query}`;
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function clearError() {
    error.textContent = '';
    error.hidden = true;
  }

  function dirty() {
    return (
      !editor.hidden &&
      snapshot &&
      snapshot() !== baseline
    );
  }

  function closeMenus() {
    items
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
      .querySelectorAll('button, input, select, textarea')
      .forEach((item) => {
        item.disabled = busy || expired;
      });

    module
      .querySelectorAll('[data-write="true"]')
      .forEach((item) => {
        item.disabled = busy || expired || stale;
      });

    items.querySelectorAll('summary').forEach((item) => {
      item.setAttribute(
        'aria-disabled',
        String(busy || expired),
      );

      item.tabIndex = busy || expired ? -1 : 0;
    });

    if (busy || expired) {
      closeMenus();
    }

    if (syncEditor) {
      syncEditor();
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
        'Não foi possível confirmar a resposta. Atualize a lista antes de tentar novamente.',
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
          ? 'O caso mudou ou não está mais disponível para esta operação. Volte à lista e atualize antes de continuar.'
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

  function validSettings(value) {
    return (
      value &&
      isDiscordId(value.targetUserId) &&
      ACTIONS.some(
        ([id]) => id === value.action,
      ) &&
      typeof value.reason === 'string' &&
      value.reason.trim().length > 0 &&
      value.reason.length <= 2000 &&
      !value.reason.includes('\u0000') &&
      (
        value.action === 'timeout'
          ? (
              Number.isInteger(value.timeoutSeconds) &&
              value.timeoutSeconds >= 60 &&
              value.timeoutSeconds <= 2419200
            )
          : value.timeoutSeconds === null
      )
    );
  }

  function checkCase(value) {
    if (
      !value ||
      !isCaseId(value.id) ||
      value.guildId !== guildId ||
      !validSettings(value) ||
      !STATES.some(([id]) => id === value.state) ||
      !Number.isInteger(value.revision) ||
      value.revision < 1 ||
      !isDiscordId(value.createdBy) ||
      !isDiscordId(value.updatedBy) ||
      !isDate(value.createdAt) ||
      !isDate(value.updatedAt)
    ) {
      throw new Error(
        'O servidor retornou um caso inválido. Atualize a lista.',
      );
    }

    const application = value.state === 'draft'
      ? (
          value.appliedBy === null &&
          value.appliedAt === null
        )
      : (
          isDiscordId(value.appliedBy) &&
          isDate(value.appliedAt)
        );

    const revocation = value.state === 'revoked'
      ? (
          isDiscordId(value.revokedBy) &&
          isDate(value.revokedAt) &&
          typeof value.revocationReason === 'string' &&
          value.revocationReason.trim().length > 0 &&
          value.revocationReason.length <= 2000
        )
      : (
          value.revokedBy === null &&
          value.revokedAt === null &&
          value.revocationReason === null
        );

    if (!application || !revocation) {
      throw new Error(
        'O estado do caso recebido é inválido. Atualize a lista.',
      );
    }

    return value;
  }

  function matchesFilters(
    value,
    filters = appliedFilters,
  ) {
    return (
      (
        !filters.targetUserId ||
        value.targetUserId === filters.targetUserId
      ) &&
      (
        filters.action === 'all' ||
        value.action === filters.action
      ) &&
      (
        filters.state === 'all' ||
        value.state === filters.state
      )
    );
  }

  function field(
    parent,
    labelText,
    input,
    id,
    help = '',
  ) {
    const wrapper = element(
      'div',
      'moderation-case-field',
    );

    input.id = id;

    const label = element('label', '', labelText);
    label.htmlFor = id;

    wrapper.append(label, input);

    if (help) {
      const hint = element(
        'p',
        'moderation-case-help',
        help,
      );

      hint.id = `${id}-help`;

      input.setAttribute(
        'aria-describedby',
        hint.id,
      );

      wrapper.append(hint);
    }

    parent.append(wrapper);

    return wrapper;
  }

  function select(options, value) {
    const input = element('select');

    for (const [id, label] of options) {
      const option = element(
        'option',
        '',
        label,
      );

      option.value = id;
      input.append(option);
    }

    input.value = value;

    return input;
  }

  function badge(value) {
    const item = element(
      'span',
      'mabel-panel-list__badge',
      stateLabel(value),
    );

    item.dataset.state = value;

    return item;
  }

  function definitionList(values) {
    const list = element('dl');

    for (const [label, value] of values) {
      const row = element('div');

      row.append(
        element('dt', '', label),
        element('dd', '', value),
      );

      list.append(row);
    }

    return list;
  }

  const filterForm = element(
    'form',
    'moderation-case-form',
  );

  const filterFields = element(
    'div',
    'moderation-case-filters',
  );

  const memberFilter = element('input');

  memberFilter.type = 'text';
  memberFilter.inputMode = 'numeric';
  memberFilter.maxLength = 20;
  memberFilter.pattern = '[0-9]{17,20}';
  memberFilter.placeholder = 'Todos os membros';

  field(
    filterFields,
    'Filtrar pelo ID do membro',
    memberFilter,
    'moderation-case-member-filter',
  );

  const actionFilter = select(
    [
      ['all', 'Todas as ações'],
      ...ACTIONS,
    ],
    'all',
  );

  field(
    filterFields,
    'Ação',
    actionFilter,
    'moderation-case-action-filter',
  );

  const stateFilter = select(
    [
      ['all', 'Todos os estados'],
      ...STATES,
    ],
    'all',
  );

  field(
    filterFields,
    'Estado',
    stateFilter,
    'moderation-case-state-filter',
  );

  const filterActions = element(
    'div',
    'moderation-case-filter-actions',
  );

  const apply = element(
    'button',
    'button button-outline',
    'Aplicar filtros',
  );

  apply.type = 'submit';

  const clear = button(
    'Limpar filtros',
    'button button-outline',
    () => {
      memberFilter.value = '';
      actionFilter.value = 'all';
      stateFilter.value = 'all';

      void run(() =>
        loadPage(false, {
          targetUserId: null,
          action: 'all',
          state: 'all',
        }),
      );
    },
  );

  filterActions.append(apply, clear);
  filterForm.append(filterFields, filterActions);

  const toolbar = element(
    'div',
    'mabel-panel-list__toolbar',
  );

  const searchField = element(
    'div',
    'mabel-panel-list__search-field',
  );

  const searchLabel = element(
    'label',
    'mabel-panel-list__search-label',
    'Buscar nos casos carregados',
  );

  const search = element(
    'input',
    'mabel-panel-list__search',
  );

  search.id = 'moderation-case-search';
  search.type = 'search';
  search.placeholder =
    'Digite o número, o motivo ou o membro…';

  searchLabel.htmlFor = search.id;
  searchField.append(searchLabel, search);

  const count = element(
    'p',
    'mabel-panel-list__count',
  );

  count.setAttribute('role', 'status');
  toolbar.append(searchField, count);

  const create = button(
    '',
    'mabel-panel-list__create',
    () => {
      if (!busy && !expired && !stale) {
        openEditor(null);
      }
    },
  );

  create.dataset.write = 'true';

  const plus = element(
    'span',
    'mabel-panel-list__plus',
    '+',
  );

  plus.setAttribute('aria-hidden', 'true');

  create.append(
    plus,
    element('span', '', 'Criar rascunho de caso'),
  );

  const items = element(
    'div',
    'mabel-panel-list__items',
  );

  const footer = element(
    'div',
    'mabel-panel-list__footer',
  );

  const refresh = button(
    'Atualizar lista',
    'button button-outline',
    () => void run(() => loadPage(false)),
  );

  const more = button(
    'Carregar mais',
    'button button-outline',
    () => void run(() => loadPage(true)),
  );

  more.hidden = true;

  footer.append(refresh, more);

  root.append(
    filterForm,
    toolbar,
    create,
    items,
    footer,
  );

  filterForm.addEventListener('submit', (event) => {
    event.preventDefault();

    if (
      busy ||
      expired ||
      !filterForm.reportValidity()
    ) {
      return;
    }

    const targetUserId =
      memberFilter.value.trim() || null;

    if (
      targetUserId &&
      !isDiscordId(targetUserId)
    ) {
      showError(
        'Informe um ID de membro válido.',
      );

      return;
    }

    void run(() =>
      loadPage(false, {
        targetUserId,
        action: actionFilter.value,
        state: stateFilter.value,
      }),
    );
  });

  search.addEventListener('input', renderList);

  async function loadPage(
    append,
    filters = appliedFilters,
  ) {
    const cursor = append ? nextBefore : null;

    if (append && !cursor) return;

    const data = await request(
      address(null, cursor, filters),
    );

    if (
      data?.guild?.id !== guildId ||
      !isToken(data.csrfToken) ||
      !Array.isArray(data.cases) ||
      data.cases.length > 25 ||
      !(
        data.nextBefore === null ||
        isCaseId(data.nextBefore)
      )
    ) {
      throw new Error(
        'Lista de casos inválida. Recarregue a página.',
      );
    }

    const page = data.cases.map(checkCase);

    if (
      page.some(
        (item, index) =>
          !matchesFilters(item, filters) ||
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
        'Paginação de casos inválida. Atualize a lista.',
      );
    }

    cases = append
      ? [
          ...cases,
          ...page.filter(
            (item) =>
              !cases.some(
                (saved) => saved.id === item.id,
              ),
          ),
        ]
      : page;

    appliedFilters = { ...filters };
    nextBefore = data.nextBefore;
    csrfToken = data.csrfToken;
    stale = false;

    if (!append) {
      search.value = '';
    }

    renderList();

    status.textContent =
      'Lista de casos atualizada.';
  }

  function renderList() {
    const terms = normalize(search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const filtered = cases.filter((item) => {
      const text = normalize(
        `${item.id} ${item.targetUserId} ` +
        `${item.reason} ${actionLabel(item.action)} ` +
        `${stateLabel(item.state)}`,
      );

      return terms.every(
        (term) => text.includes(term),
      );
    });

    count.textContent = terms.length
      ? `${filtered.length} de ${cases.length} casos`
      : `${cases.length} caso(s) carregado(s)`;

    create.hidden = false;
    more.hidden = !nextBefore;

    items.replaceChildren();

    for (const item of filtered) {
      const row = element(
        'article',
        'mabel-panel-list__row',
      );

      const info = element(
        'div',
        'mabel-panel-list__info',
      );

      info.append(
        button(
          `Caso #${item.id} • ${actionLabel(item.action)}`,
          'mabel-panel-list__name',
          () => void openCase(item.id),
        ),

        element(
          'span',
          'mabel-panel-list__channel',
          `Membro: ${item.targetUserId}`,
        ),

        badge(item.state),
      );

      const menu = element(
        'details',
        'mabel-panel-list__menu',
      );

      const trigger = element(
        'summary',
        'mabel-panel-list__menu-trigger',
        '⋯',
      );

      trigger.setAttribute(
        'aria-label',
        `Ações do caso #${item.id}`,
      );

      trigger.addEventListener('click', (event) => {
        if (busy || expired) {
          event.preventDefault();
          return;
        }

        items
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

      actions.append(
        button(
          'Ver detalhes',
          'mabel-panel-list__menu-action',
          () => {
            menu.open = false;
            void openCase(item.id);
          },
        ),
      );

      if (item.state === 'draft') {
        const edit = button(
          'Editar rascunho',
          'mabel-panel-list__menu-action',
          () => {
            menu.open = false;

            if (!stale) {
              void openCase(item.id, true);
            }
          },
        );

        edit.dataset.write = 'true';

        const remove = button(
          'Excluir rascunho',
          'mabel-panel-list__menu-action ' +
          'mabel-panel-list__menu-action--danger',
          () => {
            menu.open = false;
            void deleteCase(item);
          },
        );

        remove.dataset.write = 'true';

        actions.append(edit, remove);
      }

      menu.append(trigger, actions);

      menu.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && menu.open) {
          event.preventDefault();

          menu.open = false;
          trigger.focus();
        }
      });

      row.append(info, menu);
      items.append(row);
    }

    if (!filtered.length) {
      items.append(
        element(
          'p',
          'mabel-panel-list__empty',
          terms.length
            ? 'Nenhum caso corresponde à busca.'
            : 'Nenhum caso encontrado para este servidor e estes filtros.',
        ),
      );
    }

    controls();
  }

  async function openCase(id, editing = false) {
    await run(async () => {
      const data = await request(
        address(id),
      );

      if (
        data?.guild?.id !== guildId ||
        !isToken(data.csrfToken)
      ) {
        throw new Error(
          'Resposta inválida. Atualize a lista.',
        );
      }

      const value = checkCase(data.case);

      if (value.id !== id) {
        throw new Error(
          'O caso recebido não corresponde ao selecionado.',
        );
      }

      csrfToken = data.csrfToken;

      if (
        editing &&
        value.state === 'draft' &&
        !stale
      ) {
        openEditor(value);
      } else {
        showDetails(value);

        if (editing && value.state !== 'draft') {
          showError(
            'Este caso não é um rascunho e está disponível somente para consulta.',
          );
        }
      }
    });
  }

  async function deleteCase(value) {
    if (stale || value.state !== 'draft') return;

    await run(async () => {
      if (
        !window.confirm(
          `Excluir o rascunho do caso #${value.id}?`,
        )
      ) {
        return;
      }

      const data = await request(
        address(value.id),
        'DELETE',
        {
          expectedRevision: value.revision,
        },
      );

      if (
        data?.deleted !== true ||
        data.id !== value.id
      ) {
        stale = true;

        throw new Error(
          'Não foi possível confirmar a exclusão. Atualize a lista.',
        );
      }

      cases = cases.filter(
        (item) => item.id !== value.id,
      );

      renderList();

      status.textContent =
        `Rascunho do caso #${value.id} excluído.`;
    });
  }

  function closeView(force = false) {
    if (!force && (busy || expired)) return;

    if (
      !force &&
      dirty() &&
      !window.confirm(
        'Descartar as alterações não salvas deste rascunho?',
      )
    ) {
      return;
    }

    editor.hidden = true;
    details.hidden = true;
    root.hidden = false;

    editor.replaceChildren();
    details.replaceChildren();

    current = null;
    snapshot = null;
    syncEditor = null;

    renderList();
    refresh.focus();
  }

  function showDetails(value) {
    root.hidden = true;
    editor.hidden = true;
    details.hidden = false;

    editor.replaceChildren();
    details.replaceChildren();

    current = null;
    snapshot = null;
    syncEditor = null;

    const card = element(
      'article',
      'moderation-case-card',
    );

    const top = element(
      'div',
      'moderation-case-details-heading',
    );

    top.append(
      element('h3', '', `Caso #${value.id}`),
      badge(value.state),
    );

    const values = [
      ['Membro — ID Discord', value.targetUserId],
      ['Ação', actionLabel(value.action)],
      ['Motivo', value.reason],
      [
        'Duração do castigo',
        value.timeoutSeconds === null
          ? 'Não se aplica'
          : `${value.timeoutSeconds} segundos`,
      ],
      ['Criado por — ID Discord', value.createdBy],
      ['Criado em', dateLabel(value.createdAt)],
      [
        'Última edição por — ID Discord',
        value.updatedBy,
      ],
      [
        'Última edição em',
        dateLabel(value.updatedAt),
      ],
    ];

    if (value.state !== 'draft') {
      values.push(
        ['Aplicado por — ID Discord', value.appliedBy],
        ['Aplicado em', dateLabel(value.appliedAt)],
      );
    }

    if (value.state === 'revoked') {
      values.push(
        ['Revogado por — ID Discord', value.revokedBy],
        ['Revogado em', dateLabel(value.revokedAt)],
        ['Motivo da revogação', value.revocationReason],
      );
    }

    card.append(
      top,
      definitionList(values),
    );

    if (value.state === 'draft') {
      card.append(
        element(
          'p',
          'moderation-case-warning',
          'Este caso é um rascunho. Nenhuma ação foi aplicada ao membro por este cadastro.',
        ),
      );
    }

    const actions = element(
      'div',
      'moderation-case-actions',
    );

    if (value.state === 'draft') {
      const edit = button(
        'Editar rascunho',
        'button button-outline',
        () => {
          if (!busy && !expired && !stale) {
            openEditor(value);
          }
        },
      );

      edit.dataset.write = 'true';
      actions.append(edit);
    }

    actions.append(
      button(
        'Voltar para a lista',
        'button button-outline',
        () => closeView(),
      ),
    );

    details.append(card, actions);

    status.textContent =
      `Detalhes do caso #${value.id}.`;

    controls();
  }

  function openEditor(value) {
    if (
      expired ||
      stale ||
      (value && value.state !== 'draft')
    ) {
      return;
    }

    clearError();
    closeMenus();

    current = value;

    root.hidden = true;
    details.hidden = true;
    editor.hidden = false;

    details.replaceChildren();
    editor.replaceChildren();

    const form = element(
      'form',
      'moderation-case-form',
    );

    const grid = element(
      'div',
      'moderation-case-editor-grid',
    );

    const card = element(
      'div',
      'moderation-case-card',
    );

    card.append(
      element(
        'h3',
        '',
        value
          ? `Editar rascunho #${value.id}`
          : 'Novo rascunho',
      ),
    );

    const member = element('input');

    member.type = 'text';
    member.inputMode = 'numeric';
    member.pattern = '[0-9]{17,20}';
    member.maxLength = 20;
    member.required = true;
    member.value = value?.targetUserId || '';
    member.placeholder = 'ID do usuário no Discord';

    field(
      card,
      'Membro — ID Discord',
      member,
      'moderation-case-target',
      'Informe o ID completo do usuário. Este cadastro prepara um rascunho; não aplica a ação.',
    );

    const action = select(
      ACTIONS,
      value?.action || 'warn',
    );

    field(
      card,
      'Ação prevista',
      action,
      'moderation-case-action',
    );

    const reason = element('textarea');

    reason.rows = 6;
    reason.maxLength = 2000;
    reason.required = true;
    reason.value = value?.reason || '';
    reason.placeholder =
      'Descreva o motivo deste caso…';

    field(
      card,
      'Motivo',
      reason,
      'moderation-case-reason',
    );

    const characters = element(
      'p',
      'moderation-case-character-count',
    );

    card.append(characters);

    const timeout = element('input');

    timeout.type = 'number';
    timeout.min = '60';
    timeout.max = '2419200';
    timeout.step = '1';
    timeout.value = String(
      value?.timeoutSeconds ?? 600,
    );

    const duration = field(
      card,
      'Duração do castigo em segundos',
      timeout,
      'moderation-case-timeout',
      'Entre 60 segundos e 28 dias. Exemplo: 600 segundos = 10 minutos.',
    );

    const preview = element(
      'aside',
      'moderation-case-preview',
    );

    preview.setAttribute(
      'aria-label',
      'Resumo do rascunho',
    );

    const actions = element(
      'div',
      'moderation-case-actions',
    );

    const save = element(
      'button',
      'button button-primary',
      'Salvar rascunho',
    );

    save.type = 'submit';
    save.dataset.write = 'true';

    actions.append(
      save,
      button(
        'Fechar editor',
        'button button-outline',
        () => closeView(),
      ),
    );

    grid.append(card, preview);
    form.append(grid, actions);
    editor.append(form);

    function readSettings() {
      return {
        targetUserId: member.value.trim(),
        action: action.value,

        reason: reason.value
          .replace(/\r\n?/g, '\n')
          .trim(),

        timeoutSeconds:
          action.value === 'timeout'
            ? timeout.valueAsNumber
            : null,
      };
    }

    function updatePreview() {
      const settings = readSettings();

      characters.textContent =
        `${reason.value.length} de 2000 caracteres`;

      preview.replaceChildren(
        element(
          'p',
          'moderation-case-preview-label',
          'RESUMO',
        ),

        element(
          'h3',
          '',
          value
            ? `Rascunho do caso #${value.id}`
            : 'Novo caso de moderação',
        ),

        badge('draft'),

        definitionList([
          [
            'Membro — ID Discord',
            settings.targetUserId || 'Não informado',
          ],
          [
            'Ação prevista',
            actionLabel(settings.action),
          ],
          [
            'Motivo',
            settings.reason || 'Não informado',
          ],
          [
            'Duração',
            settings.action === 'timeout'
              ? `${timeout.value || '—'} segundos`
              : 'Não se aplica',
          ],
        ]),

        element(
          'p',
          'moderation-case-warning',
          'Salvar cria somente um rascunho. A ação não será executada no Discord.',
        ),
      );
    }

    syncEditor = () => {
      const timed = action.value === 'timeout';

      duration.hidden = !timed;
      timeout.required = timed;

      timeout.disabled =
        busy || expired || !timed;

      save.disabled =
        busy || expired || stale;
    };

    snapshot = () =>
      JSON.stringify({
        ...readSettings(),
        targetUserId: member.value,
        reason: reason.value,
      });

    baseline = snapshot();

    form.addEventListener(
      'input',
      updatePreview,
    );

    form.addEventListener('change', () => {
      syncEditor();
      updatePreview();
    });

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

      const settings = readSettings();

      if (!validSettings(settings)) {
        showError(
          'Revise o ID do membro, o motivo e a duração do castigo.',
        );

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
          saved = checkCase(data?.case);

          if (
            data.saved !== true ||
            saved.state !== 'draft' ||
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
            'Não foi possível confirmar o salvamento. Volte à lista e atualize antes de continuar.',
          );
        }

        cases = cases.filter(
          (item) => item.id !== saved.id,
        );

        if (matchesFilters(saved)) {
          cases.push(saved);
        }

        cases.sort(
          (a, b) =>
            BigInt(a.id) > BigInt(b.id) ? -1 : 1,
        );

        search.value = '';

        closeView(true);

        status.textContent =
          `Rascunho do caso #${saved.id} salvo.` +
          (
            matchesFilters(saved)
              ? ''
              : ' Ele não corresponde aos filtros atuais.'
          );
      });
    });

    status.textContent = value
      ? `Editando o rascunho #${value.id}.`
      : 'Preencha os campos para preparar um caso.';

    controls();
    updatePreview();
    member.focus();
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

    items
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

  return controller;
}
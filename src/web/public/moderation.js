const RULE_TYPES = [
  ['message_spam', 'Excesso de mensagens'],
  ['mention_spam', 'Excesso de menções'],
  ['invite_links', 'Convites para servidores'],
  ['external_links', 'Links externos'],
];

const ACTIONS = [
  ['warn', 'Advertir'],
  ['delete', 'Excluir mensagem'],
  ['timeout', 'Aplicar castigo temporário'],
];

const DEFAULTS = {
  name: '',
  ruleType: 'message_spam',
  enabled: false,
  action: 'warn',
  timeoutSeconds: null,
  messageLimit: 5,
  windowSeconds: 10,
  mentionLimit: null,
  exemptChannelIds: [],
  exemptRoleIds: [],
};

const MAX_ID = 9223372036854775807n;

const isDiscordId = (value) =>
  typeof value === 'string' &&
  /^\d{17,20}$/.test(value);

const isRuleId = (value) =>
  typeof value === 'string' &&
  /^[1-9]\d{0,18}$/.test(value) &&
  BigInt(value) <= MAX_ID;

const isToken = (value) =>
  typeof value === 'string' &&
  /^[A-Za-z0-9_-]{43}$/.test(value);

const normalize = (value) =>
  String(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');

function node(tag, className = '', text = '') {
  const item = document.createElement(tag);

  item.className = className;
  item.textContent = text;

  return item;
}

function button(text, className, action) {
  const item = node('button', className, text);

  item.type = 'button';

  if (action) {
    item.addEventListener('click', action);
  }

  return item;
}

function loadStyles() {
  const existing = document.querySelector(
    'link[data-mabel-moderation]',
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
            'Não foi possível carregar o estilo da Moderação. Recarregue a página.',
          ),
        );
      },
      { once: true },
    );

    if (!existing) {
      link.rel = 'stylesheet';
      link.href = '/moderation.css';
      link.dataset.mabelModeration = 'true';

      document.head.append(link);
    }
  });
}

export async function initializeModeration({
  guildId,
  onSessionExpired = () => {},
}) {
  if (!isDiscordId(guildId)) {
    throw new Error('Servidor inválido.');
  }

  const section = document.getElementById('moderacao');

  if (!section) {
    throw new Error(
      'A seção de Moderação não foi encontrada.',
    );
  }

  await loadStyles();

  let rules = [];
  let channels = [];
  let roles = [];

  let csrfToken = '';
  let nextBefore = null;

  let busy = false;
  let expired = false;
  let stale = false;

  let current = null;
  let formState = null;
  let baseline = '';

  const endpoint = '/api/dashboard/moderation';

  const title = node('h2', '', 'Moderação');
  title.id = 'moderation-title';

  const heading = node(
    'div',
    'dashboard-section-heading',
  );

  const headingCopy = node('div');

  headingCopy.append(
    node('p', 'eyebrow', 'ADMINISTRAÇÃO'),
    title,
    node(
      'p',
      'dashboard-description',
      'Crie regras de moderação e escolha as exceções de cada uma.',
    ),
  );

  heading.append(headingCopy);

  const status = node(
    'p',
    'moderation-status',
    'Carregando regras de moderação…',
  );

  status.setAttribute('role', 'status');

  const error = node(
    'p',
    'dashboard-notice dashboard-notice-error',
  );

  error.setAttribute('role', 'alert');
  error.hidden = true;

  const root = node('div', 'mabel-panel-list');
  const editor = node('div', 'moderation-editor');

  editor.hidden = true;

  const note = node(
    'p',
    'moderation-note',
    'Nesta etapa, as regras ficam salvas no dashboard. A execução das ações no Discord será integrada depois.',
  );

  section.replaceChildren(
    heading,
    status,
    error,
    root,
    editor,
    note,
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
    'Buscar nas regras carregadas',
  );

  searchLabel.htmlFor = 'moderation-search';

  const search = node(
    'input',
    'mabel-panel-list__search',
  );

  search.id = 'moderation-search';
  search.type = 'search';
  search.placeholder =
    'Digite o nome, o tipo ou a ação…';

  searchField.append(searchLabel, search);

  const count = node(
    'p',
    'mabel-panel-list__count',
  );

  toolbar.append(searchField, count);

  const create = button(
    '',
    'mabel-panel-list__create',
    () => openEditor(null),
  );

  const plus = node(
    'span',
    'mabel-panel-list__plus',
    '+',
  );

  plus.setAttribute('aria-hidden', 'true');

  create.append(
    plus,
    node('span', '', 'Criar regra de moderação'),
  );

  const items = node(
    'div',
    'mabel-panel-list__items',
  );

  const footer = node(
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
    toolbar,
    create,
    items,
    footer,
  );

  function address(id = null, before = null) {
    const query = new URLSearchParams({
      guild_id: guildId,
    });

    if (before) query.set('before', before);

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
      formState &&
      formState.snapshot() !== baseline
    );
  }

  function closeMenus() {
    items
      .querySelectorAll('details[open]')
      .forEach((menu) => {
        menu.open = false;
      });
  }

  function syncControls() {
    root.setAttribute('aria-busy', String(busy));
    editor.setAttribute('aria-busy', String(busy));

    section
      .querySelectorAll('button, input, select')
      .forEach((item) => {
        item.disabled = busy || expired;
      });

    create.disabled = busy || expired || stale;

    items.querySelectorAll('button').forEach((item) => {
      item.disabled = busy || expired || stale;
    });

    items.querySelectorAll('summary').forEach((item) => {
      item.setAttribute(
        'aria-disabled',
        String(busy || expired || stale),
      );

      item.tabIndex =
        busy || expired || stale ? -1 : 0;
    });

    if (formState) {
      formState.sync();
    }

    if (busy || expired || stale) {
      closeMenus();
    }
  }

  function disable() {
    expired = true;
    syncControls();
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
          ? 'Esta regra mudou ou foi excluída em outra sessão. Feche o editor e atualize a lista.'
          : typeof data?.error === 'string'
            ? data.error
            : 'Não foi possível concluir a solicitação.',
      );
    }

    if (expired) {
      throw new Error(
        'Sua sessão expirou. Entre novamente com o Discord.',
      );
    }

    return data;
  }

  async function run(action) {
    if (busy || expired) return;

    busy = true;
    clearError();
    syncControls();

    try {
      await action();
    } catch (failure) {
      showError(failure.message);
    } finally {
      busy = false;
      syncControls();
    }
  }

  function validSettings(value) {
    const integer = (number, min, max) =>
      Number.isInteger(number) &&
      number >= min &&
      number <= max;

    const ids = (list) =>
      Array.isArray(list) &&
      list.length <= 100 &&
      list.every(isDiscordId) &&
      new Set(list).size === list.length;

    return (
      value &&
      typeof value.name === 'string' &&
      value.name.trim().length > 0 &&
      value.name.length <= 100 &&
      !/[\u0000\r\n]/.test(value.name) &&
      typeof value.enabled === 'boolean' &&

      RULE_TYPES.some(
        ([type]) => type === value.ruleType,
      ) &&

      ACTIONS.some(
        ([action]) => action === value.action,
      ) &&

      (
        value.action === 'timeout'
          ? integer(value.timeoutSeconds, 60, 2419200)
          : value.timeoutSeconds === null
      ) &&

      (
        value.ruleType === 'message_spam'
          ? (
              integer(value.messageLimit, 2, 100) &&
              integer(value.windowSeconds, 1, 300)
            )
          : (
              value.messageLimit === null &&
              value.windowSeconds === null
            )
      ) &&

      (
        value.ruleType === 'mention_spam'
          ? integer(value.mentionLimit, 2, 100)
          : value.mentionLimit === null
      ) &&

      ids(value.exemptChannelIds) &&
      ids(value.exemptRoleIds) &&
      !value.exemptRoleIds.includes(guildId)
    );
  }

  function checkRule(value) {
    if (
      !value ||
      !isRuleId(value.id) ||
      value.guildId !== guildId ||
      !Number.isInteger(value.revision) ||
      value.revision < 1 ||
      !validSettings(value)
    ) {
      throw new Error(
        'O servidor retornou uma regra inválida. Atualize a lista.',
      );
    }

    return value;
  }

  function typeLabel(value) {
    return (
      RULE_TYPES.find(([type]) => type === value)?.[1] ||
      value
    );
  }

  function actionLabel(value) {
    return (
      ACTIONS.find(([action]) => action === value)?.[1] ||
      value
    );
  }

  async function loadPage(append) {
    const cursor = append ? nextBefore : null;

    if (append && !cursor) return;

    const data = await request(
      address(null, cursor),
    );

    if (
      data?.guild?.id !== guildId ||
      !isToken(data.csrfToken) ||
      !Array.isArray(data.rules) ||
      data.rules.length > 25 ||

      !Array.isArray(data.channels) ||
      !data.channels.every(
        (item) =>
          isDiscordId(item.id) &&
          typeof item.name === 'string' &&
          [0, 5].includes(item.type),
      ) ||

      !Array.isArray(data.roles) ||
      !data.roles.every(
        (item) =>
          isDiscordId(item.id) &&
          item.id !== guildId &&
          typeof item.name === 'string',
      ) ||

      !(
        data.nextBefore === null ||
        isRuleId(data.nextBefore)
      )
    ) {
      throw new Error(
        'A lista recebida é inválida. Recarregue a página.',
      );
    }

    const page = data.rules.map(checkRule);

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
        'A paginação recebida é inválida. Atualize a lista.',
      );
    }

    rules = append
      ? [
          ...rules,
          ...page.filter(
            (item) =>
              !rules.some(
                (saved) => saved.id === item.id,
              ),
          ),
        ]
      : page;

    channels = data.channels;
    roles = data.roles;
    csrfToken = data.csrfToken;
    nextBefore = data.nextBefore;
    stale = false;

    renderList();

    status.textContent = 'Lista de regras atualizada.';
  }

  function renderList() {
    const terms = normalize(search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const filtered = rules.filter((item) => {
      const text = normalize(
        `${item.name} ${typeLabel(item.ruleType)} ${actionLabel(item.action)}`,
      );

      return terms.every(
        (term) => text.includes(term),
      );
    });

    count.textContent = terms.length
      ? `${filtered.length} de ${rules.length} regras`
      : `${rules.length} regra(s) carregada(s)`;

    // Este módulo permite várias regras por servidor.
    create.hidden = false;

    more.hidden = !nextBefore;

    items.replaceChildren();

    for (const rule of filtered) {
      const row = node(
        'article',
        'mabel-panel-list__row',
      );

      const info = node(
        'div',
        'mabel-panel-list__info',
      );

      const name = button(
        rule.name,
        'mabel-panel-list__name',
        () => void editRule(rule),
      );

      const badge = node(
        'span',
        'mabel-panel-list__badge',
        rule.enabled ? 'Ativada' : 'Desativada',
      );

      badge.dataset.state = rule.enabled
        ? 'active'
        : 'inactive';

      info.append(
        name,

        node(
          'span',
          'mabel-panel-list__channel',
          `${typeLabel(rule.ruleType)} • ${actionLabel(rule.action)}`,
        ),

        badge,
      );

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
        `Ações: ${rule.name}`,
      );

      trigger.addEventListener('click', (event) => {
        if (busy || expired || stale) {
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

      const actions = node(
        'div',
        'mabel-panel-list__menu-content',
      );

      actions.append(
        button(
          'Editar regra',
          'mabel-panel-list__menu-action',
          () => {
            menu.open = false;
            void editRule(rule);
          },
        ),

        button(
          'Excluir regra',
          'mabel-panel-list__menu-action mabel-panel-list__menu-action--danger',
          () => {
            menu.open = false;
            void deleteRule(rule);
          },
        ),
      );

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
        node(
          'p',
          'mabel-panel-list__empty',
          terms.length
            ? 'Nenhuma regra corresponde à busca.'
            : 'Nenhuma regra de moderação criada neste servidor.',
        ),
      );
    }

    syncControls();
  }

  async function editRule(rule) {
    if (stale) return;

    await run(async () => {
      const data = await request(
        address(rule.id),
      );

      if (
        data?.guild?.id !== guildId ||
        !isToken(data.csrfToken)
      ) {
        throw new Error(
          'Resposta inválida. Atualize a lista.',
        );
      }

      const latest = checkRule(data.rule);

      if (latest.id !== rule.id) {
        throw new Error(
          'A regra recebida não corresponde à selecionada.',
        );
      }

      csrfToken = data.csrfToken;

      openEditor(latest, true);
    });
  }

  async function deleteRule(rule) {
    if (stale) return;

    await run(async () => {
      if (
        !window.confirm(
          `Excluir a regra “${rule.name}”?`,
        )
      ) {
        return;
      }

      const data = await request(
        address(rule.id),
        'DELETE',
        {
          expectedRevision: rule.revision,
        },
      );

      if (
        data?.deleted !== true ||
        data.id !== rule.id
      ) {
        stale = true;

        throw new Error(
          'Não foi possível confirmar a exclusão. Atualize a lista.',
        );
      }

      rules = rules.filter(
        (item) => item.id !== rule.id,
      );

      renderList();

      status.textContent =
        `Regra “${rule.name}” excluída.`;
    });
  }

  function field(
    parent,
    labelText,
    input,
    id,
    help = '',
  ) {
    const wrapper = node(
      'div',
      'moderation-field',
    );

    input.id = id;

    const label = node('label', '', labelText);
    label.htmlFor = id;

    wrapper.append(label, input);

    if (help) {
      const hint = node(
        'p',
        'moderation-help',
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
    const input = node('select');

    for (const [id, text] of options) {
      const option = node('option', '', text);
      option.value = id;

      input.append(option);
    }

    input.value = value;

    return input;
  }

  function number(value, min, max) {
    const input = node('input');

    input.type = 'number';
    input.min = String(min);
    input.max = String(max);
    input.step = '1';
    input.value = String(value);

    return input;
  }

  function checklist(
    parent,
    labelText,
    available,
    selected,
    kind,
  ) {
    const group = node(
      'div',
      'moderation-exemptions',
    );

    const label = node(
      'p',
      'moderation-exemptions-title',
      labelText,
    );

    label.id = `moderation-exempt-${kind}`;

    const list = node(
      'div',
      'moderation-checklist',
    );

    list.setAttribute('role', 'group');

    list.setAttribute(
      'aria-labelledby',
      label.id,
    );

    const all = [...available];

    for (const id of selected) {
      if (!all.some((item) => item.id === id)) {
        all.push({
          id,
          name:
            `Indisponível (${id}) — desmarque para remover`,
        });
      }
    }

    const inputs = all.map((item) => {
      const row = node(
        'label',
        'moderation-check',
      );

      const input = node('input');

      input.type = 'checkbox';
      input.value = item.id;
      input.checked = selected.includes(item.id);

      row.append(
        input,

        node(
          'span',
          '',
          `${kind === 'channels' ? '# ' : ''}${item.name}`,
        ),
      );

      list.append(row);

      return input;
    });

    if (!all.length) {
      list.append(
        node(
          'p',
          'moderation-checklist-empty',
          'Nenhuma opção disponível.',
        ),
      );
    }

    group.append(label, list);
    parent.append(group);

    return () =>
      inputs
        .filter((input) => input.checked)
        .map((input) => input.value)
        .sort();
  }

  function closeEditor(force = false) {
    if (!force && (busy || expired)) return;

    if (
      !force &&
      dirty() &&
      !window.confirm(
        'Descartar as alterações não salvas desta regra?',
      )
    ) {
      return;
    }

    editor.hidden = true;
    root.hidden = false;

    editor.replaceChildren();

    current = null;
    formState = null;

    renderList();
    refresh.focus();
  }

  function openEditor(rule, duringLoad = false) {
    if (
      expired ||
      stale ||
      (busy && !duringLoad)
    ) {
      return;
    }

    clearError();
    closeMenus();

    current = rule;

    const value = rule || DEFAULTS;

    root.hidden = true;
    editor.hidden = false;
    editor.replaceChildren();

    const form = node(
      'form',
      'moderation-form',
    );

    const grid = node(
      'div',
      'moderation-editor-grid',
    );

    const fields = node(
      'div',
      'moderation-fields',
    );

    const general = node(
      'div',
      'moderation-card',
    );

    general.append(
      node(
        'h3',
        '',
        rule ? 'Editar regra' : 'Nova regra',
      ),
    );

    const name = node('input');

    name.type = 'text';
    name.maxLength = 100;
    name.required = true;
    name.value = value.name;
    name.placeholder =
      'Ex.: Proteção contra spam no chat';

    field(
      general,
      'Nome da regra',
      name,
      'moderation-name',
    );

    const type = select(
      RULE_TYPES,
      value.ruleType,
    );

    field(
      general,
      'Tipo de regra',
      type,
      'moderation-type',
    );

    const enabledLabel = node(
      'label',
      'moderation-toggle',
    );

    const enabled = node('input');

    enabled.type = 'checkbox';
    enabled.checked = value.enabled;

    enabledLabel.append(
      enabled,
      node(
        'span',
        '',
        'Deixar esta regra ativada na configuração',
      ),
    );

    general.append(enabledLabel);

    const limits = node(
      'div',
      'moderation-card',
    );

    limits.append(
      node('h3', '', 'Condições da regra'),
    );

    const messageLimit = number(
      value.messageLimit ?? 5,
      2,
      100,
    );

    const windowSeconds = number(
      value.windowSeconds ?? 10,
      1,
      300,
    );

    const messageFields = node(
      'div',
      'moderation-field-grid',
    );

    field(
      messageFields,
      'Quantidade de mensagens',
      messageLimit,
      'moderation-message-limit',
    );

    field(
      messageFields,
      'Intervalo em segundos',
      windowSeconds,
      'moderation-window',
    );

    const mentionLimit = number(
      value.mentionLimit ?? 5,
      2,
      100,
    );

    const mentionField = field(
      limits,
      'Quantidade de menções na mensagem',
      mentionLimit,
      'moderation-mention-limit',
    );

    const explanation = node(
      'p',
      'moderation-help',
    );

    limits.append(
      messageFields,
      explanation,
    );

    const actionCard = node(
      'div',
      'moderation-card',
    );

    actionCard.append(
      node('h3', '', 'Ação prevista'),
    );

    const action = select(
      ACTIONS,
      value.action,
    );

    field(
      actionCard,
      'O que fazer quando a regra for acionada',
      action,
      'moderation-action',
    );

    const timeout = number(
      value.timeoutSeconds ?? 600,
      60,
      2419200,
    );

    const timeoutField = field(
      actionCard,
      'Duração do castigo em segundos',
      timeout,
      'moderation-timeout',
      'Mínimo de 60 segundos e máximo de 28 dias.',
    );

    const exceptions = node(
      'div',
      'moderation-card',
    );

    exceptions.append(
      node('h3', '', 'Exceções'),
      node(
        'p',
        'moderation-help',
        'A regra ignorará os canais selecionados e os membros que tiverem algum dos cargos selecionados. Até 100 canais e 100 cargos por regra.',
      ),
    );

    const selectedChannels = checklist(
      exceptions,
      'Canais ignorados',
      channels,
      value.exemptChannelIds,
      'channels',
    );

    const selectedRoles = checklist(
      exceptions,
      'Cargos ignorados',
      roles,
      value.exemptRoleIds,
      'roles',
    );

    fields.append(
      general,
      limits,
      actionCard,
      exceptions,
    );

    const preview = node(
      'aside',
      'moderation-preview',
    );

    preview.setAttribute(
      'aria-label',
      'Resumo da regra',
    );

    const actions = node(
      'div',
      'moderation-actions',
    );

    const save = node(
      'button',
      'button button-primary',
      'Salvar regra',
    );

    save.type = 'submit';

    actions.append(
      save,
      button(
        'Fechar editor',
        'button button-outline',
        () => closeEditor(),
      ),
    );

    grid.append(fields, preview);
    form.append(grid, actions);
    editor.append(form);

    function readSettings() {
      return {
        name: name.value.trim(),
        ruleType: type.value,
        enabled: enabled.checked,
        action: action.value,

        timeoutSeconds:
          action.value === 'timeout'
            ? timeout.valueAsNumber
            : null,

        messageLimit:
          type.value === 'message_spam'
            ? messageLimit.valueAsNumber
            : null,

        windowSeconds:
          type.value === 'message_spam'
            ? windowSeconds.valueAsNumber
            : null,

        mentionLimit:
          type.value === 'mention_spam'
            ? mentionLimit.valueAsNumber
            : null,

        exemptChannelIds: selectedChannels(),
        exemptRoleIds: selectedRoles(),
      };
    }

    function updatePreview() {
      const settings = readSettings();
      const details = node('dl');

      const condition =
        settings.ruleType === 'message_spam'
          ? `${messageLimit.value || '—'} mensagens em ${windowSeconds.value || '—'} segundos`
          : settings.ruleType === 'mention_spam'
            ? `${mentionLimit.value || '—'} menções na mesma mensagem`
            : settings.ruleType === 'invite_links'
              ? 'Mensagens com convites para outros servidores'
              : 'Mensagens com links externos';

      const summaryRows = [
        [
          'Tipo',
          typeLabel(settings.ruleType),
        ],
        [
          'Condição',
          condition,
        ],
        [
          'Ação prevista',
          `${actionLabel(settings.action)}${
            settings.action === 'timeout'
              ? ` por ${timeout.value || '—'} segundos`
              : ''
          }`,
        ],
        [
          'Estado da configuração',
          settings.enabled ? 'Ativada' : 'Desativada',
        ],
        [
          'Exceções',
          `${settings.exemptChannelIds.length} canal(is) e ${settings.exemptRoleIds.length} cargo(s)`,
        ],
      ];

      for (const [label, text] of summaryRows) {
        const row = node('div');

        row.append(
          node('dt', '', label),
          node('dd', '', text),
        );

        details.append(row);
      }

      preview.replaceChildren(
        node(
          'p',
          'moderation-preview-label',
          'RESUMO',
        ),
        node(
          'h3',
          '',
          settings.name || 'Nova regra de moderação',
        ),
        details,
        node(
          'p',
          'moderation-help',
          'Salvar esta configuração ainda não executa ações no Discord.',
        ),
      );
    }

    function sync() {
      const spam =
        type.value === 'message_spam';

      const mentions =
        type.value === 'mention_spam';

      const castigo =
        action.value === 'timeout';

      messageFields.hidden = !spam;
      mentionField.hidden = !mentions;
      timeoutField.hidden = !castigo;

      messageLimit.required = spam;
      windowSeconds.required = spam;
      mentionLimit.required = mentions;
      timeout.required = castigo;

      messageLimit.disabled =
        busy || expired || !spam;

      windowSeconds.disabled =
        busy || expired || !spam;

      mentionLimit.disabled =
        busy || expired || !mentions;

      timeout.disabled =
        busy || expired || !castigo;

      save.disabled =
        busy || expired || stale;

      explanation.textContent = spam
        ? 'A regra considera a quantidade de mensagens de um mesmo membro dentro do intervalo escolhido.'
        : mentions
          ? 'A regra considera o limite de menções em uma única mensagem.'
          : type.value === 'invite_links'
            ? 'A regra identifica convites para outros servidores do Discord.'
            : 'A regra identifica links externos nos canais que não estiverem nas exceções.';
    }

    formState = {
      sync,

      snapshot: () =>
        JSON.stringify({
          ...readSettings(),
          name: name.value,
        }),
    };

    baseline = formState.snapshot();

    form.addEventListener(
      'input',
      updatePreview,
    );

    form.addEventListener('change', () => {
      sync();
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
          'Revise o nome, os limites, a duração e as exceções da regra.',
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
          saved = checkRule(data?.rule);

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
            'Não foi possível confirmar o salvamento. Feche o editor e atualize a lista.',
          );
        }

        rules = [
          saved,
          ...rules.filter(
            (item) => item.id !== saved.id,
          ),
        ].sort(
          (a, b) =>
            BigInt(a.id) > BigInt(b.id) ? -1 : 1,
        );

        search.value = '';

        closeEditor(true);

        status.textContent =
          `Regra “${saved.name}” salva no dashboard.`;
      });
    });

    status.textContent = rule
      ? `Editando “${rule.name}”.`
      : 'Preencha os campos para criar uma regra.';

    syncControls();
    updatePreview();
    name.focus();
  }

  search.addEventListener('input', renderList);

  busy = true;
  syncControls();

  try {
    await loadPage(false);
  } finally {
    busy = false;
    syncControls();
  }

  const navLink = document.querySelector(
    '#dashboard-sidebar a[href="#moderacao"]',
  );

  if (navLink) {
    const icon = navLink.querySelector(
      '[aria-hidden="true"]',
    );

    if (icon) {
      navLink.replaceChildren(
        icon,
        document.createTextNode(' Moderação'),
      );
    } else {
      navLink.textContent = 'Moderação';
    }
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

  return Object.freeze({ disable });
}
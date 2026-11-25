import { showEmbedColor } from '/embed-editor.js';
const byId = (id) => document.getElementById(id);

function element(tag, className = '', content) {
  const item = document.createElement(tag);
  item.className = className;

  if (content !== undefined) {
    item.textContent = content;
  }

  return item;
}

function actionButton(label, className) {
  const item = element('button', className, label);
  item.type = 'button';
  return item;
}

function searchText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

const welcomeIds = {
  enabled: 'welcome-enabled',
  channelId: 'welcome-channel',
  messageContent: 'welcome-message',
  embedEnabled: 'welcome-embed-enabled',
  embedColor: 'welcome-color',
  embedTitle: 'welcome-embed-title',
  embedDescription: 'welcome-description',
  embedFooter: 'welcome-footer',
  imageUrl: 'welcome-image',
  thumbnailUrl: 'welcome-thumbnail',
  showMemberAvatar: 'welcome-avatar',
};

const autoroleIds = {
  autoroleEnabled: 'autorole-enabled',
  autoroleId: 'autorole-select',
};

const allKeys = [
  ...Object.keys(welcomeIds),
  ...Object.keys(autoroleIds),
];

function isId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function httpsUrl(value) {
  if (
    typeof value !== 'string' ||
    !value.trim()
  ) {
    return null;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password
    )
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function validSettings(value, guildId) {
  return (
    value?.guildId === guildId &&
    Number.isSafeInteger(value.revision) &&
    value.revision >= 0 &&
    [
      'enabled',
      'embedEnabled',
      'showMemberAvatar',
      'autoroleEnabled',
      'welcomeCreated',
      'autoroleCreated',
    ].every(
      (key) => typeof value[key] === 'boolean',
    ) &&
    [
      'messageContent',
      'embedTitle',
      'embedDescription',
      'embedFooter',
    ].every(
      (key) => typeof value[key] === 'string',
    ) &&
    [
      'channelId',
      'autoroleId',
    ].every(
      (key) =>
        value[key] === null ||
        isId(value[key]),
    ) &&
    [
      'imageUrl',
      'thumbnailUrl',
    ].every(
      (key) =>
        value[key] === null ||
        httpsUrl(value[key]),
    ) &&
    Number.isInteger(value.embedColor) &&
    value.embedColor >= 0 &&
    value.embedColor <= 0xffffff
  );
}

function validContext(value, guildId) {
  return (
    value?.guildId === guildId &&
    isId(value.memberId) &&
    typeof value.memberName === 'string' &&
    typeof value.username === 'string' &&
    typeof value.guildName === 'string' &&
    Number.isSafeInteger(value.memberCount) &&
    value.memberCount >= 0 &&
    (
      value.avatarUrl === null ||
      httpsUrl(value.avatarUrl)
    )
  );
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

function makePanel(prefix, ids) {
  return {
    prefix,
    open: false,

    content: byId(`${prefix}-content`),

    section: byId(
      prefix === 'welcome'
        ? 'boas-vindas'
        : 'cargo-automatico',
    ),

    form: byId(`${prefix}-form`),
    fields: byId(`${prefix}-fields`),
    status: byId(`${prefix}-status`),
    error: byId(`${prefix}-error`),
    save: byId(`${prefix}-save`),
    result: byId(`${prefix}-save-status`),

    controls: Object.fromEntries(
      Object.entries(ids).map(
        ([key, id]) => [key, byId(id)],
      ),
    ),
  };
}

function option(value, label, disabled = false) {
  const item = new Option(label, value);
  item.disabled = disabled;
  return item;
}

function populateChannels(select, resources) {
  select.replaceChildren(
    option('', 'Sem canal configurado'),
  );

  const groups = new Map();

  for (const category of resources.categories) {
    const group =
      document.createElement('optgroup');

    group.label = category.name;
    groups.set(category.id, group);
  }

  const others =
    document.createElement('optgroup');

  others.label = 'Outros canais';

  for (const channel of resources.channels) {
    const group =
      groups.get(channel.parentId) ?? others;

    group.append(
      option(channel.id, `# ${channel.name}`),
    );
  }

  for (const group of [...groups.values(), others]) {
    if (group.children.length) {
      select.append(group);
    }
  }
}

function populateRoles(select, resources, guildId) {
  select.replaceChildren(
    option('', 'Sem cargo configurado'),
  );

  for (const role of resources.roles) {
    const restricted =
      role.id === guildId || role.managed;

    select.append(
      option(
        role.id,
        restricted
          ? `${role.name} — indisponível`
          : role.name,
        restricted,
      ),
    );
  }
}

function fillPanel(panel, settings) {
  for (
    const [key, control] of
    Object.entries(panel.controls)
  ) {
    const value = settings[key];

    if (control.type === 'checkbox') {
      control.checked = value;
    } else if (key === 'embedColor') {
      control.value =
        `#${value.toString(16).padStart(6, '0')}`;
      showEmbedColor(control);
    } else if (
      control instanceof HTMLSelectElement
    ) {
      if (
        value &&
        !Array.from(control.options).some(
          (item) => item.value === value,
        )
      ) {
        control.add(
          option(
            value,
            `Indisponível (${value}) — escolha outro`,
            true,
          ),
        );
      }

      control.value = value ?? '';
    } else {
      control.value = value ?? '';
    }
  }
}

function readPanel(panel) {
  const values = {};

  for (
    const [key, control] of
    Object.entries(panel.controls)
  ) {
    if (control.type === 'checkbox') {
      values[key] = control.checked;
    } else if (key === 'embedColor') {
      values[key] = Number.parseInt(
        control.value.slice(1),
        16,
      );
    } else if (
      [
        'channelId',
        'autoroleId',
        'imageUrl',
        'thumbnailUrl',
      ].includes(key)
    ) {
      values[key] =
        control.value.trim() || null;
    } else {
      values[key] = control.value;
    }
  }

  return values;
}

function drawPreview(container, settings, context) {
  const variables = {
    membro: `@${context.memberName}`,
    nome: context.memberName,
    usuario: context.username,
    servidor: context.guildName,
    total_membros: String(context.memberCount),
  };

  const fragment =
    document.createDocumentFragment();

  function text(parent, tag, className, template) {
    if (!template.trim()) return;

    const node = document.createElement(tag);
    node.className = className;

    node.textContent = template.replace(
      /\{(membro|nome|usuario|servidor|total_membros)\}/g,
      (_, key) => variables[key],
    );

    parent.append(node);
  }

  function image(
    parent,
    value,
    className,
    alt,
    width,
  ) {
    const url = httpsUrl(value);
    if (!url) return;

    const node = document.createElement('img');
    node.className = className;
    node.alt = alt;
    node.width = width;
    node.style.maxWidth = '100%';
    node.style.height = 'auto';
    node.loading = 'lazy';
    node.referrerPolicy = 'no-referrer';

    node.addEventListener(
      'error',
      () => {
        node.hidden = true;
      },
      { once: true },
    );

    node.src = url;
    parent.append(node);
  }

  text(
    fragment,
    'p',
    'welcome-preview-content',
    settings.messageContent,
  );

  if (settings.embedEnabled) {
    const embed =
      document.createElement('article');

    embed.className = 'welcome-preview-embed mabel-embed-preview';

    embed.style.borderLeft =
      `4px solid #${settings.embedColor
        .toString(16)
        .padStart(6, '0')}`;

    text(
      embed,
      'h4',
      'welcome-preview-title',
      settings.embedTitle,
    );

    text(
      embed,
      'p',
      'welcome-preview-description',
      settings.embedDescription,
    );

    const thumbnail =
      settings.thumbnailUrl ??
      (
        settings.showMemberAvatar
          ? context.avatarUrl
          : null
      );

    image(
      embed,
      thumbnail,
      'welcome-preview-thumbnail',
      'Miniatura',
      64,
    );

    image(
      embed,
      settings.imageUrl,
      'welcome-preview-image',
      'Imagem de boas-vindas',
      400,
    );

    text(
      embed,
      'small',
      'welcome-preview-footer',
      settings.embedFooter,
    );

    if (embed.childNodes.length) {
      fragment.append(embed);
    }
  }

  if (!fragment.childNodes.length) {
    text(
      fragment,
      'p',
      'dashboard-description',
      'Escreva uma mensagem para ver a prévia.',
    );
  }

  container.replaceChildren(fragment);
}

export async function initializeWelcomeEditor({
  guildId,
  resources,
  onSessionExpired,
}) {
  const welcome = makePanel(
    'welcome',
    welcomeIds,
  );

  const autorole = makePanel(
    'autorole',
    autoroleIds,
  );

  if (!welcome.form || !autorole.form) return;

  if (welcome.form.dataset.compactInitialized) {
    return;
  }

  welcome.form.dataset.compactInitialized = 'true';

  const panels = [welcome, autorole];
  const preview = byId('welcome-preview');

  const endpoint =
    `/api/dashboard/welcome?${new URLSearchParams({
      guild_id: guildId,
    })}`;

  let saved = null;
  let revision = null;
  let csrfToken = null;
  let context = null;
  let busy = false;
  let locked = true;

  function exists(panel) {
    return (
      saved?.[`${panel.prefix}Created`] === true
    );
  }

  function remember(settings) {
    saved = Object.fromEntries(
      [
        ...allKeys,
        'welcomeCreated',
        'autoroleCreated',
      ].map(
        (key) => [key, settings[key]],
      ),
    );

    revision = settings.revision;
  }

  function dirty(panel) {
    if (!saved) return false;

    return Object.entries(readPanel(panel)).some(
      ([key, value]) => value !== saved[key],
    );
  }

  function updateStatus(panel) {
    if (dirty(panel)) {
      panel.status.textContent =
        'Alterações não salvas.';
      return;
    }

    if (!exists(panel)) {
      panel.status.textContent =
        'Nenhuma configuração criada.';
      return;
    }

    if (panel === welcome) {
      panel.status.textContent = saved.enabled
        ? 'Mensagem de boas-vindas ativada.'
        : 'Mensagem de boas-vindas desativada.';
    } else {
      panel.status.textContent =
        saved.autoroleEnabled
          ? 'Cargo automático ativado.'
          : 'Cargo automático desativado.';
    }
  }

  function lockBoth(message) {
    locked = true;

    for (const panel of panels) {
      panel.status.textContent = message;
    }

    syncPanels();
  }

  function showError(panel, message) {
    panel.error.textContent = message;
    panel.error.hidden = false;
  }

  function expireSession() {
    csrfToken = null;
    lockBoth('Sessão expirada.');
    onSessionExpired?.();
  }

  function refreshPreview() {
    if (context) {
      drawPreview(
        preview,
        readPanel(welcome),
        context,
      );
    }
  }

  function openPanel(panel) {
    if (locked || busy || !saved) return;

    panel.open = true;
    panel.error.hidden = true;
    panel.result.textContent = '';

    syncPanels();

    if (panel === welcome) {
      refreshPreview();
    }

    Object.values(panel.controls)[0]?.focus();
  }

  function closePanel(panel) {
    if (locked || busy || !saved) return;

    if (
      dirty(panel) &&
      !window.confirm(
        'Descartar as alterações não salvas?',
      )
    ) {
      return;
    }

    fillPanel(panel, saved);
    panel.open = false;
    panel.error.hidden = true;
    panel.result.textContent = '';

    updateStatus(panel);

    if (panel === welcome) {
      refreshPreview();
    }

    syncPanels();

    const target = exists(panel)
      ? panel.view.items.querySelector('button')
      : panel.view.create;

    target?.focus();
  }

  function renderSummary(panel) {
    if (!panel.view) return;

    const view = panel.view;
    const disabled = locked || busy || !saved;

    view.root.hidden = panel.open;
    view.create.disabled = disabled;
    view.create.hidden = !saved || exists(panel);
    view.toolbar.hidden = !exists(panel);
    view.items.hidden = !exists(panel);
    view.search.disabled = disabled;
    view.items.replaceChildren();

    if (!saved || !exists(panel)) return;

    const isWelcome = panel === welcome;

    const title = isWelcome
      ? 'Mensagem de boas-vindas'
      : 'Cargo de entrada';

    const enabled = isWelcome
      ? saved.enabled
      : saved.autoroleEnabled;

    let destination;

    if (isWelcome) {
      const channel = resources.channels.find(
        (item) => item.id === saved.channelId,
      );

      destination = channel
        ? `em # ${channel.name}`
        : saved.channelId
          ? 'Canal indisponível'
          : 'Canal não escolhido';
    } else {
      const role = resources.roles.find(
        (item) => item.id === saved.autoroleId,
      );

      destination = role
        ? `Cargo: ${role.name}`
        : saved.autoroleId
          ? 'Cargo indisponível'
          : 'Cargo não escolhido';
    }

    const terms = searchText(view.search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const matches = terms.every(
      (term) =>
        searchText(
          `${title} ${destination}`,
        ).includes(term),
    );

    view.count.textContent = matches
      ? '1 configuração por servidor'
      : '0 resultados';

    if (!matches) {
      view.items.append(
        element(
          'p',
          'mabel-panel-list__empty',
          'Nenhuma configuração corresponde à busca.',
        ),
      );

      return;
    }

    const row = element(
      'article',
      'mabel-panel-list__row',
    );

    const info = element(
      'div',
      'mabel-panel-list__info',
    );

    const edit = actionButton(
      title,
      'mabel-panel-list__name',
    );

    edit.disabled = disabled;

    edit.addEventListener(
      'click',
      () => openPanel(panel),
    );

    const badge = element(
      'span',
      'mabel-panel-list__badge',
      enabled ? 'Ativado' : 'Desativado',
    );

    badge.dataset.state = enabled
      ? 'active'
      : 'inactive';

    info.append(
      edit,
      element(
        'span',
        'mabel-panel-list__channel',
        destination,
      ),
      badge,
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
      `Ações: ${title}`,
    );

    trigger.setAttribute(
      'aria-disabled',
      String(disabled),
    );

    trigger.tabIndex = disabled ? -1 : 0;

    trigger.addEventListener('click', (event) => {
      if (disabled) event.preventDefault();
    });

    const content = element(
      'div',
      'mabel-panel-list__menu-content',
    );

    const menuEdit = actionButton(
      'Editar configuração',
      'mabel-panel-list__menu-action',
    );

    menuEdit.disabled = disabled;

    menuEdit.addEventListener('click', () => {
      menu.open = false;
      openPanel(panel);
    });

    const remove = actionButton(
      'Excluir configuração',
      'mabel-panel-list__menu-action',
    );

    remove.disabled = disabled;

    remove.addEventListener('click', () => {
      menu.open = false;
      void deletePanel(panel);
    });

    content.append(menuEdit, remove);
    menu.append(trigger, content);

    menu.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && menu.open) {
        event.preventDefault();
        menu.open = false;
        trigger.focus();
      }
    });

    row.append(info, menu);
    view.items.append(row);
  }

  function syncPanels() {
    for (const panel of panels) {
      panel.fields.disabled = locked || busy;
      panel.content.hidden = !panel.open;
      renderSummary(panel);
    }
  }

  function installCompactView(panel) {
    const root = element(
      'section',
      'mabel-panel-list',
    );

    root.setAttribute(
      'aria-label',
      panel === welcome
        ? 'Configuração de boas-vindas'
        : 'Configuração do cargo automático',
    );

    const toolbar = element(
      'div',
      'mabel-panel-list__toolbar',
    );

    const searchField = element(
      'div',
      'mabel-panel-list__search-field',
    );

    const label = element(
      'label',
      'mabel-panel-list__search-label',
      'Buscar configuração',
    );

    const search = element(
      'input',
      'mabel-panel-list__search',
    );

    search.id =
      `${panel.prefix}-configuration-search`;

    search.type = 'search';
    search.maxLength = 100;
    search.placeholder =
      'Digite o nome, canal ou cargo…';

    label.htmlFor = search.id;
    searchField.append(label, search);

    const count = element(
      'p',
      'mabel-panel-list__count',
    );

    count.setAttribute('role', 'status');
    toolbar.append(searchField, count);

    const create = actionButton(
      '',
      'mabel-panel-list__create',
    );

    const plus = element(
      'span',
      'mabel-panel-list__plus',
      '+',
    );

    plus.setAttribute('aria-hidden', 'true');

    create.append(
      plus,
      element(
        'span',
        '',
        panel === welcome
          ? 'Criar boas-vindas'
          : 'Criar cargo automático',
      ),
    );

    const items = element(
      'div',
      'mabel-panel-list__items',
    );

    root.append(toolbar, create, items);
    panel.content.before(root);
    panel.content.hidden = true;

    const close = actionButton(
      'Voltar para a lista',
      'button button-outline',
    );

    panel.fields.append(close);

    panel.view = {
      root,
      toolbar,
      create,
      search,
      items,
      count,
      close,
    };

    create.addEventListener(
      'click',
      () => openPanel(panel),
    );

    close.addEventListener(
      'click',
      () => closePanel(panel),
    );

    search.addEventListener(
      'input',
      () => renderSummary(panel),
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
  }

  for (const panel of panels) {
    installCompactView(panel);
  }

  syncPanels();

  async function mutatePanel(
    panel,
    action,
    settings,
  ) {
    const expectedRevision = revision;
    const buttonText = panel.save.textContent;

    busy = true;
    panel.error.hidden = true;
    syncPanels();

    panel.form.setAttribute('aria-busy', 'true');

    panel.save.textContent =
      action === 'delete'
        ? 'Excluindo…'
        : 'Salvando…';

    panel.status.textContent =
      action === 'delete'
        ? 'Excluindo configuração…'
        : 'Salvando configuração…';

    try {
      const body = {
        module: panel.prefix,
        expectedRevision,
      };

      if (action !== 'delete') {
        Object.assign(body, {
          action,
          settings,
        });
      }

      const result = await requestJson(
        endpoint,
        {
          method:
            action === 'delete'
              ? 'DELETE'
              : 'POST',

          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },

          body: JSON.stringify(body),
        },
      );

      if (
        result.module !== panel.prefix ||
        (
          action === 'delete'
            ? result.deleted !== true
            : result.saved !== true ||
              result.action !== action
        ) ||
        !validSettings(result.settings, guildId) ||
        result.settings.revision !==
          expectedRevision + 1 ||
        result.settings[
          `${panel.prefix}Created`
        ] !== (action !== 'delete')
      ) {
        throw new Error(
          'Não foi possível confirmar a nova versão.',
        );
      }

      remember(result.settings);

      // Mantém intacto o rascunho do outro formulário.
      fillPanel(panel, saved);

      panel.open = false;
      panel.view.search.value = '';
      panel.result.textContent = '';

      for (const item of panels) {
        updateStatus(item);
      }

      if (panel === welcome) {
        refreshPreview();
      }

      panel.status.textContent =
        action === 'delete'
          ? 'Configuração excluída. Você pode criar uma nova.'
          : 'Configuração salva.';
    } catch (error) {
      panel.result.textContent = '';

      if (error.statusCode === 401) {
        expireSession();
      } else if (
        [404, 409].includes(error.statusCode)
      ) {
        lockBoth(
          'A configuração mudou. Recarregue a página.',
        );

        showError(
          panel,
          error.message +
            ' Copie as alterações que quiser manter antes de recarregar.',
        );
      } else if (
        [400, 403, 413, 415].includes(
          error.statusCode,
        )
      ) {
        updateStatus(panel);
        showError(panel, error.message);
      } else {
        lockBoth(
          'Recarregue a página para conferir a configuração.',
        );

        showError(
          panel,
          'Não foi possível confirmar a operação. Confira os dados antes de tentar novamente.',
        );
      }
    } finally {
      busy = false;
      panel.form.removeAttribute('aria-busy');
      panel.save.textContent = buttonText;
      syncPanels();
    }
  }

  async function savePanel(panel) {
    if (
      locked ||
      busy ||
      !saved ||
      !csrfToken ||
      !panel.open
    ) {
      return;
    }

    if (!panel.form.reportValidity()) return;

    const changes = readPanel(panel);

    panel.error.hidden = true;
    panel.result.textContent = '';

    if (
      panel === welcome &&
      changes.enabled &&
      !changes.channelId
    ) {
      showError(
        panel,
        'Escolha um canal para ativar as boas-vindas.',
      );

      panel.controls.channelId.focus();
      return;
    }

    if (
      panel === autorole &&
      changes.autoroleEnabled &&
      !changes.autoroleId
    ) {
      showError(
        panel,
        'Escolha o cargo de entrada antes de ativá-lo.',
      );

      panel.controls.autoroleId.focus();
      return;
    }

    if (exists(panel) && !dirty(panel)) {
      panel.result.textContent =
        'Nenhuma alteração para salvar.';
      return;
    }

    await mutatePanel(
      panel,
      exists(panel) ? 'update' : 'create',
      changes,
    );
  }

  async function deletePanel(panel) {
    if (
      locked ||
      busy ||
      !saved ||
      !csrfToken ||
      !exists(panel)
    ) {
      return;
    }

    const name = panel === welcome
      ? 'boas-vindas'
      : 'cargo automático';

    if (
      !window.confirm(
        `Excluir a configuração de ${name}?`,
      )
    ) {
      return;
    }

    await mutatePanel(panel, 'delete');
  }

  for (const panel of panels) {
    panel.fields.disabled = true;

    panel.status.textContent =
      'Carregando configuração…';

    panel.form.addEventListener(
      'submit',
      (event) => {
        event.preventDefault();
        void savePanel(panel);
      },
    );

    const onEdit = () => {
      if (locked || busy) return;

      panel.result.textContent = '';
      panel.error.hidden = true;

      updateStatus(panel);

      if (panel === welcome) {
        refreshPreview();
      }
    };

    panel.form.addEventListener('input', onEdit);
    panel.form.addEventListener('change', onEdit);
  }

  try {
    const data = await requestJson(endpoint);

    if (
      data?.guild?.id !== guildId ||
      !validSettings(data.settings, guildId) ||
      !validContext(
        data.previewContext,
        guildId,
      ) ||
      typeof data.csrfToken !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(
        data.csrfToken,
      )
    ) {
      throw new Error(
        'As configurações recebidas são inválidas.',
      );
    }

    remember(data.settings);

    csrfToken = data.csrfToken;
    context = data.previewContext;

    populateChannels(
      welcome.controls.channelId,
      resources,
    );

    populateRoles(
      autorole.controls.autoroleId,
      resources,
      guildId,
    );

    for (const panel of panels) {
      fillPanel(panel, saved);
      updateStatus(panel);
      panel.error.hidden = true;
    }

    refreshPreview();
    locked = false;
    syncPanels();
  } catch (error) {
    if (error.statusCode === 401) {
      expireSession();
      return;
    }

    lockBoth('Configuração indisponível.');

    for (const panel of panels) {
      showError(
        panel,
        error.name === 'TimeoutError'
          ? 'A consulta demorou demais. Recarregue a página.'
          : error.message,
      );
    }

    return;
  }

  window.addEventListener(
    'beforeunload',
    (event) => {
      if (!busy && !panels.some(dirty)) return;

      event.preventDefault();
      event.returnValue = '';
    },
  );
}
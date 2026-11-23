import { createShugoEmbedEditor } from './embed-editor.js';
import { initializeWelcomeEditor } from './welcome-editor.js';
import { initializeDashboardNavigation } from './dashboard-navigation.js';
import { initializeTicketPanels } from './ticket-panels.js';
import { initializeRolePanels } from './role-panels.js';
import { initializeAnnouncements } from './announcements.js';
import { initializeAuditLogs } from './audit-logs.js';
import { initializeModeration } from './moderation.js';

import {
  initializeModerationCases,
  mountModerationCases,
} from './moderation-cases.js';

import {
  initializeEventLogs,
  mountEventLogs,
} from './event-logs.js';

import {
  initializeLeaveEditor,
  mountLeave,
} from './leave.js';

const byId = (id) => document.getElementById(id);

let events = [];
let resources = null;
let csrfToken = null;
let sessionExpired = false;

let alertView = null;
let moderationView = null;
let moderationCaseView = null;
let leaveView = null;

function loadEmbedStyles() {
  if (document.querySelector('link[data-embed-editor]')) {
    return;
  }

  const stylesheet = document.createElement('link');

  stylesheet.rel = 'stylesheet';
  stylesheet.href = '/embed-editor.css';
  stylesheet.dataset.embedEditor = 'true';

  document.head.append(stylesheet);
}

function prepareOverview() {
  for (const [hash, text] of [
    ['mensagens', 'Anúncios'],
    ['registros', 'Registros'],
    ['moderacao', 'Moderação'],
  ]) {
    const link = document.querySelector(
      `#dashboard-sidebar a[href="#${hash}"]`,
    );

    if (!link) continue;

    const icon = link.querySelector(
      '[aria-hidden="true"]',
    );

    if (icon) {
      link.replaceChildren(
        icon,
        document.createTextNode(` ${text}`),
      );
    } else {
      link.textContent = text;
    }
  }

  document
    .querySelector('#moderacao .dashboard-badge')
    ?.remove();

  const moderationDescription = document.querySelector(
    '#moderacao .dashboard-description',
  );

  if (moderationDescription) {
    moderationDescription.textContent =
      'Carregando as regras de moderação…';
  }

  byId('server-title').textContent =
    'Boas-vindas à central da Mabel!';

  byId('dashboard-mode').textContent =
    'Central do servidor';

  const description = document.querySelector(
    '#visao-geral .dashboard-description',
  );

  if (description) {
    description.textContent =
      'A Mabel ajuda você a receber novos membros, organizar o ' +
      'atendimento e acompanhar os eventos de AION 2. Escolha uma ' +
      'categoria no menu para configurar este servidor.';
  }
}

function openOverview() {
  if (byId('visao-geral').hidden) {
    document.querySelector(
      '#dashboard-sidebar a[href="#visao-geral"]',
    )?.click();
  }
}

function isDiscordId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    ...options,

    headers: {
      Accept: 'application/json',
      ...options.headers,
    },

    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || data === null) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Não foi possível confirmar a resposta do servidor.',
    );

    error.statusCode = response.status;

    throw error;
  }

  return data;
}

function errorText(error) {
  if (['TimeoutError', 'TypeError'].includes(error.name)) {
    return (
      'Não foi possível concluir a consulta. ' +
      'Recarregue a página.'
    );
  }

  return error.message;
}

function showPanelNotice(
  sectionId,
  titleId,
  titleText,
  message,
) {
  const section = byId(sectionId);

  if (!section) return;

  const title = document.createElement('h2');

  title.id = titleId;
  title.textContent = titleText;

  const notice = document.createElement('p');

  notice.className =
    'dashboard-notice dashboard-notice-error';

  notice.setAttribute('role', 'alert');
  notice.textContent = message;

  section.replaceChildren(title, notice);
}

function showTicketNotice(message) {
  showPanelNotice(
    'tickets',
    'tickets-title',
    'Tickets',
    message,
  );
}

function showRoleNotice(message) {
  showPanelNotice(
    'cargos',
    'roles-title',
    'Cargos por botões',
    message,
  );
}

function showAnnouncementNotice(message) {
  showPanelNotice(
    'mensagens',
    'messages-title',
    'Anúncios',
    message,
  );
}

function showAuditNotice(message) {
  showPanelNotice(
    'registros',
    'logs-title',
    'Registros',
    message,
  );
}

function showEventLogNotice(message) {
  showPanelNotice(
    'logs-servidor',
    'event-logs-title',
    'Logs do servidor',
    message,
  );
}

function showModerationNotice(message) {
  showPanelNotice(
    'moderacao',
    'moderation-title',
    'Moderação',
    message,
  );
}

function showModerationCaseNotice(message) {
  showPanelNotice(
    'casos-moderacao',
    'moderation-cases-title',
    'Advertências e casos',
    message,
  );
}

function showLeaveNotice(message) {
  showPanelNotice(
    'mensagens-saida',
    'leave-title',
    'Mensagens de saída',
    message,
  );
}

function showSessionError(message) {
  sessionExpired = true;
  csrfToken = null;

  byId('login-status').textContent =
    'Entre novamente com o Discord.';

  byId('account-loading').hidden = true;
  byId('account-details').hidden = true;

  byId('dashboard-error').textContent = message;
  byId('dashboard-error').hidden = false;
  byId('login-retry').hidden = false;

  alertView?.disable();
  moderationView?.disable();
  moderationCaseView?.disable();
  leaveView?.disable();

  byId('alerts-content').hidden = true;

  byId('settings-status').textContent =
    'Sessão indisponível.';

  for (const prefix of ['welcome', 'autorole']) {
    byId(`${prefix}-fields`).disabled = true;
    byId(`${prefix}-content`).hidden = true;

    byId(`${prefix}-status`).textContent =
      'Sessão indisponível.';
  }

  showTicketNotice(
    'Entre novamente para consultar ou criar painéis.',
  );

  showRoleNotice(
    'Entre novamente para consultar ou criar painéis de cargos.',
  );

  showAnnouncementNotice(
    'Entre novamente para consultar ou criar anúncios.',
  );

  showAuditNotice(
    'Entre novamente para consultar os registros.',
  );

  showEventLogNotice(
    'Entre novamente para consultar ou configurar os logs do servidor.',
  );

  showModerationNotice(
    'Entre novamente para consultar ou configurar as regras de moderação.',
  );

  showModerationCaseNotice(
    'Entre novamente para consultar ou preparar casos de moderação.',
  );

  showLeaveNotice(
    'Entre novamente para consultar ou configurar as mensagens de saída.',
  );

  openOverview();
}

function onSessionExpired() {
  showSessionError(
    'Sua sessão expirou. Entre novamente com o Discord.',
  );
}

async function loadAccount() {
  const { user } = await requestJson('/api/me');

  if (
    !isDiscordId(user?.id) ||
    typeof user.username !== 'string' ||
    typeof user.displayName !== 'string'
  ) {
    throw new Error(
      'Não foi possível identificar sua conta Discord.',
    );
  }

  byId('account-name').textContent = user.displayName;
  byId('account-username').textContent = user.username;
  byId('account-id').textContent = user.id;

  byId('account-loading').hidden = true;
  byId('account-details').hidden = false;

  byId('login-status').textContent =
    `Bem-vindo, ${user.displayName}!`;
}

function validResources(data, guildId) {
  return (
    data?.guild?.id === guildId &&
    typeof data.guild.name === 'string' &&
    Array.isArray(data.channels) &&
    Array.isArray(data.categories) &&
    Array.isArray(data.roles) &&

    data.channels.every((channel) =>
      isDiscordId(channel?.id) &&
      typeof channel.name === 'string' &&
      [0, 5].includes(channel.type) &&
      (
        channel.parentId === null ||
        isDiscordId(channel.parentId)
      )
    ) &&

    data.categories.every((category) =>
      isDiscordId(category?.id) &&
      typeof category.name === 'string'
    ) &&

    data.roles.every((role) =>
      isDiscordId(role?.id) &&
      typeof role.name === 'string' &&
      typeof role.managed === 'boolean' &&
      typeof role.mentionable === 'boolean' &&
      typeof role.selectable === 'boolean'
    )
  );
}

function validSetting(setting) {
  return (
    setting &&
    typeof setting.eventId === 'string' &&
    typeof setting.name === 'string' &&
    typeof setting.enabled === 'boolean' &&
    typeof setting.configured === 'boolean' &&
    Number.isInteger(setting.leadMinutes) &&
    setting.leadMinutes >= 0 &&
    setting.leadMinutes <= 120 &&
    (
      setting.channelId === null ||
      isDiscordId(setting.channelId)
    ) &&
    (
      setting.roleId === null ||
      isDiscordId(setting.roleId)
    )
  );
}

function createOption(value, text, disabled = false) {
  const option = document.createElement('option');

  option.value = value;
  option.textContent = text;
  option.disabled = disabled;

  return option;
}

function addField(parent, labelText, control, id) {
  const wrapper = document.createElement('div');

  wrapper.className = 'alert-editor-field';

  const label = document.createElement('label');

  label.htmlFor = id;
  label.textContent = labelText;
  control.id = id;

  wrapper.append(label, control);
  parent.append(wrapper);
}

function populateChannels(select, currentId) {
  select.append(
    createOption('', 'Sem canal configurado'),
  );

  const groups = new Map();

  for (const category of resources.categories) {
    const group = document.createElement('optgroup');

    group.label = category.name;
    groups.set(category.id, group);
  }

  const others = document.createElement('optgroup');
  others.label = 'Outros canais';

  for (const channel of resources.channels) {
    const group =
      groups.get(channel.parentId) ?? others;

    group.append(
      createOption(channel.id, `# ${channel.name}`),
    );
  }

  for (const group of [...groups.values(), others]) {
    if (group.children.length) {
      select.append(group);
    }
  }

  if (
    currentId &&
    !resources.channels.some(
      (channel) => channel.id === currentId,
    )
  ) {
    select.append(
      createOption(
        currentId,
        `Canal indisponível (${currentId}) — escolha outro`,
        true,
      ),
    );
  }

  select.value = currentId ?? '';
}

function populateAlertRoles(select, currentId, guildId) {
  select.append(
    createOption('', 'Sem menção de cargo'),
  );

  const available = document.createElement('optgroup');
  available.label = 'Disponíveis para os alertas';

  const muted = document.createElement('optgroup');
  muted.label = 'Cargos com menções desativadas';

  const restricted = document.createElement('optgroup');
  restricted.label = 'Cargos de integração e padrão';

  for (const role of resources.roles) {
    if (role.id === guildId || role.managed) {
      restricted.append(
        createOption(
          role.id,
          `${role.name} — não disponível para alertas`,
          true,
        ),
      );
    } else if (!role.mentionable) {
      muted.append(
        createOption(
          role.id,
          `${role.name} — ative as menções no Discord`,
          true,
        ),
      );
    } else {
      available.append(
        createOption(role.id, role.name),
      );
    }
  }

  for (const group of [available, muted, restricted]) {
    if (group.children.length) {
      select.append(group);
    }
  }

  if (
    currentId &&
    !resources.roles.some(
      (role) => role.id === currentId,
    )
  ) {
    select.append(
      createOption(
        currentId,
        `Cargo não encontrado (${currentId}) — escolha outro`,
        true,
      ),
    );
  }

  select.value = currentId ?? '';
}

function ui(tag, className = '', text) {
  const item = document.createElement(tag);

  item.className = className;

  if (text !== undefined) {
    item.textContent = text;
  }

  return item;
}

function uiButton(
  text,
  className = 'button button-outline',
) {
  const item = ui('button', className, text);

  item.type = 'button';

  return item;
}

function normalizeSearch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

function updateCount() {
  const saved = events.filter(
    (event) => event.configured,
  );

  const enabled = saved.filter(
    (event) => event.enabled,
  ).length;

  byId('settings-status').textContent =
    `${saved.length} alerta(s) criado(s) • ${enabled} ativado(s)`;
}

function createAlertCard(event, guildId, view) {
  const card = document.createElement('article');
  card.className = 'feature-card alert-editor-card';

  const title = document.createElement('h3');
  title.textContent = event.name;

  const form = document.createElement('form');
  form.className = 'alert-editor-form';

  const fieldset = document.createElement('fieldset');
  fieldset.className = 'alert-editor-fields';

  const legend = document.createElement('legend');

  legend.className = 'alert-editor-legend';
  legend.textContent = `Configuração: ${event.name}`;

  fieldset.append(legend);

  const enabled = document.createElement('input');

  enabled.type = 'checkbox';
  enabled.checked = event.enabled;

  const toggle = document.createElement('label');
  toggle.className = 'alert-editor-toggle';

  toggle.append(
    enabled,
    document.createTextNode('Ativar alerta'),
  );

  fieldset.append(toggle);

  const channel = document.createElement('select');
  populateChannels(channel, event.channelId);

  addField(
    fieldset,
    'Canal dos avisos',
    channel,
    `channel-${event.eventId}`,
  );

  const role = document.createElement('select');
  populateAlertRoles(role, event.roleId, guildId);

  addField(
    fieldset,
    'Cargo para mencionar',
    role,
    `role-${event.eventId}`,
  );

  const roleHint = document.createElement('p');

  roleHint.className = 'alert-editor-hint';
  roleHint.id = `role-hint-${event.eventId}`;

  roleHint.textContent =
    'Todos os cargos são exibidos. Para mencionar um cargo comum, ' +
    'ative as menções nas configurações dele no Discord e recarregue a página.';

  role.setAttribute('aria-describedby', roleHint.id);
  fieldset.append(roleHint);

  const lead = document.createElement('input');

  lead.type = 'number';
  lead.min = '0';
  lead.max = '120';
  lead.step = '1';
  lead.required = true;
  lead.value = String(event.leadMinutes);

  addField(
    fieldset,
    'Antecedência em minutos',
    lead,
    `lead-${event.eventId}`,
  );

  const hint = document.createElement('p');

  hint.className = 'alert-editor-hint';
  hint.textContent =
    'Use 0 para avisar no horário do evento.';

  const button = document.createElement('button');

  button.type = 'submit';
  button.className = 'button button-primary';
  button.textContent = 'Salvar alterações';

  fieldset.append(hint, button);

  const status = document.createElement('p');

  status.className = 'alert-editor-status';
  status.setAttribute('role', 'status');

  let saving = false;
  let uncertain = false;
  let embedDirty = false;
  let embedEditor = null;

  function readSetting() {
    return {
      eventId: event.eventId,
      enabled: enabled.checked,
      channelId: channel.value || null,
      roleId: role.value || null,
      leadMinutes: lead.valueAsNumber,
    };
  }

  function hasUnsaved() {
    return (
      uncertain ||
      embedDirty ||
      Object.entries(readSetting()).some(
        ([key, value]) => value !== event[key],
      )
    );
  }

  function isBusy() {
    return (
      saving ||
      Boolean(
        embedEditor?.querySelector(
          '[aria-busy="true"]',
        ),
      )
    );
  }

  function installEmbedEditor() {
    if (embedEditor || !event.configured) return;

    embedEditor = createShugoEmbedEditor({
      guildId,
      eventId: event.eventId,
      eventName: event.name,
      getLeadMinutes: () => lead.valueAsNumber,
      onSessionExpired,
    });

    const changed = () => {
      embedDirty = true;
    };

    embedEditor.addEventListener('input', changed);
    embedEditor.addEventListener('change', changed);

    embedEditor.addEventListener('click', (clickEvent) => {
      if (
        clickEvent.target.closest(
          '.embed-editor-variable, .embed-editor-remove',
        )
      ) {
        changed();
      }

      if (
        clickEvent.target
          .closest('button')
          ?.textContent.trim() === '+ Adicionar campo'
      ) {
        changed();
      }
    });

    const observer = new MutationObserver(() => {
      if (
        embedEditor.querySelector(
          '.embed-editor-status',
        )?.dataset.state === 'success'
      ) {
        embedDirty = false;
      }
    });

    observer.observe(embedEditor, {
      attributes: true,
      attributeFilter: ['data-state'],
      subtree: true,
    });

    card.append(embedEditor);
    card._embedObserver = observer;
  }

  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();

    if (
      isBusy() ||
      view.busy ||
      view.locked ||
      sessionExpired ||
      !form.reportValidity()
    ) {
      return;
    }

    if (!csrfToken) {
      onSessionExpired();
      return;
    }

    const setting = readSetting();

    if (setting.enabled && !setting.channelId) {
      status.textContent =
        'Escolha um canal para ativar o alerta.';

      status.dataset.state = 'error';
      channel.focus();
      return;
    }

    saving = true;
    view.busy = true;
    fieldset.disabled = true;

    form.setAttribute('aria-busy', 'true');

    button.textContent = 'Salvando…';

    status.textContent =
      'Conferindo permissões e salvando…';

    status.dataset.state = 'loading';

    try {
      const query = new URLSearchParams({
        guild_id: guildId,
      });

      const result = await requestJson(
        `/api/dashboard/alerts?${query}`,
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },

          body: JSON.stringify(setting),
        },
      );

      if (sessionExpired) return;

      if (
        result.saved !== true ||
        result.event?.eventId !== event.eventId ||
        result.event.configured !== true ||
        Object.entries(setting).some(
          ([key, value]) => result.event[key] !== value,
        )
      ) {
        throw new Error(
          'O servidor não confirmou o salvamento.',
        );
      }

      Object.assign(
        event,
        setting,
        { configured: true },
      );

      uncertain = false;

      installEmbedEditor();
      view.render();
      updateCount();

      status.textContent = 'Configuração salva!';
      status.dataset.state = 'success';
    } catch (error) {
      if (error.statusCode === 401) {
        onSessionExpired();
      } else {
        if (
          ![400, 403, 413, 415].includes(
            error.statusCode,
          )
        ) {
          uncertain = true;
          view.locked = true;
        }

        status.textContent =
          ['TimeoutError', 'TypeError'].includes(error.name)
            ? 'Não foi possível confirmar o salvamento. ' +
              'Recarregue a página antes de tentar novamente.'
            : error.message;

        status.dataset.state = 'error';
      }
    } finally {
      saving = false;
      view.busy = false;

      fieldset.disabled =
        sessionExpired || view.locked;

      form.removeAttribute('aria-busy');
      button.textContent = 'Salvar alterações';
    }
  });

  form.append(fieldset, status);

  const close = uiButton('Voltar para a lista');

  close.addEventListener('click', () => {
    if (isBusy() || view.busy) {
      status.textContent =
        'Aguarde a operação terminar antes de voltar.';

      return;
    }

    view.closeEditor();
  });

  card.append(title, form, close);
  installEmbedEditor();

  return {
    element: card,
    hasUnsaved,
    isBusy,

    focus: () => enabled.focus(),

    disable() {
      fieldset.disabled = true;

      for (const item of card.querySelectorAll('fieldset')) {
        item.disabled = true;
      }
    },

    destroy() {
      card._embedObserver?.disconnect();
      card.remove();
    },
  };
}

function createAlertView(guildId) {
  const host = byId('alerts-list');

  host.classList.remove('feature-grid');
  host.replaceChildren();

  const root = ui('section', 'mabel-panel-list');

  root.setAttribute(
    'aria-label',
    'Lista de alertas de eventos',
  );

  const toolbar = ui(
    'div',
    'mabel-panel-list__toolbar',
  );

  const searchField = ui(
    'div',
    'mabel-panel-list__search-field',
  );

  const label = ui(
    'label',
    'mabel-panel-list__search-label',
    'Buscar alertas',
  );

  const search = ui(
    'input',
    'mabel-panel-list__search',
  );

  search.id = 'alerts-search';
  search.type = 'search';
  search.maxLength = 100;
  search.placeholder =
    'Digite o evento, canal ou cargo…';

  label.htmlFor = search.id;
  searchField.append(label, search);

  const count = ui(
    'p',
    'mabel-panel-list__count',
  );

  count.setAttribute('role', 'status');
  toolbar.append(searchField, count);

  const create = uiButton(
    '',
    'mabel-panel-list__create',
  );

  const plus = ui(
    'span',
    'mabel-panel-list__plus',
    '+',
  );

  plus.setAttribute('aria-hidden', 'true');

  create.append(
    plus,
    ui('span', '', 'Criar alerta'),
  );

  const items = ui(
    'div',
    'mabel-panel-list__items',
  );

  const refresh = uiButton('Atualizar lista');

  const footer = ui(
    'div',
    'mabel-panel-list__footer',
  );

  footer.append(refresh);
  root.append(toolbar, create, items, footer);

  const picker = ui(
    'article',
    'feature-card alert-editor-card',
  );

  picker.hidden = true;

  const pickerTitle = ui(
    'h3',
    '',
    'Criar alerta de evento',
  );

  const pickerForm = ui(
    'form',
    'alert-editor-form',
  );

  const pickerFields = ui(
    'fieldset',
    'alert-editor-fields',
  );

  const select = ui('select');
  select.required = true;

  addField(
    pickerFields,
    'Evento',
    select,
    'alerts-create-event',
  );

  const hint = ui(
    'p',
    'alert-editor-hint',
    'Escolha um evento ainda não configurado. ' +
    'É permitido um alerta por evento neste servidor.',
  );

  const next = ui(
    'button',
    'button button-primary',
    'Configurar evento',
  );

  next.type = 'submit';

  const cancel = uiButton('Voltar para a lista');

  pickerFields.append(hint, next, cancel);
  pickerForm.append(pickerFields);
  picker.append(pickerTitle, pickerForm);

  host.append(root, picker);

  const editors = new Map();

  let active = null;

  const view = {
    busy: false,
    locked: false,
    render,
    closeEditor,

    disable() {
      view.locked = true;
      view.busy = false;

      for (const editor of editors.values()) {
        editor.disable();
      }

      render();
    },
  };

  function anyBusy() {
    return (
      view.busy ||
      [...editors.values()].some(
        (editor) => editor.isBusy(),
      )
    );
  }

  function showError(message) {
    byId('settings-error').textContent = message;
    byId('settings-error').hidden = false;
  }

  function openEditor(event) {
    if (
      sessionExpired ||
      view.busy ||
      view.locked
    ) {
      return;
    }

    picker.hidden = true;
    active = event.eventId;

    let editor = editors.get(active);

    if (!editor) {
      editor = createAlertCard(
        event,
        guildId,
        view,
      );

      editors.set(active, editor);
      host.append(editor.element);
    }

    render();
    editor.focus();
  }

  function closeEditor() {
    if (anyBusy()) return;

    active = null;
    picker.hidden = true;

    render();

    // Voltar à lista preserva os rascunhos desta aba.
    if (!create.hidden) {
      create.focus();
    } else {
      search.focus();
    }
  }

  function openPicker() {
    if (
      sessionExpired ||
      view.busy ||
      view.locked
    ) {
      return;
    }

    const available = events.filter(
      (event) => !event.configured,
    );

    select.replaceChildren(
      createOption('', 'Escolha um evento'),
    );

    for (const event of available) {
      select.append(
        createOption(
          event.eventId,
          event.name,
        ),
      );
    }

    if (!available.length) return;

    picker.hidden = false;

    render();
    select.focus();
  }

  function channelText(event) {
    if (!event.channelId) {
      return 'Canal não escolhido';
    }

    const channel = resources.channels.find(
      (item) => item.id === event.channelId,
    );

    return channel
      ? `em # ${channel.name}`
      : 'Canal indisponível';
  }

  function row(event) {
    const article = ui(
      'article',
      'mabel-panel-list__row',
    );

    const info = ui(
      'div',
      'mabel-panel-list__info',
    );

    const name = uiButton(
      event.name,
      'mabel-panel-list__name',
    );

    name.disabled =
      view.busy ||
      view.locked ||
      sessionExpired;

    name.addEventListener(
      'click',
      () => openEditor(event),
    );

    const badge = ui(
      'span',
      'mabel-panel-list__badge',
      event.enabled ? 'Ativado' : 'Desativado',
    );

    badge.dataset.state = event.enabled
      ? 'active'
      : 'inactive';

    info.append(
      name,
      ui(
        'span',
        'mabel-panel-list__channel',
        channelText(event),
      ),
      badge,
    );

    const menu = ui(
      'details',
      'mabel-panel-list__menu',
    );

    const trigger = ui(
      'summary',
      'mabel-panel-list__menu-trigger',
      '⋯',
    );

    trigger.setAttribute(
      'aria-label',
      `Ações: ${event.name}`,
    );

    trigger.setAttribute(
      'aria-disabled',
      String(name.disabled),
    );

    trigger.tabIndex = name.disabled ? -1 : 0;

    trigger.addEventListener('click', (clickEvent) => {
      if (name.disabled) {
        clickEvent.preventDefault();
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
    });

    const actions = ui(
      'div',
      'mabel-panel-list__menu-content',
    );

    const edit = uiButton(
      'Editar alerta',
      'mabel-panel-list__menu-action',
    );

    edit.disabled = name.disabled;

    edit.addEventListener('click', () => {
      menu.open = false;
      openEditor(event);
    });

    const remove = uiButton(
      'Excluir alerta',
      'mabel-panel-list__menu-action ' +
      'mabel-panel-list__menu-action--danger',
    );

    remove.disabled = name.disabled;

    remove.addEventListener('click', () => {
      menu.open = false;
      void deleteAlert(event);
    });

    actions.append(edit, remove);
    menu.append(trigger, actions);

    menu.addEventListener('keydown', (keyEvent) => {
      if (
        keyEvent.key === 'Escape' &&
        menu.open
      ) {
        keyEvent.preventDefault();

        menu.open = false;
        trigger.focus();
      }
    });

    article.append(info, menu);

    return article;
  }

  function render() {
    const editorOpen =
      active !== null || !picker.hidden;

    root.hidden = editorOpen;

    for (const [id, editor] of editors) {
      editor.element.hidden = id !== active;

      if (view.locked || sessionExpired) {
        editor.disable();
      }
    }

    const disabled =
      view.busy ||
      view.locked ||
      sessionExpired;

    root.setAttribute(
      'aria-busy',
      String(view.busy),
    );

    search.disabled = disabled;
    create.disabled = disabled;

    create.hidden = !events.some(
      (event) => !event.configured,
    );

    refresh.disabled =
      view.busy || sessionExpired;

    const saved = events.filter(
      (event) => event.configured,
    );

    const terms = normalizeSearch(search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const filtered = saved.filter((event) => {
      const role = resources.roles.find(
        (item) => item.id === event.roleId,
      );

      const text = normalizeSearch(
        `${event.name} ` +
        `${channelText(event)} ` +
        `${role?.name ?? ''}`,
      );

      return terms.every(
        (term) => text.includes(term),
      );
    });

    count.textContent = terms.length
      ? `${filtered.length} de ${saved.length} alertas`
      : `${saved.length} alerta(s) criado(s)`;

    const fragment = document.createDocumentFragment();

    for (const event of filtered) {
      fragment.append(row(event));
    }

    if (!filtered.length) {
      fragment.append(
        ui(
          'p',
          'mabel-panel-list__empty',
          terms.length
            ? 'Nenhum alerta corresponde à busca.'
            : 'Nenhum alerta criado neste servidor.',
        ),
      );
    }

    items.replaceChildren(fragment);
    updateCount();
  }

  async function deleteAlert(event) {
    if (
      anyBusy() ||
      view.locked ||
      sessionExpired
    ) {
      return;
    }

    if (
      !window.confirm(
        `Excluir o alerta de ${event.name}? ` +
        'A configuração do aviso será removida. ' +
        'O modelo de embed será mantido para uso futuro.',
      )
    ) {
      return;
    }

    view.busy = true;
    byId('settings-error').hidden = true;

    render();

    try {
      const query = new URLSearchParams({
        guild_id: guildId,
      });

      const result = await requestJson(
        `/api/dashboard/alerts?${query}`,
        {
          method: 'DELETE',

          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },

          body: JSON.stringify({
            eventId: event.eventId,
          }),
        },
      );

      if (sessionExpired) return;

      if (
        result.deleted !== true ||
        result.eventId !== event.eventId
      ) {
        throw new Error(
          'Não foi possível confirmar a exclusão. Atualize a lista.',
        );
      }

      const latest = await fetchAlertData(guildId);

      if (sessionExpired) return;

      const removed = latest.events.find(
        (item) => item.eventId === event.eventId,
      );

      if (!removed || removed.configured) {
        throw new Error(
          'O alerta foi alterado em outra sessão. Atualize a lista.',
        );
      }

      Object.assign(event, removed);
      csrfToken = latest.csrfToken;

      editors.get(event.eventId)?.destroy();
      editors.delete(event.eventId);

      byId('settings-status').textContent =
        'Alerta excluído.';
    } catch (error) {
      if (error.statusCode === 401) {
        onSessionExpired();
      } else {
        if (
          ![400, 403, 404, 413, 415].includes(
            error.statusCode,
          )
        ) {
          view.locked = true;
        }

        showError(errorText(error));
      }
    } finally {
      view.busy = false;
      render();
    }
  }

  async function refreshList() {
    if (anyBusy() || sessionExpired) return;

    if (
      [...editors.values()].some(
        (editor) => editor.hasUnsaved(),
      ) &&
      !window.confirm(
        'Atualizar a lista e descartar os rascunhos ' +
        'não salvos dos alertas e embeds?',
      )
    ) {
      return;
    }

    view.busy = true;
    byId('settings-error').hidden = true;

    render();

    try {
      const data = await fetchAlertData(guildId);

      if (sessionExpired) return;

      for (const editor of editors.values()) {
        editor.destroy();
      }

      editors.clear();

      events = data.events;
      csrfToken = data.csrfToken;
      view.locked = false;
    } catch (error) {
      if (error.statusCode === 401) {
        onSessionExpired();
      } else {
        showError(errorText(error));
      }
    } finally {
      view.busy = false;
      render();
    }
  }

  create.addEventListener('click', openPicker);
  cancel.addEventListener('click', closeEditor);

  pickerForm.addEventListener('submit', (submitEvent) => {
    submitEvent.preventDefault();

    if (!pickerForm.reportValidity()) return;

    const event = events.find(
      (item) =>
        item.eventId === select.value &&
        !item.configured,
    );

    if (event) {
      openEditor(event);
    }
  });

  search.addEventListener('input', render);

  refresh.addEventListener('click', () => {
    void refreshList();
  });

  document.addEventListener('click', (clickEvent) => {
    if (!(clickEvent.target instanceof Node)) {
      return;
    }

    for (
      const menu of
      items.querySelectorAll('details[open]')
    ) {
      if (!menu.contains(clickEvent.target)) {
        menu.open = false;
      }
    }
  });

  window.addEventListener('beforeunload', (unloadEvent) => {
    if (
      !anyBusy() &&
      ![...editors.values()].some(
        (editor) => editor.hasUnsaved(),
      )
    ) {
      return;
    }

    unloadEvent.preventDefault();
    unloadEvent.returnValue = '';
  });

  render();

  return view;
}

async function fetchAlertData(guildId) {
  const query = new URLSearchParams({
    guild_id: guildId,
  });

  const data = await requestJson(
    `/api/dashboard?${query}`,
  );

  if (
    data?.guild?.id !== guildId ||
    !Array.isArray(data.events) ||
    data.events.length > 25 ||
    !data.events.every(validSetting) ||

    new Set(
      data.events.map((event) => event.eventId),
    ).size !== data.events.length ||

    typeof data.csrfToken !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(data.csrfToken)
  ) {
    throw new Error(
      'As configurações de alertas recebidas são inválidas.',
    );
  }

  return data;
}

async function loadAlerts(guildId) {
  const data = await fetchAlertData(guildId);

  if (sessionExpired) return;

  events = data.events;
  csrfToken = data.csrfToken;

  alertView = createAlertView(guildId);

  byId('settings-error').hidden = true;
  byId('alerts-content').hidden = false;
}

async function loadAnnouncements(guildId) {
  await initializeAnnouncements({
    guildId,
    onSessionExpired,
  });

  if (sessionExpired) {
    showAnnouncementNotice(
      'Entre novamente para consultar ou criar anúncios.',
    );
  }
}

async function loadAuditLogs(guildId) {
  await initializeAuditLogs({
    guildId,
    onSessionExpired,
  });

  if (sessionExpired) {
    showAuditNotice(
      'Entre novamente para consultar os registros.',
    );
  }
}

async function loadEventLogs(guildId) {
  await initializeEventLogs({
    guildId,
    onSessionExpired,
  });

  if (sessionExpired) {
    showEventLogNotice(
      'Entre novamente para consultar ou configurar os logs do servidor.',
    );
  }
}

async function loadModeration(guildId) {
  if (sessionExpired) return;

  moderationView = await initializeModeration({
    guildId,
    onSessionExpired,
  });

  if (sessionExpired) {
    moderationView?.disable();

    showModerationNotice(
      'Entre novamente para consultar ou configurar as regras de moderação.',
    );
  }
}

async function loadModerationCases(guildId) {
  if (sessionExpired) return;

  moderationCaseView = await initializeModerationCases({
    guildId,
    onSessionExpired,
  });

  if (sessionExpired) {
    moderationCaseView?.disable();

    showModerationCaseNotice(
      'Entre novamente para consultar ou preparar casos de moderação.',
    );
  }
}

async function loadLeave(guildId) {
  if (sessionExpired) return;

  leaveView = await initializeLeaveEditor({
    guildId,
    onSessionExpired,
  });

  if (sessionExpired) {
    leaveView?.disable();

    showLeaveNotice(
      'Entre novamente para consultar ou configurar as mensagens de saída.',
    );
  }
}

function showModuleError(module, error) {
  if (sessionExpired) return;

  if (error.statusCode === 401) {
    onSessionExpired();
    return;
  }

  const message = errorText(error);

  if (module === 'leave') {
    leaveView?.disable();
    showLeaveNotice(message);
    return;
  }

  if (module === 'moderationcases') {
    moderationCaseView?.disable();
    showModerationCaseNotice(message);
    return;
  }

  if (module === 'moderation') {
    moderationView?.disable();
    showModerationNotice(message);
    return;
  }

  if (module === 'tickets') {
    showTicketNotice(message);
    return;
  }

  if (module === 'roles') {
    showRoleNotice(message);
    return;
  }

  if (module === 'announcements') {
    showAnnouncementNotice(message);
    return;
  }

  if (module === 'logs') {
    showAuditNotice(message);
    return;
  }

  if (module === 'eventlogs') {
    showEventLogNotice(message);
    return;
  }

  if (module === 'welcome') {
    for (const prefix of ['welcome', 'autorole']) {
      byId(`${prefix}-fields`).disabled = true;

      byId(`${prefix}-status`).textContent =
        'Configuração indisponível.';

      byId(`${prefix}-error`).textContent = message;
      byId(`${prefix}-error`).hidden = false;
    }

    return;
  }

  byId('alerts-content').hidden = true;

  byId('settings-status').textContent =
    'Alertas indisponíveis.';

  byId('settings-error').textContent = message;
  byId('settings-error').hidden = false;
}

async function initialize() {
  const guildId = window.location.pathname.match(
    /^\/dashboard\/servers\/(\d{17,20})\/?$/,
  )?.[1];

  if (!guildId) {
    byId('account-loading').hidden = true;

    byId('login-status').textContent =
      'Endereço inválido.';

    byId('guild-name').textContent =
      'Servidor não identificado';

    byId('guild-access').textContent =
      'Use Meus servidores para escolher um servidor.';

    openOverview();
    return;
  }

  try {
    await loadAccount();

    const query = new URLSearchParams({
      guild_id: guildId,
    });

    resources = await requestJson(
      `/api/dashboard/resources?${query}`,
    );

    if (!validResources(resources, guildId)) {
      throw new Error(
        'Os canais ou cargos recebidos são inválidos.',
      );
    }
  } catch (error) {
    if (error.statusCode === 401) {
      onSessionExpired();
      return;
    }

    byId('account-loading').hidden = true;

    byId('guild-name').textContent =
      'Carregamento não concluído';

    byId('guild-access').textContent =
      'Volte a Meus servidores ou recarregue a página.';

    byId('dashboard-error').textContent =
      errorText(error);

    byId('dashboard-error').hidden = false;

    for (const module of [
      'alerts',
      'welcome',
      'tickets',
      'roles',
      'announcements',
      'logs',
      'eventlogs',
      'moderation',
      'moderationcases',
      'leave',
    ]) {
      showModuleError(module, error);
    }

    openOverview();
    return;
  }

  if (sessionExpired) return;

  byId('guild-name').textContent =
    resources.guild.name;

  byId('guild-access').textContent =
    'Seu acesso de administrador a este servidor foi confirmado.';

  document.title =
    `${resources.guild.name} • Dashboard da Mabel`;

  await Promise.all([
    loadLeave(guildId).catch((error) => {
      showModuleError('leave', error);
    }),

    loadModerationCases(guildId).catch((error) => {
      showModuleError('moderationcases', error);
    }),

    loadModeration(guildId).catch((error) => {
      showModuleError('moderation', error);
    }),

    loadAlerts(guildId).catch((error) => {
      showModuleError('alerts', error);
    }),

    initializeWelcomeEditor({
      guildId,
      resources,
      onSessionExpired,
    }).catch((error) => {
      showModuleError('welcome', error);
    }),

    initializeTicketPanels({
      guildId,
      onSessionExpired,
    }).catch((error) => {
      showModuleError('tickets', error);
    }),

    loadEventLogs(guildId).catch((error) => {
      showModuleError('eventlogs', error);
    }),

    loadAuditLogs(guildId).catch((error) => {
      showModuleError('logs', error);
    }),

    loadAnnouncements(guildId).catch((error) => {
      showModuleError('announcements', error);
    }),

    initializeRolePanels({
      guildId,
      onSessionExpired,
    }).catch((error) => {
      showModuleError('roles', error);
    }),
  ]);
}

// As seções dinâmicas precisam existir antes da navegação.
mountEventLogs();
mountModerationCases();
mountLeave();

initializeDashboardNavigation();
prepareOverview();
loadEmbedStyles();

void initialize();
// Sorteios é uma seção da central, com o mesmo menu das outras categorias.
{
  const secao = document.getElementById('mabel-sorteios');
  const host = document.getElementById('mabel-sorteios-host');
  let estado = 'inicial';

  async function abrirSorteiosNaCentral() {
    if (!secao || !host || secao.hidden || estado !== 'inicial') return;
    estado = 'carregando';

    const raiz = host.shadowRoot || host.attachShadow({mode:'open'});
    try {
      const base = location.pathname.replace(/\/$/, '');
      const r = await fetch(base + '/sorteios', {
        credentials:'same-origin', cache:'no-store'
      });
      if (!r.ok) throw Error('Não foi possível carregar a página de sorteios.');

      const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
      const main = doc.querySelector('main.sorteios');
      if (!main || !main.querySelector('#novo')) {
        throw Error('O formulário não foi encontrado. Confira se sua sessão está ativa.');
      }

      const folhas = [...doc.querySelectorAll('link[rel="stylesheet"][href]')]
        .map(link => {
          const css = document.createElement('link');
          css.rel = 'stylesheet';
          css.href = new URL(link.getAttribute('href'), r.url).href;
          return css;
        });

      // O menu já está visível; o antigo link "Central do servidor" fica redundante.
      const voltar = main.querySelector('#voltar');
      if (voltar) voltar.hidden = true;
      raiz.replaceChildren(...folhas, document.importNode(main, true));

      await new Promise((ok, falha) => {
        const script = document.createElement('script');
        script.src = '/sorteios.js';
        script.onload = ok;
        script.onerror = () => falha(Error('Falha ao carregar o editor de sorteios.'));
        document.head.append(script);
      });
      estado = 'pronto';
    } catch (e) {
      estado = 'inicial';
      const texto = document.createElement('p');
      texto.setAttribute('role','alert');
      texto.textContent = e.message;
      const tentar = document.createElement('button');
      tentar.type = 'button';
      tentar.textContent = 'Tentar novamente';
      tentar.onclick = abrirSorteiosNaCentral;
      raiz.replaceChildren(texto, tentar);
    }
  }

  if (secao && host) {
    new MutationObserver(abrirSorteiosNaCentral)
      .observe(secao, {attributes:true, attributeFilter:['hidden']});
    abrirSorteiosNaCentral();
  }
}
// Mabel: manter uma única entrada de Sorteios na lateral.
{
  const menu = document.getElementById('dashboard-sidebar');
  const destino = '#mabel-sorteios';
  function unificarSorteios() {
    if (!menu) return;
    const links = [...menu.querySelectorAll('a')];
    const principal = links.find(a => a.getAttribute('href') === destino);
    if (!principal) return;
    for (const a of links) {
      if (a === principal) continue;
      const nome = a.textContent.replace(/🎁|\uFE0F/g,'').trim().toLowerCase();
      const href = a.getAttribute('href') || '';
      if (nome === 'sorteios' || href === destino ||
          /^#sorteios$/i.test(href) || /\/sorteios\/?(?:[?#].*)?$/.test(href)) {
        a.remove();
      }
    }
  }
  if (menu) {
    unificarSorteios();
    new MutationObserver(unificarSorteios)
      .observe(menu,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});
  }
}
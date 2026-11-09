import { createShugoEmbedEditor } from './embed-editor.js';
import { initializeWelcomeEditor } from './welcome-editor.js';
import { initializeDashboardNavigation } from './dashboard-navigation.js';
import { initializeTicketPanels } from './ticket-panels.js';
import { initializeRolePanels } from './role-panels.js';

const byId = (id) => document.getElementById(id);

let events = [];
let resources = null;
let csrfToken = null;
let sessionExpired = false;

function loadEmbedStyles() {
  if (document.querySelector('link[data-embed-editor]')) return;

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = '/embed-editor.css';
  stylesheet.dataset.embedEditor = 'true';
  document.head.append(stylesheet);
}

function prepareOverview() {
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

function updateCount() {
  const enabled = events.filter(
    (event) => event.enabled,
  ).length;

  byId('settings-status').textContent =
    `${events.length} eventos • ${enabled} alertas ativados`;
}

function createAlertCard(event, guildId) {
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

  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();

    if (
      saving ||
      sessionExpired ||
      !form.reportValidity()
    ) {
      return;
    }

    if (!csrfToken) {
      onSessionExpired();
      return;
    }

    const setting = {
      eventId: event.eventId,
      enabled: enabled.checked,
      channelId: channel.value || null,
      roleId: role.value || null,
      leadMinutes: lead.valueAsNumber,
    };

    if (setting.enabled && !setting.channelId) {
      status.textContent =
        'Escolha um canal para ativar o alerta.';
      status.dataset.state = 'error';
      channel.focus();
      return;
    }

    saving = true;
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

      if (result.saved !== true) {
        throw new Error(
          'O servidor não confirmou o salvamento.',
        );
      }

      Object.assign(event, setting);
      updateCount();
      status.textContent = 'Configuração salva!';
      status.dataset.state = 'success';
    } catch (error) {
      if (error.statusCode === 401) {
        onSessionExpired();
      } else {
        status.textContent =
          ['TimeoutError', 'TypeError'].includes(error.name)
            ? 'Não foi possível confirmar o salvamento. ' +
              'Recarregue a página antes de tentar novamente.'
            : error.message;

        status.dataset.state = 'error';
      }
    } finally {
      saving = false;
      fieldset.disabled = sessionExpired;
      form.removeAttribute('aria-busy');
      button.textContent = 'Salvar alterações';
    }
  });

  form.append(fieldset, status);

  const embedEditor = createShugoEmbedEditor({
    guildId,
    eventId: event.eventId,
    eventName: event.name,
    getLeadMinutes: () => lead.valueAsNumber,
    onSessionExpired,
  });

  card.append(title, form, embedEditor);

  return card;
}

async function loadAlerts(guildId) {
  const query = new URLSearchParams({
    guild_id: guildId,
  });

  const data = await requestJson(
    `/api/dashboard?${query}`,
  );

  if (sessionExpired) return;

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

  events = data.events;
  csrfToken = data.csrfToken;

  const fragment = document.createDocumentFragment();

  for (const event of events) {
    fragment.append(createAlertCard(event, guildId));
  }

  byId('alerts-list').replaceChildren(fragment);
  byId('settings-error').hidden = true;
  byId('alerts-content').hidden = false;
  updateCount();
}

function showModuleError(module, error) {
  if (sessionExpired) return;

  if (error.statusCode === 401) {
    onSessionExpired();
    return;
  }

  const message = errorText(error);

  if (module === 'tickets') {
    showTicketNotice(message);
    return;
  }

  if (module === 'roles') {
    showRoleNotice(message);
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
    byId('dashboard-error').textContent = errorText(error);
    byId('dashboard-error').hidden = false;

    for (const module of [
      'alerts',
      'welcome',
      'tickets',
      'roles',
    ]) {
      showModuleError(module, error);
    }

    openOverview();
    return;
  }

  if (sessionExpired) return;

  byId('guild-name').textContent = resources.guild.name;
  byId('guild-access').textContent =
    'Seu acesso de administrador a este servidor foi confirmado.';

  document.title =
    `${resources.guild.name} • Dashboard da Mabel`;

  await Promise.all([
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

    initializeRolePanels({
      guildId,
      onSessionExpired,
    }).catch((error) => {
      showModuleError('roles', error);
    }),
  ]);
}

initializeDashboardNavigation();
prepareOverview();
loadEmbedStyles();
void initialize();
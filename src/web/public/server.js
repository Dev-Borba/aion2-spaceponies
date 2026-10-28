import { createShugoEmbedEditor } from './embed-editor.js';

if (!document.querySelector('link[data-embed-editor]')) {
  const stylesheet = document.createElement('link');

  stylesheet.rel = 'stylesheet';
  stylesheet.href = '/embed-editor.css';
  stylesheet.dataset.embedEditor = 'true';

  document.head.append(stylesheet);
}

const elements = Object.fromEntries(
  [
    'login-status',
    'account-loading',
    'account-details',
    'account-name',
    'account-username',
    'account-id',
    'dashboard-error',
    'login-retry',
    'server-title',
    'guild-name',
    'guild-access',
    'settings-status',
    'settings-error',
    'alerts-content',
    'alerts-list',
  ].map((id) => [id, document.getElementById(id)]),
);

let events = [];
let resources = null;
let csrfToken = null;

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

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('O servidor retornou uma resposta inválida.');
  }

  if (!response.ok) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Não foi possível concluir a solicitação.',
    );

    error.statusCode = response.status;
    throw error;
  }

  return data;
}

function showSessionError(message) {
  csrfToken = null;

  elements['login-status'].textContent =
    'Entre novamente com o Discord.';

  elements['account-loading'].hidden = true;
  elements['account-details'].hidden = true;
  elements['dashboard-error'].textContent = message;
  elements['dashboard-error'].hidden = false;
  elements['login-retry'].hidden = false;
  elements['alerts-content'].hidden = true;
  elements['settings-status'].textContent = 'Sessão indisponível.';
}

function isValidSetting(setting) {
  return (
    setting &&
    typeof setting.eventId === 'string' &&
    typeof setting.name === 'string' &&
    typeof setting.enabled === 'boolean' &&
    Number.isInteger(setting.leadMinutes) &&
    setting.leadMinutes >= 0 &&
    setting.leadMinutes <= 120 &&
    (setting.channelId === null || isDiscordId(setting.channelId)) &&
    (setting.roleId === null || isDiscordId(setting.roleId))
  );
}

function validateResources(data, guildId) {
  return (
    data?.guild?.id === guildId &&
    Array.isArray(data.channels) &&
    Array.isArray(data.categories) &&
    Array.isArray(data.roles) &&
    data.channels.every((channel) =>
      isDiscordId(channel.id) &&
      typeof channel.name === 'string' &&
      [0, 5].includes(channel.type) &&
      (channel.parentId === null || isDiscordId(channel.parentId))
    ) &&
    data.categories.every((category) =>
      isDiscordId(category.id) &&
      typeof category.name === 'string'
    ) &&
    data.roles.every((role) =>
      isDiscordId(role.id) &&
      typeof role.name === 'string' &&
      typeof role.managed === 'boolean' &&
      typeof role.mentionable === 'boolean' &&
      typeof role.selectable === 'boolean'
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

  return wrapper;
}

function populateChannels(select, currentId) {
  select.append(createOption('', 'Sem canal configurado'));

  const groupedIds = new Set();

  for (const category of resources.categories) {
    const channels = resources.channels.filter(
      (channel) => channel.parentId === category.id,
    );

    if (channels.length === 0) continue;

    const group = document.createElement('optgroup');
    group.label = category.name;

    for (const channel of channels) {
      group.append(createOption(channel.id, `# ${channel.name}`));
      groupedIds.add(channel.id);
    }

    select.append(group);
  }

  const ungrouped = resources.channels.filter(
    (channel) => !groupedIds.has(channel.id),
  );

  if (ungrouped.length > 0) {
    const group = document.createElement('optgroup');
    group.label = 'Outros canais';

    for (const channel of ungrouped) {
      group.append(createOption(channel.id, `# ${channel.name}`));
    }

    select.append(group);
  }

  if (
    currentId &&
    !resources.channels.some((channel) => channel.id === currentId)
  ) {
    select.append(createOption(
      currentId,
      `Canal indisponível (${currentId}) — escolha outro`,
      true,
    ));
  }

  select.value = currentId ?? '';
}

function populateRoles(select, currentId, guildId) {
  select.append(createOption('', 'Sem menção de cargo'));

  const available = document.createElement('optgroup');
  available.label = 'Disponíveis para os alertas';

  const notMentionable = document.createElement('optgroup');
  notMentionable.label = 'Cargos com menções desativadas';

  const restricted = document.createElement('optgroup');
  restricted.label = 'Cargos de integração e padrão';

  for (const role of resources.roles) {
    if (role.id === guildId) {
      restricted.append(createOption(
        role.id,
        `${role.name} — não permitido nos alertas`,
        true,
      ));
    } else if (role.managed) {
      restricted.append(createOption(
        role.id,
        `${role.name} — gerenciado pelo Discord ou integração`,
        true,
      ));
    } else if (!role.mentionable) {
      notMentionable.append(createOption(
        role.id,
        `${role.name} — ative as menções no Discord`,
        true,
      ));
    } else {
      available.append(createOption(role.id, role.name));
    }
  }

  for (const group of [available, notMentionable, restricted]) {
    if (group.children.length > 0) {
      select.append(group);
    }
  }

  if (
    currentId &&
    !resources.roles.some((role) => role.id === currentId)
  ) {
    select.append(createOption(
      currentId,
      `Cargo não encontrado (${currentId}) — escolha outro`,
      true,
    ));
  }

  select.value = currentId ?? '';
}

function updateCount() {
  const enabledCount = events.filter((event) => event.enabled).length;

  elements['settings-status'].textContent =
    `${events.length} eventos • ${enabledCount} alertas ativados`;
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
  legend.textContent = `Configuração: ${event.name}`;
  legend.className = 'alert-editor-legend';
  fieldset.append(legend);

  const enabled = document.createElement('input');
  enabled.type = 'checkbox';
  enabled.checked = event.enabled;

  const toggleLabel = document.createElement('label');
  toggleLabel.className = 'alert-editor-toggle';

  const toggleText = document.createElement('span');
  toggleText.textContent = 'Ativar alerta';

  toggleLabel.append(enabled, toggleText);
  fieldset.append(toggleLabel);

  const channel = document.createElement('select');
  populateChannels(channel, event.channelId);

  addField(
    fieldset,
    'Canal dos avisos',
    channel,
    `channel-${event.eventId}`,
  );

  const role = document.createElement('select');
  populateRoles(role, event.roleId, guildId);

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
    'Todos os cargos são exibidos. Para usar um cargo comum, ' +
    'ative a opção de permitir menções nas configurações dele no Discord. ' +
    'Depois recarregue esta página.';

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
  hint.textContent = 'Use 0 para avisar no horário do evento.';

  const button = document.createElement('button');
  button.type = 'submit';
  button.className = 'button button-primary';
  button.textContent = 'Salvar alterações';

  fieldset.append(hint, button);

  const status = document.createElement('p');
  status.className = 'alert-editor-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  let saving = false;

  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();

    if (saving || !form.reportValidity()) return;

    if (!csrfToken) {
      showSessionError('Entre novamente para alterar os alertas.');
      return;
    }

    const setting = {
      eventId: event.eventId,
      enabled: enabled.checked,
      channelId: channel.value || null,
      roleId: role.value || null,
      leadMinutes: lead.valueAsNumber,
    };

    if (setting.enabled && setting.channelId === null) {
      status.textContent = 'Escolha um canal para ativar o alerta.';
      status.dataset.state = 'error';
      channel.focus();
      return;
    }

    saving = true;
    fieldset.disabled = true;
    form.setAttribute('aria-busy', 'true');
    button.textContent = 'Salvando…';
    status.textContent = 'Conferindo permissões e salvando…';
    status.dataset.state = 'loading';

    try {
      const query = new URLSearchParams({ guild_id: guildId });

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

      if (result.saved !== true) {
        throw new Error('O servidor não confirmou o salvamento.');
      }

      Object.assign(event, setting);
      updateCount();

      status.textContent = 'Configuração salva!';
      status.dataset.state = 'success';
    } catch (error) {
      if (error.statusCode === 401) {
        showSessionError('Sua sessão expirou. Entre novamente.');
      } else {
        status.textContent =
          ['TimeoutError', 'TypeError'].includes(error.name)
            ? 'Não foi possível confirmar o salvamento. ' +
              'Recarregue a página para conferir a configuração antes de tentar novamente.'
            : error.message;

        status.dataset.state = 'error';
      }
    } finally {
      saving = false;
      fieldset.disabled = false;
      form.setAttribute('aria-busy', 'false');
      button.textContent = 'Salvar alterações';
    }
  });

  form.append(fieldset, status);

  const embedEditor = createShugoEmbedEditor({
    guildId,
    eventId: event.eventId,
    eventName: event.name,
    getLeadMinutes: () => lead.valueAsNumber,
    onSessionExpired: () => {
      showSessionError(
        'Sua sessão expirou. Entre novamente com o Discord.',
      );
    },
  });

  card.append(title, form, embedEditor);

  return card;
}

async function loadAccount() {
  const data = await requestJson('/api/me');
  const user = data.user;

  if (
    !user ||
    !isDiscordId(user.id) ||
    typeof user.username !== 'string' ||
    typeof user.displayName !== 'string'
  ) {
    throw new Error('Não foi possível identificar sua conta Discord.');
  }

  elements['account-name'].textContent = user.displayName;
  elements['account-username'].textContent = user.username;
  elements['account-id'].textContent = user.id;

  elements['account-loading'].hidden = true;
  elements['account-details'].hidden = false;
  elements['dashboard-error'].hidden = true;
  elements['login-retry'].hidden = true;

  elements['login-status'].textContent =
    `Bem-vindo, ${user.displayName}!`;
}

async function loadServer(guildId) {
  const query = new URLSearchParams({ guild_id: guildId });

  const [data, resourceData] = await Promise.all([
    requestJson(`/api/dashboard?${query}`),
    requestJson(`/api/dashboard/resources?${query}`),
  ]);

  if (
    data?.guild?.id !== guildId ||
    typeof data.guild.name !== 'string' ||
    !Array.isArray(data.events) ||
    data.events.length > 25 ||
    !data.events.every(isValidSetting) ||
    new Set(data.events.map((event) => event.eventId)).size !==
      data.events.length ||
    typeof data.csrfToken !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(data.csrfToken) ||
    !validateResources(resourceData, guildId)
  ) {
    throw new Error('As configurações recebidas são inválidas.');
  }

  events = data.events;
  resources = resourceData;
  csrfToken = data.csrfToken;

  elements['server-title'].textContent = data.guild.name;
  elements['guild-name'].textContent = data.guild.name;
  elements['guild-access'].textContent =
    'Seu acesso de administrador a este servidor foi confirmado.';

  document.title = `${data.guild.name} • Dashboard da Mabel`;

  const fragment = document.createDocumentFragment();

  for (const event of events) {
    fragment.append(createAlertCard(event, guildId));
  }

  elements['alerts-list'].replaceChildren(fragment);

  const badge = document.querySelector('.dashboard-badge');

  if (badge) {
    badge.textContent = 'Edição de alertas';
  }

  const note = document.querySelector('.dashboard-source-note');

  if (note) {
    note.textContent =
      'As configurações do alerta e o modelo de embed possuem ' +
      'botões de salvamento separados. Cada evento tem sua própria personalização.';
  }

  updateCount();

  elements['settings-error'].hidden = true;
  elements['alerts-content'].hidden = false;
}

async function initialize() {
  const guildId = window.location.pathname.match(
    /^\/dashboard\/servers\/(\d{17,20})\/?$/,
  )?.[1];

  if (!guildId) {
    elements['account-loading'].hidden = true;
    elements['login-status'].textContent = 'Endereço inválido.';
    elements['guild-name'].textContent = 'Servidor não identificado';
    elements['guild-access'].textContent =
      'Use Meus servidores para escolher um servidor.';
    elements['settings-status'].textContent = '';
    return;
  }

  try {
    await loadAccount();
  } catch {
    showSessionError(
      'Não foi possível conferir sua sessão. Entre novamente com o Discord.',
    );

    return;
  }

  try {
    await loadServer(guildId);
  } catch (error) {
    if (error.statusCode === 401) {
      showSessionError('Sua sessão expirou. Entre novamente.');
      return;
    }

    elements['guild-name'].textContent = 'Carregamento não concluído';
    elements['guild-access'].textContent =
      'Volte a Meus servidores ou recarregue a página.';

    elements['settings-status'].textContent =
      'Não foi possível carregar as configurações.';

    elements['settings-error'].textContent =
      error.name === 'TimeoutError'
        ? 'A consulta demorou demais. Recarregue a página para tentar novamente.'
        : error.message;

    elements['settings-error'].hidden = false;
    elements['alerts-content'].hidden = true;
  }
}

void initialize();
const elements = {
  loginStatus: document.querySelector('#login-status'),
  accountLoading: document.querySelector('#account-loading'),
  accountDetails: document.querySelector('#account-details'),
  accountName: document.querySelector('#account-name'),
  accountUsername: document.querySelector('#account-username'),
  accountId: document.querySelector('#account-id'),
  dashboardError: document.querySelector('#dashboard-error'),
  retryLink: document.querySelector('#login-retry'),
  guildName: document.querySelector('#guild-name'),
  guildAccess: document.querySelector('#guild-access'),
  settingsStatus: document.querySelector('#settings-status'),
  settingsError: document.querySelector('#settings-error'),
  alertsContent: document.querySelector('#alerts-content'),
  alertsList: document.querySelector('#alerts-list'),
};

async function requestJson(path) {
  const response = await fetch(path, {
    headers: {
      Accept: 'application/json',
    },
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });

  const data = await response.json();

  if (!response.ok) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Não foi possível concluir a consulta.',
    );

    error.statusCode = response.status;
    throw error;
  }

  return data;
}

function showAccountError(message) {
  elements.loginStatus.textContent =
    'Não foi possível carregar sua conta.';

  elements.accountLoading.hidden = true;
  elements.accountDetails.hidden = true;

  elements.dashboardError.textContent = message;
  elements.dashboardError.hidden = false;
  elements.retryLink.hidden = false;
}

function addDetail(card, label, value) {
  const paragraph = document.createElement('p');
  const title = document.createElement('strong');

  title.textContent = `${label}: `;

  paragraph.append(title);

  if (value instanceof Node) {
    paragraph.append(value);
  } else {
    paragraph.append(document.createTextNode(String(value)));
  }

  card.append(paragraph);
}

function isValidSetting(setting) {
  const validOptionalId = (value) =>
    value === null ||
    (
      typeof value === 'string' &&
      /^\d{17,20}$/.test(value)
    );

  return (
    setting &&
    typeof setting.eventId === 'string' &&
    typeof setting.name === 'string' &&
    typeof setting.enabled === 'boolean' &&
    Number.isInteger(setting.leadMinutes) &&
    setting.leadMinutes >= 0 &&
    setting.leadMinutes <= 120 &&
    validOptionalId(setting.channelId) &&
    validOptionalId(setting.roleId)
  );
}

function renderAlerts(events, guildId) {
  const fragment = document.createDocumentFragment();

  for (const event of events) {
    const card = document.createElement('article');
    card.className = 'feature-card';

    const heading = document.createElement('h3');
    heading.textContent = event.name;
    card.append(heading);

    addDetail(
      card,
      'Alerta',
      event.enabled ? 'Ativado' : 'Pausado',
    );

    addDetail(
      card,
      'Antecedência',
      event.leadMinutes === 0
        ? 'No horário do evento'
        : `${event.leadMinutes} minutos antes`,
    );

    if (event.channelId) {
      const channelLink = document.createElement('a');

      channelLink.href =
        `https://discord.com/channels/${guildId}/${event.channelId}`;

      channelLink.target = '_blank';
      channelLink.rel = 'noopener noreferrer';
      channelLink.textContent = `Abrir canal (${event.channelId})`;

      addDetail(card, 'Canal', channelLink);
    } else {
      addDetail(card, 'Canal', 'Não configurado');
    }

    addDetail(
      card,
      'Cargo',
      event.roleId
        ? `ID ${event.roleId}`
        : 'Sem menção',
    );

    fragment.append(card);
  }

  elements.alertsList.replaceChildren(fragment);
}

async function loadSettings() {
  elements.settingsStatus.textContent =
    'Consultando permissões e configurações…';

  elements.settingsError.hidden = true;
  elements.alertsContent.hidden = true;

  try {
    const data = await requestJson('/api/dashboard');

    if (
      !data?.guild ||
      typeof data.guild.id !== 'string' ||
      !/^\d{17,20}$/.test(data.guild.id) ||
      typeof data.guild.name !== 'string' ||
      !Array.isArray(data.events) ||
      data.events.length > 25 ||
      !data.events.every(isValidSetting)
    ) {
      throw new Error('Configurações recebidas em formato inválido.');
    }

    elements.guildName.textContent = data.guild.name;
    elements.guildAccess.textContent =
      'Sua permissão para gerenciar este servidor foi confirmada.';

    renderAlerts(data.events, data.guild.id);

    const enabledCount = data.events.filter(
      (event) => event.enabled,
    ).length;

    elements.settingsStatus.textContent =
      `${data.events.length} eventos • ` +
      `${enabledCount} alertas ativados`;

    elements.alertsContent.hidden = false;
  } catch (error) {
    elements.guildName.textContent = 'Acesso não confirmado';
    elements.guildAccess.textContent =
      'Não foi possível consultar as configurações do servidor.';

    elements.settingsStatus.textContent =
      'Configurações indisponíveis.';

    elements.settingsError.textContent =
      error.statusCode
        ? error.message
        : 'Não conseguimos carregar os alertas. Atualize a página para tentar novamente.';

    elements.settingsError.hidden = false;

    if (error.statusCode === 401) {
      showAccountError(
        'Sua sessão expirou. Entre novamente pelo Discord.',
      );
    }
  }
}

async function loadDashboard() {
  try {
    const data = await requestJson('/api/me');
    const user = data?.user;

    if (
      !user ||
      typeof user.id !== 'string' ||
      typeof user.username !== 'string' ||
      typeof user.displayName !== 'string'
    ) {
      throw new Error('Dados da conta inválidos.');
    }

    elements.accountName.textContent = user.displayName;
    elements.accountUsername.textContent = user.username;
    elements.accountId.textContent = user.id;

    elements.loginStatus.textContent =
      `Bem-vindo, ${user.displayName}!`;

    elements.accountLoading.hidden = true;
    elements.accountDetails.hidden = false;
    elements.dashboardError.hidden = true;
    elements.retryLink.hidden = true;
  } catch (error) {
    showAccountError(
      error.statusCode === 401
        ? 'Sua sessão expirou. Entre novamente pelo Discord.'
        : 'Não conseguimos carregar sua conta. Tente entrar novamente.',
    );

    elements.settingsStatus.textContent =
      'Entre com sua conta para consultar os alertas.';

    return;
  }

  await loadSettings();
}

void loadDashboard();
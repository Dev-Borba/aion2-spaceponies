const byId = (id) => document.getElementById(id);

const ui = {
  loginStatus: byId('login-status'),
  accountLoading: byId('account-loading'),
  accountDetails: byId('account-details'),
  accountName: byId('account-name'),
  accountUsername: byId('account-username'),
  accountId: byId('account-id'),
  dashboardError: byId('dashboard-error'),
  loginRetry: byId('login-retry'),

  refresh: byId('servers-refresh'),
  search: byId('servers-search'),
  status: byId('servers-status'),
  error: byId('servers-error'),
  empty: byId('servers-empty'),

  installedSection: byId('installed-servers-section'),
  installedGrid: byId('installed-servers-grid'),
  availableSection: byId('available-servers-section'),
  availableHeading: byId('available-servers-heading'),
  availableGrid: byId('servers-grid'),
};

const sortByName = new Intl.Collator('pt-BR', {
  sensitivity: 'base',
  numeric: true,
});

let guilds = [];
let loading = false;

function normalizeSearch(text) {
  return text
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

function isDiscordId(value) {
  return typeof value === 'string' && /^\d{17,20}$/.test(value);
}

function validGuild(guild) {
  return (
    isDiscordId(guild?.id) &&
    typeof guild.name === 'string' &&
    typeof guild.canManage === 'boolean' &&
    typeof guild.botInstalled === 'boolean'
  );
}

async function requestJson(path) {
  const response = await fetch(path, {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Não foi possível concluir a solicitação.',
    );

    error.statusCode = response.status;
    throw error;
  }

  if (!data || typeof data !== 'object') {
    throw new Error('O servidor retornou uma resposta inválida.');
  }

  return data;
}

function clearLists() {
  ui.installedGrid.replaceChildren();
  ui.availableGrid.replaceChildren();

  ui.installedSection.hidden = true;
  ui.availableSection.hidden = true;
  ui.availableHeading.hidden = true;
  ui.empty.hidden = true;
}

function showSessionError(message) {
  guilds = [];
  clearLists();

  ui.loginStatus.textContent = 'Entre novamente com o Discord.';
  ui.accountLoading.hidden = true;
  ui.accountDetails.hidden = true;
  ui.dashboardError.textContent = message;
  ui.dashboardError.hidden = false;
  ui.loginRetry.hidden = false;

  ui.refresh.disabled = true;
  ui.search.disabled = true;
  ui.status.textContent = 'Sessão indisponível.';
}

function createAvatar(guild) {
  const avatar = document.createElement('div');
  avatar.className = 'server-avatar';
  avatar.setAttribute('aria-hidden', 'true');

  const initials = guild.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase('pt-BR') || '✦';

  avatar.textContent = initials;

  if (
    typeof guild.icon === 'string' &&
    /^(a_)?[a-f0-9]{32}$/.test(guild.icon)
  ) {
    const image = document.createElement('img');
    image.alt = '';
    image.width = 64;
    image.height = 64;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';

    image.addEventListener('error', () => {
      avatar.textContent = initials;
    }, { once: true });

    image.src =
      `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`;

    avatar.replaceChildren(image);
  }

  return avatar;
}

function createCard(guild) {
  const card = document.createElement('article');
  card.className = 'server-card';

  const title = document.createElement('h3');
  title.className = 'server-card-title';
  title.textContent = guild.name;

  const badge = document.createElement('p');
  badge.className = 'server-card-badge';

  const description = document.createElement('p');
  description.className = 'server-card-description';

  const action = document.createElement('a');

  if (guild.botInstalled) {
    badge.textContent = 'Mabel adicionada';
    description.textContent =
      'Abra a central para configurar os recursos deste servidor.';

    action.className = 'button button-primary server-card-action';
    action.href = `/dashboard/servers/${guild.id}`;
    action.textContent = 'Gerenciar servidor';
  } else {
    badge.textContent = 'Mabel ainda não adicionada';
    description.textContent =
      'Autorize a instalação no Discord e depois atualize a lista.';

    action.className = 'button button-outline server-card-action';
    action.href = `/auth/discord/install?guild_id=${guild.id}`;
    action.textContent = 'Adicionar Mabel';
  }

  action.setAttribute('aria-label', `${action.textContent}: ${guild.name}`);
  card.append(createAvatar(guild), title, badge, description, action);

  return card;
}

function renderGuilds() {
  const query = normalizeSearch(ui.search.value);
  const installed = document.createDocumentFragment();
  const available = document.createDocumentFragment();

  let installedCount = 0;
  let availableCount = 0;

  for (const guild of guilds) {
    if (!normalizeSearch(guild.name).includes(query)) continue;

    if (guild.botInstalled) {
      installed.append(createCard(guild));
      installedCount += 1;
    } else {
      available.append(createCard(guild));
      availableCount += 1;
    }
  }

  ui.installedGrid.replaceChildren(installed);
  ui.availableGrid.replaceChildren(available);

  ui.installedSection.hidden = installedCount === 0;
  ui.availableSection.hidden = availableCount === 0;
  ui.availableHeading.hidden = availableCount === 0;

  const total = installedCount + availableCount;

  ui.status.textContent = query
    ? `Exibindo ${total} de ${guilds.length} servidores.`
    : `Com a Mabel: ${installedCount} • Para adicionar: ${availableCount}`;

  ui.empty.hidden = total !== 0;

  if (total === 0) {
    ui.empty.textContent = guilds.length === 0
      ? 'Nenhum servidor disponível para esta conta administrar.'
      : 'Nenhum servidor corresponde à sua busca.';
  }
}

async function loadGuilds() {
  if (loading) return;

  loading = true;
  ui.refresh.disabled = true;
  ui.search.disabled = true;
  ui.error.hidden = true;
  ui.status.textContent = 'Carregando seus servidores…';

  clearLists();

  try {
    const data = await requestJson('/api/guilds');

    if (
      !Array.isArray(data.guilds) ||
      !data.guilds.every(validGuild) ||
      new Set(data.guilds.map((guild) => guild.id)).size !== data.guilds.length
    ) {
      throw new Error('A lista de servidores recebida é inválida.');
    }

    guilds = data.guilds
      .filter((guild) => guild.canManage)
      .sort((a, b) => sortByName.compare(a.name, b.name));

    renderGuilds();
    ui.search.disabled = false;
    ui.refresh.disabled = false;
  } catch (error) {
    guilds = [];

    if (error.statusCode === 401) {
      showSessionError('Sua sessão expirou. Entre novamente pelo Discord.');
      return;
    }

    ui.error.textContent = ['TimeoutError', 'TypeError'].includes(error.name)
      ? 'Não foi possível consultar os servidores. Clique em Atualizar servidores para tentar novamente.'
      : error.message;

    ui.error.hidden = false;
    ui.status.textContent = 'Lista de servidores indisponível.';
    ui.refresh.disabled = false;
  } finally {
    loading = false;
  }
}

async function initialize() {
  clearLists();

  try {
    const { user } = await requestJson('/api/me');

    if (
      !isDiscordId(user?.id) ||
      typeof user.username !== 'string' ||
      typeof user.displayName !== 'string'
    ) {
      throw new Error('Não foi possível identificar sua conta Discord.');
    }

    ui.accountName.textContent = user.displayName;
    ui.accountUsername.textContent = user.username;
    ui.accountId.textContent = user.id;

    ui.accountLoading.hidden = true;
    ui.accountDetails.hidden = false;
    ui.dashboardError.hidden = true;
    ui.loginRetry.hidden = true;
    ui.loginStatus.textContent = `Bem-vindo, ${user.displayName}!`;
  } catch (error) {
    showSessionError(
      error.statusCode === 401
        ? 'Sua sessão expirou. Entre novamente pelo Discord.'
        : 'Não foi possível conferir sua conta. Recarregue a página ou entre novamente.',
    );
    return;
  }

  await loadGuilds();
}

ui.search.addEventListener('input', renderGuilds);
ui.refresh.addEventListener('click', loadGuilds);

void initialize();
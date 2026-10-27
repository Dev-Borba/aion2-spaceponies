const elements = {
  loginStatus: document.getElementById('login-status'),
  accountLoading: document.getElementById('account-loading'),
  accountDetails: document.getElementById('account-details'),
  accountName: document.getElementById('account-name'),
  accountUsername: document.getElementById('account-username'),
  accountId: document.getElementById('account-id'),
  dashboardError: document.getElementById('dashboard-error'),
  loginRetry: document.getElementById('login-retry'),
  refresh: document.getElementById('servers-refresh'),
  search: document.getElementById('servers-search'),
  status: document.getElementById('servers-status'),
  error: document.getElementById('servers-error'),
  grid: document.getElementById('servers-grid'),
  empty: document.getElementById('servers-empty'),
};

let guilds = [];
let loading = false;

async function requestJson(path) {
  const response = await fetch(path, {
    headers: {
      Accept: 'application/json',
    },
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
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
  elements.loginStatus.textContent = 'Entre novamente com o Discord.';
  elements.accountLoading.hidden = true;
  elements.accountDetails.hidden = true;

  elements.dashboardError.textContent = message;
  elements.dashboardError.hidden = false;
  elements.loginRetry.hidden = false;

  elements.refresh.disabled = true;
  elements.search.disabled = true;
  elements.grid.replaceChildren();
  elements.empty.hidden = true;
  elements.status.textContent = 'Sessão indisponível.';
}

function isValidGuild(guild) {
  return (
    guild &&
    typeof guild.id === 'string' &&
    /^\d{17,20}$/.test(guild.id) &&
    typeof guild.name === 'string' &&
    typeof guild.canManage === 'boolean' &&
    typeof guild.botInstalled === 'boolean'
  );
}

function createGuildAvatar(guild) {
  const avatar = document.createElement('div');
  avatar.className = 'server-avatar';
  avatar.setAttribute('aria-hidden', 'true');

  const initials = guild.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toLocaleUpperCase('pt-BR');

  avatar.textContent = initials || '✦';

  if (
    typeof guild.icon === 'string' &&
    /^(a_)?[a-f0-9]{32}$/.test(guild.icon)
  ) {
    const image = document.createElement('img');

    image.src =
      `https://cdn.discordapp.com/icons/` +
      `${guild.id}/${guild.icon}.png?size=128`;

    image.alt = '';
    image.width = 64;
    image.height = 64;
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';

    image.addEventListener(
      'error',
      () => {
        avatar.textContent = initials || '✦';
      },
      { once: true },
    );

    avatar.replaceChildren(image);
  }

  return avatar;
}

function createGuildCard(guild) {
  const card = document.createElement('article');
  card.className = 'server-card';

  const title = document.createElement('h2');
  title.className = 'server-card-title';
  title.textContent = guild.name;

  const badge = document.createElement('p');
  badge.className = 'server-card-badge';
  badge.textContent = guild.botInstalled
    ? 'Mabel adicionada'
    : 'Mabel ainda não adicionada';

  const description = document.createElement('p');
  description.className = 'server-card-description';

  let action;

  if (!guild.canManage) {
    description.textContent =
      'Você participa deste servidor, mas precisa da permissão ' +
      'Gerenciar Servidor ou Administrador para configurá-lo.';

    action = document.createElement('button');
    action.type = 'button';
    action.disabled = true;
    action.className = 'button server-card-action';
    action.textContent = 'Sem permissão';
  } else if (guild.botInstalled) {
    description.textContent =
      'Abra o painel para consultar os alertas e as configurações ' +
      'da Mabel neste servidor.';

    action = document.createElement('a');
    action.className =
      'button button-primary server-card-action';
    action.href = `/dashboard/servers/${guild.id}`;
    action.textContent = 'Gerenciar servidor';
  } else {
    description.textContent =
      'Adicione a Mabel pelo Discord. Depois, volte a esta página ' +
      'e clique em Atualizar servidores.';

    action = document.createElement('a');
    action.className =
      'button button-outline server-card-action';
    action.href = `/auth/discord/install?guild_id=${guild.id}`;
    action.textContent = 'Adicionar Mabel';
  }

  card.append(
    createGuildAvatar(guild),
    title,
    badge,
    description,
    action,
  );

  return card;
}

function renderGuilds() {
  const search = elements.search.value
    .trim()
    .toLocaleLowerCase('pt-BR');

  const visibleGuilds = guilds.filter((guild) =>
    guild.name.toLocaleLowerCase('pt-BR').includes(search),
  );

  const fragment = document.createDocumentFragment();

  for (const guild of visibleGuilds) {
    fragment.append(createGuildCard(guild));
  }

  elements.grid.replaceChildren(fragment);

  elements.status.textContent = search
    ? `${visibleGuilds.length} de ${guilds.length} servidores`
    : `${guilds.length} ${
        guilds.length === 1 ? 'servidor encontrado' : 'servidores encontrados'
      }`;

  elements.empty.hidden = visibleGuilds.length > 0;

  if (visibleGuilds.length === 0) {
    elements.empty.textContent = guilds.length === 0
      ? 'Nenhum servidor foi encontrado para esta conta Discord.'
      : 'Nenhum servidor corresponde à sua busca.';
  }
}

async function loadGuilds() {
  if (loading) return;

  loading = true;
  elements.refresh.disabled = true;
  elements.search.disabled = true;
  elements.error.hidden = true;
  elements.empty.hidden = true;
  elements.status.textContent = 'Carregando seus servidores…';
  elements.grid.setAttribute('aria-busy', 'true');
  elements.grid.replaceChildren();

  guilds = [];

  try {
    const data = await requestJson('/api/guilds');

    if (
      !Array.isArray(data.guilds) ||
      data.guilds.length > 200 ||
      !data.guilds.every(isValidGuild) ||
      new Set(data.guilds.map((guild) => guild.id)).size !==
        data.guilds.length
    ) {
      throw new Error('A lista de servidores recebida é inválida.');
    }

    guilds = data.guilds;

    elements.search.disabled = false;
    elements.refresh.disabled = false;

    renderGuilds();
  } catch (error) {
    if (error.statusCode === 401) {
      showSessionError(error.message);
      return;
    }

    elements.error.textContent =
      error.name === 'TimeoutError'
        ? 'A consulta demorou demais. Clique em Atualizar servidores para tentar novamente.'
        : error.message;

    elements.error.hidden = false;
    elements.status.textContent = 'Não foi possível carregar os servidores.';
    elements.refresh.disabled = false;
  } finally {
    loading = false;
    elements.grid.setAttribute('aria-busy', 'false');
  }
}

async function initialize() {
  try {
    const data = await requestJson('/api/me');
    const user = data.user;

    if (
      !user ||
      typeof user.id !== 'string' ||
      typeof user.username !== 'string' ||
      typeof user.displayName !== 'string'
    ) {
      throw new Error('Não foi possível identificar sua conta Discord.');
    }

    elements.accountName.textContent = user.displayName;
    elements.accountUsername.textContent = user.username;
    elements.accountId.textContent = user.id;

    elements.accountLoading.hidden = true;
    elements.accountDetails.hidden = false;
    elements.dashboardError.hidden = true;
    elements.loginRetry.hidden = true;

    elements.loginStatus.textContent =
      `Bem-vindo, ${user.displayName}!`;
  } catch (error) {
    showSessionError(
      error.statusCode === 401
        ? 'Sua sessão expirou. Entre novamente com sua conta Discord.'
        : 'Não foi possível conferir sua sessão. Tente entrar novamente.',
    );

    return;
  }

  await loadGuilds();
}

elements.search.addEventListener('input', renderGuilds);
elements.refresh.addEventListener('click', () => {
  void loadGuilds();
});

void initialize();
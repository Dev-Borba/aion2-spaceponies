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
      'atendimento e gerenciar a comunidade. Escolha uma ' +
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
function antigoAlerta(){const p=location.pathname.match(/^\/dashboard\/servers\/(\d{17,20})\/?$/);if(p && location.hash==='#alertas')location.replace('/aion2/alertas?guild_id='+p[1]);}
antigoAlerta(); window.addEventListener('hashchange',antigoAlerta);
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
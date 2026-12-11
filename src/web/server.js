import { searchCharacters, listServers, validRegion, readPublicBuild, readBuildDetail } from './aion2/characters.js';
import { readAgenda } from './aion2/agenda.js';
import { sorteiosApi } from './sorteios-api.js';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { connect } from '../db/index.js';
import { loadWebConfig } from './config.js';
import { createAuth } from './auth.js';
import { createDiscordInstall } from './discord-install.js';

import { createDashboardApi } from './dashboard-api.js';
import { createDashboardEmbedApi } from './dashboard-embed-api.js';
import { createDashboardWelcomeApi } from './dashboard-welcome-api.js';
import { createDashboardTicketApi } from './dashboard-ticket-api.js';
import { createDashboardRolePanelApi } from './dashboard-role-panel-api.js';
import { createDashboardAutoResponseApi } from './dashboard-auto-response-api.js';
import { createDashboardAnnouncementApi } from './dashboard-announcement-api.js';
import { createDashboardAuditApi } from './dashboard-audit-api.js';
import { createDashboardEventLogApi } from './dashboard-event-log-api.js';
import { createDashboardModerationApi } from './dashboard-moderation-api.js';
import { createDashboardModerationCaseApi } from './dashboard-moderation-case-api.js';
import { createDashboardLeaveApi } from './dashboard-leave-api.js';

const config = loadWebConfig();
const auth = createAuth(config);
const db = await connect(config.databaseUrl);

const discordInstall = createDiscordInstall({
  config,
  auth,
});

const dashboardApi = createDashboardApi({
  config,
  auth,
  db,
});

const dashboardEmbedApi = createDashboardEmbedApi({
  config,
  auth,
  db,
});

const dashboardWelcomeApi = createDashboardWelcomeApi({
  config,
  auth,
  db,
});

const dashboardTicketApi = createDashboardTicketApi({
  config,
  auth,
  db,
});

const dashboardRolePanelApi = createDashboardRolePanelApi({
  config,
  auth,
  db,
});

const dashboardAutoResponseApi = createDashboardAutoResponseApi({
  config,
  auth,
  db,
});

const handleSorteios=sorteiosApi({auth,config,db});
const dashboardAnnouncementApi = createDashboardAnnouncementApi({
  config,
  auth,
  db,
});

const dashboardAuditApi = createDashboardAuditApi({
  config,
  auth,
  db,
});

const dashboardEventLogApi = createDashboardEventLogApi({
  config,
  auth,
  db,
});

const dashboardModerationApi = createDashboardModerationApi({
  config,
  auth,
  db,
});

const dashboardModerationCaseApi = createDashboardModerationCaseApi({
  config,
  auth,
  db,
});

const dashboardLeaveApi = createDashboardLeaveApi({
  config,
  auth,
  db,
});

const publicDirectory = new URL(
  './public/',
  import.meta.url,
);

const HTML = 'text/html; charset=utf-8';
const CSS = 'text/css; charset=utf-8';
const JS = 'text/javascript; charset=utf-8';
const TEXT = 'text/plain; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';

const routes = new Map([
  ['/mabel-fundo', { file: 'shared/images/mabel-fundo.jpg', contentType: 'image/jpeg' }],
  ['/mabel-capa.jpg', { file: 'shared/images/mabel-capa.jpg', contentType: 'image/jpeg' }],
  ['/sorteios.js',{file:'admin/sorteios.js',contentType:JS}],
  ['/sorteios.css',{file:'admin/sorteios.css',contentType:CSS}],
  ['/aion2/consulta-build.js', { file: 'aion2/classes/consulta.js', contentType: JS }],
  ['/aion2/classes',     { file: 'aion2/classes/index.html', contentType: HTML }],
  ['/aion2/classes/',    { file: 'aion2/classes/index.html', contentType: HTML }],
  ['/aion2/classes.css', { file: 'aion2/classes/classes.css', contentType: CSS }],
  ['/aion2/classes.js',  { file: 'aion2/classes/classes.js', contentType: JS }],
  ['/aion2/menu-interno.js', { file: 'aion2/menu-interno.js', contentType: JS }],
  ['/aion2/checklist', { file: 'aion2/checklist/index.html', contentType: HTML }],
  ['/aion2/checklist/', { file: 'aion2/checklist/index.html', contentType: HTML }],
  ['/aion2/checklist.css', { file: 'aion2/checklist/checklist.css', contentType: CSS }],
  ['/aion2/checklist.js', { file: 'aion2/checklist/checklist.js', contentType: JS }],
  ['/aion2/central.css', { file: 'aion2/central.css', contentType: CSS }],
  ['/aion2/central.js', { file: 'aion2/central.js', contentType: JS }],
  ['/aion2/alertas', { file: 'aion2/alertas/index.html', contentType: HTML }],
  ['/aion2/alertas/', { file: 'aion2/alertas/index.html', contentType: HTML }],
  ['/aion2/alertas.js', { file: 'aion2/alertas/alertas.js', contentType: JS }],
  ['/aion2/agenda',  { file: 'aion2/agenda/index.html', contentType: HTML }],
  ['/aion2/agenda/', { file: 'aion2/agenda/index.html', contentType: HTML }],
  ['/aion2/agenda.css', { file: 'aion2/agenda/agenda.css', contentType: CSS }],
  ['/aion2/agenda.js',  { file: 'aion2/agenda/agenda.js', contentType: JS }],
  ['/aion2', { file: 'aion2/index.html', contentType: HTML }],
  ['/aion2/', { file: 'aion2/index.html', contentType: HTML }],
  ['/', {
    file: 'site/index.html',
    contentType: HTML,
  }],

  ['/recursos', {
    file: 'site/recursos.html',
    contentType: HTML,
  }],

  ['/recursos/', {
    file: 'site/recursos.html',
    contentType: HTML,
  }],

  ['/comandos', {
    file: 'site/comandos.html',
    contentType: HTML,
  }],

  ['/comandos/', {
    file: 'site/comandos.html',
    contentType: HTML,
  }],

  ['/como-funciona', {
    file: 'site/como-funciona.html',
    contentType: HTML,
  }],

  ['/como-funciona/', {
    file: 'site/como-funciona.html',
    contentType: HTML,
  }],

  ['/styles.css', {
    file: 'shared/styles/styles.css',
    contentType: CSS,
  }],

  ['/theme.css', {
    file: 'shared/styles/theme.css',
    contentType: CSS,
  }],

  ['/dashboard.css', {
    file: 'admin/dashboard.css',
    contentType: CSS,
  }],


  ['/mabel.png', {
    file: 'shared/images/mabel.png',
    contentType: 'image/png',
  }],

  ['/dashboard', {
    file: 'admin/dashboard.html',
    contentType: HTML,
    protected: true,
  }],

  ['/dashboard/', {
    file: 'admin/dashboard.html',
    contentType: HTML,
    protected: true,
  }],

  ['/dashboard.js', {
    file: 'admin/dashboard.js',
    contentType: JS,
  }],

  ['/servers.js', {
    file: 'admin/servers.js',
    contentType: JS,
  }],

  ['/server.js', {
    file: 'admin/server.js',
    contentType: JS,
  }],

  ['/embed-editor.js', {
    file: 'aion2/shugo/embed-editor.js',
    contentType: JS,
  }],

  ['/embed-editor.css', {
    file: 'aion2/shugo/embed-editor.css',
    contentType: CSS,
  }],

  ['/welcome-editor.js', {
    file: 'admin/welcome/welcome-editor.js',
    contentType: JS,
  }],

  ['/ticket-panels.js', {
    file: 'admin/tickets/ticket-panels.js',
    contentType: JS,
  }],

  ['/role-panels.js', {
    file: 'admin/roles/role-panels.js',
    contentType: JS,
  }],

  ['/auto-response-view.js', {
    file: 'admin/auto-responses/auto-response-view.js',
    contentType: JS,
  }],

  ['/auto-responses.js', {
    file: 'admin/auto-responses/auto-responses.js',
    contentType: JS,
  }],

  ['/announcements.js', {
    file: 'admin/announcements/announcements.js',
    contentType: JS,
  }],

  ['/announcements.css', {
    file: 'admin/announcements/announcements.css',
    contentType: CSS,
  }],

  ['/audit-logs.js', {
    file: 'admin/audit/audit-logs.js',
    contentType: JS,
  }],

  ['/audit-logs.css', {
    file: 'admin/audit/audit-logs.css',
    contentType: CSS,
  }],

  ['/event-logs.js', {
    file: 'admin/event-logs/event-logs.js',
    contentType: JS,
  }],

  ['/event-logs.css', {
    file: 'admin/event-logs/event-logs.css',
    contentType: CSS,
  }],

  ['/moderation.js', {
    file: 'admin/moderation/moderation.js',
    contentType: JS,
  }],

  ['/moderation.css', {
    file: 'admin/moderation/moderation.css',
    contentType: CSS,
  }],

  ['/moderation-cases.js', {
    file: 'admin/moderation/moderation-cases.js',
    contentType: JS,
  }],

  ['/moderation-cases.css', {
    file: 'admin/moderation/moderation-cases.css',
    contentType: CSS,
  }],

  ['/leave.js', {
    file: 'admin/leave/leave.js',
    contentType: JS,
  }],

  ['/leave.css', {
    file: 'admin/leave/leave.css',
    contentType: CSS,
  }],

  ['/panel-list.js', {
    file: 'shared/panel-list/panel-list.js',
    contentType: JS,
  }],

  ['/panel-list.css', {
    file: 'shared/panel-list/panel-list.css',
    contentType: CSS,
  }],

  ['/dashboard-navigation.js', {
    file: 'admin/dashboard-navigation.js',
    contentType: JS,
  }],

  ['/emoji-test.txt', {
    file: 'shared/emoji/emoji-test.txt',
    contentType: TEXT,
  }],

  ['/emoji-picker.js', {
    file: 'shared/emoji/emoji-picker.js',
    contentType: JS,
  }],

  ['/emoji-picker.css', {
    file: 'shared/emoji/emoji-picker.css',
    contentType: CSS,
  }],
]);

function respond(
  request,
  response,
  statusCode,
  body,
  contentType = TEXT,
) {
  response.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
  });

  response.end(
    request.method === 'HEAD'
      ? undefined
      : body,
  );
}

function redirect(response, location) {
  response.writeHead(303, {
    Location: location,
    'Cache-Control': 'no-store',
  });

  response.end();
}

function applySecurityHeaders(response) {
  response.setHeader(
    'X-Content-Type-Options',
    'nosniff',
  );

  response.setHeader(
    'X-Frame-Options',
    'DENY',
  );

  response.setHeader(
    'Referrer-Policy',
    'strict-origin-when-cross-origin',
  );

  response.setHeader(
    'Cache-Control',
    'no-store',
  );

  response.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data: https:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '),
  );
}

// Aplica a identidade visual nas páginas HTML.
// O CSS entra no cabeçalho para carregar antes
// da apresentação do conteúdo.
function applyTheme(content) {
  let html = content.toString('utf8');

  html = html.replace(
    /<meta\b(?=[^>]*\bname\s*=\s*["']theme-color["'])[^>]*>/gi,
    '<meta name="theme-color" content="#0b1020">',
  );

  const alreadyLinked =
    /<link\b[^>]*\bhref\s*=\s*["']\/theme\.css(?:\?[^"']*)?["']/i
      .test(html);

  if (!alreadyLinked) {
    html = html.replace(
      /<\/head\s*>/i,
      '  <link rel="stylesheet" href="/theme.css">\n</head>',
    );
  }

  return html;
}

async function handleRequest(
  request,
  response,
) {
  applySecurityHeaders(response);

  let url;

  try {
    url = new URL(
      request.url,
      config.origin,
    );
  } catch {
    respond(
      request,
      response,
      400,
      'Endereço inválido.',
    );

    return;
  }

  if (
    await auth.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await discordInstall.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardEmbedApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardWelcomeApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardTicketApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardRolePanelApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardAutoResponseApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await handleSorteios(request,response,url) || await dashboardAnnouncementApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardAuditApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardEventLogApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardLeaveApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardModerationCaseApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardModerationApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    await dashboardApi.handle(
      request,
      response,
      url,
    )
  ) {
    return;
  }

  if (
    !['GET', 'HEAD'].includes(
      request.method,
    )
  ) {
    response.setHeader(
      'Allow',
      'GET, HEAD',
    );

    respond(
      request,
      response,
      405,
      'Método não permitido.',
    );

    return;
  }

  if (url.pathname === '/api/aion2/build-publica') {
    const send = (status,body) => respond(request,response,status,JSON.stringify(body),JSON_TYPE);
    const region = url.searchParams.get('regiao') || '';
    const serverId = url.searchParams.get('servidor') || '';
    const characterId = url.searchParams.get('id') || '';
    if (!validRegion(region) || !/^\d{1,12}$/.test(serverId) ||
        !/^[A-Za-z0-9_+/=-]{1,256}$/.test(characterId)) {
      send(400,{error:'Identificador de personagem inválido.'});
      return;
    }
    try {
      const servers = await listServers(region);
      if (!servers.some(s=>s.id===serverId)) {
        send(400,{error:'Servidor fora da região selecionada.'}); return;
      }
      if (url.searchParams.has('tipo')) {
        try {
          send(200,await readBuildDetail(region,serverId,characterId,url.searchParams));
        } catch (e) {
          send(e instanceof RangeError ? 400 : 503,{error:'Não foi possível consultar esse detalhe.'});
        }
      } else {
        send(200,await readPublicBuild(region,serverId,characterId));
      }
    } catch {
      send(503,{error:'A PlayNC não retornou a configuração pública deste personagem.'});
    }
    return;
  }

  if (url.pathname === '/api/aion2/servidores' || url.pathname === '/api/aion2/personagens') {
    const send = (status, body) =>
      respond(request, response, status, JSON.stringify(body), JSON_TYPE);
    const region = url.searchParams.get('regiao');
    if (!validRegion(region)) {
      send(400, {error:'Selecione uma região válida.'});
      return;
    }
    try {
      if (url.pathname === '/api/aion2/servidores') {
        send(200, {servers:await listServers(region)});
        return;
      }
      const serverId = url.searchParams.get('servidor') || '';
      const term = (url.searchParams.get('nome') || '').trim();
      if (!term || term.length > 48 || !/^\d{1,12}$/.test(serverId)) {
        send(400, {error:'Selecione o servidor e informe o nome do personagem.'});
        return;
      }
      const servers = await listServers(region);
      if (!servers.some(s => s.id === serverId)) {
        send(400, {error:'Esse servidor não pertence à região selecionada.'});
        return;
      }
      send(200, {characters:await searchCharacters(term, region, serverId)});
    } catch (error) {
      console.warn('Busca AION 2:', error.message);
      send(503, {error:'Não foi possível consultar a PlayNC agora.'});
    }
    return;
  }

  if (url.pathname === '/api/aion2/agenda') {
    try {
      const agenda = await readAgenda(db);
      respond(request, response, 200, JSON.stringify(agenda), JSON_TYPE);
    } catch (error) {
      console.error('Agenda de Atreia:', error.code ?? error.name);
      respond(request, response, 503,
        JSON.stringify({ error: 'Agenda temporariamente indisponível.' }), JSON_TYPE);
    }
    return;
  }

  if (url.pathname === '/api/me') {
    const session = auth.getSession(
      request,
    );

    if (!session) {
      respond(
        request,
        response,
        401,
        JSON.stringify({
          error:
            'Entre com sua conta Discord para continuar.',
        }),
        JSON_TYPE,
      );

      return;
    }

    respond(
      request,
      response,
      200,
      JSON.stringify({
        user: session.user,
      }),
      JSON_TYPE,
    );

    return;
  }

  let route = routes.get(
    url.pathname,
  );

  if (
    /^\/dashboard\/servers\/\d{17,20}\/?$/.test(
      url.pathname,
    )
  ) {
    route = {
      file: 'admin/server.html',
      contentType: HTML,
      protected: true,
    };
  }

  if (/^\/dashboard\/servers\/\d{17,20}\/sorteios\/?$/.test(url.pathname))
    route={file:'admin/sorteios.html',contentType:HTML,protected:true};
  if (!route) {
    respond(
      request,
      response,
      404,
      'Página não encontrada.',
    );

    return;
  }

  if (
    route.protected &&
    !auth.getSession(request)
  ) {
    redirect(
      response,
      '/auth/discord',
    );

    return;
  }

  // Somente arquivos definidos nas rotas podem ser lidos.
  const fileUrl = new URL(
    route.file,
    publicDirectory,
  );

  let content;

  try {
    content = await readFile(
      fileUrl,
    );
  } catch (error) {
    if (error.code === 'ENOENT') {
      respond(
        request,
        response,
        404,
        'Arquivo não encontrado.',
      );

      return;
    }

    throw error;
  }

  if (route.contentType === HTML) {
    if (route.file.startsWith('aion2/') && route.file !== 'aion2/index.html') {
      content = await renderAionNavigation(content, url.pathname);
    }
    if(route.file==='admin/server.html') content=content.toString().replace('MABEL_SORTEIOS_URL',url.pathname.replace(/\/$/,'')+'/sorteios');
    content = applyTheme(content);
  }

  respond(
    request,
    response,
    200,
    content,
    route.contentType,
  );
}

async function renderAionNavigation(content, pathname) {
  const hub = await readFile(new URL('aion2/index.html', publicDirectory), 'utf8');
  const match = hub.match(/<div\b[^>]*class="as-mobile"[^>]*>[\s\S]*?<aside\b[^>]*id="aion-sidebar"[^>]*>[\s\S]*?<\/aside>/i);
  if (!match) return content;

  const current = pathname.replace(/\/+$/, '');
  const menu = match[0].replace(/<a\b[^>]*>/gi, original => {
    let tag = original.replace(/\saria-current="[^"]*"/gi, '');
    const href = tag.match(/\bhref="([^"]+)"/i)?.[1];
    if (href?.replace(/\/+$/, '') === current && /\bas-item\b/.test(tag)) {
      tag = tag.replace(/>$/, ' aria-current="page">');
    }
    return tag;
  });

  let page = content.toString();
  if (page.includes('id="aion-sidebar"')) return content;
  const assets =
    '<link rel="stylesheet" href="/aion2/central.css">' +
    '<script src="/aion2/menu-interno.js" defer></script>';
  page = page.replace(/<\/head>/i, () => assets + '</head>');
  return page.replace(/<body\b[^>]*>/i, tag => tag + menu);
}

const server = createServer(
  (request, response) => {
    void handleRequest(
      request,
      response,
    ).catch((error) => {
      console.error(
        'Servidor web:',
        error.name,
      );

      if (response.headersSent) {
        response.destroy();
        return;
      }

      respond(
        request,
        response,
        500,
        'Não foi possível concluir a solicitação.',
      );
    });
  },
);

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

server.on('error', (error) => {
  console.error(
    'Falha no servidor web:',
    error.code ?? error.name,
  );

  process.exitCode = 1;

  void db.end().catch(() => {
    console.error(
      'Não foi possível encerrar o banco.',
    );
  });
});

server.listen(
  config.port,
  '0.0.0.0',
  () => {
    console.log(
      `Mabel • Site e dashboard: ${config.origin}`,
    );
  },
);

let stopping = false;

function stop() {
  if (stopping) return;

  stopping = true;

  console.log(
    'Encerrando o servidor web...',
  );

  server.close(() => {
    void db.end().catch(() => {
      console.error(
        'Não foi possível encerrar o banco.',
      );

      process.exitCode = 1;
    });
  });

  server.closeIdleConnections();

  const shutdownTimer = setTimeout(() => {
    server.closeAllConnections();
  }, 5_000);

  shutdownTimer.unref();
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
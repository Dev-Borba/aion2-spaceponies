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
  ['/', {
    file: 'index.html',
    contentType: HTML,
  }],

  ['/recursos', {
    file: 'recursos.html',
    contentType: HTML,
  }],

  ['/recursos/', {
    file: 'recursos.html',
    contentType: HTML,
  }],

  ['/comandos', {
    file: 'comandos.html',
    contentType: HTML,
  }],

  ['/comandos/', {
    file: 'comandos.html',
    contentType: HTML,
  }],

  ['/como-funciona', {
    file: 'como-funciona.html',
    contentType: HTML,
  }],

  ['/como-funciona/', {
    file: 'como-funciona.html',
    contentType: HTML,
  }],

  ['/styles.css', {
    file: 'styles.css',
    contentType: CSS,
  }],

  ['/theme.css', {
    file: 'theme.css',
    contentType: CSS,
  }],

  ['/dashboard.css', {
    file: 'dashboard.css',
    contentType: CSS,
  }],

  ['/app.js', {
    file: 'app.js',
    contentType: JS,
  }],

  ['/mabel.png', {
    file: 'mabel.png',
    contentType: 'image/png',
  }],

  ['/dashboard', {
    file: 'dashboard.html',
    contentType: HTML,
    protected: true,
  }],

  ['/dashboard/', {
    file: 'dashboard.html',
    contentType: HTML,
    protected: true,
  }],

  ['/dashboard.js', {
    file: 'dashboard.js',
    contentType: JS,
  }],

  ['/servers.js', {
    file: 'servers.js',
    contentType: JS,
  }],

  ['/server.js', {
    file: 'server.js',
    contentType: JS,
  }],

  ['/embed-editor.js', {
    file: 'embed-editor.js',
    contentType: JS,
  }],

  ['/embed-editor.css', {
    file: 'embed-editor.css',
    contentType: CSS,
  }],

  ['/welcome-editor.js', {
    file: 'welcome-editor.js',
    contentType: JS,
  }],

  ['/ticket-panels.js', {
    file: 'ticket-panels.js',
    contentType: JS,
  }],

  ['/role-panels.js', {
    file: 'role-panels.js',
    contentType: JS,
  }],

  ['/auto-response-view.js', {
    file: 'auto-response-view.js',
    contentType: JS,
  }],

  ['/auto-responses.js', {
    file: 'auto-responses.js',
    contentType: JS,
  }],

  ['/announcements.js', {
    file: 'announcements.js',
    contentType: JS,
  }],

  ['/announcements.css', {
    file: 'announcements.css',
    contentType: CSS,
  }],

  ['/audit-logs.js', {
    file: 'audit-logs.js',
    contentType: JS,
  }],

  ['/audit-logs.css', {
    file: 'audit-logs.css',
    contentType: CSS,
  }],

  ['/event-logs.js', {
    file: 'event-logs.js',
    contentType: JS,
  }],

  ['/event-logs.css', {
    file: 'event-logs.css',
    contentType: CSS,
  }],

  ['/moderation.js', {
    file: 'moderation.js',
    contentType: JS,
  }],

  ['/moderation.css', {
    file: 'moderation.css',
    contentType: CSS,
  }],

  ['/moderation-cases.js', {
    file: 'moderation-cases.js',
    contentType: JS,
  }],

  ['/moderation-cases.css', {
    file: 'moderation-cases.css',
    contentType: CSS,
  }],

  ['/leave.js', {
    file: 'leave.js',
    contentType: JS,
  }],

  ['/leave.css', {
    file: 'leave.css',
    contentType: CSS,
  }],

  ['/panel-list.js', {
    file: 'panel-list.js',
    contentType: JS,
  }],

  ['/panel-list.css', {
    file: 'panel-list.css',
    contentType: CSS,
  }],

  ['/dashboard-navigation.js', {
    file: 'dashboard-navigation.js',
    contentType: JS,
  }],

  ['/emoji-test.txt', {
    file: 'emoji-test.txt',
    contentType: TEXT,
  }],

  ['/emoji-picker.js', {
    file: 'emoji-picker.js',
    contentType: JS,
  }],

  ['/emoji-picker.css', {
    file: 'emoji-picker.css',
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
    await dashboardAnnouncementApi.handle(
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
      file: 'server.html',
      contentType: HTML,
      protected: true,
    };
  }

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
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { connect } from '../db/index.js';
import { loadWebConfig } from './config.js';
import { createAuth } from './auth.js';
import { createDashboardApi } from './dashboard-api.js';
import { createDiscordInstall } from './discord-install.js';

import {
  createDashboardEmbedApi,
} from './dashboard-embed-api.js';

const config = loadWebConfig();
const auth = createAuth(config);
const db = await connect(config.databaseUrl);

const dashboardApi = createDashboardApi({
  config,
  auth,
  db,
});

const discordInstall = createDiscordInstall({
  config,
  auth,
});

const dashboardEmbedApi = createDashboardEmbedApi({
  config,
  auth,
  db,
});

const publicDirectory = new URL('./public/', import.meta.url);

const routes = new Map([
  [
    '/',
    {
      file: 'index.html',
      contentType: 'text/html; charset=utf-8',
    },
  ],
  [
    '/styles.css',
    {
      file: 'styles.css',
      contentType: 'text/css; charset=utf-8',
    },
  ],
  [
    '/dashboard.css',
    {
      file: 'dashboard.css',
      contentType: 'text/css; charset=utf-8',
    },
  ],
  [
    '/app.js',
    {
      file: 'app.js',
      contentType: 'text/javascript; charset=utf-8',
    },
  ],
  [
    '/mabel.png',
    {
      file: 'mabel.png',
      contentType: 'image/png',
    },
  ],
  [
    '/dashboard',
    {
      file: 'dashboard.html',
      contentType: 'text/html; charset=utf-8',
      protected: true,
    },
  ],
  [
    '/dashboard/',
    {
      file: 'dashboard.html',
      contentType: 'text/html; charset=utf-8',
      protected: true,
    },
  ],
  [
    '/dashboard.js',
    {
      file: 'dashboard.js',
      contentType: 'text/javascript; charset=utf-8',
    },
  ],
  [
    '/servers.js',
    {
      file: 'servers.js',
      contentType: 'text/javascript; charset=utf-8',
    },
  ],
  [
    '/server.js',
    {
      file: 'server.js',
      contentType: 'text/javascript; charset=utf-8',
    },
  ],
  [
    '/embed-editor.js',
    {
      file: 'embed-editor.js',
      contentType: 'text/javascript; charset=utf-8',
    },
  ],
  [
    '/embed-editor.css',
    {
      file: 'embed-editor.css',
      contentType: 'text/css; charset=utf-8',
    },
  ],
]);

function respond(
  request,
  response,
  statusCode,
  body,
  contentType = 'text/plain; charset=utf-8',
) {
  response.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
  });

  response.end(
    request.method === 'HEAD' ? undefined : body,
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
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'DENY');

  response.setHeader(
    'Referrer-Policy',
    'strict-origin-when-cross-origin',
  );

  response.setHeader('Cache-Control', 'no-store');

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

async function handleRequest(request, response) {
  applySecurityHeaders(response);

  let url;

  try {
    url = new URL(request.url, config.origin);
  } catch {
    respond(request, response, 400, 'Endereço inválido.');
    return;
  }

  if (await auth.handle(request, response, url)) {
    return;
  }

  if (await discordInstall.handle(request, response, url)) {
    return;
  }

  if (await dashboardEmbedApi.handle(request, response, url)) {
    return;
  }

  if (await dashboardApi.handle(request, response, url)) {
    return;
  }

  if (!['GET', 'HEAD'].includes(request.method)) {
    response.setHeader('Allow', 'GET, HEAD');

    respond(
      request,
      response,
      405,
      'Método não permitido.',
    );

    return;
  }

  if (url.pathname === '/api/me') {
    const session = auth.getSession(request);

    if (!session) {
      respond(
        request,
        response,
        401,
        JSON.stringify({
          error: 'Entre com sua conta Discord para continuar.',
        }),
        'application/json; charset=utf-8',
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
      'application/json; charset=utf-8',
    );

    return;
  }

  let route = routes.get(url.pathname);

  if (
    /^\/dashboard\/servers\/\d{17,20}\/?$/.test(url.pathname)
  ) {
    route = {
      file: 'server.html',
      contentType: 'text/html; charset=utf-8',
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

  if (route.protected && !auth.getSession(request)) {
    redirect(response, '/auth/discord');
    return;
  }

  // Somente arquivos definidos nas rotas podem ser lidos.
  const fileUrl = new URL(route.file, publicDirectory);

  let content;

  try {
    content = await readFile(fileUrl);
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

  respond(
    request,
    response,
    200,
    content,
    route.contentType,
  );
}

const server = createServer((request, response) => {
  void handleRequest(request, response).catch((error) => {
    console.error('Servidor web:', error.name);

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
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

server.on('error', (error) => {
  console.error(
    'Falha no servidor web:',
    error.code ?? error.name,
  );

  process.exitCode = 1;

  void db.end().catch(() => {
    console.error('Não foi possível encerrar o banco.');
  });
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(`Mabel • Site e dashboard: ${config.origin}`);
});

let stopping = false;

function stop() {
  if (stopping) return;

  stopping = true;

  console.log('Encerrando o servidor web...');

  server.close(() => {
    void db.end().catch(() => {
      console.error('Não foi possível encerrar o banco.');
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
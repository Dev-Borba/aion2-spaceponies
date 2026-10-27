import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { connect } from '../db/index.js';
import { loadWebConfig } from './config.js';
import { createAuth } from './auth.js';
import { createDashboardApi } from './dashboard-api.js';

const config = loadWebConfig();
const auth = createAuth(config);
const db = await connect(config.databaseUrl);

const dashboardApi = createDashboardApi({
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
      type: 'text/html; charset=utf-8',
    },
  ],
  [
    '/styles.css',
    {
      file: 'styles.css',
      type: 'text/css; charset=utf-8',
    },
  ],
  [
    '/app.js',
    {
      file: 'app.js',
      type: 'text/javascript; charset=utf-8',
    },
  ],
  [
    '/mabel.png',
    {
      file: 'mabel.png',
      type: 'image/png',
    },
  ],
  [
    '/dashboard',
    {
      file: 'dashboard.html',
      type: 'text/html; charset=utf-8',
      protected: true,
    },
  ],
  [
    '/dashboard.js',
    {
      file: 'dashboard.js',
      type: 'text/javascript; charset=utf-8',
    },
  ],
]);

function respond(
  request,
  response,
  status,
  body,
  type = 'text/plain; charset=utf-8',
) {
  response.writeHead(status, {
    'Content-Type': type,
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
      "img-src 'self' data: https://cdn.discordapp.com",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '),
  );
}

async function handle(request, response) {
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
          error: 'Entre com sua conta Discord.',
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

  const route = routes.get(url.pathname);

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

  try {
    const file = await readFile(
      new URL(route.file, publicDirectory),
    );

    respond(
      request,
      response,
      200,
      file,
      route.type,
    );
  } catch (error) {
    if (error.code === 'ENOENT') {
      respond(
        request,
        response,
        404,
        'Arquivo da página ainda não disponível.',
      );

      return;
    }

    throw error;
  }
}

const server = createServer((request, response) => {
  void handle(request, response).catch((error) => {
    console.error('Site:', error.name);

    if (response.headersSent) {
      response.destroy();
      return;
    }

    respond(
      request,
      response,
      500,
      'Não foi possível concluir. Volte ao site e tente novamente.',
    );
  });
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

server.on('error', (error) => {
  console.error('Servidor web:', error.code ?? error.name);
  process.exitCode = 1;

  void db.end().catch(() => {
    console.error('Não foi possível encerrar a conexão do site.');
  });
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(`Site da Mabel disponível em ${config.origin}`);
});

let stopping = false;

function stop() {
  if (stopping) {
    return;
  }

  stopping = true;

  server.close(() => {
    void db.end()
      .then(() => {
        console.log('Site da Mabel encerrado.');
      })
      .catch(() => {
        console.error('Erro ao encerrar a conexão do site.');
        process.exitCode = 1;
      });
  });

  server.closeIdleConnections();

  setTimeout(() => {
    server.closeAllConnections();
  }, 5_000).unref();
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
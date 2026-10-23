import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port = Number(process.env.WEB_PORT ?? 3000);

if (
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535
) {
  throw new Error(
    'WEB_PORT deve ser um número entre 1 e 65535.',
  );
}

const publicDirectory = new URL('./public/', import.meta.url);

// Somente os arquivos desta lista podem ser acessados.
const routes = new Map([
  ['/', {
    file: 'index.html',
    contentType: 'text/html; charset=utf-8',
  }],
  ['/styles.css', {
    file: 'styles.css',
    contentType: 'text/css; charset=utf-8',
  }],
  ['/app.js', {
    file: 'app.js',
    contentType: 'text/javascript; charset=utf-8',
  }],
  ['/mabel.png', {
    file: 'mabel.png',
    contentType: 'image/png',
  }],
]);

function respond(request, response, status, body, contentType) {
  response.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
  });

  response.end(
    request.method === 'HEAD' ? undefined : body,
  );
}

async function handleRequest(request, response) {
  response.setHeader('X-Content-Type-Options', 'nosniff');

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
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; '),
  );

  if (!['GET', 'HEAD'].includes(request.method)) {
    response.setHeader('Allow', 'GET, HEAD');

    respond(
      request,
      response,
      405,
      'Método não permitido.',
      'text/plain; charset=utf-8',
    );

    return;
  }

  let pathname;

  try {
    pathname = new URL(
      request.url,
      'http://localhost',
    ).pathname;
  } catch {
    respond(
      request,
      response,
      400,
      'Endereço inválido.',
      'text/plain; charset=utf-8',
    );

    return;
  }

  const route = routes.get(pathname);

  if (!route) {
    respond(
      request,
      response,
      404,
      'Página não encontrada.',
      'text/plain; charset=utf-8',
    );

    return;
  }

  try {
    const body = await readFile(
      new URL(route.file, publicDirectory),
    );

    respond(
      request,
      response,
      200,
      body,
      route.contentType,
    );
  } catch (error) {
    if (error.code === 'ENOENT') {
      respond(
        request,
        response,
        404,
        'Arquivo da página ainda não disponível.',
        'text/plain; charset=utf-8',
      );

      return;
    }

    throw error;
  }
}

const server = createServer((request, response) => {
  void handleRequest(request, response).catch((error) => {
    console.error('Site Mabel:', error.name);

    if (response.headersSent) {
      response.destroy();
      return;
    }

    respond(
      request,
      response,
      500,
      'Não foi possível carregar a página.',
      'text/plain; charset=utf-8',
    );
  });
});

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

server.on('error', (error) => {
  console.error('Servidor web:', error.message);
  process.exitCode = 1;
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Site Mabel disponível na porta ${port}.`);
});

function stop() {
  server.close();
  server.closeIdleConnections();

  setTimeout(() => {
    server.closeAllConnections();
  }, 5_000).unref();
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
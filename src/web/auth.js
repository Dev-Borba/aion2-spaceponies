import { randomBytes } from 'node:crypto';

import { createSessionStore } from './sessions.js';
import {
  readCookie,
  writeCookie,
  clearCookie,
} from './cookies.js';
import {
  createDiscordAuthorizationUrl,
  exchangeDiscordCode,
  getDiscordUser,
} from './discord-oauth.js';

const SESSION_COOKIE = 'mabel_session';
const LOGIN_COOKIE = 'mabel_login';

const SESSION_SECONDS = 8 * 60 * 60;
const LOGIN_SECONDS = 10 * 60;

function redirect(response, location) {
  response.writeHead(303, {
    Location: location,
    'Cache-Control': 'no-store',
  });

  response.end();
}

function text(response, status, message) {
  response.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });

  response.end(message);
}

export function createAuth(config) {
  const sessions = createSessionStore({
    ttlMs: SESSION_SECONDS * 1000,
  });

  const pendingLogins = createSessionStore({
    ttlMs: LOGIN_SECONDS * 1000,
    maxEntries: 250,
  });

  const cookieOptions = {
    secure: config.secureCookies,
  };

  function getSession(request) {
    const token = readCookie(request, SESSION_COOKIE);
    const session = sessions.get(token);

    if (!session) {
      return null;
    }

    if (session.tokenExpiresAt <= Date.now()) {
      sessions.remove(token);
      return null;
    }

    return session;
  }

  async function handle(request, response, url) {
    const isLogin = url.pathname === '/auth/discord';
    const isCallback =
      url.pathname === '/auth/discord/callback';

    if (!isLogin && !isCallback) {
      return false;
    }

    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');

    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      text(response, 405, 'Método não permitido.');
      return true;
    }

    if (isLogin) {
      const previousLogin = readCookie(
        request,
        LOGIN_COOKIE,
      );

      pendingLogins.remove(previousLogin);

      const state = pendingLogins.create({
        startedAt: Date.now(),
      });

      writeCookie(response, LOGIN_COOKIE, state, {
        ...cookieOptions,
        maxAgeSeconds: LOGIN_SECONDS,
      });

      redirect(
        response,
        createDiscordAuthorizationUrl(config, state),
      );

      return true;
    }

    const stateValues = url.searchParams.getAll('state');
    const state = stateValues[0];
    const cookieState = readCookie(request, LOGIN_COOKIE);

    if (
      stateValues.length !== 1 ||
      !cookieState ||
      state !== cookieState ||
      !pendingLogins.take(cookieState)
    ) {
      text(
        response,
        400,
        'Login inválido ou expirado. Volte ao site e tente novamente.',
      );

      return true;
    }

    clearCookie(response, LOGIN_COOKIE, cookieOptions);

    const issuers = url.searchParams.getAll('iss');

    if (
      issuers.length > 1 ||
      (issuers.length === 1 &&
        issuers[0] !== 'https://discord.com')
    ) {
      text(response, 400, 'Origem da autorização inválida.');
      return true;
    }

    if (url.searchParams.has('error')) {
      text(
        response,
        400,
        'A autorização foi cancelada. Volte ao site para tentar novamente.',
      );

      return true;
    }

    const codes = url.searchParams.getAll('code');

    if (codes.length !== 1 || !codes[0]) {
      text(response, 400, 'Código de autorização ausente.');
      return true;
    }

    const authorization = await exchangeDiscordCode(
      config,
      codes[0],
    );

    const user = await getDiscordUser(
      authorization.accessToken,
    );

    const previousSession = readCookie(
      request,
      SESSION_COOKIE,
    );

    sessions.remove(previousSession);

    const sessionToken = sessions.create({
      user,
      accessToken: authorization.accessToken,
      tokenExpiresAt: authorization.expiresAt,
      csrfToken: randomBytes(32).toString('base64url'),
    });

    const remainingSeconds = Math.floor(
      (authorization.expiresAt - Date.now()) / 1000,
    );

    writeCookie(
      response,
      SESSION_COOKIE,
      sessionToken,
      {
        ...cookieOptions,
        maxAgeSeconds: Math.max(
          0,
          Math.min(SESSION_SECONDS, remainingSeconds),
        ),
      },
    );

    redirect(response, '/dashboard');

    return true;
  }

  return Object.freeze({
    handle,
    getSession,
  });
}
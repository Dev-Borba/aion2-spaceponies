function validateName(name) {
  if (
    typeof name !== 'string' ||
    !/^[A-Za-z0-9_-]+$/.test(name)
  ) {
    throw new Error('Nome de cookie inválido.');
  }
}

export function readCookie(request, name) {
  validateName(name);

  const header = request.headers.cookie;

  if (typeof header !== 'string' || header.length > 8192) {
    return null;
  }

  const matches = header
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));

  // Rejeita cookies duplicados para evitar ambiguidade.
  if (matches.length !== 1) {
    return null;
  }

  try {
    return decodeURIComponent(
      matches[0].slice(name.length + 1),
    );
  } catch {
    return null;
  }
}

export function writeCookie(
  response,
  name,
  value,
  {
    maxAgeSeconds,
    secure = false,
  } = {},
) {
  validateName(name);

  if (
    !Number.isSafeInteger(maxAgeSeconds) ||
    maxAgeSeconds < 0
  ) {
    throw new Error('Prazo do cookie inválido.');
  }

  const parts = [
    `${name}=${encodeURIComponent(String(value))}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];

  if (secure) {
    parts.push('Secure');
  }

  const existing = response.getHeader('Set-Cookie');

  const cookies = existing === undefined
    ? []
    : Array.isArray(existing)
      ? [...existing]
      : [String(existing)];

  cookies.push(parts.join('; '));

  response.setHeader('Set-Cookie', cookies);
}

export function clearCookie(
  response,
  name,
  { secure = false } = {},
) {
  writeCookie(response, name, '', {
    maxAgeSeconds: 0,
    secure,
  });
}
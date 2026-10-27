import { randomBytes } from 'node:crypto';

export function createSessionStore({
  ttlMs = 8 * 60 * 60 * 1000,
  maxEntries = 1000,
} = {}) {
  if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0) {
    throw new Error('Prazo de sessão inválido.');
  }

  if (!Number.isSafeInteger(maxEntries) || maxEntries <= 0) {
    throw new Error('Limite de sessões inválido.');
  }

  const entries = new Map();

  function removeExpired() {
    const now = Date.now();

    for (const [token, entry] of entries) {
      if (entry.expiresAt <= now) {
        entries.delete(token);
      }
    }
  }

  function create(data) {
    removeExpired();

    // Limita o uso de memória do serviço.
    while (entries.size >= maxEntries) {
      const oldestToken = entries.keys().next().value;
      entries.delete(oldestToken);
    }

    const token = randomBytes(32).toString('base64url');

    entries.set(token, {
      data,
      expiresAt: Date.now() + ttlMs,
    });

    return token;
  }

  function get(token) {
    if (
      typeof token !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(token)
    ) {
      return null;
    }

    const entry = entries.get(token);

    if (!entry) {
      return null;
    }

    if (entry.expiresAt <= Date.now()) {
      entries.delete(token);
      return null;
    }

    return entry.data;
  }

  // Recupera e remove um registro de uso único.
  // Será usado para validar o retorno do login.
  function take(token) {
    const data = get(token);
    entries.delete(token);
    return data;
  }

  function remove(token) {
    return entries.delete(token);
  }

  return Object.freeze({
    create,
    get,
    take,
    remove,
  });
}
import { shugoConfig } from '../../../config/shugo.js';
import { parseShugoTimers } from './shugo-parser.js';

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 15_000;

async function readLimitedJson(response) {
  if (!response.body) {
    throw new Error('A fonte retornou uma resposta vazia.');
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BYTES) {
        await reader.cancel();
        throw new Error('Resposta da fonte maior que o permitido.');
      }

      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  const text = Buffer.concat(chunks).toString('utf8');

  try {
    return JSON.parse(text);
  } catch {
    throw new Error('A fonte não retornou um JSON válido.');
  }
}

export async function syncShugoTimers(db) {
  // Respeita a configuração atual de sincronização.
  if (!shugoConfig.syncEnabled) {
    return {
      synced: false,
      reason: 'disabled',
    };
  }

  const response = await fetch(shugoConfig.timersUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'SpacePonies-AION2-Bot/1.0',
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: 'error',
  });

  if (!response.ok) {
    await response.body?.cancel();

    throw new Error(
      `Falha ao consultar a fonte dos horários: HTTP ${response.status}.`,
    );
  }

  const data = await readLimitedJson(response);

  // Só grava se todos os eventos esperados forem válidos.
  const events = parseShugoTimers(data);

  const sourceUpdatedAt =
    typeof data.updatedAt === 'string'
      ? data.updatedAt.slice(0, 100)
      : null;

  const { rows } = await db.query(
    `
      INSERT INTO shugo_schedule_cache (
        region,
        source_url,
        source_updated_at,
        fetched_at,
        events
      )
      VALUES ($1, $2, $3, NOW(), $4::jsonb)

      ON CONFLICT (region)
      DO UPDATE SET
        source_url = EXCLUDED.source_url,
        source_updated_at = EXCLUDED.source_updated_at,
        fetched_at = EXCLUDED.fetched_at,
        events = EXCLUDED.events

      RETURNING fetched_at
    `,
    [
      shugoConfig.region,
      shugoConfig.timersUrl,
      sourceUpdatedAt,
      JSON.stringify(events),
    ],
  );

  return {
    synced: true,
    events,
    fetchedAt: rows[0].fetched_at,
    sourceUpdatedAt,
  };
}

export async function getShugoCachedSchedule(db) {
  const { rows } = await db.query(
    `
      SELECT events, fetched_at, source_updated_at
      FROM shugo_schedule_cache
      WHERE region = $1
    `,
    [shugoConfig.region],
  );

  const cached = rows[0];

  if (!cached) {
    return null;
  }

  return {
    events: cached.events,
    fetchedAt: cached.fetched_at,
    sourceUpdatedAt: cached.source_updated_at,
  };
}
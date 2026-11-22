import { shugoConfig } from "../../config/shugo.js";
import { buildShugoTimeline } from "../../modules/aion2/shugo/shugo-timeline.js";

export async function readAgenda(db) {
  const { rows } = await db.query(
    `SELECT events, fetched_at FROM shugo_schedule_cache WHERE region = $1`,
    [shugoConfig.region],
  );
  const row = rows[0];
  if (!row) return { state: 'empty', events: [] };

  const age = Date.now() - new Date(row.fetched_at).getTime();
  if (!Number.isFinite(age) || age < 0 || age > 24 * 60 * 60 * 1000) {
    return { state: 'stale', updatedAt: row.fetched_at, events: [] };
  }

  const events = buildShugoTimeline(row.events)
    .filter(e => e.nextStartsAt?.isValid)
    .sort((a, b) => a.nextStartsAt.toMillis() - b.nextStartsAt.toMillis())
    .map(e => ({ id: e.eventId, name: e.name, startsAt: e.nextStartsAt.toUTC().toISO() }));

  return { state: 'ready', updatedAt: row.fetched_at, events };
}

import { DateTime } from 'luxon';
import { getNextShugoOccurrence } from './shugo-schedule.js';

function getActiveOccurrence(event, now) {
  if (event.durationMinutes === 0) {
    return null;
  }

  const earliestStart = now.minus({
    minutes: event.durationMinutes,
  });

  let cursor = earliestStart;
  let active = null;

  // Procura ocorrências que começaram dentro da duração do evento.
  // O limite também protege contra dados inesperados da fonte.
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const startsAt = getNextShugoOccurrence(event, cursor);

    if (!startsAt || startsAt.toMillis() > now.toMillis()) {
      return active;
    }

    const endsAt = startsAt.plus({
      minutes: event.durationMinutes,
    });

    if (endsAt.toMillis() > now.toMillis()) {
      active = { startsAt, endsAt };
    }

    cursor = startsAt.plus({ milliseconds: 1 });
  }

  throw new Error('Quantidade inesperada de ocorrências do evento.');
}

export function buildShugoTimeline(
  events,
  now = DateTime.utc(),
) {
  if (
    !Array.isArray(events) ||
    !DateTime.isDateTime(now) ||
    !now.isValid
  ) {
    throw new Error('Dados inválidos para montar o painel.');
  }

  return events.map((event) => {
    if (
      !Number.isInteger(event.durationMinutes) ||
      event.durationMinutes < 0 ||
      event.durationMinutes > 10_080
    ) {
      throw new Error('Duração inválida para montar o painel.');
    }

    const active = getActiveOccurrence(event, now);

    // Busca o próximo início estritamente depois do momento atual.
    const nextStartsAt = getNextShugoOccurrence(
      event,
      now.plus({ milliseconds: 1 }),
    );

    return {
      eventId: event.eventId,
      name: event.name,
      durationMinutes: event.durationMinutes,
      timezone: event.timezone,

      status: active ? 'running' : 'upcoming',

      currentStartsAt: active?.startsAt ?? null,
      currentEndsAt: active?.endsAt ?? null,

      nextStartsAt,

      nextEndsAt:
        nextStartsAt && event.durationMinutes > 0
          ? nextStartsAt.plus({
              minutes: event.durationMinutes,
            })
          : null,
    };
  });
}
import { DateTime } from 'luxon';

export function getNextShugoOccurrence(
  event,
  now = DateTime.utc(),
) {
  if (!DateTime.isDateTime(now) || !now.isValid) {
    throw new Error('Data de referência inválida.');
  }

  if (
    !event ||
    !Array.isArray(event.weekdays) ||
    !Array.isArray(event.times) ||
    event.weekdays.length === 0 ||
    event.times.length === 0
  ) {
    throw new Error('Cronograma do evento inválido.');
  }

  const localNow = now.setZone(event.timezone);

  if (!localNow.isValid) {
    throw new Error('Fuso horário do evento inválido.');
  }

  let next = null;

  // Inclui o mesmo dia da semana seguinte.
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = localNow.startOf('day').plus({
      days: offset,
    });

    if (!event.weekdays.includes(day.weekday)) {
      continue;
    }

    for (const time of event.times) {
      const [hour, minute] = time.split(':').map(Number);

      const candidate = day.set({
        hour,
        minute,
        second: 0,
        millisecond: 0,
      });

      if (
        !candidate.isValid ||
        candidate.toMillis() < now.toMillis()
      ) {
        continue;
      }

      if (
        next === null ||
        candidate.toMillis() < next.toMillis()
      ) {
        next = candidate;
      }
    }
  }

  return next?.toUTC() ?? null;
}

export function getShugoAgenda(
  events,
  now = DateTime.utc(),
) {
  if (!Array.isArray(events)) {
    throw new Error('Lista de eventos inválida.');
  }

  return events
    .map((event) => ({
      ...event,
      startsAt: getNextShugoOccurrence(event, now),
    }))
    .filter((event) => event.startsAt !== null)
    .sort(
      (first, second) =>
        first.startsAt.toMillis() -
        second.startsAt.toMillis(),
    );
}
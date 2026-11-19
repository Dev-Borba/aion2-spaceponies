import { DateTime } from 'luxon';
import {
  shugoConfig,
  shugoEventNames,
} from '../../../config/shugo.js';

const weekdays = Object.freeze({
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
});

const everyDay = [1, 2, 3, 4, 5, 6, 7];

function parseSchedule(schedule, defaultTimezone) {
  const timezone = schedule.timeZone ?? defaultTimezone;

  if (
    typeof timezone !== 'string' ||
    !DateTime.now().setZone(timezone).isValid
  ) {
    throw new Error('Fuso horário inválido no cronograma.');
  }

  let days = [...everyDay];
  let times;

  if (schedule.type === 'hourly') {
    const minute = schedule.minute;

    if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
      throw new Error('Minuto inválido no evento por hora.');
    }

    times = Array.from({ length: 24 }, (_, hour) => {
      return (
        String(hour).padStart(2, '0') +
        ':' +
        String(minute).padStart(2, '0')
      );
    });
  } else if (
    schedule.type === 'daily' ||
    schedule.type === 'weekly'
  ) {
    times = schedule.times;

    if (schedule.type === 'weekly') {
      if (
        !Array.isArray(schedule.days) ||
        schedule.days.length === 0 ||
        !schedule.days.every((day) =>
          Object.hasOwn(weekdays, day)
        )
      ) {
        throw new Error('Dias inválidos no evento semanal.');
      }

      days = [...new Set(
        schedule.days.map((day) => weekdays[day])
      )].sort((a, b) => a - b);
    }
  } else {
    throw new Error('Tipo de cronograma não reconhecido.');
  }

  if (
    !Array.isArray(times) ||
    times.length === 0 ||
    !times.every((time) =>
      typeof time === 'string' &&
      /^([01]\d|2[0-3]):[0-5]\d$/.test(time)
    )
  ) {
    throw new Error('Horários inválidos no cronograma.');
  }

  return {
    timezone,
    weekdays: days,
    times: [...new Set(times)].sort(),
  };
}

export function parseShugoTimers(data) {
  if (
    !data ||
    !Array.isArray(data.regions) ||
    !Array.isArray(data.events)
  ) {
    throw new Error('Formato dos dados do Shugo inválido.');
  }

  const region = data.regions.find(
    (item) => item?.id === shugoConfig.region
  );

  if (!region || region.timeZone !== shugoConfig.timezone) {
    throw new Error('Região SA ausente ou com fuso inesperado.');
  }

  const result = [];
  const seen = new Set();

  for (const event of data.events) {
    if (
      !event ||
      !Object.hasOwn(shugoEventNames, event.id)
    ) {
      continue;
    }

    if (seen.has(event.id)) {
      throw new Error(`Evento duplicado: ${event.id}`);
    }

    seen.add(event.id);

    const schedule = event.schedules?.[shugoConfig.region];

    if (!schedule) {
      throw new Error(`Cronograma SA ausente: ${event.id}`);
    }

    if (
      !Number.isInteger(event.durationMinutes) ||
      event.durationMinutes < 0
    ) {
      throw new Error(`Duração inválida: ${event.id}`);
    }

    result.push({
      eventId: event.id,
      name: shugoEventNames[event.id],
      durationMinutes: event.durationMinutes,
      ...parseSchedule(schedule, region.timeZone),
    });
  }

  if (result.length !== Object.keys(shugoEventNames).length) {
    throw new Error('A fonte não contém todos os eventos esperados.');
  }

  return result;
}
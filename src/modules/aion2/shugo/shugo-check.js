import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { shugoEventNames } from '../../../config/shugo.js';
import { parseShugoTimers } from './shugo-parser.js';
import { getShugoAgenda } from './shugo-schedule.js';

// Dados fictícios, usados somente neste teste.
// Não cadastram eventos e não enviam mensagens.
const fixture = {
  regions: [
    {
      id: 'global-sa',
      timeZone: 'America/Sao_Paulo',
    },
  ],
  events: Object.keys(shugoEventNames).map((id) => ({
    id,
    durationMinutes: 30,
    schedules: {
      'global-sa': {
        type: 'daily',
        times: ['05:00'],
      },
    },
  })),
};

function setSchedule(id, schedule) {
  const event = fixture.events.find((item) => item.id === id);
  event.schedules['global-sa'] = schedule;
}

setSchedule('shugo-festival', {
  type: 'hourly',
  minute: 0,
});

setSchedule('daily-reset', {
  type: 'daily',
  times: ['16:00'],
  timeZone: 'Asia/Seoul',
});

setSchedule('weekly-reset', {
  type: 'weekly',
  days: ['wed'],
  times: ['16:00'],
  timeZone: 'Asia/Seoul',
});

const events = parseShugoTimers(fixture);

assert.equal(events.length, 9);

function nextTime(eventId, reference) {
  const agenda = getShugoAgenda(
    events,
    DateTime.fromISO(reference),
  );

  const event = agenda.find((item) => item.eventId === eventId);

  assert.ok(event, `Evento ausente: ${eventId}`);

  return event.startsAt.toMillis();
}

function expectTime(eventId, reference, expected) {
  assert.equal(
    nextTime(eventId, reference),
    DateTime.fromISO(expected).toMillis(),
    `Horário incorreto: ${eventId}`,
  );
}

// 05:00 em São Paulo corresponde a 08:00 UTC.
expectTime(
  'rift',
  '2026-10-14T06:59:00Z',
  '2026-10-14T08:00:00Z',
);

// Festival: próxima hora cheia.
expectTime(
  'shugo-festival',
  '2026-10-14T06:59:00Z',
  '2026-10-14T07:00:00Z',
);

// Reset: 16:00 na Coreia corresponde a 04:00 em São Paulo.
expectTime(
  'daily-reset',
  '2026-10-14T06:59:00Z',
  '2026-10-14T07:00:00Z',
);

// Depois do reset de quarta, deve apontar a quarta seguinte.
expectTime(
  'weekly-reset',
  '2026-10-14T07:01:00Z',
  '2026-10-21T07:00:00Z',
);

// Uma fonte incompleta deve ser rejeitada.
assert.throws(() =>
  parseShugoTimers({
    ...fixture,
    events: fixture.events.slice(1),
  }),
);

console.log('✅ Os 9 eventos foram interpretados.');
console.log('✅ Conversões de fuso e próximos horários corretos.');
console.log('✅ Cronograma incompleto rejeitado.');
console.log('✅ Teste concluído. Nenhum alerta foi enviado.');
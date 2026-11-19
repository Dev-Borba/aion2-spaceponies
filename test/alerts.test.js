import test from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { tick } from '../src/modules/aion2/events/alerts.js';

const now = DateTime.fromISO('2026-10-12T23:55:00Z');

function fixture(fail = false) {
  const keys = new Set();
  const states = [];
  let sends = 0;

  const event = {
    id: '1',
    name: 'TESTE',
    weekdays: [1],
    local_time: '21:00',
    timezone: 'America/Sao_Paulo',
    region: 'SA',
    enabled: true,
    source: 'teste',
    evidence: 'teste',
    verified_by: '1',
    verified_at: '2026-10-12T00:00:00Z',
    valid_until: '2026-10-20T00:00:00Z',
  };

  const db = {
    async query(sql, values = []) {
      // A indentação da consulta não muda seu significado.
      const query = sql.replace(/\s+/g, ' ').trim();

      if (query.startsWith('SELECT * FROM guild_config')) {
        assert.deepEqual(values, ['g']);

        return {
          rows: [{
            enabled: true,
            channel_id: 'c',
            role_id: null,
            lead_minutes: 5,
          }],
        };
      }

      if (query.startsWith('SELECT * FROM events')) {
        assert.deepEqual(values, ['g']);
        return { rows: [event] };
      }

      if (query.startsWith('INSERT INTO deliveries')) {
        assert.match(query, /ON CONFLICT DO NOTHING/);
        assert.equal(values.length, 3);

        const key = JSON.stringify(values);

        if (keys.has(key)) {
          return { rowCount: 0, rows: [] };
        }

        // Reserva antes de resolver a promessa, simulando
        // a exclusividade da chave no banco.
        keys.add(key);

        return {
          rowCount: 1,
          rows: [{ event_id: values[0] }],
        };
      }

      if (query.startsWith('UPDATE deliveries')) {
        const key = JSON.stringify(values.slice(0, 3));

        assert.ok(
          keys.has(key),
          'A entrega precisa estar reservada.',
        );

        if (query.includes("SET state = 'sent'")) {
          assert.equal(values[3], 'm');
          states.push('sent');

          return { rowCount: 1, rows: [] };
        }

        if (query.includes('SET state = $4, error = $5')) {
          states.push(values[3]);

          return { rowCount: 1, rows: [] };
        }
      }

      assert.fail('Consulta inesperada no teste: ' + query);
    },
  };

  const client = {
    channels: {
      async fetch(channelId) {
        assert.equal(channelId, 'c');

        return {
          guildId: 'g',
          isTextBased: () => true,

          async send(payload) {
            sends += 1;

            assert.deepEqual(
              payload.allowedMentions.parse,
              [],
            );

            assert.deepEqual(
              payload.allowedMentions.roles,
              [],
            );

            if (fail) {
              throw new Error('network');
            }

            return { id: 'm' };
          },
        };
      },
    },
  };

  return {
    db,
    client,
    states,
    sends: () => sends,
    reservations: () => keys.size,
  };
}

test(
  'reserva evita duplicação em ticks concorrentes e reinício',
  async () => {
    const f = fixture();

    await Promise.all([
      tick(f.db, f.client, 'g', now),
      tick(f.db, f.client, 'g', now),
    ]);

    // Outra execução encontra a reserva no banco simulado.
    await tick(f.db, f.client, 'g', now);

    assert.equal(f.sends(), 1);
    assert.equal(f.reservations(), 1);
    assert.deepEqual(f.states, ['sent']);
  },
);

test(
  'falha de rede não repete envio ambíguo',
  async () => {
    const f = fixture(true);

    await tick(f.db, f.client, 'g', now);
    await tick(f.db, f.client, 'g', now);

    assert.equal(f.sends(), 1);
    assert.equal(f.reservations(), 1);
    assert.deepEqual(f.states, ['failed']);
  },
);
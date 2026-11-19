import { mutate } from '../../../db/index.js';

import {
  shugoEventNames,
  shugoAlertDefaults,
} from '../../../config/shugo.js';

function settingsError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validateDiscordId(value, label) {
  if (
    typeof value !== 'string' ||
    !/^\d{17,20}$/.test(value)
  ) {
    throw settingsError(
      `ID de ${label} inválido.`,
    );
  }
}

export async function getShugoAlertSettings(
  db,
  guildId,
) {
  validateDiscordId(guildId, 'servidor');

  const { rows } = await db.query(
    `
      SELECT *
      FROM shugo_alert_settings
      WHERE guild_id = $1
    `,
    [guildId],
  );

  const saved = new Map(
    rows.map((row) => [
      row.event_id,
      row,
    ]),
  );

  // Retorna o catálogo completo, indicando quais
  // eventos já possuem uma configuração salva.
  return Object.entries(shugoEventNames).map(
    ([eventId, name]) => {
      const row = saved.get(eventId);

      return {
        eventId,
        name,
        configured: Boolean(row),

        enabled:
          row?.enabled ??
          shugoAlertDefaults.enabled,

        channelId: row?.channel_id ?? null,
        roleId: row?.role_id ?? null,

        leadMinutes:
          row?.lead_minutes ??
          shugoAlertDefaults.leadMinutes,
      };
    },
  );
}

export async function saveShugoAlertSettings(
  db,
  {
    guildId,
    actorId,
    eventId,
    enabled,
    channelId = null,
    roleId = null,
    leadMinutes = shugoAlertDefaults.leadMinutes,
  },
) {
  validateDiscordId(guildId, 'servidor');
  validateDiscordId(actorId, 'usuário');

  if (!Object.hasOwn(shugoEventNames, eventId)) {
    throw settingsError(
      'Evento Shugo desconhecido.',
    );
  }

  if (typeof enabled !== 'boolean') {
    throw settingsError(
      'Escolha se o alerta ficará ativo ou pausado.',
    );
  }

  if (
    !Number.isInteger(leadMinutes) ||
    leadMinutes < 0 ||
    leadMinutes > 120
  ) {
    throw settingsError(
      'Escolha uma antecedência de 0 a 120 minutos.',
    );
  }

  if (channelId !== null) {
    validateDiscordId(channelId, 'canal');
  }

  if (roleId !== null) {
    validateDiscordId(roleId, 'cargo');
  }

  if (enabled && channelId === null) {
    throw settingsError(
      'Escolha um canal para ativar o alerta.',
    );
  }

  const result = await mutate(
    db,
    guildId,
    actorId,
    'shugo.alert.configure',

    {
      eventId,
      enabled,
      channelId,
      roleId,
      leadMinutes,
    },

    `
      INSERT INTO shugo_alert_settings (
        guild_id,
        event_id,
        enabled,
        channel_id,
        role_id,
        lead_minutes
      )
      VALUES ($1, $2, $3, $4, $5, $6)

      ON CONFLICT (guild_id, event_id)
      DO UPDATE SET
        enabled = EXCLUDED.enabled,
        channel_id = EXCLUDED.channel_id,
        role_id = EXCLUDED.role_id,
        lead_minutes = EXCLUDED.lead_minutes,
        updated_at = NOW()

      RETURNING *
    `,

    [
      guildId,
      eventId,
      enabled,
      channelId,
      roleId,
      leadMinutes,
    ],
  );

  return result.rows[0];
}

export async function deleteShugoAlertSettings(
  db,
  {
    guildId,
    actorId,
    eventId,
  },
) {
  validateDiscordId(guildId, 'servidor');
  validateDiscordId(actorId, 'usuário');

  if (!Object.hasOwn(shugoEventNames, eventId)) {
    throw settingsError(
      'Evento Shugo desconhecido.',
    );
  }

  try {
    await mutate(
      db,
      guildId,
      actorId,
      'shugo.alert.delete',
      { eventId },

      `
        DELETE FROM shugo_alert_settings
        WHERE guild_id = $1
          AND event_id = $2
        RETURNING event_id
      `,

      [
        guildId,
        eventId,
      ],
    );
  } catch (error) {
    if (
      error.message ===
      'Evento não encontrado neste servidor.'
    ) {
      throw settingsError(
        'Este alerta não existe mais. Atualize a lista.',
        404,
      );
    }

    throw error;
  }

  return {
    eventId,
    deleted: true,
  };
}
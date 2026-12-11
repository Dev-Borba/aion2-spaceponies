import { DateTime } from 'luxon';
import { avisarAdmin } from '../../discord/notices/notices.js';

import {
  ChannelType,
  PermissionFlagsBits,
} from 'discord.js';

import { getShugoCachedSchedule } from './shugo-source.js';
import { getShugoAlertSettings } from './shugo-settings.js';
import { getNextShugoOccurrence } from './shugo-schedule.js';
import { createShugoAlertEmbed } from './shugo-embeds.js';

import {
  getShugoEmbedTemplate,
} from './shugo-embed-templates.js';

import {
  createCustomShugoAlertEmbed,
} from './shugo-embed-renderer.js';

const MAX_CACHE_AGE_MS = 24 * 60 * 60_000;
const DELIVERY_WINDOW_MS = 90_000;

async function buildAlertEmbed({
  db,
  guildId,
  event,
  setting,
  startsAt,
}) {
  const options = {
    eventId: event.eventId,
    startsAt,
    durationMinutes: event.durationMinutes,
    leadMinutes: setting.leadMinutes,
  };

  const saved = await getShugoEmbedTemplate(
    db,
    guildId,
    event.eventId,
  );

  if (saved.template.enabled) {
    try {
      const embed = createCustomShugoAlertEmbed({
        ...options,
        template: saved.template,
      });

      // Valida a montagem antes de reservar o envio.
      return embed.toJSON();
    } catch (error) {
      console.warn(
        'Shugo: modelo personalizado inválido; usando padrão.',
        `Servidor: ${guildId}`,
        `Evento: ${event.eventId}`,
        `Erro: ${error.name}`,
      );
    }
  }

  return createShugoAlertEmbed(options).toJSON();
}

// O bloqueio da configuração serializa as reservas do evento.
async function claimDelivery(db, guildId, setting, occurrence) {
  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    const settings = await connection.query(
      `
        SELECT event_id
        FROM shugo_alert_settings
        WHERE guild_id = $1
          AND event_id = $2
          AND enabled = TRUE
          AND channel_id = $3
          AND role_id IS NOT DISTINCT FROM $4
          AND lead_minutes = $5
        FOR UPDATE
      `,
      [
        guildId,
        setting.eventId,
        setting.channelId,
        setting.roleId,
        setting.leadMinutes,
      ],
    );

    if (settings.rowCount === 0) {
      await connection.query('COMMIT');
      return false;
    }

    const result = await connection.query(
      `
        INSERT INTO shugo_deliveries (
          guild_id,
          event_id,
          occurrence,
          lead_minutes,
          channel_id,
          state
        )
        SELECT $1, $2, $3::timestamptz, $4, $5, 'claimed'
        WHERE NOT EXISTS (
          SELECT 1
          FROM shugo_deliveries
          WHERE guild_id = $1
            AND event_id = $2
            AND occurrence = $3::timestamptz
        )
        ON CONFLICT DO NOTHING
        RETURNING event_id
      `,
      [
        guildId,
        setting.eventId,
        occurrence,
        setting.leadMinutes,
        setting.channelId,
      ],
    );

    await connection.query('COMMIT');

    return result.rowCount === 1;
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function finishDelivery(
  db,
  guildId,
  setting,
  occurrence,
  state,
  messageId = null,
) {
  await db.query(
    `
      UPDATE shugo_deliveries
      SET state = $5,
          message_id = $6,
          sent_at = CASE
            WHEN $5 = 'sent' THEN NOW()
            ELSE NULL
          END
      WHERE guild_id = $1
        AND event_id = $2
        AND occurrence = $3::timestamptz
        AND lead_minutes = $4
        AND state = 'claimed'
    `,
    [
      guildId,
      setting.eventId,
      occurrence,
      setting.leadMinutes,
      state,
      messageId,
    ],
  );
}

async function prepareDestination(client, guildId, setting) {
  const channel = await client.channels.fetch(setting.channelId);

  if (
    !channel ||
    channel.guildId !== guildId ||
    ![
      ChannelType.GuildText,
      ChannelType.GuildAnnouncement,
    ].includes(channel.type)
  ) {
    throw new Error('Canal de alerta indisponível.');
  }

  const member = await channel.guild.members.fetchMe();
  const permissions = channel.permissionsFor(member);

  if (!permissions?.has([
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.EmbedLinks,
  ])) {
    throw new Error('Bot sem permissão para enviar o alerta.');
  }

  if (setting.roleId) {
    const role = await channel.guild.roles.fetch(setting.roleId);

    if (
      !role ||
      role.id === guildId ||
      role.managed ||
      !role.mentionable
    ) {
      throw new Error(
        'Cargo de alerta indisponível ou não mencionável.',
      );
    }
  }

  return channel;
}

export async function tickShugoAlerts(db, client, guildId) {
  const cached = await getShugoCachedSchedule(db);

  if (!cached || !Array.isArray(cached.events)) return;

  const fetchedAt = new Date(cached.fetchedAt).getTime();
  const age = Date.now() - fetchedAt;

  if (
    !Number.isFinite(age) ||
    age < 0 ||
    age > MAX_CACHE_AGE_MS
  ) {
    return;
  }

  const settings = await getShugoAlertSettings(db, guildId);

  for (const setting of settings) {
    if (!setting.enabled || !setting.channelId) continue;

    const event = cached.events.find(
      (item) => item.eventId === setting.eventId,
    );

    if (!event) continue;

    let occurrence;
    let claimed = false;
    let message;

    try {
      const now = DateTime.utc();

      // Inclui alertas que venceram nos últimos 90 segundos.
      const searchFrom = now
        .plus({ minutes: setting.leadMinutes })
        .minus({ milliseconds: DELIVERY_WINDOW_MS });

      const startsAt = getNextShugoOccurrence(
        event,
        searchFrom,
      );

      if (!startsAt) continue;

      const alertAt = startsAt.minus({
        minutes: setting.leadMinutes,
      });

      const delay = now.toMillis() - alertAt.toMillis();

      if (delay < 0 || delay > DELIVERY_WINDOW_MS) continue;

      // Alertas antecipados não são enviados após o início.
      if (setting.leadMinutes > 0 && startsAt <= now) continue;

      const embed = await buildAlertEmbed({
        db,
        guildId,
        event,
        setting,
        startsAt,
      });

      const channel = await prepareDestination(
        client,
        guildId,
        setting,
      );

      occurrence = startsAt.toUTC().toISO();

      claimed = await claimDelivery(
        db,
        guildId,
        setting,
        occurrence,
      );

      if (!claimed) continue;

      // Reconfere o prazo após as consultas de rede e banco.
      const currentTime = Date.now();
      const currentDelay = currentTime - alertAt.toMillis();

      if (
        currentDelay < 0 ||
        currentDelay > DELIVERY_WINDOW_MS ||
        (
          setting.leadMinutes > 0 &&
          startsAt.toMillis() <= currentTime
        )
      ) {
        await finishDelivery(
          db,
          guildId,
          setting,
          occurrence,
          'failed',
        );

        continue;
      }

      message = await channel.send({
        content: setting.roleId
          ? `<@&${setting.roleId}>`
          : undefined,
        embeds: [embed],
        allowedMentions: {
          parse: [],
          roles: setting.roleId ? [setting.roleId] : [],
          users: [],
          repliedUser: false,
        },
      });

      await finishDelivery(
        db,
        guildId,
        setting,
        occurrence,
        'sent',
        message.id,
      );

      console.log(
        `Shugo: alerta enviado • ${event.eventId} • ${guildId}`,
      );
    } catch (error) {
      console.error(
        `Shugo: falha no alerta ${setting.eventId}:`,
        error.name,
        error.message,
      );

      avisarAdmin(guildId, 'shugo', `envio:${setting.channelId}`, 'Alerta do Shugo não foi enviado',
        error.code === 10003 || error.message === 'Canal de alerta indisponível.'
          ? 'O canal dos alertas do Shugo não existe mais. Escolha outro no site.'
          : error.code === 50013 || error.code === 50001 || error.message === 'Bot sem permissão para enviar o alerta.'
            ? `A MABEL não consegue escrever em <#${setting.channelId}>. Ela precisa de **Ver canal**, **Enviar mensagens** e **Inserir links** lá.`
            : `O alerta do Shugo falhou: ${String(error.message ?? error.name).slice(0, 300)}`);

      if (claimed) {
        // Uma falha de rede pode ocorrer após o Discord receber
        // a mensagem. Não reenviamos automaticamente.
        const state = message
          ? 'sent'
          : (
            Number.isInteger(error.status) &&
            error.status >= 400 &&
            error.status < 500
          )
            ? 'failed'
            : 'uncertain';

        await finishDelivery(
          db,
          guildId,
          setting,
          occurrence,
          state,
          message?.id ?? null,
        ).catch(() => {
          console.error(
            'Shugo: não foi possível atualizar o registro do envio.',
          );
        });
      }
    }
  }
}
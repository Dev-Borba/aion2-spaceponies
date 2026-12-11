import { DateTime } from 'luxon';
import { avisarAdmin } from '../../discord/notices/notices.js';
import { due } from './schedule.js';
import { alertEmbed } from '../../../shared/discord/embeds.js';

export async function tick(
  db,
  client,
  guildId,
  now = DateTime.utc(),
) {
  const configResult = await db.query(
    'SELECT * FROM guild_config WHERE guild_id = $1',
    [guildId],
  );

  const config = configResult.rows[0];

  // Só envia quando os alertas estão ativos e há um canal.
  if (!config?.enabled || !config.channel_id) {
    return;
  }

  const eventsResult = await db.query(
    'SELECT * FROM events WHERE guild_id = $1',
    [guildId],
  );

  const pendingAlerts = due(eventsResult.rows, config, now);

  for (const { event, at } of pendingAlerts) {
    const key = [
      event.id,
      at.toISO(),
      config.lead_minutes,
    ];

    // Reserva o alerta no banco para evitar envio repetido.
    const reservation = await db.query(
      `
        INSERT INTO deliveries (
          event_id,
          occurrence,
          lead_minutes,
          state
        )
        VALUES ($1, $2, $3, 'claimed')
        ON CONFLICT DO NOTHING
        RETURNING event_id
      `,
      key,
    );

    if (!reservation.rowCount) {
      continue;
    }

    let sent = false;

    try {
      const channel = await client.channels.fetch(
        config.channel_id,
      );

      if (
        !channel?.isTextBased() ||
        channel.guildId !== guildId
      ) {
        throw new Error('Canal de alertas indisponível.');
      }

      // A menção fica fora do embed para notificar o cargo.
      const message = await channel.send({
        content: config.role_id
          ? `<@&${config.role_id}>`
          : undefined,

        embeds: [alertEmbed(event, at)],

        allowedMentions: {
          parse: [],
          roles: config.role_id ? [config.role_id] : [],
        },
      });

      sent = true;

      await db.query(
        `
          UPDATE deliveries
          SET state = 'sent', message_id = $4
          WHERE event_id = $1
            AND occurrence = $2
            AND lead_minutes = $3
        `,
        [...key, message.id],
      );
    } catch (error) {
      // Mantém a reserva: uma falha de rede pode ocorrer
      // mesmo depois de o Discord receber a mensagem.
      await db.query(
        `
          UPDATE deliveries
          SET state = $4, error = $5
          WHERE event_id = $1
            AND occurrence = $2
            AND lead_minutes = $3
        `,
        [
          ...key,
          sent ? 'uncertain' : 'failed',
          error.name,
        ],
      );

      console.error(
        'Falha ao enviar alerta:',
        event.id,
        error.name,
      );

      avisarAdmin(guildId, 'alerts', `envio:${config.channel_id}`, 'Alerta de evento não foi enviado',
        error.message === 'Canal de alertas indisponível.' || error.code === 10003
          ? 'O canal dos alertas de eventos não existe mais. Escolha outro em **Alertas** no site.'
          : error.code === 50013 || error.code === 50001
            ? `A MABEL não consegue escrever em <#${config.channel_id}>. Ela precisa de **Ver canal**, **Enviar mensagens** e **Inserir links** lá.`
            : `O alerta de **${String(event.name ?? event.id).slice(0, 100)}** falhou (${error.code ?? error.name}).`);
    }
  }
}
import {
  ChannelType,
  PermissionFlagsBits,
} from 'discord.js';

import { buildCurrentShugoPanel } from './shugo-panel-refresh.js';

export async function publishShugoPanel({
  db,
  client,
  guildId,
  channelId,
  actorId,
}) {
  const connection = await db.connect();
  let createdMessage = null;
  let commitAttempted = false;

  try {
    await connection.query('BEGIN');

    // Evita publicar dois painéis simultaneamente no mesmo servidor.
    await connection.query(
      'SELECT pg_advisory_xact_lock(78219202, hashtext($1))',
      [guildId],
    );

    const { rows } = await connection.query(
      `
        SELECT channel_id, message_id
        FROM shugo_panels
        WHERE guild_id = $1
          AND enabled = TRUE
      `,
      [guildId],
    );

    const existing = rows[0];

    // Um painel existente continua no canal onde foi publicado.
    const targetChannelId = existing?.channel_id ?? channelId;

    const channel = await client.channels.fetch(targetChannelId);

    if (
      !channel ||
      channel.guildId !== guildId ||
      ![
        ChannelType.GuildText,
        ChannelType.GuildAnnouncement,
      ].includes(channel.type)
    ) {
      throw new Error('Escolha um canal de texto ou de anúncios.');
    }

    const member = await channel.guild.members.fetch(actorId);

    if (
      !member.permissions.has(PermissionFlagsBits.ManageGuild) ||
      !channel.permissionsFor(member)?.has(
        PermissionFlagsBits.ViewChannel,
      )
    ) {
      throw new Error(
        'Você precisa de Gerenciar Servidor e acesso ao canal.',
      );
    }

    const bot = await channel.guild.members.fetchMe();

    if (
      !channel.permissionsFor(bot)?.has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
        PermissionFlagsBits.ReadMessageHistory,
      ])
    ) {
      throw new Error(
        'Bot precisa de Ver Canal, Enviar Mensagens, ' +
        'Inserir Links e Ler Histórico de Mensagens.',
      );
    }

    const embed = await buildCurrentShugoPanel(connection);
    let message;

    if (existing) {
      message = await channel.messages.fetch(existing.message_id);

      if (message.author.id !== client.user.id) {
        throw new Error('A mensagem registrada não pertence ao bot.');
      }

      await message.edit({
        embeds: [embed],
        allowedMentions: { parse: [] },
      });
    } else {
      message = await channel.send({
        embeds: [embed],
        allowedMentions: { parse: [] },
      });

      createdMessage = message;
    }

    await connection.query(
      `
        INSERT INTO shugo_panels (
          guild_id,
          channel_id,
          message_id,
          enabled,
          created_by,
          last_refreshed_at
        )
        VALUES ($1, $2, $3, TRUE, $4, NOW())

        ON CONFLICT (guild_id)
        DO UPDATE SET
          channel_id = EXCLUDED.channel_id,
          message_id = EXCLUDED.message_id,
          enabled = TRUE,
          created_by = EXCLUDED.created_by,
          updated_at = NOW(),
          last_refreshed_at = NOW()
      `,
      [guildId, channel.id, message.id, actorId],
    );

    await connection.query(
      `
        INSERT INTO audit (guild_id, actor, action, detail)
        VALUES ($1, $2, $3, $4)
      `,
      [
        guildId,
        actorId,
        'shugo.panel.publish',
        JSON.stringify({
          channelId: channel.id,
          messageId: message.id,
        }),
      ],
    );

    commitAttempted = true;
    await connection.query('COMMIT');

    return {
      url: message.url,
      updated: Boolean(existing),
    };
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});

    // Se falhou antes do COMMIT, tenta remover a mensagem
    // recém-criada que não chegou a ser registrada.
    if (createdMessage && !commitAttempted) {
      await createdMessage.delete().catch(() => {});
    }

    throw error;
  } finally {
    connection.release();
  }
}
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

  let existing;
  let message;
  let createdMessage = null;
  let commitAttempted = false;
  let updated = false;

  try {
    await connection.query('BEGIN');

    // Serializa as publicações de painéis do mesmo servidor.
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

    existing = rows[0];

    const targetChannelId = channelId ?? existing?.channel_id;

    if (!targetChannelId) {
      throw new Error('Escolha um canal para o painel.');
    }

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
        'Escolha um canal ao qual você tenha acesso e ' +
        'verifique sua permissão de Gerenciar Servidor.',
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

    // No mesmo canal, tenta atualizar a mensagem existente.
    if (existing?.channel_id === channel.id) {
      try {
        message = await channel.messages.fetch(
          existing.message_id,
        );
      } catch (error) {
        // Se a mensagem foi apagada, publica outra.
        if (error.code !== 10008) {
          throw error;
        }
      }

      if (message) {
        if (message.author.id !== client.user.id) {
          throw new Error(
            'A mensagem registrada não pertence ao bot.',
          );
        }

        await message.edit({
          embeds: [embed],
          allowedMentions: { parse: [] },
        });

        updated = true;
      }
    }

    // Outro canal, primeiro painel ou mensagem apagada.
    if (!message) {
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
          previousChannelId: existing?.channel_id ?? null,
          previousMessageId: existing?.message_id ?? null,
        }),
      ],
    );

    commitAttempted = true;
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});

    // Não apaga a nova mensagem se o resultado do COMMIT
    // ficou incerto por uma falha de conexão.
    if (createdMessage && !commitAttempted) {
      await createdMessage.delete().catch(() => {});
    }

    throw error;
  } finally {
    connection.release();
  }

  const moved = Boolean(
    existing && existing.channel_id !== message.channelId,
  );

  let cleanupFailed = false;

  // Só remove o painel anterior após confirmar a gravação.
  if (moved) {
    try {
      const oldChannel = await client.channels.fetch(
        existing.channel_id,
      );

      if (
        !oldChannel ||
        oldChannel.guildId !== guildId ||
        ![
          ChannelType.GuildText,
          ChannelType.GuildAnnouncement,
        ].includes(oldChannel.type)
      ) {
        throw new Error('Canal anterior indisponível.');
      }

      const oldMessage = await oldChannel.messages.fetch(
        existing.message_id,
      );

      if (oldMessage.author.id !== client.user.id) {
        throw new Error(
          'A mensagem anterior não pertence ao bot.',
        );
      }

      await oldMessage.delete();
    } catch (error) {
      // Canal ou mensagem já apagados não exigem limpeza.
      if (![10003, 10008].includes(error.code)) {
        cleanupFailed = true;

        console.error(
          'Shugo: painel movido, mas não consegui remover ' +
          'a mensagem anterior:',
          error.name,
        );
      }
    }
  }

  return {
    url: message.url,
    updated,
    moved,
    cleanupFailed,
  };
}
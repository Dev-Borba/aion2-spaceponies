import {
  ChannelType,
  PermissionFlagsBits,
} from 'discord.js';

import {
  getPtParty,
  ptError,
  validatePtDiscordId,
  validatePtId,
} from './pt-parties.js';

import { createPtMessagePayload } from './pt-embeds.js';

// Organiza as atualizações de cada PT dentro desta instância do bot.
const panelQueues = new Map();

function enqueuePanel(key, action) {
  const previous = panelQueues.get(key) ?? Promise.resolve();

  const current = previous
    .catch(() => {})
    .then(action);

  panelQueues.set(key, current);

  const cleanup = () => {
    if (panelQueues.get(key) === current) {
      panelQueues.delete(key);
    }
  };

  current.then(cleanup, cleanup);

  return current;
}

export async function preparePtChannel(
  client,
  guildId,
  channelId,
) {
  validatePtDiscordId(guildId, 'servidor');
  validatePtDiscordId(channelId, 'canal');

  const channel = await client.channels.fetch(channelId);

  if (
    !channel ||
    channel.guildId !== guildId ||
    ![
      ChannelType.GuildText,
      ChannelType.GuildAnnouncement,
    ].includes(channel.type)
  ) {
    throw ptError(
      'Escolha um canal de texto ou de anúncios deste servidor.',
    );
  }

  const botMember = await channel.guild.members.fetchMe();
  const permissions = channel.permissionsFor(botMember);

  if (
    !permissions?.has([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.ReadMessageHistory,
    ]) ||
    botMember.isCommunicationDisabled()
  ) {
    throw ptError(
      'A Mabel precisa de Ver Canal, Enviar Mensagens, ' +
      'Inserir Links e Ler Histórico de Mensagens neste canal.',
    );
  }

  return channel;
}

async function claimReadyNotice(db, guildId, partyId) {
  const connection = await db.connect();

  try {
    await connection.query('BEGIN');

    const result = await connection.query(
      `
        UPDATE pt_parties AS party
        SET ready_notice_state = 'claimed'
        WHERE guild_id = $1
          AND id = $2::bigint
          AND state = 'full'
          AND message_id IS NOT NULL
          AND ready_notice_state = 'pending'
        RETURNING id
      `,
      [guildId, partyId],
    );

    if (result.rowCount === 0) {
      await connection.query('COMMIT');
      return null;
    }

    const party = await getPtParty(
      connection,
      guildId,
      partyId,
    );

    if (!party || party.members.length !== 5) {
      throw ptError(
        'A composição da PT mudou. Atualize o painel.',
      );
    }

    await connection.query('COMMIT');

    return party;
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

async function finishReadyNotice(
  db,
  guildId,
  partyId,
  state,
  messageId = null,
) {
  await db.query(
    `
      UPDATE pt_parties
      SET ready_notice_state = $3,
          ready_notice_message_id = $4
      WHERE guild_id = $1
        AND id = $2::bigint
        AND ready_notice_state = 'claimed'
    `,
    [
      guildId,
      partyId,
      state,
      messageId,
    ],
  );
}

async function notifyReady(db, channel, guildId, partyId) {
  const party = await claimReadyNotice(
    db,
    guildId,
    partyId,
  );

  if (!party) return;

  let sentMessage;

  try {
    const userIds = [
      ...new Set(party.members.map((member) => member.userId)),
    ];

    const mentions = userIds
      .map((userId) => `<@${userId}>`)
      .join(' ');

    const panelUrl =
      `https://discord.com/channels/` +
      `${guildId}/${party.channelId}/${party.messageId}`;

    sentMessage = await channel.send({
      content:
        `✅ **A PT #${party.id} está completa!**\n` +
        `${mentions}\n` +
        `Confira a composição e combine a saída: ${panelUrl}`,

      allowedMentions: {
        parse: [],
        users: userIds,
        roles: [],
        repliedUser: false,
      },
    });

    await finishReadyNotice(
      db,
      guildId,
      partyId,
      'sent',
      sentMessage.id,
    );
  } catch (error) {
    const rejected =
      Number.isInteger(error.status) &&
      error.status >= 400 &&
      error.status < 500;

    const state = sentMessage
      ? 'sent'
      : rejected
        ? 'failed'
        : 'uncertain';

    await finishReadyNotice(
      db,
      guildId,
      partyId,
      state,
      sentMessage?.id ?? null,
    ).catch(() => {
      console.error(
        `PT #${partyId}: falha ao registrar o aviso de grupo completo.`,
      );
    });

    // Não repete automaticamente um envio de resultado incerto.
    console.error(
      `PT #${partyId}: falha no aviso de grupo completo:`,
      error.name,
    );
  }
}

export function refreshPtPanel(
  db,
  client,
  guildId,
  partyId,
) {
  validatePtDiscordId(guildId, 'servidor');
  validatePtId(partyId);

  return enqueuePanel(
    `${guildId}:${partyId}`,
    async () => {
      // Lê novamente dentro da fila para usar a composição atual.
      const party = await getPtParty(
        db,
        guildId,
        partyId,
      );

      if (!party) {
        throw ptError('Esta PT não foi encontrada.');
      }

      if (!party.messageId) {
        throw ptError(
          'A mensagem desta PT ainda não foi publicada.',
        );
      }

      const channel = await preparePtChannel(
        client,
        guildId,
        party.channelId,
      );

      const message = await channel.messages.fetch(
        party.messageId,
      );

      if (message.author.id !== client.user.id) {
        throw ptError(
          'A mensagem registrada não pertence à Mabel.',
        );
      }

      await message.edit(createPtMessagePayload(party));

      // A reserva no banco limita o aviso a uma tentativa
      // automática por PT, mesmo após reiniciar o bot.
      if (party.state === 'full') {
        await notifyReady(
          db,
          channel,
          guildId,
          partyId,
        );
      }

      return party;
    },
  );
}
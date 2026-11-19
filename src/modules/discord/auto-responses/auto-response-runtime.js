const MAX_COOLDOWNS = 20_000;

function normalize(text, caseSensitive) {
  const value = text
    .replace(/\r\n?/g, '\n')
    .trim();

  return caseSensitive
    ? value
    : value.toLocaleLowerCase('pt-BR');
}

export function matchesAutoResponse(rule, content) {
  const trigger = normalize(
    rule.trigger_text,
    rule.case_sensitive,
  );

  if (!trigger) return false;

  const text = normalize(
    content,
    rule.case_sensitive,
  );

  return rule.match_type === 'exact'
    ? text === trigger
    : rule.match_type === 'contains' &&
        text.includes(trigger);
}

export function createAutoResponseHandler({
  db,
  now = Date.now,
}) {
  const cooldowns = new Map();

  let nextCleanup = 0;

  function cleanup(time) {
    for (const [key, entry] of cooldowns) {
      if (entry.until <= time) {
        cooldowns.delete(key);
      }
    }

    nextCleanup = time + 60_000;
  }

  return async function handleAutoResponse(message) {
    if (
      !message.inGuild() ||
      message.partial ||
      message.system ||
      message.author.bot ||
      message.webhookId ||
      typeof message.content !== 'string' ||
      !message.content.trim()
    ) {
      return false;
    }

    const channel = message.channel;
    const member = message.guild.members.me;

    if (
      !member ||
      !channel.isTextBased() ||
      typeof channel.send !== 'function'
    ) {
      return false;
    }

    const permissions = channel.permissionsFor(member);

    const sendPermission = channel.isThread()
      ? 'SendMessagesInThreads'
      : 'SendMessages';

    if (
      !permissions?.has([
        'ViewChannel',
        sendPermission,
      ])
    ) {
      return false;
    }

    if (
      channel.isThread() &&
      (channel.archived || channel.locked)
    ) {
      return false;
    }

    const { rows } = await db.query(
      `
        SELECT
          id,
          trigger_text,
          match_type,
          case_sensitive,
          response_content,
          reply_to_message,
          cooldown_seconds
        FROM auto_responses
        WHERE guild_id = $1
          AND enabled = TRUE
          AND (
            channel_id IS NULL
            OR channel_id = $2
          )
        ORDER BY id DESC
      `,
      [
        message.guildId,
        message.channelId,
      ],
    );

    // Uma resposta por mensagem.
    // A regra mais recente tem prioridade.
    const rule = rows.find((row) =>
      matchesAutoResponse(row, message.content),
    );

    if (!rule) return false;

    if (
      rule.reply_to_message &&
      !permissions.has('ReadMessageHistory')
    ) {
      return false;
    }

    const time = now();

    if (time >= nextCleanup) {
      cleanup(time);
    }

    const key =
      `${message.guildId}:` +
      `${rule.id}:` +
      `${message.author.id}`;

    const previous = cooldowns.get(key);

    if ((previous?.until ?? 0) > time) {
      return false;
    }

    if (
      !cooldowns.has(key) &&
      cooldowns.size >= MAX_COOLDOWNS
    ) {
      cleanup(time);

      if (cooldowns.size >= MAX_COOLDOWNS) {
        return false;
      }
    }

    // Reserva antes do envio para impedir respostas
    // simultâneas da mesma regra para o mesmo membro.
    const reservation = {
      until: Infinity,
    };

    cooldowns.set(key, reservation);

    const payload = {
      content: rule.response_content,

      allowedMentions: {
        parse: [],
        repliedUser: false,
      },
    };

    try {
      if (rule.reply_to_message) {
        await message.reply({
          ...payload,
          failIfNotExists: true,
        });
      } else {
        await channel.send(payload);
      }

      reservation.until =
        now() + rule.cooldown_seconds * 1000;

      return true;
    } catch (error) {
      // Um envio que falhou não consome o intervalo.
      if (cooldowns.get(key) === reservation) {
        cooldowns.delete(key);
      }

      throw error;
    }
  };
}
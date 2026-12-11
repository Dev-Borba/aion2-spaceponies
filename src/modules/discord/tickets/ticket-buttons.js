import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';

// Botões dos tickets. O painel é publicado pelo site com
// mabel:ticket:<id do painel>:<id da opção>; os outros botões
// são criados aqui, dentro do canal de cada ticket.
const PREFIX = 'mabel:ticket';

const OPEN = /^mabel:ticket:([1-9]\d{0,18}):([1-9]\d{0,18})$/;
const ACTION =
  /^mabel:ticket-(fechar|fechar-ok|reabrir|apagar|apagar-ok):([1-9]\d{0,18})$/;

const P = PermissionFlagsBits;

const MEMBER_ALLOW = [
  P.ViewChannel,
  P.SendMessages,
  P.ReadMessageHistory,
  P.AttachFiles,
  P.EmbedLinks,
];

const STAFF_ALLOW = [...MEMBER_ALLOW, P.ManageMessages];

const BOT_ALLOW = [
  P.ViewChannel,
  P.SendMessages,
  P.ReadMessageHistory,
  P.EmbedLinks,
  P.AttachFiles,
  P.ManageChannels,
  P.ManageMessages,
];

const NO_MENTIONS = { parse: [] };

const numero = (n) => `#${String(n).padStart(4, '0')}`;
const nomeCanal = (n, fechado = false) =>
  `${fechado ? 'fechado' : 'ticket'}-${String(n).padStart(4, '0')}`;

const botao = (label, style, customId, emoji) => ({
  type: 2,
  style,
  label,
  custom_id: customId,
  ...(emoji ? { emoji: { name: emoji } } : {}),
});

const linha = (...buttons) => ({ type: 1, components: buttons });

function respostaPrivada(interaction, content, components = []) {
  const payload = { content, components, allowedMentions: NO_MENTIONS };

  if (interaction.deferred || interaction.replied) {
    return interaction.editReply(payload);
  }

  return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

function cargosDe(member) {
  if (!member) return [];
  return Array.isArray(member.roles)
    ? member.roles
    : [...member.roles.cache.keys()];
}

/** Equipe: quem tem o cargo de atendimento ou pode gerenciar canais. */
function ehEquipe(interaction, staffRoleId) {
  return (
    Boolean(interaction.memberPermissions?.has(P.ManageChannels)) ||
    Boolean(staffRoleId && cargosDe(interaction.member).includes(staffRoleId))
  );
}

async function carregarTicket(db, guildId, ticketId) {
  const { rows } = await db.query(
    `SELECT id, number, topic, opener_id, channel_id, staff_role_id, state
       FROM tickets
      WHERE guild_id = $1 AND id = $2`,
    [guildId, ticketId],
  );
  return rows[0] ?? null;
}

/* ───────── Abrir ───────── */

async function abrir(interaction, db, panelId, optionId) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const guild = interaction.guild;
  const { rows } = await db.query(
    `SELECT p.state, p.published_message_id, p.ticket_category_id,
            p.staff_role_id, p.embed_color, o.label
       FROM ticket_panels p
       JOIN ticket_panel_options o
         ON o.guild_id = p.guild_id AND o.panel_id = p.id
      WHERE p.guild_id = $1 AND p.id = $2 AND o.id = $3`,
    [guild.id, panelId, optionId],
  );
  const panel = rows[0];

  if (
    !panel ||
    panel.state !== 'published' ||
    panel.published_message_id !== interaction.message.id
  ) {
    return respostaPrivada(
      interaction,
      'Este painel não está mais ativo. Avise a administração do servidor.',
    );
  }

  // Um ticket aberto por pessoa. Se o canal sumiu, o registro é fechado.
  const aberto = await db.query(
    `SELECT id, channel_id FROM tickets
      WHERE guild_id = $1 AND opener_id = $2 AND state = 'open'`,
    [guild.id, interaction.user.id],
  );

  if (aberto.rows[0]) {
    const canal = aberto.rows[0].channel_id
      ? await guild.channels.fetch(aberto.rows[0].channel_id).catch(() => null)
      : null;

    if (canal) {
      return respostaPrivada(
        interaction,
        `Você já tem um ticket aberto: ${canal}. Feche ele antes de abrir outro.`,
      );
    }

    await db.query(
      `UPDATE tickets SET state = 'closed', closed_at = NOW(), updated_at = NOW()
        WHERE id = $1 AND state = 'open'`,
      [aberto.rows[0].id],
    );
  }

  const categoria = await guild.channels
    .fetch(panel.ticket_category_id)
    .catch(() => null);
  const equipe = await guild.roles.fetch(panel.staff_role_id).catch(() => null);

  if (!categoria || categoria.type !== ChannelType.GuildCategory || !equipe) {
    return respostaPrivada(
      interaction,
      'A categoria ou o cargo da equipe deste painel não existe mais. Avise a administração do servidor.',
    );
  }

  const bot = guild.members.me ?? (await guild.members.fetchMe());
  const perms = categoria.permissionsFor(bot);

  if (!perms?.has([P.ViewChannel, P.ManageChannels, P.ManageRoles])) {
    return respostaPrivada(
      interaction,
      'A MABEL não tem permissão para criar canais nessa categoria. Avise a administração do servidor.',
    );
  }

  // Reserva o número do ticket.
  let ticket;
  const client = await db.connect();

  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `mabel:tickets:${guild.id}`,
    ]);
    const { rows: novo } = await client.query(
      `INSERT INTO tickets (guild_id, number, panel_id, topic, opener_id, opener_name, staff_role_id)
       SELECT $1, COALESCE(MAX(number), 0) + 1, $2, $3, $4, $5, $6
         FROM tickets WHERE guild_id = $1
       RETURNING id, number`,
      [
        guild.id,
        panelId,
        panel.label,
        interaction.user.id,
        (interaction.member?.nick ?? interaction.user.globalName ?? interaction.user.username ?? '').slice(0, 100),
        equipe.id,
      ],
    );
    await client.query('COMMIT');
    ticket = novo[0];
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});

    // Dois cliques ao mesmo tempo: o segundo cai aqui.
    if (error.code === '23505') {
      return respostaPrivada(interaction, 'Você já tem um ticket aberto.');
    }

    throw error;
  } finally {
    client.release();
  }

  let canal;

  try {
    canal = await guild.channels.create({
      name: nomeCanal(ticket.number),
      type: ChannelType.GuildText,
      parent: categoria.id,
      topic: `Ticket ${numero(ticket.number)} • ${panel.label}`,
      reason: `Ticket ${numero(ticket.number)} aberto por ${interaction.user.username}.`,
      permissionOverwrites: [
        { id: guild.id, deny: [P.ViewChannel] },
        { id: interaction.user.id, allow: MEMBER_ALLOW },
        { id: equipe.id, allow: STAFF_ALLOW },
        { id: bot.id, allow: BOT_ALLOW },
      ],
    });
  } catch (error) {
    await db.query('DELETE FROM tickets WHERE id = $1', [ticket.id]);
    console.error('Tickets: canal não criado', error.code ?? error.name);
    avisarAdmin(guild.id, 'tickets', `canal:${panelId}`, 'Ticket não foi aberto',
      error.code === 50013 || error.code === 50001
        ? `${interaction.user} tentou abrir um ticket em **${panel.label}**, mas a MABEL não pode criar canais na categoria <#${categoria.id}>. Ela precisa de **Gerenciar canais** e **Gerenciar permissões** ali.`
        : error.code === 50035 || error.code === 30013
          ? `${interaction.user} tentou abrir um ticket em **${panel.label}**, mas a categoria <#${categoria.id}> chegou ao limite de 50 canais do Discord. Apague tickets fechados ou escolha outra categoria.`
          : `${interaction.user} tentou abrir um ticket em **${panel.label}**, mas o Discord recusou a criação do canal (código ${error.code ?? error.name}).`);

    return respostaPrivada(
      interaction,
      'Não consegui criar o canal do ticket. A categoria pode estar cheia (o Discord aceita até 50 canais) ou faltar permissão para a MABEL. Avise a administração do servidor.',
    );
  }

  await db.query(
    'UPDATE tickets SET channel_id = $2, updated_at = NOW() WHERE id = $1',
    [ticket.id, canal.id],
  );

  await canal.send({
    content: `${interaction.user} ${equipe}`,
    allowedMentions: { users: [interaction.user.id], roles: [equipe.id] },
    embeds: [
      {
        title: `Ticket ${numero(ticket.number)} — ${panel.label}`,
        description:
          'Conte aqui o que você precisa. A equipe vai responder assim que puder.\n\n' +
          'Quando terminar, use o botão abaixo para fechar o ticket.',
        color: panel.embed_color,
      },
    ],
    components: [
      linha(botao('Fechar ticket', 4, `${PREFIX}-fechar:${ticket.id}`, '🔒')),
    ],
  });

  return respostaPrivada(interaction, `Seu ticket foi aberto: ${canal}`);
}

/* ───────── Fechar, reabrir e apagar ───────── */

async function fecharPedido(interaction, ticket) {
  if (ticket.state !== 'open') {
    return respostaPrivada(interaction, 'Este ticket já está fechado.');
  }

  const dono = interaction.user.id === ticket.opener_id;

  if (!dono && !ehEquipe(interaction, ticket.staff_role_id)) {
    return respostaPrivada(
      interaction,
      'Só quem abriu o ticket ou a equipe pode fechá-lo.',
    );
  }

  return respostaPrivada(
    interaction,
    dono
      ? 'Fechar o ticket? Você deixa de ver este canal, mas a equipe ainda pode reabrir.'
      : 'Fechar o ticket? Quem abriu deixa de ver este canal.',
    [linha(botao('Sim, fechar', 4, `${PREFIX}-fechar-ok:${ticket.id}`))],
  );
}

async function fechar(interaction, db, ticket) {
  const dono = interaction.user.id === ticket.opener_id;

  if (!dono && !ehEquipe(interaction, ticket.staff_role_id)) {
    return respostaPrivada(
      interaction,
      'Só quem abriu o ticket ou a equipe pode fechá-lo.',
    );
  }

  const { rowCount } = await db.query(
    `UPDATE tickets
        SET state = 'closed', closed_by = $2, closed_at = NOW(), updated_at = NOW()
      WHERE id = $1 AND state = 'open'`,
    [ticket.id, interaction.user.id],
  );

  if (!rowCount) {
    return respostaPrivada(interaction, 'Este ticket já está fechado.', []);
  }

  await respostaPrivada(interaction, 'Ticket fechado.', []);

  const canal = interaction.channel;

  await canal.permissionOverwrites
    .delete(ticket.opener_id, 'Ticket fechado.')
    .catch(() => {});
  await canal.setName(nomeCanal(ticket.number, true)).catch(() => {});
  await canal.send({
    allowedMentions: NO_MENTIONS,
    embeds: [
      {
        description: `Ticket fechado por ${interaction.user}.`,
        color: 0x4e5058,
      },
    ],
    components: [
      linha(
        botao('Reabrir', 2, `${PREFIX}-reabrir:${ticket.id}`, '🔓'),
        botao('Apagar canal', 4, `${PREFIX}-apagar:${ticket.id}`, '🗑️'),
      ),
    ],
  });
}

async function reabrir(interaction, db, ticket) {
  if (!ehEquipe(interaction, ticket.staff_role_id)) {
    return respostaPrivada(interaction, 'Só a equipe pode reabrir tickets.');
  }

  if (ticket.state !== 'closed') {
    return respostaPrivada(interaction, 'Este ticket já está aberto.');
  }

  try {
    const { rowCount } = await db.query(
      `UPDATE tickets
          SET state = 'open', closed_by = NULL, closed_at = NULL, updated_at = NOW()
        WHERE id = $1 AND state = 'closed'`,
      [ticket.id],
    );

    if (!rowCount) {
      return respostaPrivada(interaction, 'Este ticket já está aberto.');
    }
  } catch (error) {
    if (error.code === '23505') {
      return respostaPrivada(
        interaction,
        'Quem abriu este ticket já tem outro aberto. Feche aquele antes de reabrir este.',
      );
    }

    throw error;
  }

  const canal = interaction.channel;
  const membro = await interaction.guild.members
    .fetch(ticket.opener_id)
    .catch(() => null);

  if (membro) {
    await canal.permissionOverwrites
      .create(
        ticket.opener_id,
        {
          ViewChannel: true,
          SendMessages: true,
          ReadMessageHistory: true,
          AttachFiles: true,
          EmbedLinks: true,
        },
        { reason: 'Ticket reaberto.' },
      )
      .catch(() => {});
  }

  await canal.setName(nomeCanal(ticket.number)).catch(() => {});

  // Tira os botões da mensagem de fechamento.
  await interaction.message.edit({ components: [] }).catch(() => {});

  await canal.send({
    allowedMentions: NO_MENTIONS,
    embeds: [
      {
        description: membro
          ? `Ticket reaberto por ${interaction.user}. <@${ticket.opener_id}> voltou a ver este canal.`
          : `Ticket reaberto por ${interaction.user}. Quem abriu não está mais no servidor.`,
        color: 0x248046,
      },
    ],
    components: [
      linha(botao('Fechar ticket', 4, `${PREFIX}-fechar:${ticket.id}`, '🔒')),
    ],
  });

  return respostaPrivada(interaction, 'Ticket reaberto.');
}

async function apagar(interaction, ticket, confirmado) {
  if (!ehEquipe(interaction, ticket.staff_role_id)) {
    return respostaPrivada(interaction, 'Só a equipe pode apagar o canal.');
  }

  if (ticket.state !== 'closed') {
    return respostaPrivada(
      interaction,
      'Feche o ticket antes de apagar o canal.',
      [],
    );
  }

  if (!confirmado) {
    return respostaPrivada(
      interaction,
      'Apagar este canal? As mensagens do ticket somem de vez.',
      [linha(botao('Sim, apagar', 4, `${PREFIX}-apagar-ok:${ticket.id}`))],
    );
  }

  await respostaPrivada(interaction, 'Apagando o canal…', []);
  await interaction.channel.delete(
    `Ticket ${numero(ticket.number)} apagado por ${interaction.user.username}.`,
  );
}

/* ───────── Entrada ───────── */

export async function handleTicketButton(interaction, db) {
  if (
    !interaction.isButton() ||
    !interaction.customId.startsWith(PREFIX)
  ) {
    return false;
  }

  if (!interaction.inGuild()) return false;

  try {
    const abrirMatch = OPEN.exec(interaction.customId);

    if (abrirMatch) {
      await abrir(interaction, db, abrirMatch[1], abrirMatch[2]);
      return true;
    }

    const acao = ACTION.exec(interaction.customId);

    if (!acao) return false;

    const [, tipo, ticketId] = acao;

    // Confirmações chegam numa mensagem privada: atualiza a própria mensagem.
    if (tipo.endsWith('-ok')) {
      await interaction.deferUpdate();
    } else {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    }

    const ticket = await carregarTicket(db, interaction.guildId, ticketId);

    if (!ticket || ticket.channel_id !== interaction.channelId) {
      await respostaPrivada(interaction, 'Este ticket não existe mais.', []);
      return true;
    }

    if (tipo === 'fechar') await fecharPedido(interaction, ticket);
    else if (tipo === 'fechar-ok') await fechar(interaction, db, ticket);
    else if (tipo === 'reabrir') await reabrir(interaction, db, ticket);
    else await apagar(interaction, ticket, tipo === 'apagar-ok');
  } catch (error) {
    console.error('Tickets:', error.code ?? error.name);

    await respostaPrivada(
      interaction,
      'Não consegui concluir agora. Tente de novo em instantes.',
      [],
    ).catch(() => {});
  }

  return true;
}

/** Canal de ticket apagado à mão: o ticket passa a contar como fechado. */
export async function handleTicketChannelDelete(db, channel) {
  if (!channel.guildId) return;

  await db.query(
    `UPDATE tickets
        SET state = 'closed', closed_at = NOW(), updated_at = NOW()
      WHERE guild_id = $1 AND channel_id = $2 AND state = 'open'`,
    [channel.guildId, channel.id],
  );
}

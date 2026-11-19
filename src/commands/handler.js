import {
  PermissionFlagsBits,
  MessageFlags,
} from 'discord.js';

import { DateTime } from 'luxon';
import { parseRule } from '../modules/aion2/events/schedule.js';
import { agenda, buttons, status } from '../modules/aion2/events/panel.js';
import {
  eventsEmbed,
  resultEmbed,
} from '../shared/discord/embeds.js';
import { mutate } from '../db/index.js';

export async function handle(interaction, db, guildId) {
  if (
    !interaction.isChatInputCommand() &&
    !interaction.isButton()
  ) {
    return;
  }

  if (interaction.guildId !== guildId) {
    return interaction.reply({
      content: 'Bot restrito ao servidor configurado.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const command = interaction.isButton()
    ? interaction.customId
    : interaction.commandName;

  const commands = [
    'agenda',
    'status',
    'painel',
    'alertas',
    'evento',
  ];

  if (!commands.includes(command)) {
    return;
  }

  const requiresAdmin = [
    'painel',
    'alertas',
    'evento',
  ].includes(command);

  if (
    requiresAdmin &&
    !interaction.memberPermissions?.has(
      PermissionFlagsBits.ManageGuild,
    )
  ) {
    return interaction.reply({
      content: 'Você precisa da permissão Gerenciar Servidor.',
      flags: MessageFlags.Ephemeral,
    });
  }

  // O painel é público. As outras respostas são privadas.
  await interaction.deferReply(
    command === 'painel'
      ? {}
      : { flags: MessageFlags.Ephemeral },
  );

  const replyEmbed = (embed) =>
    interaction.editReply({
      embeds: [embed],
      allowedMentions: { parse: [] },
    });

  if (command === 'agenda') {
    return replyEmbed(await agenda(db, guildId));
  }

  if (command === 'status') {
    return replyEmbed(await status(db, guildId));
  }

  if (command === 'painel') {
    return interaction.editReply({
      embeds: [await agenda(db, guildId)],
      components: buttons(),
      allowedMentions: { parse: [] },
    });
  }

  const options = interaction.options;
  const actor = interaction.user.id;

  if (command === 'alertas') {
    const channel = options.getChannel('canal', true);
    const role = options.getRole('cargo');
    const leadMinutes = options.getInteger(
      'antecedencia',
      true,
    );
    const enabled = options.getBoolean('ativo', true);

    const permissions = channel.permissionsFor(
      interaction.guild.members.me,
    );

    const requiredPermissions = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
    ];

    if (!permissions?.has(requiredPermissions)) {
      return replyEmbed(
        resultEmbed(
          'Preciso das permissões **Ver Canal**, ' +
          '**Enviar Mensagens** e **Inserir Links** ' +
          'no canal selecionado.',
        ),
      );
    }

    if (
      role &&
      (
        role.id === guildId ||
        role.managed ||
        !role.mentionable
      )
    ) {
      return replyEmbed(
        resultEmbed(
          'Escolha um cargo comum e mencionável. ' +
          'O cargo @everyone não é permitido.',
        ),
      );
    }

    await mutate(
      db,
      guildId,
      actor,
      'alertas',
      {
        channel: channel.id,
        role: role?.id ?? null,
        lead: leadMinutes,
        enabled,
      },
      `
        INSERT INTO guild_config (
          guild_id,
          channel_id,
          role_id,
          lead_minutes,
          enabled
        )
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (guild_id)
        DO UPDATE SET
          channel_id = $2,
          role_id = $3,
          lead_minutes = $4,
          enabled = $5
      `,
      [
        guildId,
        channel.id,
        role?.id ?? null,
        leadMinutes,
        enabled,
      ],
    );

    return replyEmbed(
      resultEmbed(
        [
          '✅ **Configuração salva!**',
          '',
          `**Canal:** <#${channel.id}>`,
          `**Antecedência:** ${leadMinutes} minutos`,
          `**Alertas:** ${enabled ? 'Ativos' : 'Pausados'}`,
          `**Cargo:** ${role ? `<@&${role.id}>` : 'Sem menção'}`,
        ].join('\n'),
      ),
    );
  }

  const subcommand = options.getSubcommand();

  if (subcommand === 'listar') {
    const { rows } = await db.query(
      `
        SELECT *
        FROM events
        WHERE guild_id = $1
        ORDER BY id
        LIMIT 21
      `,
      [guildId],
    );

    return replyEmbed(eventsEmbed(rows));
  }

  if (subcommand === 'cadastrar') {
    const rule = parseRule(
      options.getString('dias', true),
      options.getString('hora', true),
    );

    const name = options.getString('nome', true);
    const category = options.getString('tipo', true);

    const result = await mutate(
      db,
      guildId,
      actor,
      'cadastrar',
      {
        name,
        category,
        ...rule,
      },
      `
        INSERT INTO events (
          guild_id,
          name,
          category,
          weekdays,
          local_time,
          created_by
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id
      `,
      [
        guildId,
        name,
        category,
        rule.weekdays,
        rule.local_time,
        actor,
      ],
    );

    return replyEmbed(
      resultEmbed(
        `Evento **#${result.rows[0].id}** cadastrado como pendente.\n\n` +
        'Use `/evento verificar` após conferir os horários de SA.',
      ),
    );
  }

  const id = options.getString('id', true);

  if (!/^[1-9]\d{0,17}$/.test(id)) {
    return replyEmbed(
      resultEmbed('ID inválido. Consulte `/evento listar`.'),
    );
  }

  if (subcommand === 'pausar') {
    await mutate(
      db,
      guildId,
      actor,
      'pausar',
      { id },
      `
        UPDATE events
        SET enabled = false
        WHERE id = $1 AND guild_id = $2
      `,
      [id, guildId],
    );

    return replyEmbed(
      resultEmbed(`⏸️ Evento **#${id}** pausado.`),
    );
  }

  if (subcommand === 'verificar') {
    const source = options.getString('fonte', true);
    const evidence = options.getString('evidencia', true);
    const validityDays = options.getInteger(
      'validade',
      true,
    );

    const validUntil = DateTime.utc().plus({
      days: validityDays,
    });

    await mutate(
      db,
      guildId,
      actor,
      'verificar',
      {
        id,
        source,
        evidence,
        until: validUntil.toISO(),
      },
      `
        UPDATE events
        SET
          source = $3,
          evidence = $4,
          verified_by = $5,
          verified_at = now(),
          valid_until = $6,
          enabled = true
        WHERE id = $1 AND guild_id = $2
      `,
      [
        id,
        guildId,
        source,
        evidence,
        actor,
        validUntil.toISO(),
      ],
    );

    const timestamp = Math.floor(validUntil.toSeconds());

    return replyEmbed(
      resultEmbed(
        `✅ Conferência registrada para o evento **#${id}**.\n\n` +
        `**Válido até:** <t:${timestamp}:F>\n\n` +
        'O envio também depende de os alertas estarem ativos.',
      ),
    );
  }
}
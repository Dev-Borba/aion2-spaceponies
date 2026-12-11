import {
  MessageFlags,
  PermissionFlagsBits,
} from 'discord.js';
import { avisarAdmin } from '../notices/notices.js';

// Botões publicados pelo site: mabel:cargo:<id do painel>:<id do cargo>.
// O cargo vai no próprio botão; o bot sempre confere no banco se ele
// ainda faz parte do painel publicado nesta mensagem.
export const ROLE_BUTTON_PREFIX = 'mabel:cargo:';

const CUSTOM_ID = /^mabel:cargo:([1-9]\d{0,18}):(\d{17,20})$/;

function reply(interaction, content) {
  const payload = {
    content,
    allowedMentions: { parse: [] },
  };

  return interaction.deferred || interaction.replied
    ? interaction.editReply(payload)
    : interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

async function loadPanel(db, guildId, panelId) {
  const { rows } = await db.query(
    `
      SELECT
        p.state,
        p.published_message_id,
        p.selection_mode,
        p.allow_removal,
        COALESCE(
          array_agg(o.role_id) FILTER (WHERE o.role_id IS NOT NULL),
          '{}'
        ) AS role_ids
      FROM role_panels p
      LEFT JOIN role_panel_options o
        ON o.guild_id = p.guild_id
       AND o.panel_id = p.id
      WHERE p.guild_id = $1
        AND p.id = $2
      GROUP BY p.id
    `,
    [guildId, panelId],
  );

  return rows[0] ?? null;
}

export async function handleRolePanelButton(interaction, db) {
  if (
    !interaction.isButton() ||
    !interaction.customId.startsWith(ROLE_BUTTON_PREFIX)
  ) {
    return false;
  }

  const match = CUSTOM_ID.exec(interaction.customId);

  if (!match || !interaction.inGuild()) {
    await reply(interaction, 'Este botão não é válido.');
    return true;
  }

  const [, panelId, roleId] = match;

  await interaction.deferReply({
    flags: MessageFlags.Ephemeral,
  });

  try {
    const panel = await loadPanel(db, interaction.guildId, panelId);

    if (
      !panel ||
      panel.state !== 'published' ||
      panel.published_message_id !== interaction.message.id ||
      !panel.role_ids.includes(roleId)
    ) {
      await reply(
        interaction,
        'Este painel não está mais ativo. Avise a administração do servidor.',
      );
      return true;
    }

    const guild = interaction.guild;
    const role = await guild.roles.fetch(roleId);

    if (!role || role.managed || role.id === guild.id) {
      await reply(
        interaction,
        'Este cargo não existe mais. Avise a administração do servidor.',
      );
      return true;
    }

    const bot = await guild.members.fetchMe();

    if (
      bot.isCommunicationDisabled() ||
      !bot.permissions.has(PermissionFlagsBits.ManageRoles) ||
      bot.roles.highest.comparePositionTo(role) <= 0
    ) {
      avisarAdmin(guild.id, 'roles', `cargo:${role.id}`, 'Cargo por botão não pôde ser dado',
        `${interaction.user} clicou para pegar ${role}, mas a MABEL ${!bot.permissions.has(PermissionFlagsBits.ManageRoles) ? 'não tem **Gerenciar cargos**' : 'está com o cargo dela abaixo (ou no mesmo nível) desse cargo'}. Suba o cargo da MABEL em **Configurações do servidor → Cargos**.`);
      await reply(
        interaction,
        'A MABEL não consegue dar este cargo agora. A administração já foi avisada.',
      );
      return true;
    }

    const member = await guild.members.fetch({
      user: interaction.user.id,
      force: true,
    });

    if (member.roles.cache.has(role.id)) {
      if (!panel.allow_removal) {
        await reply(interaction, `Você já tem o cargo ${role}.`);
        return true;
      }

      await member.roles.remove(role, 'Painel de cargos da MABEL.');
      await reply(interaction, `Cargo ${role} removido.`);
      return true;
    }

    // Modo "um cargo só": tira os outros cargos deste mesmo painel.
    const removed = [];

    if (panel.selection_mode === 'single') {
      for (const otherId of panel.role_ids) {
        if (otherId === role.id || !member.roles.cache.has(otherId)) {
          continue;
        }

        const other = guild.roles.cache.get(otherId);

        if (
          other &&
          !other.managed &&
          bot.roles.highest.comparePositionTo(other) > 0
        ) {
          removed.push(other);
        }
      }

      if (removed.length > 0) {
        await member.roles.remove(removed, 'Painel de cargos da MABEL (um cargo só).');
      }
    }

    await member.roles.add(role, 'Painel de cargos da MABEL.');

    await reply(
      interaction,
      removed.length > 0
        ? `Pronto! Você agora tem ${role} (saiu de ${removed.join(', ')}).`
        : `Pronto! Você recebeu o cargo ${role}.`,
    );
  } catch (error) {
    console.error('Painel de cargos:', error.code ?? error.name);

    await reply(
      interaction,
      'Não consegui mudar seu cargo agora. Tente de novo em instantes.',
    ).catch(() => {});
  }

  return true;
}

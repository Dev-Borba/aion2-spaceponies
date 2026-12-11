import { escapeMarkdown } from 'discord.js';

import { validateLeaveSettings } from './leave-settings.js';

// Mesmas variáveis oferecidas no dashboard.
export const leaveVariables = Object.freeze([
  '{membro}',
  '{nome}',
  '{usuario}',
  '{servidor}',
  '{total_membros}',
]);

const FIELDS = Object.freeze([
  'enabled',
  'channelId',
  'messageContent',
  'embedEnabled',
  'embedColor',
  'embedTitle',
  'embedDescription',
  'embedFooter',
  'imageUrl',
  'thumbnailUrl',
  'showMemberAvatar',
]);

function limitText(value, maximum) {
  if (value.length <= maximum) return value;

  let shortened = value.slice(0, maximum - 1);

  // Evita cortar um emoji entre as duas unidades UTF-16.
  const lastCode = shortened.charCodeAt(shortened.length - 1);

  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    shortened = shortened.slice(0, -1);
  }

  return `${shortened}…`;
}

export function createLeaveContext(member) {
  const user = member?.user;

  if (!member?.guild || !user?.id) {
    throw new Error('Não foi possível identificar quem saiu.');
  }

  return {
    memberId: user.id,
    // Membros parciais (fora do cache) não trazem o apelido.
    memberName:
      member.nickname ||
      user.globalName ||
      user.username ||
      'Alguém',
    username: user.username || 'desconhecido',
    guildName: member.guild.name,
    memberCount: member.guild.memberCount,
    avatarUrl:
      typeof user.displayAvatarURL === 'function'
        ? user.displayAvatarURL({ extension: 'png', size: 256 })
        : null,
  };
}

function replaceVariables(template, context, { markdown = true } = {}) {
  const display = (value) =>
    markdown ? escapeMarkdown(String(value)) : String(value);

  const values = {
    membro: `<@${context.memberId}>`,
    nome: display(context.memberName),
    usuario: display(context.username),
    servidor: display(context.guildName),
    total_membros: String(context.memberCount),
  };

  // Uma única passada: variáveis dentro de nomes não são trocadas de novo.
  return template.replace(
    /\{(membro|nome|usuario|servidor|total_membros)\}/g,
    (_, variable) => values[variable],
  );
}

export function createLeaveMessage({ settings, context }) {
  const validated = validateLeaveSettings(
    Object.fromEntries(FIELDS.map((key) => [key, settings[key]])),
  );

  const content = limitText(
    replaceVariables(validated.messageContent, context),
    2000,
  );

  const embeds = [];

  if (validated.embedEnabled) {
    const title = limitText(
      replaceVariables(validated.embedTitle, context),
      256,
    );

    const footer = limitText(
      replaceVariables(validated.embedFooter, context, { markdown: false }),
      2048,
    );

    // Reconfere o limite total depois de trocar as variáveis.
    const description = limitText(
      replaceVariables(validated.embedDescription, context),
      Math.min(4096, 6000 - title.length - footer.length),
    );

    const thumbnailUrl =
      validated.thumbnailUrl ??
      (validated.showMemberAvatar ? context.avatarUrl : null);

    const embed = { color: validated.embedColor };

    if (title.trim()) embed.title = title;
    if (description.trim()) embed.description = description;
    if (footer.trim()) embed.footer = { text: footer };
    if (validated.imageUrl) embed.image = { url: validated.imageUrl };
    if (thumbnailUrl) embed.thumbnail = { url: thumbnailUrl };

    if (Object.keys(embed).length > 1) embeds.push(embed);
  }

  if (!content.trim() && embeds.length === 0) {
    throw new Error('A mensagem de saída está vazia.');
  }

  const payload = {
    embeds,
    // Quem saiu não é notificado, nem mais ninguém.
    allowedMentions: { parse: [], users: [], roles: [], repliedUser: false },
  };

  if (content.trim()) payload.content = content;

  return payload;
}

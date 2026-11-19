import { escapeMarkdown } from 'discord.js';

import {
  welcomeDefaults,
  validateWelcomeSettings,
} from './welcome-settings.js';

export const welcomeVariables = Object.freeze([
  Object.freeze({
    key: '{membro}',
    description: 'Menciona o novo membro.',
  }),

  Object.freeze({
    key: '{nome}',
    description: 'Nome exibido do novo membro.',
  }),

  Object.freeze({
    key: '{usuario}',
    description: 'Nome de usuário no Discord.',
  }),

  Object.freeze({
    key: '{servidor}',
    description: 'Nome do servidor.',
  }),

  Object.freeze({
    key: '{total_membros}',
    description: 'Quantidade de membros do servidor.',
  }),
]);

function messageError(message) {
  const error = new Error(message);
  error.name = 'WelcomeValidationError';
  error.statusCode = 400;
  return error;
}

function isDiscordId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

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

function validateContext(context) {
  if (
    !context ||
    !isDiscordId(context.guildId) ||
    !isDiscordId(context.memberId) ||
    typeof context.memberName !== 'string' ||
    typeof context.username !== 'string' ||
    typeof context.guildName !== 'string' ||
    !Number.isSafeInteger(context.memberCount) ||
    context.memberCount < 0
  ) {
    throw messageError(
      'Não foi possível identificar o membro ou o servidor.',
    );
  }

  if (context.avatarUrl !== null) {
    let url;

    try {
      url = new URL(context.avatarUrl);
    } catch {
      throw messageError('Avatar do membro inválido.');
    }

    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password
    ) {
      throw messageError('Avatar do membro inválido.');
    }
  }
}

export function createWelcomeContext(member) {
  if (!member?.guild || !member.user) {
    throw messageError(
      'Não foi possível identificar o novo membro.',
    );
  }

  const context = {
    guildId: member.guild.id,
    memberId: member.user.id,
    memberName:
      member.displayName ||
      member.user.globalName ||
      member.user.username,
    username: member.user.username,
    guildName: member.guild.name,
    memberCount: member.guild.memberCount,
    avatarUrl: member.user.displayAvatarURL({
      extension: 'png',
      size: 256,
    }),
  };

  validateContext(context);

  return context;
}

function replaceVariables(template, context, { markdown = true } = {}) {
  const displayText = (value) => {
    const text = String(value);

    return markdown ? escapeMarkdown(text) : text;
  };

  const values = {
    membro: `<@${context.memberId}>`,
    nome: displayText(context.memberName),
    usuario: displayText(context.username),
    servidor: displayText(context.guildName),
    total_membros: String(context.memberCount),
  };

  // Uma única substituição evita interpretar variáveis
  // presentes no nome de um membro ou do servidor.
  return template.replace(
    /\{(membro|nome|usuario|servidor|total_membros)\}/g,
    (_, variable) => values[variable],
  );
}

export function createWelcomeMessage({
  settings,
  context,
}) {
  validateContext(context);

  if (
    !settings ||
    settings.guildId !== context.guildId
  ) {
    throw messageError(
      'A configuração não pertence a este servidor.',
    );
  }

  // Remove os metadados antes de validar os campos editáveis.
  const editableSettings = Object.fromEntries(
    Object.keys(welcomeDefaults).map(
      (field) => [field, settings[field]],
    ),
  );

  const validated = validateWelcomeSettings(
    editableSettings,
    context.guildId,
  );

  const content = limitText(
    replaceVariables(
      validated.messageContent,
      context,
    ),
    2000,
  );

  const embeds = [];

  if (validated.embedEnabled) {
    const title = limitText(
      replaceVariables(validated.embedTitle, context),
      256,
    );

    const footer = limitText(
      replaceVariables(
        validated.embedFooter,
        context,
        { markdown: false },
      ),
      2048,
    );

    // Reconfere o limite total após expandir as variáveis.
    const descriptionBudget = Math.min(
      4096,
      6000 - title.length - footer.length,
    );

    const description = limitText(
      replaceVariables(
        validated.embedDescription,
        context,
      ),
      descriptionBudget,
    );

    const thumbnailUrl = validated.thumbnailUrl ??
      (
        validated.showMemberAvatar
          ? context.avatarUrl
          : null
      );

    const hasEmbedContent = Boolean(
      title.trim() ||
      description.trim() ||
      footer.trim() ||
      validated.imageUrl ||
      thumbnailUrl
    );

    if (hasEmbedContent) {
      const embed = {
        color: validated.embedColor,
      };

      if (title.trim()) {
        embed.title = title;
      }

      if (description.trim()) {
        embed.description = description;
      }

      if (footer.trim()) {
        embed.footer = {
          text: footer,
        };
      }

      if (validated.imageUrl) {
        embed.image = {
          url: validated.imageUrl,
        };
      }

      if (thumbnailUrl) {
        embed.thumbnail = {
          url: thumbnailUrl,
        };
      }

      embeds.push(embed);
    }
  }

  if (!content.trim() && embeds.length === 0) {
    throw messageError(
      'Preencha a mensagem ou o conteúdo do embed.',
    );
  }

  const payload = {
    embeds,
    allowedMentions: {
      parse: [],
      users: [context.memberId],
      roles: [],
      repliedUser: false,
    },
  };

  if (content.trim()) {
    payload.content = content;
  }

  return payload;
}
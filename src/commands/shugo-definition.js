import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
} from 'discord.js';

import { shugoEventNames } from '../config/shugo.js';

const eventChoices = Object.entries(shugoEventNames).map(
  ([value, name]) => ({ name, value }),
);

export const shugoCommand = new SlashCommandBuilder()
  .setName('shugo')
  .setDescription('Painel e alertas dos eventos do Shugo.GG.')
  .setDefaultMemberPermissions(
    PermissionFlagsBits.ManageGuild,
  )

  .addSubcommand((subcommand) =>
    subcommand
      .setName('painel')
      .setDescription('Publica o painel ou atualiza o existente.')
      .addChannelOption((option) =>
        option
          .setName('canal')
          .setDescription(
            'Canal para o primeiro painel. Padrão: canal atual.',
          )
          .addChannelTypes(
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement,
          ),
      ),
  )

  .addSubcommand((subcommand) =>
    subcommand
      .setName('listar')
      .setDescription('Mostra a configuração de cada alerta.'),
  )

  .addSubcommand((subcommand) =>
    subcommand
      .setName('configurar')
      .setDescription('Configura o alerta de um evento.')

      .addStringOption((option) =>
        option
          .setName('evento')
          .setDescription('Qual evento deseja configurar?')
          .setRequired(true)
          .addChoices(...eventChoices),
      )

      .addBooleanOption((option) =>
        option
          .setName('ativo')
          .setDescription('Ativar ou pausar este alerta.')
          .setRequired(true),
      )

      .addChannelOption((option) =>
        option
          .setName('canal')
          .setDescription('Canal que receberá o alerta.')
          .addChannelTypes(
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement,
          ),
      )

      .addIntegerOption((option) =>
        option
          .setName('antecedencia')
          .setDescription(
            'Quantos minutos antes? Zero avisa no horário.',
          )
          .setMinValue(0)
          .setMaxValue(120),
      )

      .addRoleOption((option) =>
        option
          .setName('cargo')
          .setDescription(
            'Cargo que será mencionado no alerta.',
          ),
      )

      .addBooleanOption((option) =>
        option
          .setName('remover_cargo')
          .setDescription(
            'Remove a menção ao cargo configurado.',
          ),
      ),
  );
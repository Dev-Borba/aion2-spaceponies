import {
  SlashCommandBuilder,
  ChannelType,
  InteractionContextType,
  ApplicationIntegrationType,
} from 'discord.js';

export const ptCommand = new SlashCommandBuilder()
  .setName('pt')
  .setDescription('Organize grupos para dungeons.')
  .setContexts(InteractionContextType.Guild)
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)

  // A permissão de configuração será conferida no handler.
  // Os demais membros poderão criar e participar de PTs.
  .addSubcommand((command) =>
    command
      .setName('configurar')
      .setDescription('Configure os cargos de função das PTs.')
      .addRoleOption((option) =>
        option
          .setName('tank')
          .setDescription('Cargo que permite ocupar a vaga de Tank.')
          .setRequired(true),
      )
      .addRoleOption((option) =>
        option
          .setName('healer')
          .setDescription('Cargo que permite ocupar a vaga de Healer.')
          .setRequired(true),
      )
      .addRoleOption((option) =>
        option
          .setName('dps')
          .setDescription('Cargo que permite ocupar as vagas de DPS.')
          .setRequired(true),
      ),
  )

  .addSubcommand((command) =>
    command
      .setName('criar')
      .setDescription('Crie uma PT com 1 Tank, 1 Healer e 3 DPS.')
      .addStringOption((option) =>
        option
          .setName('dg')
          .setDescription('Nome da dungeon.')
          .setMinLength(1)
          .setMaxLength(100)
          .setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName('funcao')
          .setDescription('Função que você ocupará na PT.')
          .addChoices(
            {
              name: '🛡️ Tank',
              value: 'tank',
            },
            {
              name: '💚 Healer',
              value: 'healer',
            },
            {
              name: '⚔️ DPS',
              value: 'dps',
            },
          )
          .setRequired(true),
      )
      .addStringOption((option) =>
        option
          .setName('horario')
          .setDescription(
            'Opcional: DD/MM/AAAA HH:mm, no horário de São Paulo.',
          )
          .setMinLength(16)
          .setMaxLength(16),
      )
      .addStringOption((option) =>
        option
          .setName('descricao')
          .setDescription('Requisitos ou observações para o grupo.')
          .setMaxLength(1000),
      )
      .addChannelOption((option) =>
        option
          .setName('canal')
          .setDescription(
            'Canal onde a PT será publicada. Padrão: canal atual.',
          )
          .addChannelTypes(
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement,
          ),
      ),
  );
import {
  SlashCommandBuilder,
  PermissionFlagsBits,
  InteractionContextType,
  ApplicationIntegrationType,
} from 'discord.js';

// Esta etapa apenas define os comandos.
// O registro no Discord será feito na integração.
//
// A permissão também deverá ser conferida no handler.
// As consultas ficarão restritas ao servidor da interação.

function createModerationCommand(name, description) {
  return new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .setContexts(
      InteractionContextType.Guild,
    )
    .setIntegrationTypes(
      ApplicationIntegrationType.GuildInstall,
    )
    .setDefaultMemberPermissions(
      PermissionFlagsBits.ModerateMembers,
    );
}

function addCaseId(command) {
  return command.addStringOption((option) =>
    option
      .setName('id')
      .setDescription('ID do caso neste servidor.')
      .setMinLength(1)
      .setMaxLength(19)
      .setRequired(true),
  );
}

// /advertir membro motivo
//
// Registra uma advertência efetiva.
// Não representa um rascunho e não aplica timeout,
// expulsão ou banimento.

export const warnCommand = createModerationCommand(
  'advertir',
  'Registre uma advertência para um membro.',
)
  .addUserOption((option) =>
    option
      .setName('membro')
      .setDescription('Membro que receberá a advertência.')
      .setRequired(true),
  )
  .addStringOption((option) =>
    option
      .setName('motivo')
      .setDescription('Motivo da advertência.')
      .setMinLength(1)
      .setMaxLength(2000)
      .setRequired(true),
  );

// /casos listar
// /casos consultar
// /casos revogar

export const moderationCasesCommand =
  createModerationCommand(
    'casos',
    'Consulte o histórico de casos de moderação.',
  )
    .addSubcommand((command) =>
      command
        .setName('listar')
        .setDescription(
          'Consulte os casos de moderação deste servidor.',
        )
        .addUserOption((option) =>
          option
            .setName('membro')
            .setDescription(
              'Filtre os casos de um membro.',
            ),
        )
        .addStringOption((option) =>
          option
            .setName('estado')
            .setDescription(
              'Filtre pelo estado do caso.',
            )
            .addChoices(
              {
                name: 'Todos',
                value: 'all',
              },
              {
                name: 'Rascunhos',
                value: 'draft',
              },
              {
                name: 'Aplicados',
                value: 'applied',
              },
              {
                name: 'Revogados',
                value: 'revoked',
              },
            ),
        )
        .addStringOption((option) =>
          option
            .setName('acao')
            .setDescription(
              'Filtre pelo tipo de ação.',
            )
            .addChoices(
              {
                name: 'Todas',
                value: 'all',
              },
              {
                name: 'Advertência',
                value: 'warn',
              },
              {
                name: 'Castigo temporário',
                value: 'timeout',
              },
              {
                name: 'Expulsão',
                value: 'kick',
              },
              {
                name: 'Banimento',
                value: 'ban',
              },
              {
                name: 'Remoção de banimento',
                value: 'unban',
              },
            ),
        )
        .addStringOption((option) =>
          option
            .setName('antes')
            .setDescription(
              'Consulte casos anteriores a este ID.',
            )
            .setMinLength(1)
            .setMaxLength(19),
        ),
    )
    .addSubcommand((command) =>
      addCaseId(
        command
          .setName('consultar')
          .setDescription(
            'Consulte os detalhes de um caso pelo ID.',
          ),
      ),
    )
    .addSubcommand((command) =>
      addCaseId(
        command
          .setName('revogar')
          .setDescription(
            'Revogue uma advertência, preservando o histórico.',
          ),
      ).addStringOption((option) =>
        option
          .setName('motivo')
          .setDescription(
            'Explique o motivo da revogação.',
          )
          .setMinLength(1)
          .setMaxLength(2000)
          .setRequired(true),
      ),
    );

export const moderationCaseCommands = Object.freeze([
  warnCommand,
  moderationCasesCommand,
]);
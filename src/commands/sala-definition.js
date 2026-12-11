import {
  ApplicationIntegrationType,
  InteractionContextType,
  SlashCommandBuilder,
} from 'discord.js';

// /sala — controles das salas de voz temporárias.
// Tratado em src/modules/discord/temp-voice/temp-voice-controls.js.

const membro = (descricao) => (option) =>
  option.setName('membro').setDescription(descricao).setRequired(true);

export const salaCommand = new SlashCommandBuilder()
  .setName('sala')
  .setDescription('Crie e controle a sua sala de voz.')
  .setContexts(InteractionContextType.Guild)
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
  .addSubcommand((s) => s.setName('criar').setDescription('Cria uma sala de voz só sua.'))
  .addSubcommand((s) => s.setName('trancar').setDescription('Ninguém novo entra (só quem você permitir).'))
  .addSubcommand((s) => s.setName('destrancar').setDescription('Qualquer um volta a poder entrar.'))
  .addSubcommand((s) => s.setName('esconder').setDescription('Esconde a sala de quem não está nela.'))
  .addSubcommand((s) => s.setName('mostrar').setDescription('Deixa a sala visível de novo.'))
  .addSubcommand((s) =>
    s
      .setName('nome')
      .setDescription('Muda o nome da sala.')
      .addStringOption((o) => o.setName('nome').setDescription('Novo nome').setMinLength(1).setMaxLength(100).setRequired(true)),
  )
  .addSubcommand((s) =>
    s
      .setName('limite')
      .setDescription('Muda o limite de pessoas (0 = sem limite).')
      .addIntegerOption((o) => o.setName('pessoas').setDescription('De 0 a 99').setMinValue(0).setMaxValue(99).setRequired(true)),
  )
  .addSubcommand((s) => s.setName('permitir').setDescription('Deixa alguém ver e entrar, mesmo trancada.').addUserOption(membro('Quem pode entrar')))
  .addSubcommand((s) => s.setName('bloquear').setDescription('Impede alguém de ver e entrar na sala.').addUserOption(membro('Quem não pode entrar')))
  .addSubcommand((s) => s.setName('pegar').setDescription('Vira dono da sala se o dono saiu.'))
  .addSubcommand((s) => s.setName('transferir').setDescription('Passa a sala para outra pessoa que está nela.').addUserOption(membro('Novo dono')))
  .addSubcommand((s) => s.setName('info').setDescription('Mostra o dono e como está a sala.'));

import {
  ApplicationIntegrationType,
  ChannelType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';

// /configurar — a administração monta as salas de voz pelo Discord.
// Tratado em src/modules/discord/temp-voice/temp-voice-setup.js.

const categoria = (obrigatoria = false) => (o) =>
  o.setName('categoria').setDescription('Categoria onde as salas vão ficar.').addChannelTypes(ChannelType.GuildCategory).setRequired(obrigatoria);
const nome = (o) =>
  o.setName('nome').setDescription('Nome das salas. Use {nome}, {seq}, {animal} ou {cor}.').setMinLength(1).setMaxLength(90);
const limite = (o) =>
  o.setName('limite').setDescription('Máximo de pessoas em cada sala (0 = sem limite).').setMinValue(0).setMaxValue(99);
const canal = (o) =>
  o.setName('canal').setDescription('Usar um canal de voz que já existe como canal de criar sala.').addChannelTypes(ChannelType.GuildVoice);
const config = (o) =>
  o.setName('config').setDescription('Qual configuração de salas.').setRequired(true).setAutocomplete(true);

export const configurarCommand = new SlashCommandBuilder()
  .setName('configurar')
  .setDescription('Configure as salas de voz da MABEL.')
  .setContexts(InteractionContextType.Guild)
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand((s) =>
    s
      .setName('padrao')
      .setDescription('Criar um canal de criar sala: quem entra ganha uma sala própria.')
      .addChannelOption(categoria())
      .addStringOption(nome)
      .addIntegerOption(limite)
      .addChannelOption(canal),
  )
  .addSubcommand((s) =>
    s
      .setName('clonar')
      .setDescription('Criar salas que copiam as permissões, o áudio e o limite do canal de criar sala.')
      .addChannelOption(canal)
      .addChannelOption(categoria())
      .addStringOption(nome),
  )
  .addSubcommand((s) =>
    s
      .setName('config')
      .setDescription('Mudar uma configuração de salas que já existe.')
      .addStringOption(config)
      .addStringOption(nome)
      .addIntegerOption(limite)
      .addChannelOption((o) => categoria()(o).setDescription('Nova categoria das salas.'))
      .addBooleanOption((o) => o.setName('ligado').setDescription('Liga ou desliga esta configuração.'))
      .addBooleanOption((o) => o.setName('botoes').setDescription('Mandar os botões de controle no chat de cada sala.'))
      .addStringOption((o) =>
        o
          .setName('tipo')
          .setDescription('Padrão ou clonar o canal de criar (salas dinâmicas não mudam de tipo).')
          .addChoices({ name: 'Padrão', value: 'padrao' }, { name: 'Clonar o canal de criar', value: 'clonar' }),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('dinamico')
      .setDescription('Criar salas que se gerenciam sozinhas (sempre fica uma sala vazia).')
      .addChannelOption(categoria(true))
      .addStringOption((o) => nome(o).setDescription('Nome das salas. Padrão: Sala {seq}.'))
      .addIntegerOption(limite),
  )
  .addSubcommand((s) =>
    s
      .setName('predefinido')
      .setDescription('Criar salas com nomes variáveis ({nome}, {seq}, {animal}, {cor}).')
      .addStringOption((o) => nome(o).setName('modelo').setDescription('Modelo do nome. Escolha um ou escreva o seu.').setRequired(true).setAutocomplete(true))
      .addChannelOption(categoria())
      .addIntegerOption(limite)
      .addChannelOption(canal),
  )
  .addSubcommand((s) =>
    s
      .setName('sequencia')
      .setDescription('Criar salas numeradas que aumentam conforme novas são criadas.')
      .addStringOption((o) => o.setName('prefixo').setDescription('Começo do nome. Padrão: Sala (fica Sala 1, Sala 2...).').setMinLength(1).setMaxLength(80))
      .addChannelOption(categoria())
      .addIntegerOption(limite)
      .addChannelOption(canal),
  )
  .addSubcommand((s) => s.setName('listar').setDescription('Ver as configurações de salas deste servidor.'))
  .addSubcommand((s) =>
    s
      .setName('remover')
      .setDescription('Apagar uma configuração de salas.')
      .addStringOption(config)
      .addBooleanOption((o) => o.setName('apagar_canal').setDescription('Apagar também o canal de criar sala.')),
  );

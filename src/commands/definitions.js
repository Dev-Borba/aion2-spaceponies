import {SlashCommandBuilder,PermissionFlagsBits,ChannelType} from 'discord.js';
const admin=b=>b.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);
export const definitions=[
 new SlashCommandBuilder().setName('agenda').setDescription('Próximos eventos verificados de SA'),
 new SlashCommandBuilder().setName('status').setDescription('Configuração e validade dos cronogramas'),
 admin(new SlashCommandBuilder().setName('painel').setDescription('Publicar painel SpacePonies no canal atual')),
 admin(new SlashCommandBuilder().setName('alertas').setDescription('Configurar alertas')
 .addChannelOption(o=>o.setName('canal').setDescription('Canal de alertas').addChannelTypes(ChannelType.GuildText).setRequired(true))
 .addIntegerOption(o=>o.setName('antecedencia').setDescription('Minutos antes').setMinValue(0).setMaxValue(120).setRequired(true))
 .addBooleanOption(o=>o.setName('ativo').setDescription('Ativar envio').setRequired(true))
 .addRoleOption(o=>o.setName('cargo').setDescription('Cargo opcional para mencionar'))),
 admin(new SlashCommandBuilder().setName('evento').setDescription('Gerenciar cronogramas próprios SA')
 .addSubcommand(s=>s.setName('cadastrar').setDescription('Cadastrar pendente, sem alertas')
 .addStringOption(o=>o.setName('nome').setDescription('Nome do evento').setMaxLength(100).setRequired(true))
 .addStringOption(o=>o.setName('tipo').setDescription('Tipo').setRequired(true).addChoices(...['worldboss','abismo','shugo','outro'].map(v=>({name:v,value:v}))))
 .addStringOption(o=>o.setName('dias').setDescription('1=seg até 7=dom; exemplo 1,4,6').setRequired(true))
 .addStringOption(o=>o.setName('hora').setDescription('HH:mm São Paulo; confirme relógio SA').setRequired(true)))
 .addSubcommand(s=>s.setName('verificar').setDescription('Registrar conferência humana e ativar')
 .addStringOption(o=>o.setName('id').setDescription('ID do evento').setRequired(true))
 .addStringOption(o=>o.setName('fonte').setDescription('URL pública ou referência de captura do jogo SA').setMaxLength(500).setRequired(true))
 .addStringOption(o=>o.setName('evidencia').setDescription('Servidor SA, data e como confirmou os horários').setMinLength(20).setMaxLength(1000).setRequired(true))
 .addIntegerOption(o=>o.setName('validade').setDescription('Dias de validade').setMinValue(1).setMaxValue(30).setRequired(true)))
 .addSubcommand(s=>s.setName('pausar').setDescription('Desativar evento').addStringOption(o=>o.setName('id').setDescription('ID').setRequired(true)))
 .addSubcommand(s=>s.setName('listar').setDescription('Listar eventos e situação')))
].map(b=>b.setContexts(0));

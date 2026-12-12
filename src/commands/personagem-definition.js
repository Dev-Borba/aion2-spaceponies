import {
  ApplicationIntegrationType,
  InteractionContextType,
  SlashCommandBuilder,
} from 'discord.js';
import { NOME_MAX, REGIOES } from '../modules/aion2/characters/character-search.js';

// /personagem — tratado em src/modules/aion2/characters/character-search.js.

export const personagemCommand = new SlashCommandBuilder()
  .setName('personagem')
  .setDescription('Ver um personagem do AION 2: classe, nível, poder de combate e equipamentos.')
  .setContexts(InteractionContextType.Guild)
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
  .addStringOption((o) =>
    o.setName('nome').setDescription('Nome (ou parte do nome) do personagem.').setRequired(true).setMinLength(1).setMaxLength(NOME_MAX),
  )
  .addStringOption((o) =>
    o
      .setName('regiao')
      .setDescription('Região do servidor. Padrão: América do Sul.')
      .addChoices(...Object.entries(REGIOES).map(([value, name]) => ({ name, value }))),
  )
  .addStringOption((o) =>
    o
      .setName('raca')
      .setDescription('Elyos ou Asmodianos. Padrão: os dois lados, todos os servidores.')
      .addChoices({ name: 'Elyos', value: '1' }, { name: 'Asmodianos', value: '2' }),
  );

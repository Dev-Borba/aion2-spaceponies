import {
  ApplicationIntegrationType,
  InteractionContextType,
  SlashCommandBuilder,
} from 'discord.js';
import { NOME_MAX, REGIOES } from '../modules/aion2/characters/character-search.js';

// /personagem — tratado em src/modules/aion2/characters/character-search.js.

export const personagemCommand = new SlashCommandBuilder()
  .setName('personagem')
  .setDescription('Pesquisar um personagem do AION 2 na busca oficial.')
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
  );

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  escapeMarkdown,
} from 'discord.js';

// /personagem — abre a busca oficial de personagens do AION 2 com o nome já preenchido.
// A MABEL não lê os dados dessa busca: os termos da NCSOFT proíbem coleta automática
// sem autorização. Quem pesquisa abre a página oficial no próprio navegador.
// O site usa a mesma regra: portal/src/lib/aion2/character-search.ts

export const BUSCA_OFICIAL = 'https://aion2.plaync.com/pt-br/characters/index';

// Códigos de região da própria busca oficial.
export const REGIOES = {
  la: 'América do Sul',
  naw: 'América do Norte - Oeste',
  nae: 'América do Norte - Leste',
  eu: 'Europa',
  as: 'Ásia',
};
export const REGIAO_PADRAO = 'la';
export const NOME_MAX = 40;

/** Nome digitado, limpo; null se não der para pesquisar. */
export function lerNome(texto) {
  const nome = String(texto ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!nome || nome.length > NOME_MAX) return null;
  return nome;
}

export function linkBuscaOficial(nome, regiao = REGIAO_PADRAO) {
  const url = new URL(BUSCA_OFICIAL);
  url.search = new URLSearchParams({
    race: 'all',
    serverId: '',
    keyword: nome,
    region: Object.hasOwn(REGIOES, regiao) ? regiao : REGIAO_PADRAO,
  }).toString();
  return url.toString();
}

/** Devolve true quando a interação era do /personagem. */
export async function handlePersonagem(interaction) {
  if (!interaction.isChatInputCommand?.() || interaction.commandName !== 'personagem') return false;

  const nome = lerNome(interaction.options.getString('nome', true));
  if (!nome) {
    await interaction.reply({
      content: `Digite o nome do personagem (até ${NOME_MAX} caracteres).`,
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const regiao = interaction.options.getString('regiao') ?? REGIAO_PADRAO;
  const nomeRegiao = REGIOES[regiao] ?? REGIOES[REGIAO_PADRAO];
  const botao = new ButtonBuilder()
    .setStyle(ButtonStyle.Link)
    .setLabel('Abrir na busca oficial')
    .setEmoji('🔎')
    .setURL(linkBuscaOficial(nome, regiao));

  await interaction.reply({
    content:
      `🔎 Personagens com **${escapeMarkdown(nome)}** no nome, em **${nomeRegiao}**.\n` +
      '-# A busca oficial do AION 2 mostra classe, nível, servidor e, ao abrir o personagem, os equipamentos.',
    components: [new ActionRowBuilder().addComponents(botao)],
    allowedMentions: { parse: [] },
  });
  return true;
}

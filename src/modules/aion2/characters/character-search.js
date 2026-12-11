import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  escapeMarkdown,
} from 'discord.js';

// /personagem — leva para a busca de personagens do site (PORTAL_URL), que mostra os
// resultados lá mesmo, e também para a busca oficial do AION 2, com o nome já preenchido.
// O bot não lê a busca oficial; quem lê é o site (portal/src/lib/aion2/official.ts).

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

/** Endereço do site (PORTAL_URL no .env do bot); null = só a busca oficial. */
export function enderecoDoSite(valor = process.env.PORTAL_URL) {
  try {
    const u = new URL(String(valor ?? ''));
    return u.protocol === 'https:' || u.hostname === 'localhost' ? u.origin : null;
  } catch {
    return null;
  }
}

export function linkDoSite(nome, regiao = REGIAO_PADRAO, site = enderecoDoSite()) {
  if (!site) return null;
  const url = new URL('/aion2/personagens', site);
  url.search = new URLSearchParams({ nome, regiao: Object.hasOwn(REGIOES, regiao) ? regiao : REGIAO_PADRAO }).toString();
  return url.toString();
}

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
  const site = linkDoSite(nome, regiao);
  const botoes = [];
  if (site) botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Ver no site').setEmoji('🔎').setURL(site));
  botoes.push(
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(site ? 'Busca oficial' : 'Abrir na busca oficial')
      .setEmoji(site ? '🌐' : '🔎')
      .setURL(linkBuscaOficial(nome, regiao)),
  );

  await interaction.reply({
    content:
      `🔎 Personagens com **${escapeMarkdown(nome)}** no nome, em **${nomeRegiao}**.\n` +
      '-# Mostra classe, nível, servidor e, ao abrir o personagem, os equipamentos.',
    components: [new ActionRowBuilder().addComponents(...botoes)],
    allowedMentions: { parse: [] },
  });
  return true;
}

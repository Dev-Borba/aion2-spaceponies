import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  StringSelectMenuBuilder,
  escapeMarkdown,
} from 'discord.js';

// /personagem — mostra o personagem num cartão aqui no Discord. Quem lê a busca oficial é o
// site (PORTAL_URL, portal/src/lib/aion2/official.ts), com cache, limite e a chave
// AION2_BUSCA_OFICIAL=off; o bot só pede ao site. Sem site, ou se ele não responder,
// o comando volta a mandar os botões para a busca do site e a busca oficial.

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

/** Raça para filtrar: '1' Elyos, '2' Asmodianos; vazio = os dois lados. */
export const RACAS = { 1: 'Elyos', 2: 'Asmodianos' };
export const lerRaca = (v) => (v === '1' || v === '2' ? v : '');
const onde = (regiao, raca) => `**${REGIOES[regiao]}**${raca ? ` · só ${RACAS[raca]}` : ''}`;

export function linkDoSite(nome, regiao = REGIAO_PADRAO, site = enderecoDoSite(), raca = '') {
  if (!site) return null;
  const url = new URL('/aion2/personagens', site);
  const q = new URLSearchParams({ nome, regiao: Object.hasOwn(REGIOES, regiao) ? regiao : REGIAO_PADRAO });
  if (lerRaca(raca)) q.set('raca', raca);
  url.search = q.toString();
  return url.toString();
}

/** Nome digitado, limpo; null se não der para pesquisar. */
export function lerNome(texto) {
  const nome = String(texto ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!nome || nome.length > NOME_MAX) return null;
  return nome;
}

export function linkBuscaOficial(nome, regiao = REGIAO_PADRAO, raca = '') {
  const url = new URL(BUSCA_OFICIAL);
  url.search = new URLSearchParams({
    race: lerRaca(raca) || 'all',
    serverId: '',
    keyword: nome,
    region: Object.hasOwn(REGIOES, regiao) ? regiao : REGIAO_PADRAO,
  }).toString();
  return url.toString();
}

const TEMPO_MS = 10_000;
export const ID_ESCOLHA = 'personagem:ver:';
const MAX_OPCOES = 25;
const ID_OK = /^[A-Za-z0-9_\-=]{10,120}$/;
const SERVIDOR_OK = /^\d{1,6}$/;
const nf = new Intl.NumberFormat('pt-BR');
// Ficha diz "Elyseano"/"Asmodiano"; a busca, "Elyos"/"Asmodiano".
const corDaRaca = (raca) => {
  const r = String(raca ?? '').toLowerCase();
  return r.startsWith('ely') ? 0xd4a94a : r.startsWith('asmo') ? 0x7b5cc4 : 0x006400;
};

let buscar = (...a) => fetch(...a);
/** Só para os testes: troca o fetch. */
export function usarFetch(f) {
  buscar = f ?? ((...a) => fetch(...a));
}

/** Pede JSON ao site. null = 404 (não existe). Outros erros sobem. */
async function pedirAoSite(caminho, site) {
  const r = await buscar(new URL(caminho, site), {
    headers: { Accept: 'application/json', 'User-Agent': 'MabelBot/1.0' },
    signal: AbortSignal.timeout(TEMPO_MS),
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`site respondeu ${r.status}`);
  return r.json();
}

const caminhoDaBusca = (nome, regiao, raca = '') =>
  `/api/aion2/personagens?${new URLSearchParams({ nome, regiao, ...(lerRaca(raca) ? { raca } : {}) })}`;
const caminhoDaFicha = (regiao, serverId, id) => `/api/aion2/personagens/${regiao}/${serverId}/${encodeURIComponent(id)}`;
const corta = (v, max) => {
  const t = String(v ?? '').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
const md = (v, max = 100) => escapeMarkdown(corta(v, max));

/** Botões de link para a busca do site e a busca oficial (o que o comando mandava antes). */
export function botoesDeBusca(nome, regiao, site = enderecoDoSite(), raca = '') {
  const linkSite = linkDoSite(nome, regiao, site, raca);
  const botoes = [];
  if (linkSite) botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Ver no site').setEmoji('🔎').setURL(linkSite));
  botoes.push(
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(linkSite ? 'Busca oficial' : 'Abrir na busca oficial')
      .setEmoji(linkSite ? '🌐' : '🔎')
      .setURL(linkBuscaOficial(nome, regiao, raca)),
  );
  return new ActionRowBuilder().addComponents(...botoes);
}

/** O personagem certo da busca: único resultado ou único com o nome exato. */
export function escolherExato(lista, nome) {
  if (!Array.isArray(lista) || !lista.length) return null;
  if (lista.length === 1) return lista[0];
  const exatos = lista.filter((c) => String(c.nome ?? '').toLowerCase() === nome.toLowerCase());
  return exatos.length === 1 ? exatos[0] : null;
}

const comEncantamento = (e) => `${e.encantamento ? `+${e.encantamento} ` : ''}${e.nome}`;

/** Cartão do personagem a partir da ficha do site. */
export function cartaoDaFicha(f, regiao, site) {
  const linkFicha = site && f.caminho ? new URL(f.caminho, site).toString() : null;
  const embed = new EmbedBuilder()
    .setColor(corDaRaca(f.raca))
    .setTitle(corta(f.nome, 100) || 'Personagem')
    .setDescription(
      [
        [f.classe && `**${md(f.classe, 40)}**`, f.nivel != null && `Nível ${f.nivel}`, f.raca && md(f.raca, 40)].filter(Boolean).join(' · '),
        [md(f.servidor, 40), REGIOES[regiao]].filter(Boolean).join(' · '),
        f.titulo?.nome ? `-# ${md(f.titulo.nome, 80)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .setFooter({ text: 'Dados da busca oficial do AION 2' })
    .setTimestamp(new Date());
  if (linkFicha) embed.setURL(linkFicha);
  if (typeof f.imagem === 'string' && f.imagem.startsWith('https://')) embed.setThumbnail(f.imagem);

  const campos = [
    { name: 'Poder de combate', value: f.poder != null ? nf.format(f.poder) : '—', inline: true },
    { name: 'Nível de item', value: f.nivelItem != null ? nf.format(f.nivelItem) : '—', inline: true },
    { name: 'Legião', value: f.legiao ? md(f.legiao, 60) : '—', inline: true },
  ];
  const arma = Array.isArray(f.equipamentos) ? f.equipamentos.find((e) => e.slot === 'Arma') : null;
  if (arma?.nome) campos.push({ name: 'Arma', value: md(comEncantamento(arma), 100), inline: true });
  if (f.asa?.nome) campos.push({ name: 'Asa', value: md(comEncantamento(f.asa), 100), inline: true });
  if (f.pet?.nome) campos.push({ name: 'Pet', value: md(f.pet.nome, 100), inline: true });
  embed.addFields(campos);

  const botoes = [];
  if (linkFicha) botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Ficha completa').setEmoji('📜').setURL(linkFicha));
  if (typeof f.linkOficial === 'string' && f.linkOficial.startsWith('https://aion2.plaync.com/'))
    botoes.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Busca oficial').setEmoji('🌐').setURL(f.linkOficial));
  return { embeds: [embed], components: botoes.length ? [new ActionRowBuilder().addComponents(...botoes)] : [] };
}

/** Lista para escolher quando vários personagens têm o nome pesquisado. */
export function listaParaEscolher(busca, nome, regiao, site, raca = '') {
  const opcoes = busca.lista
    .filter((c) => SERVIDOR_OK.test(String(c.serverId)) && ID_OK.test(String(c.id)) && `${c.serverId}:${c.id}`.length <= 100)
    .slice(0, MAX_OPCOES);
  const linhas = opcoes.slice(0, 10).map((c) => `• **${md(c.nome, 40)}** · ${[md(c.classe, 30), c.nivel != null && `nv ${c.nivel}`, md(c.servidor, 30)].filter(Boolean).join(' · ')}`);
  const resto = busca.total - linhas.length;
  const embed = new EmbedBuilder()
    .setColor(0x006400)
    .setTitle(corta(`Personagens com "${nome}"`, 100))
    .setDescription(
      [`${nf.format(busca.total)} encontrado${busca.total === 1 ? '' : 's'} em ${onde(regiao, raca)}. Escolha abaixo para ver o cartão.`, '', ...linhas, resto > 0 ? `-# e mais ${nf.format(resto)}: veja todos no site.` : '']
        .filter((l, i, a) => l !== '' || (i > 0 && i < a.length - 1))
        .join('\n'),
    );
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${ID_ESCOLHA}${regiao}`)
    .setPlaceholder('Escolha o personagem')
    .addOptions(
      opcoes.map((c) => ({
        label: corta(`${c.nome}${c.nivel != null ? ` · nv ${c.nivel}` : ''}`, 100) || 'Personagem',
        description: corta([c.classe, c.servidor, c.raca].filter(Boolean).join(' · '), 100) || undefined,
        value: `${c.serverId}:${c.id}`,
      })),
    );
  return {
    embeds: [embed],
    components: [...(opcoes.length ? [new ActionRowBuilder().addComponents(menu)] : []), botoesDeBusca(nome, regiao, site, raca)],
  };
}

function semCartao(nome, regiao, site, motivo, raca = '') {
  return {
    content: motivo,
    embeds: [],
    components: [botoesDeBusca(nome, regiao, site, raca)],
    allowedMentions: { parse: [] },
  };
}

async function respostaDoComando(nome, regiao, site, raca = '') {
  if (!site)
    return {
      content: `🔎 Personagens com **${md(nome, 40)}** no nome, em ${onde(regiao, raca)}.\n-# Mostra classe, nível, servidor e, ao abrir o personagem, os equipamentos.`,
      components: [botoesDeBusca(nome, regiao, site, raca)],
      allowedMentions: { parse: [] },
    };
  let busca;
  try {
    busca = await pedirAoSite(caminhoDaBusca(nome, regiao, raca), site);
  } catch (e) {
    console.warn('[personagem] busca no site falhou:', e?.message ?? e);
    return semCartao(nome, regiao, site, 'Não consegui mostrar o personagem aqui agora. Veja pelos links abaixo.', raca);
  }
  if (!busca?.lista?.length) return semCartao(nome, regiao, site, `Nenhum personagem com **${md(nome, 40)}** no nome em ${onde(regiao, raca)}.`, raca);

  const certo = escolherExato(busca.lista, nome);
  if (!certo) return { content: '', allowedMentions: { parse: [] }, ...listaParaEscolher(busca, nome, regiao, site, raca) };
  try {
    const f = await pedirAoSite(caminhoDaFicha(regiao, certo.serverId, certo.id), site);
    if (!f) return semCartao(nome, regiao, site, 'Não achei a ficha desse personagem. Veja pelos links abaixo.', raca);
    return { content: '', allowedMentions: { parse: [] }, ...cartaoDaFicha(f, regiao, site) };
  } catch (e) {
    console.warn('[personagem] ficha no site falhou:', e?.message ?? e);
    return semCartao(nome, regiao, site, 'Não consegui mostrar o personagem aqui agora. Veja pelos links abaixo.', raca);
  }
}

async function escolha(interaction) {
  const regiao = interaction.customId.slice(ID_ESCOLHA.length);
  const [serverId, id] = String(interaction.values?.[0] ?? '').split(':');
  const dono = interaction.message?.interactionMetadata?.user?.id ?? interaction.message?.interaction?.user?.id;
  const meu = Boolean(dono) && dono === interaction.user?.id;
  const site = enderecoDoSite();
  if (!Object.hasOwn(REGIOES, regiao) || !SERVIDOR_OK.test(serverId ?? '') || !ID_OK.test(id ?? '') || !site) {
    await interaction.reply({ content: 'Essa escolha não vale mais. Use /personagem de novo.', flags: MessageFlags.Ephemeral });
    return;
  }

  // Quem pesquisou troca a lista pelo cartão; os outros veem o cartão só para si.
  if (meu) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let f;
  try {
    f = await pedirAoSite(caminhoDaFicha(regiao, serverId, id), site);
  } catch (e) {
    console.warn('[personagem] ficha no site falhou:', e?.message ?? e);
  }
  if (!f) {
    const aviso = { content: 'Não consegui mostrar esse personagem agora. Tente de novo em instantes.', flags: MessageFlags.Ephemeral };
    if (meu) await interaction.followUp(aviso);
    else await interaction.editReply({ content: aviso.content });
    return;
  }
  const cartao = cartaoDaFicha(f, regiao, site);
  if (!meu) {
    await interaction.editReply({ content: '', ...cartao });
    return;
  }
  // Mantém a lista embaixo para trocar de personagem.
  const linhaDaLista = interaction.message.components?.find((r) => r.components?.some((c) => String(c.customId ?? c.custom_id ?? '').startsWith(ID_ESCOLHA)));
  await interaction.editReply({
    content: '',
    embeds: cartao.embeds,
    components: [...cartao.components, ...(linhaDaLista ? [ActionRowBuilder.from(linhaDaLista)] : [])],
    allowedMentions: { parse: [] },
  });
}

/** Devolve true quando a interação era do /personagem (comando ou escolha na lista). */
export async function handlePersonagem(interaction) {
  if (interaction.isStringSelectMenu?.() && interaction.customId?.startsWith(ID_ESCOLHA)) {
    await escolha(interaction);
    return true;
  }
  if (!interaction.isChatInputCommand?.() || interaction.commandName !== 'personagem') return false;

  const nome = lerNome(interaction.options.getString('nome', true));
  if (!nome) {
    await interaction.reply({
      content: `Digite o nome do personagem (até ${NOME_MAX} caracteres).`,
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }
  const escolhida = interaction.options.getString('regiao');
  const regiao = Object.hasOwn(REGIOES, escolhida ?? '') ? escolhida : REGIAO_PADRAO;
  const raca = lerRaca(interaction.options.getString('raca'));

  await interaction.deferReply();
  await interaction.editReply(await respostaDoComando(nome, regiao, enderecoDoSite(), raca));
  return true;
}

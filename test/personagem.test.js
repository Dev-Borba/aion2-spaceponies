import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enderecoDoSite,
  escolherExato,
  handlePersonagem,
  lerNome,
  linkBuscaOficial,
  linkDoSite,
  usarFetch,
} from '../src/modules/aion2/characters/character-search.js';
import { personagemCommand } from '../src/commands/personagem-definition.js';

const SITE = 'https://exemplo.com.br';
const ID = 'dc-AEtCcC4IgZNK8D0j2EkkgoRGqYERIRwlF6w25_7o=';

// Interação falsa do comando: guarda o que o bot mandou.
const interacao = (nome, regiao = null, raca = null) => {
  const r = {};
  return {
    r,
    i: {
      isChatInputCommand: () => true,
      commandName: 'personagem',
      options: { getString: (k) => ({ nome, regiao, raca })[k] ?? null },
      reply: (d) => Object.assign(r, d),
      deferReply: (d) => Object.assign(r, { deferido: d ?? true }),
      editReply: (d) => Object.assign(r, d),
    },
  };
};

const ficha = {
  nome: 'Liion', nivel: 45, classe: 'Mago', raca: 'Elyos', servidor: 'Ariel', legiao: 'SpacePonies',
  poder: 159760, nivelItem: 2701, imagem: 'https://profileimg.plaync.com/x.png', titulo: { nome: 'Explorador', grau: 'Common' },
  equipamentos: [{ nome: 'Grimório', encantamento: 15, slot: 'Arma' }], asa: { nome: 'Asa do Vento', encantamento: 3 }, pet: null,
  linkOficial: `https://aion2.plaync.com/pt-br/characters/1406/${encodeURIComponent(ID)}?region=la`,
  caminho: `/aion2/personagens/la/1406/${encodeURIComponent(ID)}`,
};
const resumo = (nome, serverId = 1406, servidor = 'Ariel') => ({ id: ID, nome, nivel: 45, classe: 'Mago', raca: 'Elyos', servidor, serverId: String(serverId) });

// Site falso: responde à busca e à ficha; registra as chamadas.
function siteFalso({ lista = [resumo('Liion')], fichaStatus = 200, buscaStatus = 200 } = {}) {
  const chamadas = [];
  usarFetch(async (url) => {
    const u = new URL(url);
    chamadas.push(u.pathname + u.search);
    const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
    if (u.pathname === '/api/aion2/personagens') return json(buscaStatus, { total: lista.length, paginas: 1, pagina: 1, lista });
    return json(fichaStatus, ficha);
  });
  return chamadas;
}

async function comSite(valor, fn) {
  const antes = process.env.PORTAL_URL;
  if (valor === null) delete process.env.PORTAL_URL;
  else process.env.PORTAL_URL = valor;
  try {
    await fn();
  } finally {
    usarFetch(null);
    if (antes === undefined) delete process.env.PORTAL_URL;
    else process.env.PORTAL_URL = antes;
  }
}

const json = (r) => r.components.map((c) => c.toJSON());

test('link abre a busca oficial com nome e região', () => {
  const u = new URL(linkBuscaOficial('Ana Clara', 'eu'));
  assert.equal(u.origin + u.pathname, 'https://aion2.plaync.com/pt-br/characters/index');
  assert.equal(u.searchParams.get('keyword'), 'Ana Clara');
  assert.equal(u.searchParams.get('region'), 'eu');
  assert.equal(new URL(linkBuscaOficial('x&region=as#y', 'zz')).searchParams.get('region'), 'la');
  assert.equal(new URL(linkBuscaOficial('x&region=as#y')).searchParams.get('keyword'), 'x&region=as#y');
});

test('nome é limpo e limitado', () => {
  assert.equal(lerNome('  Ma\nbel  '), 'Ma bel');
  assert.equal(lerNome('   '), null);
  assert.equal(lerNome('a'.repeat(41)), null);
});

test('link do site usa PORTAL_URL só se for https', () => {
  assert.equal(enderecoDoSite('https://exemplo.com.br/qualquer'), 'https://exemplo.com.br');
  assert.equal(enderecoDoSite('http://exemplo.com.br'), null);
  assert.equal(enderecoDoSite(''), null);
  const u = new URL(linkDoSite('Liion', 'eu', SITE));
  assert.equal(u.pathname, '/aion2/personagens');
  assert.equal(u.searchParams.get('nome'), 'Liion');
  assert.equal(u.searchParams.get('regiao'), 'eu');
  assert.equal(linkDoSite('Liion', 'la', null), null);
});

test('escolhe o personagem pelo nome exato ou resultado único', () => {
  assert.equal(escolherExato([resumo('Liion')], 'li')?.nome, 'Liion');
  assert.equal(escolherExato([resumo('Liion'), resumo('Liionzinho')], 'liion')?.nome, 'Liion');
  assert.equal(escolherExato([resumo('Liion'), resumo('Liion', 1001, 'Outro')], 'Liion'), null);
  assert.equal(escolherExato([], 'x'), null);
});

test('/personagem sem site responde com botões, sem menções', async () => {
  await comSite(null, async () => {
    const { i, r } = interacao('**@everyone**', 'naw');
    assert.equal(await handlePersonagem(i), true);
    const [linha] = json(r);
    assert.equal(linha.components.length, 1);
    assert.equal(new URL(linha.components[0].url).searchParams.get('region'), 'naw');
    assert.match(r.content, /América do Norte - Oeste/);
    assert.match(r.content, /\\\*\\\*@everyone\\\*\\\*/);
    assert.deepEqual(r.allowedMentions, { parse: [] });
  });
});

test('/personagem recusa nome vazio e ignora outros comandos', async () => {
  const { i, r } = interacao('  ');
  await handlePersonagem(i);
  assert.ok(r.flags);
  assert.equal(r.deferido, undefined);
  assert.equal(await handlePersonagem({ isChatInputCommand: () => true, commandName: 'sala' }), false);
  assert.equal(personagemCommand.toJSON().options[1].choices.length, 5);
});

test('/personagem mostra o cartão quando acha o personagem', async () => {
  await comSite(SITE, async () => {
    const chamadas = siteFalso();
    const { i, r } = interacao('liion');
    await handlePersonagem(i);
    assert.equal(chamadas.length, 2);
    assert.match(chamadas[0], /^\/api\/aion2\/personagens\?nome=liion&regiao=la$/);
    assert.equal(chamadas[1], `/api/aion2/personagens/la/1406/${encodeURIComponent(ID)}`);
    const e = r.embeds[0].toJSON();
    assert.equal(e.title, 'Liion');
    assert.equal(e.url, `${SITE}${ficha.caminho}`);
    assert.match(e.description, /\*\*Mago\*\* · Nível 45 · Elyos/);
    assert.match(e.description, /Ariel · América do Sul/);
    const campos = Object.fromEntries(e.fields.map((f) => [f.name, f.value]));
    assert.equal(campos['Poder de combate'], '159.760');
    assert.equal(campos['Nível de item'], '2.701');
    assert.equal(campos['Legião'], 'SpacePonies');
    assert.equal(campos.Arma, '+15 Grimório');
    assert.equal(campos.Asa, '+3 Asa do Vento');
    assert.equal(campos.Pet, undefined);
    assert.equal(e.thumbnail.url, ficha.imagem);
  assert.equal(e.color, 0xd4a94a);
    const [botoes] = json(r);
    assert.deepEqual(botoes.components.map((b) => b.label), ['Ficha completa', 'Busca oficial']);
  });
});

test('/personagem com vários do mesmo nome mostra a lista para escolher', async () => {
  await comSite(SITE, async () => {
    const chamadas = siteFalso({ lista: [resumo('Liion'), resumo('Liion', 1001, 'Outro'), resumo('Liionzinho')] });
    const { i, r } = interacao('Liion');
    await handlePersonagem(i);
    assert.equal(chamadas.length, 1);
    assert.match(r.embeds[0].toJSON().description, /3 encontrados em \*\*América do Sul\*\*/);
    const [menu, botoes] = json(r);
    assert.equal(menu.components[0].custom_id, 'personagem:ver:la');
    assert.equal(menu.components[0].options.length, 3);
    assert.equal(menu.components[0].options[1].value, `1001:${ID}`);
    assert.equal(botoes.components[0].label, 'Ver no site');
  });
});

test('/personagem sem resultado ou com o site fora do ar volta para os botões', async () => {
  await comSite(SITE, async () => {
    siteFalso({ lista: [] });
    const a = interacao('Ninguem');
    await handlePersonagem(a.i);
    assert.match(a.r.content, /Nenhum personagem/);
    assert.equal(json(a.r)[0].components.length, 2);

    siteFalso({ buscaStatus: 503 });
    const b = interacao('Liion');
    await handlePersonagem(b.i);
    assert.match(b.r.content, /Não consegui mostrar/);
    assert.equal(b.r.embeds.length, 0);
  });
});

// Escolha na lista: quem pesquisou troca a lista pelo cartão; outra pessoa vê só para si.
const escolhaFalsa = (valor, quem, dono = '1') => {
  const r = { chamadas: [] };
  const linhaDaLista = { components: [{ customId: 'personagem:ver:la', type: 3 }], toJSON() {} };
  return {
    r,
    i: {
      isStringSelectMenu: () => true,
      customId: 'personagem:ver:la',
      values: [valor],
      user: { id: quem },
      message: { interactionMetadata: { user: { id: dono } }, components: [linhaDaLista] },
      reply: (d) => (r.chamadas.push('reply'), Object.assign(r, d)),
      deferUpdate: () => r.chamadas.push('deferUpdate'),
      deferReply: (d) => (r.chamadas.push('deferReply'), Object.assign(r, { deferFlags: d?.flags })),
      editReply: (d) => (r.chamadas.push('editReply'), Object.assign(r, d)),
      followUp: (d) => (r.chamadas.push('followUp'), Object.assign(r, { aviso: d })),
    },
  };
};

test('escolha de outra pessoa mostra o cartão só para ela', async () => {
  await comSite(SITE, async () => {
    siteFalso();
    const { i, r } = escolhaFalsa(`1406:${ID}`, '2');
    assert.equal(await handlePersonagem(i), true);
    assert.deepEqual(r.chamadas, ['deferReply', 'editReply']);
    assert.ok(r.deferFlags);
    assert.equal(r.embeds[0].toJSON().title, 'Liion');
  });
});

test('escolha inválida ou ficha fora do ar avisa sem quebrar', async () => {
  await comSite(SITE, async () => {
    siteFalso();
    const a = escolhaFalsa('abc:%%%', '1');
    await handlePersonagem(a.i);
    assert.deepEqual(a.r.chamadas, ['reply']);
    assert.match(a.r.content, /não vale mais/);

    siteFalso({ fichaStatus: 502 });
    const b = escolhaFalsa(`1406:${ID}`, '1');
    await handlePersonagem(b.i);
    assert.deepEqual(b.r.chamadas, ['deferUpdate', 'followUp']);
    assert.match(b.r.aviso.content, /Não consegui/);
  });
});

test('/personagem com raça busca só daquele lado e leva a raça para os links', async () => {
  await comSite(SITE, async () => {
    const chamadas = siteFalso({ lista: [resumo('Liionzao'), resumo('Liionzinho')] });
    const { i, r } = interacao('Liion', null, '2');
    await handlePersonagem(i);
    assert.equal(new URL(chamadas[0], SITE).searchParams.get('raca'), '2');
    assert.match(r.embeds[0].toJSON().description, /em \*\*América do Sul\*\* · só Asmodianos/);
    const botoes = json(r).at(-1).components;
    assert.equal(new URL(botoes[0].url).searchParams.get('raca'), '2');
    assert.equal(new URL(botoes[1].url).searchParams.get('race'), '2');
  });
  await comSite(SITE, async () => {
    const chamadas = siteFalso({ lista: [] });
    const { i, r } = interacao('Ninguem', 'eu', 'x');
    await handlePersonagem(i);
    assert.equal(new URL(chamadas[0], SITE).searchParams.get('raca'), null);
    assert.equal(new URL(json(r)[0].components[1].url).searchParams.get('race'), 'all');
  });
  const opcao = personagemCommand.toJSON().options.find((o) => o.name === 'raca');
  assert.deepEqual(opcao.choices.map((c) => c.value), ['1', '2']);
  assert.equal(opcao.required ?? false, false);
});

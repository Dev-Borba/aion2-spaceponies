import test from 'node:test';
import assert from 'node:assert/strict';
import { enderecoDoSite, handlePersonagem, lerNome, linkBuscaOficial, linkDoSite } from '../src/modules/aion2/characters/character-search.js';
import { personagemCommand } from '../src/commands/personagem-definition.js';

const interacao = (nome, regiao = null) => {
  const r = {};
  return {
    r,
    i: {
      isChatInputCommand: () => true,
      commandName: 'personagem',
      options: { getString: (k) => (k === 'nome' ? nome : regiao) },
      reply: (d) => Object.assign(r, d),
    },
  };
};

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

test('/personagem responde com botão de link e sem menções', async () => {
  const { i, r } = interacao('**@everyone**', 'naw');
  assert.equal(await handlePersonagem(i), true);
  const botao = r.components[0].toJSON().components[0];
  assert.equal(new URL(botao.url).searchParams.get('region'), 'naw');
  assert.match(r.content, /América do Norte - Oeste/);
  assert.match(r.content, /\\\*\\\*@everyone\\\*\\\*/);
  assert.deepEqual(r.allowedMentions, { parse: [] });
});

test('/personagem recusa nome vazio e ignora outros comandos', async () => {
  const { i, r } = interacao('  ');
  await handlePersonagem(i);
  assert.ok(r.flags);
  assert.equal(await handlePersonagem({ isChatInputCommand: () => true, commandName: 'sala' }), false);
  assert.equal(personagemCommand.toJSON().options[1].choices.length, 5);
});

test('link do site usa PORTAL_URL só se for https', () => {
  assert.equal(enderecoDoSite('https://exemplo.com.br/qualquer'), 'https://exemplo.com.br');
  assert.equal(enderecoDoSite('http://exemplo.com.br'), null);
  assert.equal(enderecoDoSite(''), null);
  const u = new URL(linkDoSite('Liion', 'eu', 'https://exemplo.com.br'));
  assert.equal(u.pathname, '/aion2/personagens');
  assert.equal(u.searchParams.get('nome'), 'Liion');
  assert.equal(u.searchParams.get('regiao'), 'eu');
  assert.equal(linkDoSite('Liion', 'la', null), null);
});

test('/personagem com PORTAL_URL mostra o botão do site primeiro', async () => {
  const antes = process.env.PORTAL_URL;
  process.env.PORTAL_URL = 'https://exemplo.com.br';
  try {
    const { i, r } = interacao('Liion');
    await handlePersonagem(i);
    const [site, oficial] = r.components[0].toJSON().components;
    assert.equal(new URL(site.url).origin, 'https://exemplo.com.br');
    assert.equal(new URL(oficial.url).hostname, 'aion2.plaync.com');
  } finally {
    if (antes === undefined) delete process.env.PORTAL_URL;
    else process.env.PORTAL_URL = antes;
  }
});

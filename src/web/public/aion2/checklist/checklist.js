'use strict';

const key = 'mabel.aion2.checklist.v1';
const $ = id => document.getElementById(id);
const el = (tag, text = '') => Object.assign(document.createElement(tag), {textContent: text});
const uid = () => crypto.randomUUID();
const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', hourCycle: 'h23'
});

function cycles(date = new Date()) {
  const p = Object.fromEntries(formatter.formatToParts(date).map(x => [x.type, Number(x.value)]));
  const day = new Date(Date.UTC(p.year, p.month - 1, p.day - (p.hour < 4 ? 1 : 0)));
  const daily = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 4) % 7);
  return {daily, weekly: day.toISOString().slice(0, 10)};
}

let state = {active: null, people: []};
let lastDay = '';

function restore() {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) { state = {active: null, people: []}; return; }
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved.people)) throw new Error();
    state = saved;
  } catch {
    $('notice').textContent = 'Não foi possível carregar o progresso salvo neste navegador.';
  }
}

function save() {
  try { localStorage.setItem(key, JSON.stringify(state)); }
  catch { $('notice').textContent = 'O navegador não permitiu salvar. O progresso ficará apenas nesta aba.'; }
}

function mabelPortrait(person) {
  const box = el('span', Array.from(person.name || '')[0] || '✦');
  box.className = 'mabel-portrait';
  box.setAttribute('aria-hidden', 'true');
  if (!person.portraitPath) return box;

  let url;
  try {
    url = new URL(person.portraitPath, 'https://profileimg.plaync.com');
    if (url.origin !== 'https://profileimg.plaync.com' ||
        !url.pathname.startsWith('/game_profile_images/aion2global/')) return box;
  } catch { return box; }

  const img = document.createElement('img');
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  img.onload = () => box.replaceChildren(img);
  img.src = url.href;
  return box;
}

// Catálogo da Mabel. IDs estáveis mantêm as marcações separadas dos textos.
const mabelCatalog = {
  duty:       ['Missões de Dever', '5× por dia'],
  nightmare:  ['Masmorras do Pesadelo', '2× por dia'],
  abyssFarm:  ['Farm no Abismo', '7 horas'],
  energy:     ['Comprar energia na Loja VIP', ''],
  craft:      ['Conversão de Matéria', ''],
  dailyDg:    ['Masmorras Diárias', '14× por semana'],
  arena:      ['Recompensas de Campo de Batalha e Arena', '3×'],
  rite:       ['Rito de Ascensão', '3× por semana'],
  sanctuary:  ['Santuário', ''],
  shugo:      ['Shugo Festa', '2×'],
  dungeonEn:  ['Gastar Energia de Masmorras', '+120/dia · até 120/840 acumulados'],
  abyssShop:  ['Loja do Abismo', 'Pedra de Mana e Pedra Vital de JvJ'],
  dreamShop:  ['Loja do Pesadelo', 'Códice da Alma e Códice da Alma: Redefinição'],
  orders:     ['Comprar Missões de Dever / Ordem', 'Pergaminhos de Comando da Cidade Principal e do Abismo'],
  supplies:   ['Pedidos de Suprimentos semanais', ''],
  corridors:  ['Corredores do Abismo', ''],
  siege:      ['Cerco de Artefato', ''],
  bosses:     ['Chefes de Mundo', '1×'],
  od:         ['Energia de Od', '4× · Loja da Associação Brisa'],
  expedition: ['Masmorras de Expedição', 'Gastar energia acumulada']
};

const mabelBoards = {
  main: [
    ['Diárias / frequentes', 'daily', ['duty','nightmare','abyssFarm']],
    ['Semanais', 'weekly', ['energy','craft','dailyDg','arena','rite','sanctuary','shugo','dungeonEn']],
    ['Lojas e encomendas', 'weekly', ['abyssShop','dreamShop','orders','supplies']],
    ['Eventos do Abismo e mundo', 'weekly', ['corridors','siege','bosses']]
  ],
  alt: [
    ['Diárias / frequentes', 'daily', ['nightmare','abyssFarm']],
    ['Semanais', 'weekly', ['energy','craft','od','rite','expedition','sanctuary','corridors','abyssShop']]
  ]
};

function removePinnedCharacter(person) {
  const label = [person.name,person.server].filter(Boolean).join(' · ');
  if (!confirm(`Remover ${label} do checklist deste navegador?\n\nAs marcações desse personagem serão apagadas. Você poderá fixá-lo novamente pela busca.`)) return;

  state.people = state.people.filter(p => p.id !== person.id);
  if (!state.people.some(p => p.id === state.mabelMain)) {
    state.mabelMain = state.people[0]?.id ?? null;
  }
  if (!state.people.some(p => p.id === state.active)) {
    state.active = state.mabelMain;
  }

  $('notice').textContent = `${label} removido do checklist.`;
  save();
  draw();
  (state.people.length ? $('who') : $('region'))?.focus();
}

function mabelFixedBoard(person, main, cycle) {
  const groups = mabelBoards[main ? 'main' : 'alt'];
  const marks = person.mabelMarks || {};
  const active = person.id === state.active;
  const card = el('article');
  card.className = 'fixed-board' + (main ? ' is-main' : '') + (active ? ' is-active' : '');

  const head = el('div'); head.className = 'fb-head';
  const identity = el('div'); identity.className = 'routine-identity';
  const title = el('div');
  title.append(el('small', main ? '✦ PRINCIPAL' : '✧ ALT'), el('h2', person.name));
  title.append(el('span', [person.server, person.level != null ? 'Nível ' + person.level : '']
    .filter(Boolean).join(' · ')));
  identity.append(mabelPortrait(person), title);
  head.append(identity);
  if (!main) {
    const promote = el('button','Tornar principal');
    promote.type = 'button'; promote.className = 'fb-secondary';
    promote.onclick = () => {
      state.mabelMain = person.id;
      state.active = person.id;
      save(); draw();
      $('notice').textContent = `${person.name} agora usa a rotina principal.`;
    };
    head.append(promote);
  }
  card.append(head);

  const all = groups.flatMap(([, period, ids]) => ids.map(id => [period,id]));
  const total = all.length;
  const done = all.filter(([period,id]) => marks[id] === cycle[period]).length;
  const counter = el('div'); counter.className = 'fb-count';
  counter.append(el('strong',`${done} de ${total} feitas`),el('span',`${Math.round(done*100/total)}%`));
  const bar = el('progress'); bar.max = total; bar.value = done;
  bar.setAttribute('aria-label','Progresso de ' + person.name);
  card.append(counter,bar);

  const craftTarget = person.mabelCraftTarget ?? (main ? 20 : 4);
  for (const [group,period,ids] of groups) {
    const section = el('section'); section.className = 'fb-group';
    const heading = el('h3',group);
    if (main && group === 'Eventos do Abismo e mundo') heading.append(el('small','Opcionais'));
    section.append(heading);
    for (const id of ids) {
      const [name,baseHint] = mabelCatalog[id];
      let hint = baseHint;
      if (id === 'craft') hint = `${craftTarget}×`;
      if (id === 'corridors') hint = main ? '3×' : '1–3×';
      if (id === 'energy' && main) hint = 'Loja VIP / Loja de Assinante';
      if (id === 'abyssShop' && main) hint += ' · Pedra de Amplificação de Potencial e medalhas';
      const row = el('label'); row.className = 'fb-task';
      const checkbox = el('input'); checkbox.type = 'checkbox';
      checkbox.checked = marks[id] === cycle[period];
      checkbox.id = `fb-${person.id}-${id}`;
      checkbox.onchange = () => {
        person.mabelMarks ??= {};
        if (checkbox.checked) person.mabelMarks[id] = cycles()[period];
        else delete person.mabelMarks[id];
        save(); draw(); document.getElementById(checkbox.id)?.focus();
      };
      const text = el('span');
      text.append(el('strong',name));
      if (hint) text.append(el('small',hint));
      row.append(checkbox,text); section.append(row);
    }
    card.append(section);
  }

  const foot = el('div'); foot.className = 'fb-foot';
  const craft = el('label','Meta de crafting');
  const input = el('input'); input.type = 'number'; input.min = '1'; input.max = '999';
  input.value = craftTarget;
  input.id = `craft-${person.id}`; craft.htmlFor = input.id;
  input.onchange = () => {
    const n = Number(input.value);
    if (!Number.isInteger(n) || n < 1 || n > 999) { input.value = craftTarget; return; }
    person.mabelCraftTarget = n; save(); draw();
    document.getElementById(input.id)?.focus();
  };
  craft.append(input);
  const clear = el('button','Desmarcar'); clear.type = 'button';
  clear.className = 'fb-secondary'; clear.disabled = done === 0;
  clear.onclick = () => {
    if (!confirm(`Desmarcar as ${done} atividades concluídas neste painel de ${person.name}?`)) return;
    for (const [period,id] of all) {
      if (person.mabelMarks?.[id] === cycle[period]) delete person.mabelMarks[id];
    }
    save(); draw();
  };
  const remove = el('button','Remover do checklist');
  remove.type = 'button';
  remove.className = 'fb-secondary fb-remove';
  remove.setAttribute('aria-label','Remover ' + person.name + ' do checklist');
  remove.onclick = () => removePinnedCharacter(person);

  const actions = el('div');
  actions.className = 'fb-actions';
  actions.append(clear,remove);
  foot.append(craft,actions);
  card.append(foot);
  return card;
}

function draw() {
  const cycle = cycles(); lastDay = cycle.daily;
  const who = $('who');
  who.replaceChildren(...state.people.map(p =>
    new Option(p.server ? `${p.name} · ${p.server}` : p.name,p.id)));
  if (!state.people.length) who.add(new Option('Nenhum personagem selecionado',''));
  who.disabled = !state.people.length;
  who.value = state.active || '';

  const boards = $('boards'); boards.replaceChildren();
  if (!state.people.length) {
    const empty = el('section'); empty.className = 'empty';
    empty.append(el('small','PRIMEIRO PASSO'),el('h2','Escolha seu primeiro personagem'),
      el('p','Busque por região, servidor e nome. A Mabel monta a rotina assim que você selecionar o personagem.'));
    boards.append(empty); return;
  }
  const main = state.people.find(p => p.id === state.mabelMain) || state.people[0];
  if (state.mabelMain !== main.id) { state.mabelMain = main.id; save(); }
  const ordered = [main,...state.people.filter(p => p.id !== main.id)];
  for (const person of ordered) {
    const card = mabelFixedBoard(person,person.id === main.id,cycle);
    card.id = 'board-' + person.id;
    boards.append(card);
  }
}

const searchForm = $('create');
const region = $('region');
const serverBox = $('game-server');
const nickname = $('name');
const searchButton = $('search-button');
const retry = $('retry-servers');
const message = $('finder-message');
const results = $('finder-results');
let version = 0;
let busy = false;

function controls() {
  nickname.disabled = !serverBox.value;
  searchButton.disabled = !serverBox.value || !nickname.value.trim() || busy;
}
function clearResults() {
  ++version;
  busy = false;
  results.replaceChildren();
  message.textContent = '';
  controls();
}
async function query(path, params) {
  const res = await fetch(path + '?' + new URLSearchParams(params), {
    signal:AbortSignal.timeout(22000)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Consulta indisponível.');
  return data;
}
async function loadServers() {
  clearResults();
  const ticket = version;
  const selected = region.value;
  retry.hidden = true;
  serverBox.disabled = true;
  serverBox.replaceChildren(new Option(selected ? 'Carregando servidores…' : 'Escolha a região primeiro',''));
  nickname.value = '';
  controls();
  if (!selected) return;
  try {
    const {servers} = await query('/api/aion2/servidores',{regiao:selected});
    if (ticket !== version) return;
    serverBox.replaceChildren(new Option(servers.length ? 'Escolha o servidor' : 'Nenhum servidor disponível',''));
    for (const s of servers) serverBox.add(new Option(s.name,s.id));
    serverBox.disabled = !servers.length;
    if (!servers.length) message.textContent = 'A PlayNC não listou servidores para essa região.';
  } catch {
    if (ticket !== version) return;
    serverBox.replaceChildren(new Option('Servidores indisponíveis',''));
    message.textContent = 'Não foi possível carregar os servidores dessa região.';
    retry.hidden = false;
  }
}
region.onchange = loadServers;
retry.onclick = loadServers;
serverBox.onchange = () => {
  nickname.value = '';
  clearResults();
  if (serverBox.value) nickname.focus();
};
nickname.oninput = clearResults;

searchForm.onsubmit = async e => {
  e.preventDefault();
  if (busy || !serverBox.value || !nickname.value.trim()) return;
  clearResults();
  const ticket = version;
  busy = true; controls();
  message.textContent = 'Consultando a PlayNC…';
  try {
    const {characters} = await query('/api/aion2/personagens',{
      regiao:region.value, servidor:serverBox.value, nome:nickname.value.trim()
    });
    if (ticket !== version) return;
    message.textContent = characters.length
      ? 'Selecione o personagem para abrir o checklist.'
      : 'Nenhum personagem encontrado nesse servidor. Confira o nome ou troque o servidor.';
    for (const c of characters) {
      const card = el('button'); card.type = 'button'; card.className = 'character-card';
      const info = el('span'); info.className = 'character-info';
      info.append(el('strong',c.name),el('span',c.server));
      const level = el('span',c.level == null ? 'Selecionar' : 'Nv. ' + c.level);
      level.className = 'character-level';
      card.append(mabelPortrait(c),info,level);
      card.onclick = () => chooseCharacter(c);
      results.append(card);
    }
  } catch {
    if (ticket === version) message.textContent = 'A consulta falhou. Tente buscar novamente.';
  } finally {
    if (ticket === version) { busy = false; controls(); }
  }
};
function chooseCharacter(c) {
  let person = state.people.find(p => p.playncId === c.id);
  if (!person) {
    const manual = state.people.find(p =>
      !p.playncId && p.name.toLowerCase() === c.name.toLowerCase());
    if (manual && confirm(`Vincular as tarefas de ${manual.name} ao perfil ${c.name} de ${c.server}?\n\nOK: manter as tarefas nesse perfil.\nCancelar: manter o cadastro antigo e criar um checklist separado.`)) {
      person = manual;
    } else {
      person = {id: uid(), name: c.name, daily: [], weekly: []};
      state.people.push(person);
    }
  }
  Object.assign(person, {name: c.name, playncId: c.id, portraitPath: c.portraitPath || person.portraitPath || "", region: c.region, server: c.server, level: c.level});
  state.active = person.id;
  $('notice').textContent = `${c.name} · ${c.server} selecionado.`;
  results.replaceChildren(); message.textContent = '';
  $('name').value = '';
  save(); draw(); $('who').focus();
}


$('who').onchange = e => {
  state.active = e.target.value; save(); draw();
  document.getElementById('board-' + state.active)?.scrollIntoView({block:'start'});
};
window.addEventListener('storage', e => {
  if (e.key === key || e.key === null) { restore(); draw(); }
});
restore();
draw();
setInterval(() => { if (cycles().daily !== lastDay) draw(); }, 1000);
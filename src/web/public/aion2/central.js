const title = document.getElementById('event-title');
const time = document.getElementById('event-time');
const count = document.getElementById('event-count');
const format = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
});

let events = [];
let message = 'Consultando a agenda…';
let busy = false;

function drawNext() {
  const now = Date.now();
  const next = events.find(event => event.at > now);
  const name = next ? next.name : message || 'Nenhum próximo evento disponível.';
  if (title.textContent !== name) title.textContent = name;
  const when = next ? format.format(next.at) + ' · Horário de Brasília' : '';
  if (time.textContent !== when) time.textContent = when;
  if (!next) {
    count.textContent = '';
    return;
  }
  const seconds = Math.ceil((next.at - now) / 1000);
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor(seconds / 60) % 60;
  count.textContent = 'Começa em ' + (hours ? hours + 'h ' : '') +
    mins + 'min ' + (seconds % 60) + 's';
}

async function refreshNext() {
  if (busy || document.hidden) return;
  busy = true;
  try {
    const response = await fetch('/api/aion2/agenda', {
      cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (!Array.isArray(data.events)) throw new Error();
    events = data.state === 'ready'
      ? data.events.map(e => ({ name: e.name, at: Date.parse(e.startsAt) }))
          .filter(e => typeof e.name === 'string' && Number.isFinite(e.at))
          .sort((a, b) => a.at - b.at)
      : [];
    message = data.state === 'stale' ? 'Aguardando atualização do cronograma.'
      : data.state === 'empty' ? 'Aguardando o primeiro cronograma da região SA.'
      : 'Nenhum próximo evento disponível.';
  } catch {
    events = [];
    message = 'Não foi possível consultar os horários agora.';
  } finally {
    busy = false;
    drawNext();
  }
}
refreshNext();
setInterval(() => { if (!document.hidden) drawNext(); }, 1000);
setInterval(refreshNext, 30000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshNext();
});

// Menu da Central AION 2 em telas pequenas.
const sidebarAion = document.getElementById('aion-sidebar');
const toggleAion = document.getElementById('as-toggle');
const mobileAion = window.matchMedia('(max-width: 800px)');

function setMenuAion(open) {
  sidebarAion.classList.toggle('as-open', open);
  toggleAion.setAttribute('aria-expanded', String(open));
  toggleAion.textContent = open ? '✕ Fechar' : '☰ Menu';
}

toggleAion.addEventListener('click', () => {
  setMenuAion(toggleAion.getAttribute('aria-expanded') !== 'true');
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && toggleAion.getAttribute('aria-expanded') === 'true') {
    setMenuAion(false);
    toggleAion.focus();
  }
});
mobileAion.addEventListener('change', () => setMenuAion(false));


// Mostra no Hub os personagens já fixados no Checklist da Mabel.
(() => {
  const key = 'mabel.aion2.checklist.v1';
  const title = document.getElementById('mb-party-title');
  const note = document.getElementById('mb-party-note');
  const list = document.getElementById('mb-party-list');
  const link = document.getElementById('mb-party-link');
  if (!title || !note || !list || !link) return;

  function renderParty() {
    list.replaceChildren();
    list.hidden = true;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key) || '{}'); }
    catch {
      title.textContent = 'Meu grupo';
      note.textContent = 'Abra o checklist para consultar seus personagens.';
      link.firstChild.textContent = 'Abrir checklist ';
      return;
    }
    const people = Array.isArray(saved?.people)
      ? saved.people.filter(p => p && typeof p.name === 'string') : [];
    if (!people.length) {
      title.textContent = 'Monte seu grupo';
      note.textContent = 'Busque seu personagem por região e servidor para começar o checklist.';
      link.firstChild.textContent = 'Escolher personagem ';
      return;
    }
    const main = people.find(p => p.id === saved.mabelMain) || people[0];
    const ordered = [main,...people.filter(p => p !== main)];
    title.textContent = 'Meu grupo';
    note.textContent = `${people.length} ${people.length === 1 ? 'personagem fixado' : 'personagens fixados'} neste navegador.`;
    for (const p of ordered.slice(0,3)) {
      const chip = document.createElement('li');
      chip.textContent = (p === main ? '✦ ' : '') + p.name + (p.server ? ' · ' + p.server : '');
      if (p === main) chip.setAttribute('aria-label','Principal: ' + chip.textContent.slice(2));
      list.append(chip);
    }
    if (people.length > 3) {
      const more = document.createElement('li');
      more.textContent = '+' + (people.length - 3);
      list.append(more);
    }
    list.hidden = false;
    link.firstChild.textContent = 'Continuar checklist ';
  }

  renderParty();
  window.addEventListener('pageshow',renderParty);
  window.addEventListener('storage',e => {
    if (e.key === key || e.key === null) renderParty();
  });
})();
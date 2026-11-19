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

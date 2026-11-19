const el = id => document.getElementById(id);
const format = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short',
});
let events = [], statusText = '', lastKey = '', busy = false;

function render() {
  const now = Date.now();
  const upcoming = events.filter(e => Date.parse(e.startsAt) > now);
  const first = upcoming[0];
  el('card').hidden = !first;
  el('others').hidden = upcoming.length < 2;
  const notice = statusText || (first ? '' : 'Nenhum próximo horário disponível.');
  if (el('notice').textContent !== notice) el('notice').textContent = notice;

  const key = JSON.stringify(upcoming);
  if (lastKey !== key) {
    lastKey = key;
    if (first) {
      el('name').textContent = first.name;
      el('time').textContent = format.format(new Date(first.startsAt));
    }
    el('list').replaceChildren(...upcoming.slice(1).map(e => {
      const li = document.createElement('li');
      const name = document.createElement('strong');
      const time = document.createElement('time');
      name.textContent = e.name;
      time.dateTime = e.startsAt;
      time.textContent = format.format(new Date(e.startsAt));
      li.append(name, time);
      return li;
    }));
  }
  if (first) {
    const s = Math.ceil((Date.parse(first.startsAt) - now) / 1000);
    el('remaining').textContent =
      `Começa em ${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}min ${s % 60}s`;
  }
}

async function refresh() {
  if (busy) return;
  busy = true;
  try {
    const res = await fetch('/api/aion2/agenda', {
      cache: 'no-store', signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    events = data.events;
    statusText = data.state === 'stale'
      ? 'Cronograma desatualizado. Aguardando nova sincronização.'
      : data.state === 'empty' ? 'Aguardando o primeiro cronograma da região SA.' : '';
    el('updated').textContent = data.updatedAt
      ? 'Última sincronização: ' + format.format(new Date(data.updatedAt)) : '';
  } catch {
    events = [];
    statusText = 'Não foi possível consultar a agenda. Nova tentativa em instantes.';
    el('updated').textContent = '';
  } finally {
    busy = false;
    render();
  }
}
statusText = 'Consultando o cronograma…';
refresh();
setInterval(render, 1000);
setInterval(refresh, 30000);

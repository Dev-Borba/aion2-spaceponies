const $ = id => document.getElementById(id);
const clock = zone => new Intl.DateTimeFormat('pt-BR', {
  ...(zone ? { timeZone: zone } : {}), hour: '2-digit', minute: '2-digit',
  second: '2-digit', hourCycle: 'h23',
});
const saClock = clock('America/Sao_Paulo');
const localClock = clock();
const when = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short', day: '2-digit', month: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const syncFormat = new Intl.DateTimeFormat('pt-BR', {
  dateStyle:'short', timeStyle:'short',
});
$('local-zone').textContent = localClock.resolvedOptions().timeZone;
const resetIds = new Set(['daily-reset', 'weekly-reset']);
const prefKey = 'mabel.aion2.timers.alerts.v1';
let enabled = new Set();
try {
  const saved = JSON.parse(localStorage.getItem(prefKey) || '[]');
  if (Array.isArray(saved)) enabled = new Set(saved.filter(x => typeof x === 'string'));
} catch {}
const notified = new Set();
let entries = [], nodes = [], signature = null, busy = false;
let state = 'loading';

function node(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function duration(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(s / 86400), hours = Math.floor(s / 3600) % 24;
  const mins = Math.floor(s / 60) % 60;
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${String(mins).padStart(2,'0')}min`;
  return `${String(mins).padStart(2,'0')}:${String(s % 60).padStart(2,'0')}`;
}
function paintBell(button, event) {
  const on = enabled.has(event.id);
  button.setAttribute('aria-pressed', String(on));
  const label = (on ? 'Desativar' : 'Ativar') + ' aviso: ' + event.name;
  button.title = label;
  button.setAttribute('aria-label', label);
}
function bell(event) {
  const button = node('button','mt-bell');
  button.type = 'button';
  button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 16c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7v1H5z"/><path d="M10 20a2.4 2.4 0 0 0 4 0"/></svg>';
  paintBell(button,event);
  button.addEventListener('click', async () => {
    const turningOn = !enabled.has(event.id);
    if (turningOn) enabled.add(event.id); else enabled.delete(event.id);
    paintBell(button,event);
    try { localStorage.setItem(prefKey, JSON.stringify([...enabled])); } catch {}
    $('alert-status').textContent = turningOn
      ? `Aviso ativado para ${event.name}. Mantenha a página aberta.`
      : `Aviso desativado para ${event.name}.`;
    if (turningOn && 'Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
    if (turningOn && enabled.has(event.id) &&
        (!('Notification' in window) || Notification.permission !== 'granted')) {
      $('alert-status').textContent = 'Aviso ativado nesta página. As notificações do sistema estão desativadas.';
    }
  });
  return button;
}
function makeCard(event) {
  const reset = resetIds.has(event.id);
  const card = node('article', reset ? 'mt-card mt-reset' : 'mt-card');
  const head = node('div','mt-card-head');
  const split = /^(\p{Extended_Pictographic}\uFE0F?)\s+(.+)$/u.exec(event.name);
  const icon = node('span','mt-icon',split?.[1] || (reset ? '↻' : '✦'));
  icon.setAttribute('aria-hidden','true');
  const copy = node('div','mt-copy');
  const date = node('time','mt-when',when.format(event.at));
  date.dateTime = new Date(event.at).toISOString();
  copy.append(node('h4','mt-name',split?.[2] || event.name), date);
  head.append(icon,copy);
  const counter = node('strong','mt-count');
  if (reset) {
    card.append(head,counter);
  } else {
    head.append(bell(event));
    const foot = node('div','mt-card-foot');
    foot.append(node('small','', 'Começa em'),counter);
    card.append(head,foot);
  }
  (reset ? $('resets') : $('events')).append(card);
  return { event,counter };
}
function tick() {
  const now = Date.now();
  $('server-clock').textContent = saClock.format(now);
  $('local-clock').textContent = localClock.format(now);
  const future = entries.filter(e => e.at > now);
  const key = JSON.stringify(future);
  if (signature !== key) {
    signature = key;
    $('resets').replaceChildren();
    $('events').replaceChildren();
    nodes = future.map(makeCard);
    $('reset-section').hidden = !$('resets').childElementCount;
    $('event-section').hidden = !$('events').childElementCount;
  }
  if (state === 'ready') {
    $('status').textContent = future.length ? '' : 'Nenhum próximo horário disponível.';
  }
  const messages = [];
  for (const {event,counter} of nodes) {
    const left = event.at - now;
    counter.textContent = duration(left);
    const occurrence = `${event.id}:${event.at}`;
    if (enabled.has(event.id) && left <= 300000 && !notified.has(occurrence)) {
      notified.add(occurrence);
      const message = `${event.name} começa em ${duration(left)}.`;
      messages.push(message);
      if ('Notification' in window && Notification.permission === 'granted') {
        try { new Notification('Mabel · AION 2', {body:message, tag:occurrence}); } catch {}
      }
    }
  }
  if (messages.length) $('alert-status').textContent = messages.join(' ');
}
async function refresh() {
  if (busy) return;
  busy = true;
  try {
    const res = await fetch('/api/aion2/agenda', {
      cache:'no-store', signal:AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    if (!Array.isArray(data.events)) throw new Error();
    state = data.state;
    entries = state === 'ready' ? data.events
      .map(e => ({id:e.id, name:e.name, at:Date.parse(e.startsAt)}))
      .filter(e => typeof e.id === 'string' && typeof e.name === 'string' && Number.isFinite(e.at))
      .sort((a,b) => a.at-b.at) : [];
    $('status').textContent = state === 'stale' ? 'Cronograma desatualizado. Aguardando sincronização.'
      : state === 'empty' ? 'Aguardando o primeiro cronograma da região SA.' : '';
    $('sync').textContent = data.updatedAt ? 'Última sincronização: ' + syncFormat.format(new Date(data.updatedAt)) : '';
  } catch {
    state = 'error'; entries = [];
    $('status').textContent = 'Não foi possível consultar os horários. Vamos tentar novamente em instantes.';
    $('sync').textContent = '';
  } finally {
    busy = false;
    tick();
  }
}
tick();
refresh();
setInterval(tick,1000);
setInterval(refresh,30000);
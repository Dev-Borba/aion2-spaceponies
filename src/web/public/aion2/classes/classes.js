(() => {
  const classes = [
    ['Gladiator','Combate corpo a corpo'],
    ['Templar','Defesa e linha de frente'],
    ['Assassin','Ataques rápidos de perto'],
    ['Ranger','Ataques à distância'],
    ['Chanter','Suporte e combate próximo'],
    ['Cleric','Cura e suporte'],
    ['Sorcerer','Magia à distância'],
    ['Spiritmaster','Magia e invocações']
  ];

  const key = 'mabel.aion2.builds.v1';
  const $ = id => document.getElementById(id);
  const el = (tag,text) => Object.assign(document.createElement(tag),{textContent:text ?? ''});
  let active = classes[0][0], editing = null, builds = [], dirty = false, readable = true;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error();
      builds = parsed;
    }
  } catch {
    readable = false;
    $('cb-status').textContent = 'Não foi possível ler as builds salvas. Recarregue antes de fazer alterações.';
  }

  function persist(next) {
    if (!readable) return false;
    try {
      localStorage.setItem(key,JSON.stringify(next));
      builds = next;
      return true;
    } catch {
      $('cb-status').textContent = 'Não foi possível salvar neste navegador. Sua edição continua aberta.';
      return false;
    }
  }
  function canLeave() {
    return !dirty || confirm('Descartar as alterações desta build?');
  }
  function closeForm() {
    editing = null; dirty = false;
    $('build-form').reset(); $('build-form').hidden = true;
    $('new-build').hidden = false;
  }
  function openForm(build) {
    if (!canLeave()) return;
    editing = build?.id ?? null; dirty = false;
    $('form-title').textContent = build ? 'Editar build' : 'Nova build de ' + active;
    $('build-name').value = build?.name ?? '';
    $('build-mode').value = build?.mode ?? 'PvE';
    $('build-notes').value = build?.notes ?? '';
    $('build-form').hidden = false; $('new-build').hidden = true;
    $('build-name').focus();
  }
  function action(label,fn) {
    const b = el('button',label); b.type = 'button'; b.className = 'cb-secondary';
    b.onclick = fn; b.disabled = !readable; return b;
  }
  function draw() {
    $('class-title').textContent = active;
    const entries = builds.filter(b => b.className === active);
    $('class-desc').textContent = entries.length
      ? `${entries.length} ${entries.length === 1 ? 'build salva' : 'builds salvas'} para esta classe.`
      : 'Você ainda não tem builds desta classe. Crie a primeira para guardar sua configuração.';
    const list = $('build-list'); list.replaceChildren();
    for (const b of entries) {
      const card = el('article'); card.className = 'cb-entry';
      card.append(el('small',b.mode),el('h3',b.name));
      if (b.notes) card.append(el('p',b.notes));
      const row = el('div'); row.className = 'cb-actions';
      row.append(action('Editar',()=>openForm(b)),action('Excluir',()=>{
        if (!confirm(`Excluir a build “${b.name}” de ${active}?`)) return;
        if (!persist(builds.filter(x=>x.id !== b.id))) return;
        if (editing === b.id) closeForm();
        draw(); $('cb-status').textContent = 'Build excluída.';
      }));
      card.append(row); list.append(card);
    }
    $('new-build').disabled = !readable;
  }
  const requested = new URLSearchParams(location.search).get('classe');
  const selected = classes.find(([name]) => name === requested);
  if (selected) active = selected[0];
  $('caderno').hidden = !selected;
  const menu = document.querySelector('.mb-classes');
  if (menu) {
    menu.open = true;
    if (selected) {
      menu.querySelector('[aria-current]')?.removeAttribute('aria-current');
      menu.querySelector('[data-classe="'+active+'"]')?.setAttribute('aria-current','page');
    }
  }
  window.addEventListener('beforeunload', event => {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  });
  $('new-build').onclick = () => openForm(null);
  $('build-form').oninput = () => { dirty = true; };
  $('cancel').onclick = () => { if (canLeave()) { closeForm(); $('new-build').focus(); } };
  $('build-form').onsubmit = event => {
    event.preventDefault();
    const name = $('build-name').value.trim();
    if (!name) { $('cb-status').textContent = 'Digite um nome para a build.'; $('build-name').focus(); return; }
    const item = {id:editing ?? crypto.randomUUID(),className:active,name,
      mode:$('build-mode').value,notes:$('build-notes').value.trim()};
    const next = editing ? builds.map(b=>b.id === editing ? item : b) : [...builds,item];
    if (!persist(next)) return;
    closeForm(); draw(); $('cb-status').textContent = `Build “${name}” salva.`;
    $('new-build').focus();
  };
  draw();
})();
import { createAutoResponseView } from './auto-response-view.js';

const API = '/api/dashboard/auto-responses';

export async function initializeAutoResponses({
  root,
  guildId,
  onSessionExpired,
}) {
  const view = createAutoResponseView(root);

  let page = null;
  let editing = null;
  let original = '';
  let busy = false;
  let disabled = false;
  let csrfToken = '';

  function notify(message) {
    view.notice.textContent = message;
  }

  function syncControls() {
    const locked = disabled || busy;

    view.refresh.disabled = locked;
    view.create.disabled = locked || !page;
    view.more.disabled = locked || !page?.nextBefore;

    for (const control of view.form.elements) {
      control.disabled = locked;
    }

    view.items.inert = locked;
    root.setAttribute('aria-busy', String(busy));
  }

  function disable() {
    disabled = true;
    csrfToken = '';
    syncControls();
    notify('Sessão encerrada. Entre novamente para continuar.');
  }

  async function run(operation) {
    if (disabled || busy) return;

    busy = true;
    syncControls();

    try {
      await operation();
    } catch (error) {
      if (!disabled) {
        notify(error.message || 'Não foi possível concluir a operação.');
      }
    } finally {
      busy = false;
      syncControls();
    }
  }

  async function request({ id, method = 'GET', body, before } = {}) {
    const path = id ? `${API}/${encodeURIComponent(id)}` : API;
    const url = new URL(path, window.location.origin);

    url.searchParams.set('guild_id', guildId);
    if (before) url.searchParams.set('before', before);

    const options = {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    };

    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.headers['X-CSRF-Token'] = csrfToken;
      options.body = JSON.stringify(body);
    }

    let response;

    try {
      response = await fetch(url, options);
    } catch {
      throw new Error(
        method === 'GET'
          ? 'Não foi possível conectar à Mabel. Tente atualizar a lista.'
          : 'A conexão caiu. Atualize a lista para conferir se a alteração foi salva antes de tentar novamente.',
      );
    }

    if (response.status === 401) {
      disable();
      onSessionExpired?.();
      throw new Error('Sessão expirada.');
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      if (response.status === 409) {
        throw new Error(
          'Essa resposta mudou em outra aba. Atualize a lista e abra a resposta novamente. O texto do editor foi preservado.',
        );
      }

      throw new Error(data?.error || `Falha na solicitação (${response.status}).`);
    }

    if (!data || disabled) {
      throw new Error('Não foi possível ler a resposta da Mabel.');
    }

    if (data.csrfToken) csrfToken = data.csrfToken;
    return data;
  }

  async function load(append = false) {
    const before = append ? page?.nextBefore : null;
    if (append && !before) return;

    const data = await request({ before });
    const rows = new Map();

    if (append) {
      for (const row of page.responses) rows.set(row.id, row);
    }

    for (const row of data.responses) rows.set(row.id, row);

    page = { ...data, responses: [...rows.values()] };
    view.setList(page);
  }

  function canReplaceEditor() {
    if (view.editor.hidden) return true;

    const current = JSON.stringify(view.readSettings());
    return current === original ||
      window.confirm('Descartar as alterações que ainda não foram salvas?');
  }

  function openEditor(row) {
    editing = row.id ? { id: row.id, revision: row.revision } : null;
    view.openEditor(row);
    original = JSON.stringify(view.readSettings());
    notify('');
  }

  function closeEditor() {
    editing = null;
    original = '';
    view.closeEditor();
  }

  view.create.addEventListener('click', () => {
    if (!busy && !disabled && page && canReplaceEditor()) {
      openEditor(page.defaults);
    }
  });

  view.close.addEventListener('click', () => {
    if (!busy && !disabled && canReplaceEditor()) closeEditor();
  });

  view.refresh.addEventListener('click', () => run(async () => {
    await load();
    notify('Lista atualizada.');
  }));

  view.more.addEventListener('click', () => run(async () => {
    await load(true);
    notify('Mais respostas carregadas.');
  }));

  view.items.addEventListener('click', (event) => {
    const target = event.target.closest('button[data-action][data-id]');
    if (!target || busy || disabled || !page) return;

    const row = page.responses.find((item) => item.id === target.dataset.id);
    if (!row) return;

    const menu = target.closest('details');
    if (menu) menu.open = false;

    if (target.dataset.action === 'edit') {
      if (!canReplaceEditor()) return;

      void run(async () => {
        const data = await request({ id: row.id });
        openEditor(data.autoResponse);
      });
      return;
    }

    if (target.dataset.action !== 'delete') return;

    const sameEditor = !view.editor.hidden && editing?.id === row.id;
    const detail = sameEditor
      ? ' As alterações abertas nesse editor também serão descartadas.'
      : '';

    if (!window.confirm(`Excluir a resposta “${row.name}”?${detail}`)) return;

    void run(async () => {
      await request({
        id: row.id,
        method: 'DELETE',
        body: { expectedRevision: row.revision },
      });

      page.responses = page.responses.filter((item) => item.id !== row.id);
      if (sameEditor) closeEditor();
      view.setList(page);
      notify(`Resposta “${row.name}” excluída.`);
    });
  });

  view.form.addEventListener('submit', (event) => {
    event.preventDefault();

    if (busy || disabled || !page || view.editor.hidden) return;
    if (!view.form.reportValidity()) return;

    const settings = view.readSettings();
    const current = editing;

    void run(async () => {
      const data = await request({
        id: current?.id,
        method: current ? 'PATCH' : 'POST',
        body: current
          ? { settings, expectedRevision: current.revision }
          : { settings },
      });

      const saved = data.autoResponse;

      if (current && page.responses.some((row) => row.id === saved.id)) {
        page.responses = page.responses.map((row) =>
          row.id === saved.id ? saved : row,
        );
      } else {
        page.responses = [saved, ...page.responses];
      }

      view.setList(page);
      closeEditor();
      notify(`Resposta “${saved.name}” ${current ? 'atualizada' : 'criada'}.`);
    });
  });

  await run(async () => {
    notify('Carregando respostas automáticas…');
    await load();
    notify('');
  });

  return Object.freeze({ disable });
}
function node(tag, className = '', content) {
  const element = document.createElement(tag);
  element.className = className;

  if (content !== undefined) {
    element.textContent = content;
  }

  return element;
}

function button(label, className) {
  const element = node('button', className, label);
  element.type = 'button';
  return element;
}

function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim();
}

export function createPanelList({
  createLabel = 'Criar painel',
  emptyText = 'Nenhum painel salvo neste servidor.',
  onCreate,
  onEdit,
  onDuplicate,
  onDelete,
  onRefresh,
  onMore,
  onError,
} = {}) {
  const root = node('section', 'mabel-panel-list');
  root.setAttribute('aria-label', 'Lista de painéis');

  const toolbar = node(
    'div',
    'mabel-panel-list__toolbar',
  );

  const searchField = node(
    'div',
    'mabel-panel-list__search-field',
  );

  const searchId = `panel-search-${crypto.randomUUID()}`;

  const searchLabel = node(
    'label',
    'mabel-panel-list__search-label',
    'Buscar nos painéis carregados',
  );

  searchLabel.htmlFor = searchId;

  const search = node(
    'input',
    'mabel-panel-list__search',
  );

  search.id = searchId;
  search.type = 'search';
  search.placeholder = 'Digite o nome do painel ou do canal…';
  search.maxLength = 100;
  search.autocomplete = 'off';

  searchField.append(searchLabel, search);

  const count = node(
    'p',
    'mabel-panel-list__count',
  );

  count.setAttribute('role', 'status');
  count.setAttribute('aria-live', 'polite');

  toolbar.append(searchField, count);

  const create = button(
    '',
    'mabel-panel-list__create',
  );

  const plus = node(
    'span',
    'mabel-panel-list__plus',
    '+',
  );

  plus.setAttribute('aria-hidden', 'true');

  create.append(
    plus,
    node('span', '', createLabel),
  );

  const items = node(
    'div',
    'mabel-panel-list__items',
  );

  const footer = node(
    'div',
    'mabel-panel-list__footer',
  );

  const more = button(
    'Carregar mais',
    'button button-outline',
  );

  const refresh = button(
    'Atualizar lista',
    'button button-outline',
  );

  more.hidden = true;

  footer.append(more, refresh);

  const errorBox = node(
    'p',
    'dashboard-notice dashboard-notice-error',
  );

  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;

  root.append(
    toolbar,
    create,
    errorBox,
    items,
    footer,
  );

  let panels = [];
  let channels = new Map();
  let destroyed = false;

  const state = {
    disabled: true,
    busy: false,
    editorOpen: false,
    nextBefore: null,
  };

  function blocked() {
    return (
      destroyed ||
      state.disabled ||
      state.busy ||
      state.editorOpen
    );
  }

  function closeMenus(except = null) {
    for (const menu of items.querySelectorAll('details[open]')) {
      if (menu !== except) {
        menu.open = false;
      }
    }
  }

  function reportError(error) {
    if (destroyed) return;

    errorBox.textContent =
      error?.message ??
      'Não foi possível concluir esta ação.';

    errorBox.hidden = false;

    if (typeof onError === 'function') {
      onError(error);
    }
  }

  async function run(callback, ...args) {
    if (blocked() || typeof callback !== 'function') {
      return;
    }

    closeMenus();
    errorBox.hidden = true;

    try {
      await callback(...args);
    } catch (error) {
      reportError(error);
    }
  }

  function channelText(panel) {
    if (!panel.publishChannelId) {
      return 'Canal não escolhido';
    }

    const channel = channels.get(panel.publishChannelId);

    return channel
      ? `em # ${channel.name}`
      : 'Canal indisponível';
  }

  function action(label, callback, panel, danger = false) {
    const control = button(
      label,
      'mabel-panel-list__menu-action' +
      (
        danger
          ? ' mabel-panel-list__menu-action--danger'
          : ''
      ),
    );

    control.disabled = blocked();

    control.addEventListener('click', () => {
      void run(callback, panel);
    });

    return control;
  }

  function createRow(panel) {
    const row = node(
      'article',
      'mabel-panel-list__row',
    );

    const info = node(
      'div',
      'mabel-panel-list__info',
    );

    const editable =
      panel.state === 'draft' &&
      typeof onEdit === 'function';

    const name = editable
      ? button(
          panel.name,
          'mabel-panel-list__name',
        )
      : node(
          'span',
          'mabel-panel-list__name',
          panel.name,
        );

    if (editable) {
      name.disabled = blocked();

      name.addEventListener('click', () => {
        void run(onEdit, panel);
      });
    }

    const channel = node(
      'span',
      'mabel-panel-list__channel',
      channelText(panel),
    );

    const states = {
      draft: 'Rascunho',
      published: 'Publicado',
      archived: 'Arquivado',
    };

    const badge = node(
      'span',
      'mabel-panel-list__badge',
      states[panel.state] ?? 'Status desconhecido',
    );

    badge.dataset.state = panel.state;

    info.append(name, channel, badge);
    row.append(info);

    if (panel.state !== 'draft') {
      return row;
    }

    const unpublished =
      panel.publishedChannelId == null &&
      panel.publishedMessageId == null;

    const hasDuplicate =
      unpublished &&
      typeof onDuplicate === 'function';

    const hasDelete =
      unpublished &&
      typeof onDelete === 'function';

    if (!editable && !hasDuplicate && !hasDelete) {
      return row;
    }

    const menu = node(
      'details',
      'mabel-panel-list__menu',
    );

    const trigger = node(
      'summary',
      'mabel-panel-list__menu-trigger',
      '⋯',
    );

    trigger.setAttribute(
      'aria-label',
      `Ações do painel ${panel.name}`,
    );

    trigger.setAttribute(
      'aria-disabled',
      String(blocked()),
    );

    trigger.tabIndex = blocked() ? -1 : 0;

    trigger.addEventListener('click', (event) => {
      if (blocked()) {
        event.preventDefault();
        return;
      }

      closeMenus(menu);
    });

    const content = node(
      'div',
      'mabel-panel-list__menu-content',
    );

    if (editable) {
      content.append(
        action('Editar painel', onEdit, panel),
      );
    }

    if (hasDuplicate) {
      content.append(
        action('Duplicar painel', onDuplicate, panel),
      );
    }

    if (hasDelete) {
      content.append(
        action('Excluir rascunho', onDelete, panel, true),
      );
    }

    menu.append(trigger, content);

    menu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !menu.open) {
        return;
      }

      event.preventDefault();
      menu.open = false;
      trigger.focus();
    });

    row.append(menu);

    return row;
  }

  function render() {
    if (destroyed) return;

    const terms = normalize(search.value)
      .split(/\s+/)
      .filter(Boolean);

    const ordered = [...panels].sort((a, b) => {
      const first = BigInt(a.id);
      const second = BigInt(b.id);

      return first === second
        ? 0
        : first > second
          ? -1
          : 1;
    });

    const filtered = ordered.filter((panel) => {
      const content = normalize(
        `${panel.name} ${channelText(panel)}`,
      );

      return terms.every(
        (term) => content.includes(term),
      );
    });

    const fragment = document.createDocumentFragment();

    for (const panel of filtered) {
      fragment.append(createRow(panel));
    }

    if (!filtered.length) {
      fragment.append(
        node(
          'p',
          'mabel-panel-list__empty',
          terms.length
            ? 'Nenhum painel carregado corresponde à busca.'
            : emptyText,
        ),
      );
    }

    items.replaceChildren(fragment);

    count.textContent = terms.length
      ? `${filtered.length} de ${panels.length} painéis carregados`
      : `${panels.length} painel(is) carregado(s)`;

    root.hidden = state.editorOpen;
    root.setAttribute(
      'aria-busy',
      String(state.busy),
    );

    search.disabled = blocked();

    create.disabled =
      blocked() ||
      typeof onCreate !== 'function';

    refresh.disabled =
      blocked() ||
      typeof onRefresh !== 'function';

    more.hidden = !state.nextBefore;

    more.disabled =
      blocked() ||
      !state.nextBefore ||
      typeof onMore !== 'function';
  }

  function handleOutsideClick(event) {
    if (
      destroyed ||
      !(event.target instanceof Node)
    ) {
      return;
    }

    for (const menu of items.querySelectorAll('details[open]')) {
      if (!menu.contains(event.target)) {
        menu.open = false;
      }
    }
  }

  search.addEventListener('input', render);

  create.addEventListener('click', () => {
    void run(onCreate);
  });

  refresh.addEventListener('click', () => {
    void run(onRefresh);
  });

  more.addEventListener('click', () => {
    void run(onMore);
  });

  document.addEventListener(
    'click',
    handleOutsideClick,
  );

  render();

  return {
    element: root,

    setPanels(values) {
      if (destroyed) return;

      panels = [...values];
      render();
    },

    setChannels(values) {
      if (destroyed) return;

      channels = new Map(
        values.map((channel) => [
          channel.id,
          channel,
        ]),
      );

      render();
    },

    setState(values) {
      if (destroyed) return;

      for (const key of [
        'disabled',
        'busy',
        'editorOpen',
        'nextBefore',
      ]) {
        if (Object.hasOwn(values, key)) {
          state[key] = values[key];
        }
      }

      render();
    },

    clearSearch() {
      if (destroyed) return;

      search.value = '';
      render();
    },

    focusCreate() {
      if (destroyed || root.hidden || create.disabled) {
        return;
      }

      create.focus();
    },

    destroy() {
      if (destroyed) return;

      destroyed = true;

      document.removeEventListener(
        'click',
        handleOutsideClick,
      );

      root.remove();
      panels = [];
      channels.clear();
    },
  };
}
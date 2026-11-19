function node(tag, className = '', text) {
  const item = document.createElement(tag);
  item.className = className;

  if (text !== undefined) {
    item.textContent = text;
  }

  return item;
}

function button(text) {
  const item = node(
    'button',
    'button button-outline',
    text,
  );

  item.type = 'button';
  return item;
}

function isId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function isRecordId(value) {
  return (
    typeof value === 'string' &&
    /^[1-9]\d{0,18}$/.test(value) &&
    BigInt(value) <= 9223372036854775807n
  );
}

function normalized(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

async function requestJson(url) {
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },

    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });

  const data = await response
    .json()
    .catch(() => null);

  if (!response.ok || !data) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Não foi possível confirmar a consulta dos registros.',
    );

    error.statusCode = response.status;
    throw error;
  }

  return data;
}

let stylePromise;

function loadStyles() {
  if (stylePromise) return stylePromise;

  stylePromise = new Promise((resolve, reject) => {
    let link = document.querySelector(
      'link[data-mabel-audit-logs]',
    );

    if (link?.sheet) {
      resolve();
      return;
    }

    const fresh = !link;

    if (!link) {
      link = node('link');
      link.rel = 'stylesheet';
      link.href = '/audit-logs.css';
      link.dataset.mabelAuditLogs = 'true';
    }

    let timer;

    function finish(error) {
      clearTimeout(timer);

      link.removeEventListener('load', loaded);
      link.removeEventListener('error', failed);

      if (error) {
        reject(error);
      } else {
        resolve();
      }
    }

    const loaded = () => finish();

    const failed = () => finish(
      new Error(
        'Não foi possível carregar o visual de Registros. Recarregue a página.',
      ),
    );

    link.addEventListener('load', loaded);
    link.addEventListener('error', failed);

    timer = setTimeout(failed, 15_000);

    if (fresh) {
      document.head.append(link);
    }
  });

  return stylePromise;
}

export async function initializeAuditLogs({
  guildId,
  onSessionExpired = () => {},
}) {
  const section = document.getElementById(
    'registros',
  );

  if (
    !section ||
    section.dataset.auditLogsInitialized
  ) {
    return;
  }

  section.dataset.auditLogsInitialized = 'true';

  const heading = node(
    'div',
    'dashboard-section-heading',
  );

  const headingText = node('div');

  const title = node(
    'h2',
    '',
    'Registros',
  );

  title.id = 'logs-title';

  headingText.append(
    node(
      'p',
      'eyebrow',
      'ADMINISTRAÇÃO',
    ),

    title,

    node(
      'p',
      'dashboard-description',
      'Consulte o histórico de alterações nas configurações deste servidor.',
    ),
  );

  heading.append(headingText);

  const status = node(
    'p',
    '',
    'Carregando registros…',
  );

  status.setAttribute('role', 'status');

  const errorBox = node(
    'p',
    'dashboard-notice dashboard-notice-error',
  );

  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;

  section.replaceChildren(
    heading,
    status,
    errorBox,
  );

  try {
    await loadStyles();
  } catch (error) {
    status.textContent =
      'Registros indisponíveis.';

    errorBox.textContent = error.message;
    errorBox.hidden = false;
    return;
  }

  const root = node(
    'div',
    'audit-log-module',
  );

  const toolbar = node(
    'div',
    'audit-log-toolbar',
  );

  const moduleField = node(
    'div',
    'audit-log-field',
  );

  const moduleLabel = node(
    'label',
    '',
    'Módulo',
  );

  const moduleSelect = node('select');
  moduleSelect.id = 'audit-module';

  moduleLabel.htmlFor = moduleSelect.id;

  moduleSelect.append(
    new Option(
      'Todos os módulos',
      'all',
    ),
  );

  moduleField.append(
    moduleLabel,
    moduleSelect,
  );

  const searchField = node(
    'div',
    'audit-log-field',
  );

  const searchLabel = node(
    'label',
    '',
    'Buscar nos registros carregados',
  );

  const search = node('input');
  search.id = 'audit-search';
  search.type = 'search';
  search.maxLength = 100;

  search.placeholder =
    'Digite a ação, o responsável ou o ID do registro…';

  searchLabel.htmlFor = search.id;

  searchField.append(
    searchLabel,
    search,
  );

  toolbar.append(
    moduleField,
    searchField,
  );

  const summary = node(
    'div',
    'audit-log-summary',
  );

  const count = node(
    'p',
    'audit-log-count',
  );

  count.setAttribute('role', 'status');

  summary.append(
    count,

    node(
      'p',
      'audit-log-help',
      'Clique em uma linha para consultar os detalhes.',
    ),
  );

  const list = node(
    'div',
    'audit-log-list',
  );

  list.setAttribute(
    'aria-label',
    'Histórico de alterações',
  );

  const actions = node(
    'div',
    'audit-log-actions',
  );

  const more = button('Carregar mais');
  const refresh = button('Atualizar registros');

  actions.append(more, refresh);

  const timeZone = Intl.DateTimeFormat()
    .resolvedOptions()
    .timeZone;

  root.append(
    toolbar,
    summary,
    list,
    actions,

    node(
      'p',
      'audit-log-help audit-log-note',
      'Este histórico mostra as ações registradas pela Mabel. ' +
      `Horários no fuso do navegador: ${timeZone}.`,
    ),
  );

  section.append(root);

  const dateFormatter =
    new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    });

  const fullDateFormatter =
    new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'full',
      timeStyle: 'long',
    });

  const records = new Map();
  const expanded = new Set();

  let modules = new Map([
    ['all', 'Todos os módulos'],
  ]);

  let selectedModule = 'all';
  let nextBefore = null;

  let busy = false;
  let ready = false;
  let sessionDead = false;

  function actorText(actor) {
    if (!isId(actor)) return actor;

    const currentId = document
      .getElementById('account-id')
      ?.textContent.trim();

    const currentName = document
      .getElementById('account-name')
      ?.textContent.trim();

    return currentId === actor && currentName
      ? `${currentName} (${actor})`
      : `Discord ID: ${actor}`;
  }

  function moduleText(id) {
    return modules.get(id) ?? 'Outros';
  }

  function infoPair(
    parent,
    label,
    value,
  ) {
    parent.append(
      node('dt', '', label),
      node('dd', '', value),
    );
  }

  function createEntry(log) {
    const entry = node(
      'details',
      'audit-log-entry',
    );

    entry.open = expanded.has(log.id);

    const entrySummary = node('summary');

    const main = node(
      'div',
      'audit-log-entry__main',
    );

    const meta = node(
      'div',
      'audit-log-entry__meta',
    );

    meta.append(
      node(
        'span',
        'audit-log-entry__module',
        moduleText(log.module),
      ),

      node(
        'span',
        'audit-log-entry__actor',
        `Responsável: ${actorText(log.actor)}`,
      ),
    );

    main.append(
      node(
        'span',
        'audit-log-entry__title',
        log.description,
      ),

      meta,
    );

    const date = new Date(log.createdAt);

    const time = node(
      'time',
      'audit-log-entry__time',
      dateFormatter.format(date),
    );

    time.dateTime = date.toISOString();
    time.title = fullDateFormatter.format(date);

    entrySummary.append(main, time);

    const detail = node(
      'div',
      'audit-log-details',
    );

    const info = node(
      'dl',
      'audit-log-details__info',
    );

    infoPair(
      info,
      'Registro',
      log.id,
    );

    infoPair(
      info,
      'Módulo',
      moduleText(log.module),
    );

    infoPair(
      info,
      'Responsável',
      actorText(log.actor),
    );

    infoPair(
      info,
      'Data e hora',
      fullDateFormatter.format(date),
    );

    infoPair(
      info,
      'Ação registrada',
      log.action,
    );

    const data = node(
      'pre',
      'audit-log-data',
      JSON.stringify(log.detail, null, 2),
    );

    data.tabIndex = 0;

    data.setAttribute(
      'aria-label',
      'Dados registrados nesta alteração',
    );

    detail.append(
      info,

      node(
        'h3',
        'audit-log-details__heading',
        'Dados registrados',
      ),

      data,
    );

    entry.append(
      entrySummary,
      detail,
    );

    entry.addEventListener(
      'toggle',
      () => {
        if (!entry.isConnected) return;

        if (entry.open) {
          expanded.add(log.id);
        } else {
          expanded.delete(log.id);
        }
      },
    );

    return entry;
  }

  function sync() {
    root.setAttribute(
      'aria-busy',
      String(busy),
    );

    moduleSelect.disabled =
      busy || !ready || sessionDead;

    search.disabled =
      !ready || sessionDead;

    refresh.disabled =
      busy || sessionDead;

    more.disabled =
      busy || !ready || sessionDead;

    more.hidden = nextBefore === null;

    const terms = normalized(search.value)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    const sorted = [
      ...records.values(),
    ].sort((a, b) =>
      BigInt(a.id) > BigInt(b.id)
        ? -1
        : BigInt(a.id) < BigInt(b.id)
          ? 1
          : 0
    );

    const filtered = sorted.filter(
      (log) => {
        const content = normalized(
          `${log.id} ` +
          `${log.description} ` +
          `${log.action} ` +
          `${actorText(log.actor)} ` +
          `${moduleText(log.module)}`,
        );

        return terms.every(
          (term) => content.includes(term),
        );
      },
    );

    const fragment =
      document.createDocumentFragment();

    for (const log of filtered) {
      fragment.append(createEntry(log));
    }

    if (!filtered.length) {
      fragment.append(
        node(
          'p',
          'audit-log-empty',
          !ready
            ? 'Aguardando a consulta do histórico.'
            : terms.length
              ? 'Nenhum registro carregado corresponde à busca.'
              : 'Nenhum registro encontrado para este módulo.',
        ),
      );
    }

    list.replaceChildren(fragment);

    count.textContent = terms.length
      ? `${filtered.length} de ${records.size} registros carregados`
      : `${records.size} registro(s) carregado(s)`;
  }

  function validLog(log) {
    return (
      log &&
      isRecordId(log.id) &&
      log.guildId === guildId &&

      [
        'actor',
        'action',
        'description',
        'module',
        'createdAt',
      ].every(
        (key) => typeof log[key] === 'string',
      ) &&

      Object.hasOwn(log, 'detail') &&
      Number.isFinite(
        Date.parse(log.createdAt),
      )
    );
  }

  function validatePage(
    data,
    module,
    before,
  ) {
    if (
      data?.guild?.id !== guildId ||
      data.selectedModule !== module ||
      !Array.isArray(data.logs) ||
      data.logs.length > 25 ||
      !data.logs.every(validLog) ||

      new Set(
        data.logs.map((log) => log.id),
      ).size !== data.logs.length ||

      (
        data.nextBefore !== null &&
        !isRecordId(data.nextBefore)
      ) ||

      !Array.isArray(data.modules) ||
      !data.modules.length ||

      !data.modules.every(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          /^[a-z][a-z0-9_-]{0,39}$/.test(
            item.id,
          ) &&
          typeof item.name === 'string',
      ) ||

      new Set(
        data.modules.map(
          (item) => item.id,
        ),
      ).size !== data.modules.length ||

      !data.modules.some(
        (item) => item.id === 'all',
      ) ||

      !data.modules.some(
        (item) => item.id === module,
      )
    ) {
      throw new Error(
        'O histórico recebido é inválido. Atualize os registros.',
      );
    }

    let previous = before;

    for (const log of data.logs) {
      if (
        previous !== null &&
        BigInt(log.id) >= BigInt(previous)
      ) {
        throw new Error(
          'A ordem dos registros recebidos é inválida.',
        );
      }

      if (
        module !== 'all' &&
        log.module !== module
      ) {
        throw new Error(
          'O histórico não corresponde ao módulo escolhido.',
        );
      }

      previous = log.id;
    }

    if (
      data.nextBefore !== null &&
      (
        data.logs.length !== 25 ||
        data.nextBefore !== previous
      )
    ) {
      throw new Error(
        'A paginação recebida é inválida. Atualize os registros.',
      );
    }
  }

  async function loadPage({
    append = false,
    module = selectedModule,
  } = {}) {
    if (busy || sessionDead) return;

    const before = append
      ? nextBefore
      : null;

    if (
      append &&
      (
        before === null ||
        module !== selectedModule
      )
    ) {
      return;
    }

    busy = true;
    errorBox.hidden = true;

    status.textContent =
      'Consultando histórico…';

    sync();

    try {
      const query = new URLSearchParams({
        guild_id: guildId,
        module,
      });

      if (before !== null) {
        query.set('before', before);
      }

      const data = await requestJson(
        `/api/dashboard/logs?${query}`,
      );

      if (sessionDead) return;

      validatePage(
        data,
        module,
        before,
      );

      if (!append) {
        records.clear();
        expanded.clear();
      }

      for (const log of data.logs) {
        records.set(log.id, log);
      }

      modules = new Map(
        data.modules.map(
          (item) => [item.id, item.name],
        ),
      );

      moduleSelect.replaceChildren(
        ...data.modules.map(
          (item) =>
            new Option(
              item.name,
              item.id,
            ),
        ),
      );

      selectedModule = module;
      moduleSelect.value = selectedModule;
      nextBefore = data.nextBefore;
      ready = true;

      status.textContent =
        `Histórico de ${moduleText(selectedModule)} atualizado.`;
    } catch (error) {
      moduleSelect.value = selectedModule;

      if (error.statusCode === 401) {
        sessionDead = true;

        records.clear();
        expanded.clear();
        nextBefore = null;

        status.textContent =
          'Sessão expirada.';

        errorBox.textContent =
          'Entre novamente com o Discord para consultar os registros.';

        errorBox.hidden = false;

        onSessionExpired();
      } else {
        status.textContent =
          'Consulta não concluída.';

        errorBox.textContent =
          ['TimeoutError', 'TypeError'].includes(
            error.name,
          )
            ? 'Não foi possível concluir a consulta. Tente atualizar os registros.'
            : error.message;

        errorBox.hidden = false;
      }
    } finally {
      busy = false;
      sync();
    }
  }

  moduleSelect.addEventListener(
    'change',
    () => {
      void loadPage({
        module: moduleSelect.value,
      });
    },
  );

  search.addEventListener(
    'input',
    sync,
  );

  refresh.addEventListener(
    'click',
    () => {
      void loadPage();
    },
  );

  more.addEventListener(
    'click',
    () => {
      void loadPage({
        append: true,
      });
    },
  );

  sync();
  await loadPage();
}
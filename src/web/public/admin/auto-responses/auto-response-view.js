// src/web/public/auto-response-view.js

const listClass = (name) => `mabel-panel-list__${name}`;

function element(tag, className, text) {
  const node = document.createElement(tag);

  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;

  return node;
}

function button(text, className = 'button button-outline') {
  const node = element('button', className, text);
  node.type = 'button';
  return node;
}

function option(value, text) {
  return new Option(text, value);
}

function field(title, control) {
  const label = element('label', listClass('search-field'));

  label.append(
    element('span', listClass('search-label'), title),
    control,
  );

  return label;
}

function checkbox(title, name) {
  const label = element('label');
  const input = element('input');

  input.type = 'checkbox';
  input.name = name;

  label.append(
    input,
    document.createTextNode(` ${title}`),
  );

  return { label, input };
}

function textInput(name, maxLength, placeholder) {
  const input = element('input', listClass('search'));

  input.type = 'text';
  input.name = name;
  input.maxLength = maxLength;
  input.placeholder = placeholder;
  input.required = true;

  return input;
}

function searchable(value) {
  return String(value ?? '').toLocaleLowerCase('pt-BR');
}

export function createAutoResponseView(root) {
  const container = element('div', 'mabel-panel-list');

  const intro = element('header');

  intro.append(
    element('h2', '', 'Respostas automáticas'),
    element(
      'p',
      '',
      'Escolha uma frase e configure o que a Mabel deve responder.',
    ),
  );

  const notice = element('div');
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');

  const toolbar = element('div', listClass('toolbar'));
  const search = element('input', listClass('search'));

  search.type = 'search';
  search.placeholder = 'Digite o nome, o gatilho ou o canal…';

  const count = element('span', listClass('count'));

  toolbar.append(
    field('Buscar nas respostas carregadas', search),
    count,
  );

  const create = button('', listClass('create'));
  const plus = element('span', listClass('plus'), '+');

  plus.setAttribute('aria-hidden', 'true');

  create.append(
    plus,
    document.createTextNode('Criar resposta automática'),
  );

  const items = element('div', listClass('items'));
  const footer = element('div', listClass('footer'));

  const refresh = button('Atualizar lista');
  const more = button('Carregar mais');

  more.hidden = true;
  footer.append(refresh, more);

  // O invólucro não recebe a classe de grid para que
  // "hidden" feche o editor independentemente do CSS.
  const editor = element('section');
  editor.hidden = true;

  const form = element('form', 'mabel-panel-list');
  const heading = element('h3', '', 'Nova resposta automática');

  const name = textInput(
    'name',
    100,
    'Ex.: Horário da raid',
  );

  const trigger = textInput(
    'triggerText',
    200,
    'Ex.: que horas é a raid?',
  );

  const match = element('select', listClass('search'));
  match.name = 'matchType';

  const channel = element('select', listClass('search'));
  channel.name = 'channelId';

  const content = element('textarea', listClass('search'));
  content.name = 'responseContent';
  content.rows = 4;
  content.maxLength = 2000;
  content.required = true;
  content.placeholder = 'Escreva a mensagem que a Mabel deve enviar.';

  const cooldown = element('input', listClass('search'));
  cooldown.name = 'cooldownSeconds';
  cooldown.type = 'number';
  cooldown.min = '5';
  cooldown.max = '86400';
  cooldown.step = '1';
  cooldown.required = true;

  const enabled = checkbox(
    'Habilitar esta resposta',
    'enabled',
  );

  const sensitive = checkbox(
    'Diferenciar maiúsculas de minúsculas',
    'caseSensitive',
  );

  const reply = checkbox(
    'Responder diretamente à mensagem do membro',
    'replyToMessage',
  );

  const preview = element('div', listClass('empty'));
  const previewText = element('p');

  previewText.style.whiteSpace = 'pre-wrap';

  preview.append(
    element('strong', '', 'Prévia da mensagem'),
    previewText,
  );

  function updatePreview() {
    previewText.textContent =
      content.value.trim() || 'Sua resposta aparecerá aqui.';
  }

  content.addEventListener('input', updatePreview);

  const actions = element('div', listClass('footer'));

  const save = button(
    'Salvar resposta',
    'button button-primary',
  );

  save.type = 'submit';

  const close = button('Fechar editor');
  actions.append(save, close);

  form.append(
    heading,
    field('Nome no dashboard', name),
    field('Frase que ativa a resposta', trigger),
    field('Quando responder', match),
    sensitive.label,
    field('Canal', channel),
    field('Mensagem da Mabel', content),
    reply.label,
    field('Intervalo por membro, em segundos', cooldown),
    enabled.label,
    preview,
    element(
      'small',
      '',
      'Com a resposta habilitada e a Mabel online, as mensagens ' +
        'que corresponderem ao gatilho receberão a resposta configurada.',
    ),
    actions,
  );

  editor.append(form);

  container.append(
    intro,
    notice,
    toolbar,
    create,
    items,
    footer,
    editor,
  );

  root.replaceChildren(container);

  let rows = [];
  let channels = [];
  let matchTypes = [];
  let loaded = false;

  function channelName(id) {
    if (!id) return 'Todos os canais';

    const found = channels.find((entry) => entry.id === id);

    return found
      ? `#${found.name}`
      : `Canal indisponível (${id})`;
  }

  function rowAction(text, action, id, danger = false) {
    const node = button(text, listClass('menu-action'));

    if (danger) {
      node.classList.add(listClass('menu-action--danger'));
    }

    node.dataset.action = action;
    node.dataset.id = id;

    return node;
  }

  function renderList() {
    items.replaceChildren();

    if (!loaded) {
      count.textContent = '';
      return;
    }

    const term = searchable(search.value.trim());

    const visible = rows.filter((row) =>
      [
        row.name,
        row.triggerText,
        channelName(row.channelId),
      ].some((value) => searchable(value).includes(term)),
    );

    count.textContent = term
      ? `${visible.length} de ${rows.length} respostas carregadas`
      : `Respostas carregadas: ${rows.length}`;

    if (!visible.length) {
      items.append(
        element(
          'p',
          listClass('empty'),
          rows.length
            ? 'Nenhuma resposta corresponde à busca.'
            : 'Nenhuma resposta automática criada neste servidor.',
        ),
      );

      return;
    }

    for (const row of visible) {
      const line = element('article', listClass('row'));
      const info = element('div', listClass('info'));

      const title = button(row.name, listClass('name'));
      title.dataset.action = 'edit';
      title.dataset.id = row.id;

      const badge = element(
        'span',
        listClass('badge'),
        row.enabled ? 'Habilitada' : 'Desabilitada',
      );

      badge.dataset.state = row.enabled
        ? 'published'
        : 'archived';

      info.append(
        title,
        element(
          'span',
          listClass('channel'),
          channelName(row.channelId),
        ),
        badge,
      );

      const menu = element('details', listClass('menu'));

      const summary = element(
        'summary',
        listClass('menu-trigger'),
        '⋯',
      );

      summary.setAttribute(
        'aria-label',
        `Ações de ${row.name}`,
      );

      const choices = element('div', listClass('menu-content'));

      choices.append(
        rowAction('Editar resposta', 'edit', row.id),
        rowAction('Excluir resposta', 'delete', row.id, true),
      );

      menu.append(summary, choices);
      line.append(info, menu);
      items.append(line);
    }
  }

  search.addEventListener('input', renderList);

  function setList(data) {
    rows = [...data.responses];
    channels = [...data.channels];
    matchTypes = [...data.matchTypes];
    loaded = true;

    more.hidden = !data.nextBefore;

    renderList();
  }

  function openEditor(settings) {
    heading.textContent = settings.id
      ? 'Editar resposta automática'
      : 'Nova resposta automática';

    match.replaceChildren(
      ...matchTypes.map((entry) =>
        option(entry.id, entry.name),
      ),
    );

    channel.replaceChildren(
      option('', 'Todos os canais'),
      ...channels.map((entry) =>
        option(entry.id, `#${entry.name}`),
      ),
    );

    // Preserva a referência a um canal apagado.
    // Não troca silenciosamente para todos os canais.
    if (
      settings.channelId &&
      !channels.some((entry) =>
        entry.id === settings.channelId,
      )
    ) {
      channel.add(
        option(
          settings.channelId,
          channelName(settings.channelId),
        ),
      );
    }

    name.value = settings.name;
    trigger.value = settings.triggerText;
    match.value = settings.matchType;
    channel.value = settings.channelId ?? '';
    content.value = settings.responseContent;
    cooldown.value = String(settings.cooldownSeconds);

    enabled.input.checked = settings.enabled;
    sensitive.input.checked = settings.caseSensitive;
    reply.input.checked = settings.replyToMessage;

    updatePreview();

    editor.hidden = false;
    name.focus();
  }

  function readSettings() {
    return {
      name: name.value,
      enabled: enabled.input.checked,
      triggerText: trigger.value,
      matchType: match.value,
      caseSensitive: sensitive.input.checked,
      channelId: channel.value || null,
      responseContent: content.value,
      replyToMessage: reply.input.checked,
      cooldownSeconds: cooldown.valueAsNumber,
    };
  }

  function closeEditor() {
    editor.hidden = true;
    form.reset();
    create.focus();
  }

  return {
    create,
    refresh,
    more,
    close,
    save,
    form,
    items,
    notice,
    editor,
    setList,
    openEditor,
    readSettings,
    closeEditor,
  };
}
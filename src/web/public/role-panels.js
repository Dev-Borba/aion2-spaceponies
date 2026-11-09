import { createEmojiPicker } from './emoji-picker.js';
import { createPanelList } from './panel-list.js';

const BUTTON_STYLES = [
  { value: 1, name: 'Azul', color: '#5865f2' },
  { value: 2, name: 'Cinza', color: '#4e5058' },
  { value: 3, name: 'Verde', color: '#248046' },
  { value: 4, name: 'Vermelho', color: '#da373c' },
];

const EXTRA_FIELDS = [
  'embedImageUrl',
  'embedThumbnailUrl',
  'embedFooterText',
  'embedFooterIconUrl',
];

function node(tag, content) {
  const item = document.createElement(tag);

  if (content !== undefined) {
    item.textContent = content;
  }

  return item;
}

function style(item, values) {
  Object.assign(item.style, values);
  return item;
}

function text(tag, content, className = '') {
  const item = node(tag, content);
  item.className = className;
  return item;
}

function grid(gap = '16px') {
  return style(node('div'), {
    display: 'grid',
    gap,
    minWidth: '0',
  });
}

function actions() {
  return style(node('div'), {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '10px',
  });
}

function button(label, primary = false) {
  const item = node('button', label);

  item.type = 'button';
  item.className =
    `button ${primary ? 'button-primary' : 'button-outline'}`;

  return item;
}

function card(tag = 'article') {
  return style(node(tag), {
    minWidth: '0',
    padding: '24px',
    border: '1px solid #30435d',
    borderRadius: '18px',
    backgroundColor: '#19263a',
    overflowWrap: 'anywhere',
  });
}

function decorate(control) {
  return style(control, {
    width: '100%',
    minWidth: '0',
    maxWidth: '100%',
    boxSizing: 'border-box',
    padding: '12px 14px',
    border: '1px solid #425773',
    borderRadius: '10px',
    backgroundColor: '#111d2e',
    color: '#eef3fc',
    font: 'inherit',
  });
}

function labeled(labelText, control) {
  const wrapper = grid('8px');
  const label = node('label', labelText);

  label.htmlFor = control.id;
  wrapper.append(label, control);

  return wrapper;
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...options.headers,
    },
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    const error = new Error(
      data?.error ?? 'Não foi possível confirmar a solicitação.',
    );

    error.statusCode = response.status;
    throw error;
  }

  return data;
}

function appendEmoji(container, value) {
  if (!value) return;

  const match =
    /^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/
      .exec(value);

  if (!match) {
    container.append(node('span', value));
    return;
  }

  const image = node('img');

  image.alt = `:${match[2]}:`;
  image.width = 24;
  image.height = 24;
  image.loading = 'lazy';
  image.referrerPolicy = 'no-referrer';

  image.src =
    `https://cdn.discordapp.com/emojis/${match[3]}.` +
    `${match[1] ? 'gif' : 'png'}`;

  style(image, {
    objectFit: 'contain',
    flexShrink: '0',
  });

  image.addEventListener(
    'error',
    () => {
      image.replaceWith(node('span', `:${match[2]}:`));
    },
    { once: true },
  );

  container.append(image);
}

function validImageUrl(value) {
  if (!value) return false;

  if (
    value.length > 2048 ||
    /[\u0000-\u0020\u007f]/u.test(value)
  ) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      url.href.length <= 2048
    );
  } catch {
    return false;
  }
}

function previewImage(url, alt, dimensions = {}) {
  if (!validImageUrl(url)) return null;

  const image = node('img');

  image.alt = alt;
  image.src = url;
  image.loading = 'lazy';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';

  style(image, {
    display: 'block',
    maxWidth: '100%',
    borderRadius: '8px',
    ...dimensions,
  });

  image.addEventListener(
    'error',
    () => {
      image.replaceWith(
        text(
          'p',
          `${alt}: não foi possível carregar a imagem.`,
          'dashboard-source-note',
        ),
      );
    },
    { once: true },
  );

  return image;
}

export async function initializeRolePanels({
  guildId,
  onSessionExpired,
}) {
  const section = document.getElementById('cargos');

  if (!section || section.dataset.initialized) return;
  section.dataset.initialized = 'true';

  const endpoint = '/api/dashboard/role-panels';
  const query = new URLSearchParams({ guild_id: guildId });

  const panels = new Map();
  const controls = {};
  const optionRows = [];

  let guildEmojis = [];
  let availableRoles = [];
  let csrfToken = null;
  let nextBefore = null;
  let current = null;
  let busy = false;
  let locked = false;
  let dirty = false;

  const heading = node('div');
  heading.className = 'dashboard-section-heading';

  const headingText = node('div');
  const title = node('h2', 'Cargos por botões');
  title.id = 'roles-title';

  headingText.append(
    text('p', 'CARGOS', 'eyebrow'),
    title,
    text(
      'p',
      'Configure uma mensagem com botões para os membros escolherem seus cargos.',
      'dashboard-description',
    ),
  );

  heading.append(headingText);

  const status = node('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const errorBox = node('p');
  errorBox.className =
    'dashboard-notice dashboard-notice-error';
  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;

  const emojiNotice = node('p');
  emojiNotice.className = 'dashboard-source-note';
  emojiNotice.setAttribute('role', 'status');
  emojiNotice.hidden = true;

  const editor = node('section');
  editor.hidden = true;
  editor.setAttribute('aria-label', 'Editor de painel de cargos');

  const layout = grid('24px');

  style(layout, {
    gridTemplateColumns:
      'repeat(auto-fit, minmax(min(100%, 380px), 1fr))',
    alignItems: 'start',
  });

  const form = card('form');
  const fields = node('fieldset');

  style(fields, {
    display: 'grid',
    gap: '20px',
    minWidth: '0',
    padding: '0',
    margin: '0',
    border: '0',
  });

  const legend = node('legend', 'Novo painel');
  fields.append(legend);
  form.append(fields);

  function field(key, label, type = 'text', maximum) {
    const control = decorate(
      node(
        type === 'textarea'
          ? 'textarea'
          : type === 'select'
            ? 'select'
            : 'input',
      ),
    );

    control.id = `role-panel-${key}`;

    if (control instanceof HTMLInputElement) {
      control.type = type;
    }

    if (maximum) control.maxLength = maximum;

    if (type === 'textarea') {
      control.rows = 6;
      control.style.resize = 'vertical';
    }

    if (type === 'color') {
      style(control, {
        width: '86px',
        height: '48px',
        padding: '6px',
      });
    }

    controls[key] = control;
    fields.append(labeled(label, control));

    return control;
  }

  const name = field(
    'name',
    'Nome do painel no site',
    'text',
    100,
  );

  name.required = true;
  name.placeholder = 'Ex.: Classes da SpacePonies';

  fields.append(node('h3', 'Mensagem do painel'));

  field(
    'title',
    'Título da embed',
    'text',
    256,
  ).required = true;

  field(
    'description',
    'Descrição da embed',
    'textarea',
    4096,
  );

  field('embedColor', 'Cor da embed', 'color');

  fields.append(node('h3', 'Imagens'));

  field(
    'embedImageUrl',
    'URL da imagem principal',
    'url',
    2048,
  ).placeholder = 'https://exemplo.com/banner.png';

  field(
    'embedThumbnailUrl',
    'URL da miniatura',
    'url',
    2048,
  ).placeholder = 'https://exemplo.com/miniatura.png';

  fields.append(
    text(
      'p',
      'Use o endereço HTTPS direto da imagem. ' +
      'Deixe os campos vazios para não exibir imagens.',
      'dashboard-source-note',
    ),
    node('h3', 'Rodapé'),
  );

  const footerText = field(
    'embedFooterText',
    'Texto do rodapé',
    'textarea',
    2048,
  );

  footerText.rows = 3;
  footerText.placeholder =
    'Ex.: Escolha os cargos da sua comunidade';

  field(
    'embedFooterIconUrl',
    'URL do ícone do rodapé',
    'url',
    2048,
  ).placeholder = 'https://exemplo.com/icone.png';

  fields.append(node('h3', 'Canal e comportamento'));

  field(
    'publishChannelId',
    'Canal destinado ao painel',
    'select',
  );

  const selectionMode = field(
    'selectionMode',
    'Quantos cargos o membro poderá escolher?',
    'select',
  );

  selectionMode.add(
    new Option('Vários cargos deste painel', 'multiple'),
  );

  selectionMode.add(
    new Option('Somente um cargo deste painel', 'single'),
  );

  const allowRemoval = field(
    'allowRemoval',
    'Permitir remover o cargo ao clicar novamente',
    'checkbox',
  );

  style(allowRemoval, {
    width: '20px',
    height: '20px',
    padding: '0',
  });

  fields.append(
    text(
      'p',
      'A escolha única se aplica aos cargos deste painel. ' +
      'Ao trocar de opção, o cargo anterior do painel será substituído. ' +
      'A opção de remoção define se clicar no cargo já selecionado poderá removê-lo.',
      'dashboard-source-note',
    ),
    text(
      'p',
      'Nesta etapa, tudo fica salvo como rascunho. ' +
      'Nenhuma mensagem será publicada e nenhum cargo será entregue no Discord.',
      'dashboard-source-note',
    ),
    node('h3', 'Botões de cargos'),
    text(
      'p',
      'Adicione até cinco botões. Escolha texto, emoji, cor e um cargo diferente para cada um. ' +
      'Você pode deixar o cargo vazio enquanto prepara o rascunho.',
      'dashboard-source-note',
    ),
  );

  const optionsBox = grid('20px');
  const addOption = button('Adicionar botão');

  const save = button('Salvar rascunho', true);
  save.type = 'submit';

  const cancel = button('Fechar editor');
  const formActions = grid('12px');
  formActions.append(save, cancel);

  fields.append(optionsBox, addOption, formActions);

  const previewCard = card();
  const preview = node('div');

  previewCard.append(
    text('p', 'PRÉVIA', 'dashboard-card-label'),
    node('h3', 'Aparência do painel'),
    preview,
    text(
      'p',
      'Prévia ilustrativa. O Discord pode apresentar ' +
      'o Markdown e as imagens com diferenças de tamanho.',
      'dashboard-source-note',
    ),
  );

  layout.append(form, previewCard);
  editor.append(node('h3', 'Configuração do painel'), layout);

  const panelList = createPanelList({
    createLabel: 'Criar painel de cargos',
    emptyText: 'Nenhum painel de cargos salvo neste servidor.',
    onCreate: () => openEditor(),
    onEdit: (panel) => openEditor(panel),
    onDuplicate: (panel) => runPanelAction(panel, 'duplicate'),
    onDelete: (panel) => runPanelAction(panel, 'delete'),
    onRefresh: () => loadPage(),
    onMore: () => loadPage(true),
    onError: (error) => handleError(error),
  });

  section.replaceChildren(
    heading,
    status,
    errorBox,
    emojiNotice,
    editor,
    panelList.element,
  );

  const menu = document.querySelector(
    '#dashboard-sidebar a[href="#cargos"]',
  );

  if (menu) {
    const icon = menu.querySelector('span');
    menu.replaceChildren();

    if (icon) menu.append(icon);

    menu.append(
      document.createTextNode(' Cargos por botões'),
    );
  }

  function sync() {
    const disabled = busy || locked || !csrfToken;

    fields.disabled = disabled;
    addOption.disabled =
      disabled || optionRows.length >= 5;

    panelList.setState({
      disabled,
      busy,
      editorOpen: !editor.hidden,
      nextBefore,
    });

    optionRows.forEach((row, index) => {
      row.up.disabled = disabled || index === 0;
      row.down.disabled =
        disabled || index === optionRows.length - 1;
      row.remove.disabled = disabled;
      row.picker.setDisabled(disabled);
    });
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function handleError(error, uncertainWrite = false) {
    if (error.statusCode === 401) {
      locked = true;
      csrfToken = null;

      for (const row of optionRows) {
        row.picker.setDisabled(true);
      }

      editor.hidden = true;
      panels.clear();
      panelList.setPanels([]);
      status.textContent = 'Sua sessão expirou.';
      onSessionExpired?.();
      return;
    }

    if (
      uncertainWrite &&
      ![400, 403, 404, 409, 413, 415].includes(error.statusCode)
    ) {
      locked = true;

      showError(
        'Não foi possível confirmar a operação. ' +
        'Recarregue e confira a lista antes de tentar novamente.',
      );

      return;
    }

    showError(error.message);
  }

  function populateSelect(key, items, placeholder) {
    controls[key].replaceChildren(
      new Option(placeholder, ''),
    );

    for (const item of items) {
      controls[key].add(
        new Option(item.name, item.id),
      );
    }
  }

  function readDraft() {
    return {
      name: controls.name.value.trim(),
      title: controls.title.value.trim(),
      description: controls.description.value,
      embedColor: Number.parseInt(
        controls.embedColor.value.slice(1),
        16,
      ),
      embedImageUrl:
        controls.embedImageUrl.value.trim() || null,
      embedThumbnailUrl:
        controls.embedThumbnailUrl.value.trim() || null,
      embedFooterText:
        controls.embedFooterText.value.trim() || null,
      embedFooterIconUrl:
        controls.embedFooterIconUrl.value.trim() || null,
      publishChannelId:
        controls.publishChannelId.value || null,
      selectionMode: controls.selectionMode.value,
      allowRemoval: controls.allowRemoval.checked,
      options: optionRows.map((row) => ({
        id: row.id,
        label: row.input.value.trim(),
        emoji: row.picker.getValue(),
        buttonStyle: Number(row.styleSelect.value),
        roleId: row.roleSelect.value || null,
      })),
    };
  }

  function renderPreview() {
    const data = readDraft();

    const embed = style(node('article'), {
      marginTop: '20px',
      padding: '18px',
      borderLeft: `4px solid ${controls.embedColor.value}`,
      borderRadius: '8px',
      backgroundColor: '#101b2c',
      overflowWrap: 'anywhere',
    });

    const top = style(node('div'), {
      display: 'flex',
      alignItems: 'flex-start',
      gap: '16px',
    });

    const copy = style(node('div'), {
      flex: '1',
      minWidth: '0',
    });

    const description = node('p', data.description);
    description.style.whiteSpace = 'pre-wrap';

    copy.append(
      node('h3', data.title || 'Título do painel'),
      description,
    );

    top.append(copy);

    const thumbnail = previewImage(
      data.embedThumbnailUrl,
      'Miniatura',
      {
        width: '80px',
        height: '80px',
        objectFit: 'contain',
        flexShrink: '0',
      },
    );

    if (thumbnail) top.append(thumbnail);

    embed.append(top);

    const mainImage = previewImage(
      data.embedImageUrl,
      'Imagem principal',
      {
        width: '100%',
        maxHeight: '300px',
        objectFit: 'contain',
        marginTop: '14px',
      },
    );

    if (mainImage) embed.append(mainImage);

    if (data.embedFooterText) {
      const footer = actions();

      style(footer, {
        marginTop: '18px',
        color: '#b4c1d4',
        fontSize: '12px',
      });

      const icon = previewImage(
        data.embedFooterIconUrl,
        'Ícone do rodapé',
        {
          width: '24px',
          height: '24px',
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: '0',
        },
      );

      if (icon) footer.append(icon);

      const footerContent = node(
        'span',
        data.embedFooterText,
      );

      footerContent.style.whiteSpace = 'pre-wrap';
      footer.append(footerContent);
      embed.append(footer);
    }

    const buttons = actions();
    buttons.style.marginTop = '14px';

    for (const option of data.options) {
      const appearance = BUTTON_STYLES.find(
        (item) => item.value === option.buttonStyle,
      ) ?? BUTTON_STYLES[0];

      const example = style(node('span'), {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        maxWidth: '100%',
        padding: '10px 16px',
        borderRadius: '8px',
        backgroundColor: appearance.color,
        color: '#ffffff',
        fontWeight: '600',
        overflowWrap: 'anywhere',
      });

      appendEmoji(example, option.emoji);

      example.append(
        node('span', option.label || 'Escolher cargo'),
      );

      buttons.append(example);
    }

    if (!data.options.length) {
      buttons.append(
        text(
          'p',
          'Adicione um botão para visualizar as opções.',
          'dashboard-source-note',
        ),
      );
    }

    const behavior = text(
      'p',
      (
        data.selectionMode === 'single'
          ? 'Escolha única entre os cargos deste painel.'
          : 'Permite escolher vários cargos deste painel.'
      ) +
      (
        data.allowRemoval
          ? ' Clicar novamente poderá remover o cargo.'
          : ' Clicar novamente no cargo selecionado não o removerá.'
      ),
      'dashboard-source-note',
    );

    preview.replaceChildren(embed, buttons, behavior);
  }

  function markDirty() {
    if (busy || locked || editor.hidden) return;

    dirty = true;
    renderPreview();
  }

  function redrawOptions() {
    optionRows.forEach((row, index) => {
      row.label.textContent =
        `Texto do botão ${index + 1}`;
    });

    optionsBox.replaceChildren(
      ...optionRows.map((row) => row.wrapper),
    );

    sync();
    renderPreview();
  }

  function clearOptionRows() {
    for (const row of optionRows) {
      row.picker.destroy();
    }

    optionRows.length = 0;
    optionsBox.replaceChildren();
  }

  function addOptionRow(value = {}) {
    if (optionRows.length >= 5) return;

    const suffix = crypto.randomUUID();
    const wrapper = grid('16px');

    style(wrapper, {
      padding: '18px',
      border: '1px solid #425773',
      borderRadius: '14px',
      backgroundColor: '#142135',
    });

    const input = decorate(node('input'));
    input.type = 'text';
    input.id = `role-panel-option-${suffix}`;
    input.required = true;
    input.maxLength = 80;
    input.placeholder = 'Ex.: Tank';
    input.value = value.label ?? '';

    const textField = labeled('Texto do botão', input);
    const label = textField.querySelector('label');

    const emojiField = grid('8px');

    const picker = createEmojiPicker({
      value: value.emoji ?? null,
      emojis: guildEmojis,
      onChange: markDirty,
    });

    emojiField.append(
      node('span', 'Emoji do botão'),
      picker.element,
    );

    const styleSelect = decorate(node('select'));
    styleSelect.id = `role-panel-button-style-${suffix}`;

    for (const appearance of BUTTON_STYLES) {
      styleSelect.add(
        new Option(
          appearance.name,
          String(appearance.value),
        ),
      );
    }

    styleSelect.value = String(value.buttonStyle ?? 1);

    const roleSelect = decorate(node('select'));
    roleSelect.id = `role-panel-option-role-${suffix}`;
    roleSelect.add(new Option('Escolher depois', ''));

    for (const role of availableRoles) {
      roleSelect.add(new Option(role.name, role.id));
    }

    if (
      value.roleId &&
      !availableRoles.some(
        (role) => role.id === value.roleId,
      )
    ) {
      roleSelect.add(
        new Option(
          `Indisponível (${value.roleId})`,
          value.roleId,
        ),
      );
    }

    roleSelect.value = value.roleId ?? '';

    const up = button('↑ Subir');
    const down = button('↓ Descer');
    const remove = button('Remover');
    const optionActions = actions();

    const row = {
      id: value.id ?? null,
      wrapper,
      label,
      input,
      picker,
      styleSelect,
      roleSelect,
      up,
      down,
      remove,
    };

    function move(offset) {
      if (busy || locked) return;

      const index = optionRows.indexOf(row);
      const target = index + offset;

      if (target < 0 || target >= optionRows.length) return;

      [optionRows[index], optionRows[target]] = [
        optionRows[target],
        optionRows[index],
      ];

      dirty = true;
      redrawOptions();
    }

    up.addEventListener('click', () => move(-1));
    down.addEventListener('click', () => move(1));

    remove.addEventListener('click', () => {
      if (busy || locked) return;

      const index = optionRows.indexOf(row);

      if (index < 0) return;

      row.picker.destroy();
      optionRows.splice(index, 1);
      dirty = true;
      redrawOptions();
    });

    optionActions.append(up, down, remove);

    wrapper.append(
      textField,
      emojiField,
      labeled('Cor do botão', styleSelect),
      labeled('Cargo associado ao botão', roleSelect),
      optionActions,
    );

    optionRows.push(row);
    redrawOptions();
  }

  function openEditor(panel = null) {
    if (busy || locked || !csrfToken) return;

    if (
      dirty &&
      !window.confirm('Descartar as alterações não salvas?')
    ) {
      return;
    }

    current = panel;
    form.reset();
    clearOptionRows();

    const data = panel ?? {
      name: '',
      title: 'Escolha seus cargos',
      description:
        'Use os botões abaixo para escolher seus cargos.',
      embedColor: 0x006400,
      embedImageUrl: null,
      embedThumbnailUrl: null,
      embedFooterText: null,
      embedFooterIconUrl: null,
      publishChannelId: null,
      selectionMode: 'multiple',
      allowRemoval: true,
      options: [
        {
          label: 'Tank',
          emoji: '🛡️',
          buttonStyle: 1,
          roleId: null,
        },
      ],
    };

    legend.textContent = panel
      ? `Editar: ${panel.name}`
      : 'Novo painel';

    for (const [key, control] of Object.entries(controls)) {
      const value = data[key];

      if (key === 'allowRemoval') {
        control.checked = value === true;
        continue;
      }

      if (key === 'embedColor') {
        control.value =
          `#${value.toString(16).padStart(6, '0')}`;
        continue;
      }

      if (
        control instanceof HTMLSelectElement &&
        value &&
        !Array.from(control.options).some(
          (item) => item.value === value,
        )
      ) {
        control.add(
          new Option(`Indisponível (${value})`, value),
        );
      }

      control.value = value ?? '';
    }

    for (const option of data.options) {
      addOptionRow(option);
    }

    dirty = false;
    errorBox.hidden = true;
    editor.hidden = false;
    renderPreview();
    sync();
    name.focus();
  }

  async function runPanelAction(panel, action) {
    if (
      busy ||
      locked ||
      !csrfToken ||
      !editor.hidden ||
      panel.state !== 'draft' ||
      panel.publishedChannelId != null ||
      panel.publishedMessageId != null
    ) {
      return;
    }

    const deleting = action === 'delete';

    if (!deleting && action !== 'duplicate') return;

    if (
      deleting &&
      !window.confirm(
        `Excluir o rascunho “${panel.name}”?\n\n` +
        'A configuração e os botões desse rascunho serão removidos. ' +
        'Esta ação não pode ser desfeita.',
      )
    ) {
      return;
    }

    busy = true;
    errorBox.hidden = true;

    status.textContent = deleting
      ? 'Excluindo rascunho…'
      : 'Duplicando painel…';

    sync();

    try {
      const path = deleting
        ? `${endpoint}/${panel.id}`
        : `${endpoint}/${panel.id}/duplicate`;

      const data = await requestJson(`${path}?${query}`, {
        method: deleting ? 'DELETE' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          expectedRevision: panel.revision,
        }),
      });

      if (deleting) {
        if (
          data.deleted !== true ||
          data.id !== panel.id ||
          data.guildId !== guildId ||
          data.revision !== panel.revision
        ) {
          throw new Error(
            'Não foi possível confirmar a exclusão.',
          );
        }

        panels.delete(panel.id);
        renderList();

        status.textContent =
          `Rascunho “${panel.name}” excluído.`;
      } else {
        if (
          data.saved !== true ||
          data.duplicated !== true ||
          !validPanel(data.panel) ||
          data.panel.id === panel.id ||
          data.panel.state !== 'draft' ||
          data.panel.revision !== 1 ||
          data.panel.publishedChannelId != null ||
          data.panel.publishedMessageId != null
        ) {
          throw new Error(
            'Não foi possível confirmar a cópia.',
          );
        }

        panels.set(data.panel.id, data.panel);
        renderList();

        status.textContent =
          `Cópia “${data.panel.name}” criada como rascunho.`;
      }
    } catch (error) {
      handleError(error, true);

      if (error.statusCode === 401) return;

      status.textContent =
        'A operação não pôde ser confirmada.';

      if ([404, 409].includes(error.statusCode)) {
        showError(
          'Este rascunho foi alterado ou não está mais disponível. ' +
          'Clique em Atualizar lista antes de continuar.',
        );
      }
    } finally {
      busy = false;
      sync();
    }
  }

  function renderList() {
    panelList.setPanels(panels.values());
    sync();
  }

  function validPanel(panel) {
    return (
      panel?.guildId === guildId &&
      typeof panel.id === 'string' &&
      /^[1-9]\d{0,18}$/.test(panel.id) &&
      Number.isInteger(panel.revision) &&
      panel.revision >= 1 &&
      ['draft', 'published', 'archived'].includes(panel.state) &&
      typeof panel.name === 'string' &&
      typeof panel.title === 'string' &&
      typeof panel.description === 'string' &&
      ['multiple', 'single'].includes(panel.selectionMode) &&
      typeof panel.allowRemoval === 'boolean' &&
      (
        panel.publishChannelId === null ||
        (
          typeof panel.publishChannelId === 'string' &&
          /^\d{17,20}$/.test(panel.publishChannelId)
        )
      ) &&
      Number.isInteger(panel.embedColor) &&
      panel.embedColor >= 0 &&
      panel.embedColor <= 0xffffff &&
      EXTRA_FIELDS.every(
        (key) =>
          panel[key] == null ||
          typeof panel[key] === 'string',
      ) &&
      Array.isArray(panel.options) &&
      panel.options.length <= 5 &&
      panel.options.every(
        (option) =>
          option &&
          typeof option.id === 'string' &&
          /^[1-9]\d{0,18}$/.test(option.id) &&
          typeof option.label === 'string' &&
          (
            option.roleId === null ||
            (
              typeof option.roleId === 'string' &&
              /^\d{17,20}$/.test(option.roleId)
            )
          ) &&
          (
            option.emoji == null ||
            (
              typeof option.emoji === 'string' &&
              option.emoji.length <= 128
            )
          ) &&
          (
            option.buttonStyle === undefined ||
            [1, 2, 3, 4].includes(option.buttonStyle)
          ),
      )
    );
  }

  async function loadPage(append = false) {
    if (busy || locked || (append && !nextBefore)) return;

    busy = true;
    errorBox.hidden = true;
    status.textContent = 'Carregando painéis…';
    sync();

    try {
      const params = new URLSearchParams(query);

      if (append) {
        params.set('before', nextBefore);
      }

      const data = await requestJson(
        `${endpoint}?${params}`,
      );

      if (
        data.guild?.id !== guildId ||
        !Array.isArray(data.panels) ||
        !data.panels.every(validPanel) ||
        typeof data.csrfToken !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(data.csrfToken) ||
        !(
          data.nextBefore === null ||
          (
            typeof data.nextBefore === 'string' &&
            /^[1-9]\d{0,18}$/.test(data.nextBefore)
          )
        )
      ) {
        throw new Error(
          'A lista de painéis recebida é inválida.',
        );
      }

      if (!append) panels.clear();

      for (const panel of data.panels) {
        panels.set(panel.id, panel);
      }

      csrfToken = data.csrfToken;
      nextBefore = data.nextBefore;
      renderList();

      status.textContent = panels.size
        ? `${panels.size} painel(is) carregado(s).`
        : 'Clique em ＋ Criar painel de cargos para começar.';
    } catch (error) {
      handleError(error);
    } finally {
      busy = false;
      sync();
    }
  }

  function handleFormChange(event) {
    if (
      event.target instanceof Element &&
      event.target.closest('.mabel-emoji-dialog')
    ) {
      return;
    }

    markDirty();
  }

  form.addEventListener('input', handleFormChange);
  form.addEventListener('change', handleFormChange);

  addOption.addEventListener('click', () => {
    if (busy || locked || !csrfToken) return;

    addOptionRow();
    dirty = true;
    optionRows.at(-1)?.input.focus();
  });

  cancel.addEventListener('click', () => {
    if (busy || locked) return;

    if (
      dirty &&
      !window.confirm('Descartar as alterações não salvas?')
    ) {
      return;
    }

    dirty = false;
    current = null;
    clearOptionRows();
    editor.hidden = true;
    sync();
    panelList.focusCreate();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (
      busy ||
      locked ||
      !csrfToken ||
      !form.reportValidity()
    ) {
      return;
    }

    const draft = readDraft();

    if (!draft.name || !draft.title) {
      showError(
        'Preencha o nome do painel e o título da embed.',
      );
      return;
    }

    if (
      draft.options.some((option) => !option.label)
    ) {
      showError('Preencha o texto de cada botão.');
      return;
    }

    const selectedRoles = draft.options
      .map((option) => option.roleId)
      .filter((roleId) => roleId !== null);

    if (
      new Set(selectedRoles).size !== selectedRoles.length
    ) {
      showError(
        'Escolha um cargo diferente para cada botão do painel.',
      );
      return;
    }

    if (
      selectedRoles.some(
        (roleId) =>
          !availableRoles.some(
            (role) => role.id === roleId,
          ),
      )
    ) {
      showError(
        'Um dos cargos não está mais disponível. ' +
        'Escolha outro cargo ou deixe vazio.',
      );
      return;
    }

    for (const [key, label] of [
      ['embedImageUrl', 'Imagem principal'],
      ['embedThumbnailUrl', 'Miniatura'],
      ['embedFooterIconUrl', 'Ícone do rodapé'],
    ]) {
      if (draft[key] && !validImageUrl(draft[key])) {
        showError(
          `${label}: use um endereço HTTPS válido.`,
        );
        return;
      }
    }

    if (
      draft.embedFooterIconUrl &&
      !draft.embedFooterText
    ) {
      showError(
        'Preencha o texto do rodapé para usar um ícone nele.',
      );
      return;
    }

    const total =
      draft.title.length +
      draft.description.length +
      (draft.embedFooterText?.length ?? 0);

    if (total > 6000) {
      showError(
        'O título, a descrição e o rodapé juntos ' +
        'podem ter no máximo 6000 caracteres.',
      );
      return;
    }

    const editingPanel = current;

    busy = true;
    errorBox.hidden = true;
    save.textContent = 'Salvando…';
    sync();

    try {
      const editing = editingPanel !== null;

      const data = await requestJson(
        `${endpoint}${editing ? `/${editingPanel.id}` : ''}?${query}`,
        {
          method: editing ? 'PUT' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify(
            editing
              ? {
                  draft,
                  expectedRevision: editingPanel.revision,
                }
              : { draft },
          ),
        },
      );

      if (
        data.saved !== true ||
        !validPanel(data.panel)
      ) {
        throw new Error(
          'Não foi possível confirmar o painel salvo.',
        );
      }

      panels.set(data.panel.id, data.panel);
      current = null;
      dirty = false;
      clearOptionRows();
      editor.hidden = true;
      renderList();

      status.textContent =
        `Painel “${data.panel.name}” salvo como rascunho.`;
    } catch (error) {
      handleError(error, true);

      if (error.statusCode === 409) {
        locked = true;

        showError(
          'O painel mudou em outra sessão. ' +
          'Copie seus textos e recarregue antes de editar novamente.',
        );
      }
    } finally {
      busy = false;
      save.textContent = 'Salvar rascunho';
      sync();
    }
  });

  window.addEventListener('beforeunload', (event) => {
    if (!dirty && !busy) return;

    event.preventDefault();
    event.returnValue = '';
  });

  sync();

  const [resourcesResult, emojisResult] =
    await Promise.allSettled([
      requestJson(`/api/dashboard/resources?${query}`),
      requestJson(`/api/dashboard/tickets/emojis?${query}`),
    ]);

  if (
    [resourcesResult, emojisResult].some(
      (result) =>
        result.status === 'rejected' &&
        result.reason?.statusCode === 401,
    )
  ) {
    handleError({ statusCode: 401 });
    sync();
    return;
  }

  try {
    if (resourcesResult.status === 'rejected') {
      throw resourcesResult.reason;
    }

    const resources = resourcesResult.value;

    if (
      resources.guild?.id !== guildId ||
      !Array.isArray(resources.channels) ||
      !Array.isArray(resources.categories) ||
      !Array.isArray(resources.roles)
    ) {
      throw new Error(
        'Não foi possível carregar os canais e cargos.',
      );
    }

    panelList.setChannels(resources.channels);

    populateSelect(
      'publishChannelId',
      resources.channels.map((item) => ({
        ...item,
        name: `# ${item.name}`,
      })),
      'Escolher depois',
    );

    availableRoles = resources.roles.filter(
      (role) => role.id !== guildId && !role.managed,
    );

    if (emojisResult.status === 'fulfilled') {
      const data = emojisResult.value;

      if (
        data.guild?.id === guildId &&
        Array.isArray(data.emojis)
      ) {
        guildEmojis = data.emojis;
      } else {
        emojiNotice.textContent =
          'A lista de emojis do servidor recebida é inválida. ' +
          'O catálogo de emojis padrão continua disponível.';
        emojiNotice.hidden = false;
      }
    } else {
      emojiNotice.textContent =
        'Não foi possível carregar os emojis do servidor. ' +
        'O catálogo de emojis padrão continua disponível.';
      emojiNotice.hidden = false;
    }

    await loadPage();
  } catch (error) {
    handleError(error);
    sync();
  }
}
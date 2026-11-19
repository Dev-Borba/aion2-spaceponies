const PATH = '/api/dashboard/leave';
const SECTION_ID = 'mensagens-saida';

const instances = new WeakMap();
const styles = new Map();

const DEFAULTS = Object.freeze({
  enabled: false,
  channelId: null,
  messageContent: '',
  embedEnabled: true,
  embedColor: 25600,
  embedTitle: 'Até a próxima, {nome}!',
  embedDescription:
    '{nome} saiu do servidor. Agora somos {total_membros} membros.',
  embedFooter: '',
  imageUrl: null,
  thumbnailUrl: null,
  showMemberAvatar: true,
});

const VARIABLES = Object.freeze({
  membro: 'Identifica o membro que saiu, sem notificá-lo.',
  nome: 'Nome exibido do membro.',
  usuario: 'Nome de usuário no Discord.',
  servidor: 'Nome do servidor.',
  total_membros: 'Quantidade de membros após a saída.',
});

function el(tag, className = '', text) {
  const node = document.createElement(tag);

  node.className = className;

  if (text !== undefined) {
    node.textContent = text;
  }

  return node;
}

function button(
  text,
  className = 'button button-outline',
) {
  const node = el('button', className, text);

  node.type = 'button';

  return node;
}

function isId(value) {
  return (
    typeof value === 'string' &&
    /^\d{17,20}$/.test(value)
  );
}

function safeUrl(value) {
  if (
    typeof value !== 'string' ||
    value.length > 2048
  ) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      value.startsWith('https://') &&
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function normalized(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');
}

function loadStyle(href) {
  if (styles.has(href)) {
    return styles.get(href);
  }

  const pending = new Promise((resolve, reject) => {
    let link = document.querySelector(
      `link[rel="stylesheet"][href="${href}"]`,
    );

    if (link?.sheet) {
      resolve();
      return;
    }

    const created = !link;

    if (!link) {
      link = el('link');
      link.rel = 'stylesheet';
      link.href = href;
    }

    const timer = setTimeout(
      () => finish(false),
      15_000,
    );

    function finish(ok) {
      clearTimeout(timer);

      link.removeEventListener('load', onLoad);
      link.removeEventListener('error', onError);

      if (ok) {
        resolve();
      } else {
        if (created) link.remove();

        reject(
          new Error(
            'Não foi possível carregar os estilos. Recarregue a página.',
          ),
        );
      }
    }

    function onLoad() {
      finish(true);
    }

    function onError() {
      finish(false);
    }

    link.addEventListener(
      'load',
      onLoad,
      { once: true },
    );

    link.addEventListener(
      'error',
      onError,
      { once: true },
    );

    if (created) {
      document.head.append(link);
    }
  });

  styles.set(href, pending);

  void pending.catch(() => {
    styles.delete(href);
  });

  return pending;
}

export function mountLeave() {
  const content = document.querySelector(
    '#conteudo .dashboard-content',
  );

  const sidebar = document.getElementById(
    'dashboard-sidebar',
  );

  if (!content || !sidebar) return null;

  let section = document.getElementById(
    SECTION_ID,
  );

  if (!section) {
    section = el(
      'section',
      'dashboard-section leave-module',
    );

    section.id = SECTION_ID;
    section.hidden = true;

    section.setAttribute(
      'aria-labelledby',
      'leave-title',
    );

    const heading = el(
      'h2',
      '',
      'Mensagens de saída',
    );

    heading.id = 'leave-title';

    section.append(
      heading,
      el(
        'p',
        'dashboard-description',
        'Carregando configuração…',
      ),
    );

    const footer = content.querySelector(
      'footer, .dashboard-footer, .site-footer',
    );

    content.insertBefore(
      section,
      footer?.parentNode === content
        ? footer
        : null,
    );
  }

  if (
    !sidebar.querySelector(
      `a[href="#${SECTION_ID}"]`,
    )
  ) {
    let group = [
      ...sidebar.querySelectorAll(
        'details.dashboard-nav-group',
      ),
    ].find((item) =>
      normalized(
        item.querySelector('summary')?.textContent,
      ).includes('comunidade'),
    );

    if (!group) {
      group = el(
        'details',
        'dashboard-nav-group',
      );

      group.append(
        el('summary', '', 'Comunidade'),
      );

      sidebar.append(group);
    }

    const link = el(
      'a',
      'dashboard-nav-link',
    );

    link.href = `#${SECTION_ID}`;

    const icon = el('span', '', '↗');

    icon.setAttribute(
      'aria-hidden',
      'true',
    );

    link.append(
      icon,
      document.createTextNode(
        ' Mensagens de saída',
      ),
    );

    const welcome = group.querySelector(
      'a[href="#boas-vindas"]',
    );

    if (welcome) {
      welcome.after(link);
    } else {
      group.append(link);
    }
  }

  return section;
}

function editable(record) {
  return Object.fromEntries(
    Object.keys(DEFAULTS).map(
      (key) => [key, record[key]],
    ),
  );
}

function validSettings(value) {
  if (
    !value ||
    typeof value !== 'object'
  ) {
    return false;
  }

  if (
    ![
      'enabled',
      'embedEnabled',
      'showMemberAvatar',
    ].every(
      (key) => typeof value[key] === 'boolean',
    )
  ) {
    return false;
  }

  if (
    value.channelId !== null &&
    !isId(value.channelId)
  ) {
    return false;
  }

  if (
    !Number.isInteger(value.embedColor) ||
    value.embedColor < 0 ||
    value.embedColor > 16777215
  ) {
    return false;
  }

  for (
    const [key, max] of Object.entries({
      messageContent: 2000,
      embedTitle: 256,
      embedDescription: 4096,
      embedFooter: 2048,
    })
  ) {
    if (
      typeof value[key] !== 'string' ||
      value[key].length > max ||
      value[key].includes('\0')
    ) {
      return false;
    }
  }

  if (
    value.embedTitle.length +
    value.embedDescription.length +
    value.embedFooter.length > 6000
  ) {
    return false;
  }

  if (
    ![
      value.imageUrl,
      value.thumbnailUrl,
    ].every(
      (url) => url === null || safeUrl(url),
    )
  ) {
    return false;
  }

  return (
    !value.enabled ||
    Boolean(
      value.channelId &&
      (
        value.messageContent.trim() ||
        (
          value.embedEnabled &&
          (
            value.embedTitle.trim() ||
            value.embedDescription.trim()
          )
        )
      )
    )
  );
}

function validSnapshot(value, guildId) {
  return (
    validSettings(value) &&
    value.guildId === guildId &&
    typeof value.configured === 'boolean' &&
    Number.isInteger(value.revision) &&
    value.revision >= (
      value.configured ? 1 : 0
    ) &&
    value.revision <= 2147483647 &&
    (
      value.configured ||
      (
        !value.enabled &&
        value.channelId === null
      )
    )
  );
}

function validData(data, guildId) {
  const context = data?.previewContext;

  return (
    data?.guild?.id === guildId &&
    typeof data.guild.name === 'string' &&
    validSnapshot(data.settings, guildId) &&

    typeof data.csrfToken === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(
      data.csrfToken,
    ) &&

    Array.isArray(data.channels) &&
    data.channels.every((channel) =>
      isId(channel?.id) &&
      typeof channel.name === 'string' &&
      [0, 5].includes(channel.type) &&
      (
        channel.parentId === null ||
        isId(channel.parentId)
      )
    ) &&

    Array.isArray(data.categories) &&
    data.categories.every((category) =>
      isId(category?.id) &&
      typeof category.name === 'string'
    ) &&

    context?.guildId === guildId &&
    isId(context.memberId) &&

    [
      'memberName',
      'username',
      'guildName',
    ].every(
      (key) => typeof context[key] === 'string',
    ) &&

    Number.isSafeInteger(context.memberCount) &&
    context.memberCount >= 0 &&

    (
      context.avatarUrl === null ||
      safeUrl(context.avatarUrl)
    )
  );
}

function shorten(value, max) {
  if (value.length <= max) return value;

  let result = value.slice(
    0,
    Math.max(0, max - 1),
  );

  if (/[\uD800-\uDBFF]$/.test(result)) {
    result = result.slice(0, -1);
  }

  return max > 0
    ? `${result}…`
    : '';
}

function fill(template, context) {
  const values = {
    membro: `@${context.memberName}`,
    nome: context.memberName,
    usuario: context.username,
    servidor: context.guildName,
    total_membros: String(
      context.memberCount,
    ),
  };

  return template.replace(
    /\{(membro|nome|usuario|servidor|total_membros)\}/g,
    (_, key) => values[key],
  );
}

export async function initializeLeaveEditor({
  guildId,
  onSessionExpired,
}) {
  if (!isId(guildId)) {
    throw new Error(
      'Escolha um servidor válido.',
    );
  }

  const section = mountLeave();

  if (!section) {
    throw new Error(
      'A área de mensagens de saída não foi encontrada.',
    );
  }

  if (instances.has(section)) {
    return instances.get(section);
  }

  const pending = (async () => {
    await Promise.all([
      loadStyle('/panel-list.css'),
      loadStyle('/leave.css'),
    ]);

    return createView(
      section,
      guildId,
      onSessionExpired,
    );
  })();

  instances.set(section, pending);

  try {
    return await pending;
  } catch (error) {
    instances.delete(section);
    throw error;
  }
}

async function createView(
  section,
  guildId,
  onSessionExpired,
) {
  let data = null;
  let busy = false;
  let stale = true;
  let blocked = false;

  let editor = null;
  let controls = null;
  let baseline = null;
  let lastText = null;
  let preview = null;
  let fields = null;
  let save = null;
  let close = null;
  let formStatus = null;

  const counters = [];

  const heading = el(
    'h2',
    '',
    'Mensagens de saída',
  );

  heading.id = 'leave-title';

  const status = el(
    'p',
    'leave-status',
    'Carregando configuração…',
  );

  status.setAttribute(
    'role',
    'status',
  );

  const errorNotice = el(
    'p',
    'dashboard-notice dashboard-notice-error',
  );

  errorNotice.setAttribute(
    'role',
    'alert',
  );

  errorNotice.hidden = true;

  const root = el(
    'div',
    'mabel-panel-list',
  );

  const toolbar = el(
    'div',
    'mabel-panel-list__toolbar',
  );

  const searchField = el(
    'div',
    'mabel-panel-list__search-field',
  );

  const searchLabel = el(
    'label',
    'mabel-panel-list__search-label',
    'Buscar configuração',
  );

  const search = el(
    'input',
    'mabel-panel-list__search',
  );

  search.id = 'leave-search';
  search.type = 'search';
  search.maxLength = 100;

  search.placeholder =
    'Digite o nome ou o canal…';

  searchLabel.htmlFor = search.id;

  searchField.append(
    searchLabel,
    search,
  );

  const count = el(
    'p',
    'mabel-panel-list__count',
  );

  toolbar.append(
    searchField,
    count,
  );

  const create = button(
    '',
    'mabel-panel-list__create',
  );

  const plus = el(
    'span',
    'mabel-panel-list__plus',
    '+',
  );

  plus.setAttribute(
    'aria-hidden',
    'true',
  );

  create.append(
    plus,
    el(
      'span',
      '',
      'Configurar mensagem de saída',
    ),
  );

  const items = el(
    'div',
    'mabel-panel-list__items',
  );

  const refresh = button(
    'Atualizar lista',
  );

  const footer = el(
    'div',
    'mabel-panel-list__footer',
  );

  footer.append(refresh);

  root.append(
    toolbar,
    create,
    items,
    footer,
  );

  section.replaceChildren(
    el('p', 'eyebrow', 'COMUNIDADE'),
    heading,

    el(
      'p',
      'dashboard-description',
      'Escolha o canal e personalize a mensagem de quem sair do servidor.',
    ),

    status,
    errorNotice,
    root,
  );

  function setStatus(message, state = '') {
    status.textContent = message;
    status.dataset.state = state;
  }

  function showError(error) {
    const message = [
      'TimeoutError',
      'TypeError',
    ].includes(error.name)
      ? 'Não foi possível confirmar a resposta do servidor. Atualize a lista.'
      : error.message;

    errorNotice.textContent = message;
    errorNotice.hidden = false;

    if (formStatus) {
      formStatus.textContent = message;
      formStatus.dataset.state = 'error';
    }

    if (error.statusCode === 401) {
      controller.disable();
      onSessionExpired?.();
    }
  }

  async function request(
    method = 'GET',
    body,
  ) {
    const query = new URLSearchParams({
      guild_id: guildId,
    });

    const response = await fetch(
      `${PATH}?${query}`,
      {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),

        headers: {
          Accept: 'application/json',

          ...(
            body === undefined
              ? {}
              : {
                  'Content-Type':
                    'application/json',

                  'X-CSRF-Token':
                    data?.csrfToken,
                }
          ),
        },

        ...(
          body === undefined
            ? {}
            : {
                body: JSON.stringify(body),
              }
        ),
      },
    );

    const result = await response
      .json()
      .catch(() => null);

    if (!response.ok || !result) {
      const error = new Error(
        typeof result?.error === 'string'
          ? result.error
          : 'O servidor não confirmou a operação. Atualize a lista.',
      );

      error.statusCode = response.status;

      throw error;
    }

    return result;
  }

  function channelText() {
    const id = data?.settings.channelId;

    if (!id) {
      return 'Canal não escolhido';
    }

    const channel = data.channels.find(
      (item) => item.id === id,
    );

    return channel
      ? `em # ${channel.name}`
      : `Canal indisponível (${id})`;
  }

  function render() {
    const disabled =
      busy || stale || blocked;

    root.hidden = Boolean(editor);

    root.setAttribute(
      'aria-busy',
      String(busy),
    );

    search.disabled = disabled;
    create.disabled = disabled;

    create.hidden =
      !data || data.settings.configured;

    refresh.disabled =
      busy || blocked;

    count.textContent =
      data?.settings.configured
        ? '1 de 1 configuração'
        : '0 de 1 configuração';

    items.replaceChildren();

    if (!data) {
      items.append(
        el(
          'p',
          'mabel-panel-list__empty',
          'A configuração ainda não foi carregada.',
        ),
      );
    } else if (!data.settings.configured) {
      items.append(
        el(
          'p',
          'mabel-panel-list__empty',
          'Nenhuma mensagem de saída configurada neste servidor.',
        ),
      );
    } else {
      const terms = normalized(search.value)
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      const text = normalized(
        `Mensagem de saída ${channelText()}`,
      );

      if (
        !terms.every(
          (term) => text.includes(term),
        )
      ) {
        items.append(
          el(
            'p',
            'mabel-panel-list__empty',
            'Nenhuma configuração corresponde à busca.',
          ),
        );
      } else {
        const row = el(
          'article',
          'mabel-panel-list__row',
        );

        const info = el(
          'div',
          'mabel-panel-list__info',
        );

        const name = button(
          'Mensagem de saída',
          'mabel-panel-list__name',
        );

        name.disabled = disabled;

        name.addEventListener(
          'click',
          openEditor,
        );

        const badge = el(
          'span',
          'mabel-panel-list__badge',
          data.settings.enabled
            ? 'Ativado'
            : 'Desativado',
        );

        badge.dataset.state =
          data.settings.enabled
            ? 'published'
            : 'inactive';

        info.append(
          name,

          el(
            'span',
            'mabel-panel-list__channel',
            channelText(),
          ),

          badge,
        );

        const menu = el(
          'details',
          'mabel-panel-list__menu',
        );

        const trigger = el(
          'summary',
          'mabel-panel-list__menu-trigger',
          '⋯',
        );

        trigger.setAttribute(
          'aria-label',
          'Ações da mensagem de saída',
        );

        trigger.setAttribute(
          'aria-disabled',
          String(disabled),
        );

        trigger.tabIndex = disabled
          ? -1
          : 0;

        trigger.addEventListener(
          'click',
          (event) => {
            if (disabled) {
              event.preventDefault();
            }
          },
        );

        const actions = el(
          'div',
          'mabel-panel-list__menu-content',
        );

        const edit = button(
          'Editar configuração',
          'mabel-panel-list__menu-action',
        );

        const remove = button(
          'Excluir configuração',
          'mabel-panel-list__menu-action ' +
          'mabel-panel-list__menu-action--danger',
        );

        edit.disabled = disabled;
        remove.disabled = disabled;

        edit.addEventListener('click', () => {
          menu.open = false;
          openEditor();
        });

        remove.addEventListener('click', () => {
          menu.open = false;
          void deleteSettings();
        });

        menu.addEventListener(
          'keydown',
          (event) => {
            if (event.key === 'Escape') {
              menu.open = false;
              trigger.focus();
            }
          },
        );

        actions.append(edit, remove);
        menu.append(trigger, actions);
        row.append(info, menu);
        items.append(row);
      }
    }

    if (fields) {
      fields.disabled = disabled;
    }

    if (save) {
      save.textContent = busy
        ? 'Salvando…'
        : 'Salvar configuração';
    }

    if (close) {
      close.disabled = busy;
    }
  }

  function read() {
    if (!controls) return null;

    return {
      enabled:
        controls.enabled.checked,

      channelId:
        controls.channelId.value || null,

      messageContent:
        controls.messageContent.value
          .replace(/\r\n?/g, '\n')
          .trim(),

      embedEnabled:
        controls.embedEnabled.checked,

      embedColor: parseInt(
        controls.embedColor.value.slice(1),
        16,
      ),

      embedTitle:
        controls.embedTitle.value.trim(),

      embedDescription:
        controls.embedDescription.value
          .replace(/\r\n?/g, '\n')
          .trim(),

      embedFooter:
        controls.embedFooter.value
          .replace(/\r\n?/g, '\n')
          .trim(),

      imageUrl:
        controls.imageUrl.value.trim() || null,

      thumbnailUrl:
        controls.thumbnailUrl.value.trim() || null,

      showMemberAvatar:
        controls.showMemberAvatar.checked,
    };
  }

  function dirty() {
    return Boolean(
      editor &&
      baseline &&
      JSON.stringify(read()) !==
        JSON.stringify(baseline),
    );
  }

  function closeEditor(force = false) {
    if (busy) return;

    if (
      !force &&
      dirty() &&
      !window.confirm(
        'Descartar as alterações não salvas?',
      )
    ) {
      return;
    }

    editor?.remove();

    editor = null;
    controls = null;
    baseline = null;
    lastText = null;
    preview = null;
    fields = null;
    save = null;
    close = null;
    formStatus = null;

    counters.length = 0;

    render();

    (
      create.hidden
        ? search
        : create
    ).focus();
  }

  function addField(
    parent,
    key,
    labelText,
    type,
    max,
  ) {
    const wrapper = el(
      'div',
      'leave-field',
    );

    const label = el(
      'label',
      '',
      labelText,
    );

    const input = el(
      type === 'textarea'
        ? 'textarea'
        : type === 'select'
          ? 'select'
          : 'input',
    );

    input.id = `leave-${key}`;

    label.htmlFor = input.id;

    if (input.tagName === 'INPUT') {
      input.type = type;
    }

    if (max) {
      input.maxLength = max;
    }

    wrapper.append(label, input);

    if (max) {
      const count = el(
        'p',
        'leave-character-count',
      );

      counters.push({
        input,
        count,
        max,
      });

      wrapper.append(count);
    }

    if (
      [
        'messageContent',
        'embedTitle',
        'embedDescription',
        'embedFooter',
      ].includes(key)
    ) {
      input.addEventListener(
        'focus',
        () => {
          lastText = input;
        },
      );
    }

    controls[key] = input;

    parent.append(wrapper);

    return input;
  }

  function addToggle(
    parent,
    key,
    text,
  ) {
    const label = el(
      'label',
      'leave-toggle',
    );

    const input = el('input');

    input.type = 'checkbox';

    controls[key] = input;

    label.append(
      input,
      document.createTextNode(text),
    );

    parent.append(label);
  }

  function group(
    parent,
    title,
    open = false,
  ) {
    const details = el(
      'details',
      'leave-group',
    );

    details.open = open;

    const body = el(
      'div',
      'leave-group__body',
    );

    details.append(
      el('summary', '', title),
      body,
    );

    parent.append(details);

    return body;
  }

  function option(
    value,
    text,
    disabled = false,
  ) {
    const item = el(
      'option',
      '',
      text,
    );

    item.value = value;
    item.disabled = disabled;

    return item;
  }

  function fillChannels(
    select,
    selected,
  ) {
    select.append(
      option('', 'Escolha um canal'),
    );

    const groups = new Map(
      data.categories.map((category) => {
        const item = el('optgroup');

        item.label = category.name;

        return [category.id, item];
      }),
    );

    const others = el('optgroup');

    others.label = 'Outros canais';

    for (const channel of data.channels) {
      (
        groups.get(channel.parentId) ??
        others
      ).append(
        option(
          channel.id,
          `# ${channel.name}`,
        ),
      );
    }

    for (
      const item of [
        ...groups.values(),
        others,
      ]
    ) {
      if (item.children.length) {
        select.append(item);
      }
    }

    if (
      selected &&
      !data.channels.some(
        (channel) => channel.id === selected,
      )
    ) {
      select.append(
        option(
          selected,
          `Canal indisponível (${selected}) — escolha outro`,
          true,
        ),
      );
    }

    select.value = selected ?? '';
  }

  function updatePreview() {
    if (
      !preview ||
      !controls ||
      !data
    ) {
      return;
    }

    const value = read();

    controls.channelId.required =
      value.enabled;

    for (
      const {
        input,
        count,
        max,
      } of counters
    ) {
      count.textContent =
        `${input.value.length}/${max}`;
    }

    const colorValue = editor.querySelector(
      '.leave-color-value',
    );

    colorValue.textContent =
      controls.embedColor.value.toUpperCase();

    preview.replaceChildren();

    const context = data.previewContext;

    const content = shorten(
      fill(
        value.messageContent,
        context,
      ),
      2000,
    );

    if (content) {
      preview.append(
        el(
          'p',
          'leave-preview__content',
          content,
        ),
      );
    }

    if (value.embedEnabled) {
      const title = shorten(
        fill(value.embedTitle, context),
        256,
      );

      const footerText = shorten(
        fill(value.embedFooter, context),
        2048,
      );

      const description = shorten(
        fill(
          value.embedDescription,
          context,
        ),

        Math.min(
          4096,
          6000 -
          title.length -
          footerText.length,
        ),
      );

      const thumbnail =
        value.thumbnailUrl ??
        (
          value.showMemberAvatar
            ? context.avatarUrl
            : null
        );

      const embed = el(
        'div',
        'leave-preview__embed',
      );

      embed.style.setProperty(
        '--leave-color',
        controls.embedColor.value,
      );

      function image(
        url,
        className,
        alt,
      ) {
        if (!safeUrl(url)) return;

        const img = el(
          'img',
          className,
        );

        img.alt = alt;
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';

        img.addEventListener(
          'error',
          () => {
            img.hidden = true;
          },
          { once: true },
        );

        img.src = url;

        embed.append(img);
      }

      image(
        thumbnail,
        'leave-preview__thumbnail',
        'Miniatura da mensagem',
      );

      if (title) {
        embed.append(
          el(
            'h4',
            'leave-preview__title',
            title,
          ),
        );
      }

      if (description) {
        embed.append(
          el(
            'p',
            'leave-preview__description',
            description,
          ),
        );
      }

      image(
        value.imageUrl,
        'leave-preview__image',
        'Imagem da mensagem',
      );

      if (footerText) {
        embed.append(
          el(
            'p',
            'leave-preview__footer',
            footerText,
          ),
        );
      }

      if (embed.children.length) {
        preview.append(embed);
      }
    }

    if (!preview.children.length) {
      preview.append(
        el(
          'p',
          'leave-preview__empty',
          'Preencha a mensagem ou a embed para visualizar.',
        ),
      );
    }
  }

  function openEditor() {
    if (
      !data ||
      busy ||
      stale ||
      blocked ||
      editor
    ) {
      return;
    }

    errorNotice.hidden = true;

    baseline = editable(data.settings);
    controls = {};

    editor = el(
      'div',
      'leave-editor',
    );

    const card = el(
      'article',
      'leave-card',
    );

    card.append(
      el(
        'h3',
        '',
        data.settings.configured
          ? 'Editar mensagem de saída'
          : 'Configurar mensagem de saída',
      ),
    );

    const form = el(
      'form',
      'leave-form',
    );

    fields = el(
      'fieldset',
      'leave-form__fields',
    );

    fields.append(
      el(
        'legend',
        'leave-form__legend',
        'Configuração da mensagem de saída',
      ),
    );

    const destination = group(
      fields,
      'Canal e ativação',
      true,
    );

    addToggle(
      destination,
      'enabled',
      'Ativar mensagem de saída',
    );

    const channel = addField(
      destination,
      'channelId',
      'Canal de envio',
      'select',
    );

    fillChannels(
      channel,
      baseline.channelId,
    );

    destination.append(
      el(
        'p',
        'leave-help',
        'Nesta etapa, as opções ficam salvas no dashboard. Nenhuma mensagem será enviada ao Discord.',
      ),
    );

    const message = group(
      fields,
      'Mensagem',
    );

    addField(
      message,
      'messageContent',
      'Texto fora da embed',
      'textarea',
      2000,
    );

    const embed = group(
      fields,
      'Embed',
    );

    addToggle(
      embed,
      'embedEnabled',
      'Usar embed na mensagem',
    );

    addField(
      embed,
      'embedTitle',
      'Título',
      'text',
      256,
    );

    addField(
      embed,
      'embedDescription',
      'Descrição',
      'textarea',
      4096,
    ).className = 'leave-description';

    const colorRow = el(
      'div',
      'leave-color-row',
    );

    addField(
      colorRow,
      'embedColor',
      'Cor da embed',
      'color',
    );

    colorRow.append(
      el(
        'span',
        'leave-color-value',
      ),
    );

    embed.append(colorRow);

    const images = group(
      fields,
      'Imagens',
    );

    addField(
      images,
      'imageUrl',
      'URL da imagem principal',
      'url',
      2048,
    );

    addField(
      images,
      'thumbnailUrl',
      'URL da miniatura',
      'url',
      2048,
    );

    addToggle(
      images,
      'showMemberAvatar',
      'Usar o avatar do membro quando não houver miniatura',
    );

    images.append(
      el(
        'p',
        'leave-help',
        'Use URLs HTTPS. A miniatura escolhida tem prioridade sobre o avatar.',
      ),
    );

    const footerGroup = group(
      fields,
      'Rodapé',
    );

    addField(
      footerGroup,
      'embedFooter',
      'Texto do rodapé',
      'textarea',
      2048,
    );

    const variableGroup = group(
      fields,
      'Variáveis',
    );

    variableGroup.append(
      el(
        'p',
        'leave-help',
        'Clique em um campo de texto e depois na variável que deseja inserir.',
      ),
    );

    const variables = el(
      'div',
      'leave-variables',
    );

    for (
      const [key, description] of
      Object.entries(VARIABLES)
    ) {
      const variable = button(
        `{${key}}`,
        'leave-variable',
      );

      variable.title = description;

      variable.addEventListener(
        'click',
        () => {
          const target =
            lastText ??
            controls.embedDescription;

          const text = `{${key}}`;

          const start =
            target.selectionStart ??
            target.value.length;

          const end =
            target.selectionEnd ??
            start;

          if (
            target.value.length -
            (end - start) +
            text.length >
            target.maxLength
          ) {
            formStatus.textContent =
              'A variável ultrapassa o limite deste campo.';

            formStatus.dataset.state =
              'error';

            return;
          }

          const details = target.closest(
            'details',
          );

          if (details) {
            details.open = true;
          }

          target.focus();

          target.setRangeText(
            text,
            start,
            end,
            'end',
          );

          updatePreview();
        },
      );

      variables.append(variable);
    }

    variableGroup.append(variables);

    for (
      const [key, input] of
      Object.entries(controls)
    ) {
      if (input.type === 'checkbox') {
        input.checked = baseline[key];
      } else if (key === 'embedColor') {
        input.value =
          `#${baseline[key]
            .toString(16)
            .padStart(6, '0')}`;
      } else {
        input.value =
          baseline[key] ?? '';
      }
    }

    save = button(
      'Salvar configuração',
      'button button-primary',
    );

    save.type = 'submit';

    fields.append(save);

    formStatus = el(
      'p',
      'leave-save-status',
    );

    formStatus.setAttribute(
      'role',
      'status',
    );

    close = button('Fechar editor');

    close.addEventListener(
      'click',
      () => closeEditor(),
    );

    const actions = el(
      'div',
      'leave-actions',
    );

    actions.append(close);

    form.append(
      fields,
      formStatus,
      actions,
    );

    form.addEventListener(
      'input',
      updatePreview,
    );

    form.addEventListener(
      'change',
      updatePreview,
    );

    form.addEventListener(
      'submit',
      (event) => {
        event.preventDefault();
        void saveSettings(form);
      },
    );

    card.append(form);

    const previewCard = el(
      'aside',
      'leave-card leave-preview-card',
    );

    previewCard.append(
      el(
        'p',
        'leave-preview-label',
        'PRÉVIA ILUSTRATIVA',
      ),

      el(
        'h3',
        '',
        'Aparência da mensagem',
      ),
    );

    preview = el(
      'div',
      'leave-preview',
    );

    previewCard.append(
      preview,

      el(
        'p',
        'leave-help leave-preview-note',
        'A prévia usa sua conta como exemplo e a contagem aproximada atual do servidor. Não representa uma saída real. O Discord pode apresentar o Markdown e as imagens de forma diferente.',
      ),
    );

    editor.append(
      card,
      previewCard,
    );

    section.append(editor);

    render();
    updatePreview();

    controls.enabled.focus();
  }

  async function saveSettings(form) {
    if (
      busy ||
      stale ||
      blocked ||
      !form.reportValidity()
    ) {
      return;
    }

    const settings = read();

    if (!validSettings(settings)) {
      showError(
        new Error(
          'Confira o canal, as URLs HTTPS e os limites dos textos. Para ativar, preencha a mensagem ou o título ou a descrição da embed.',
        ),
      );

      return;
    }

    const expectedRevision =
      data.settings.revision;

    busy = true;

    errorNotice.hidden = true;

    form.setAttribute(
      'aria-busy',
      'true',
    );

    formStatus.textContent =
      'Conferindo permissões e salvando…';

    formStatus.dataset.state =
      'loading';

    render();

    try {
      const result = await request(
        'POST',
        {
          settings,
          expectedRevision,
        },
      );

      if (blocked) return;

      if (
        result.saved !== true ||
        !validSnapshot(
          result.settings,
          guildId,
        ) ||
        !result.settings.configured ||
        result.settings.revision !==
          expectedRevision + 1 ||
        JSON.stringify(
          editable(result.settings),
        ) !== JSON.stringify(settings)
      ) {
        throw new Error(
          'O servidor não confirmou o salvamento. Feche o editor e atualize a lista.',
        );
      }

      data.settings = result.settings;

      busy = false;
      search.value = '';

      closeEditor(true);

      setStatus(
        'Configuração de saída salva no dashboard.',
        'success',
      );
    } catch (error) {
      if (
        ![
          400,
          403,
          413,
          415,
          429,
        ].includes(error.statusCode)
      ) {
        stale = true;
      }

      showError(error);
    } finally {
      busy = false;

      form.removeAttribute(
        'aria-busy',
      );

      render();
    }
  }

  async function deleteSettings() {
    if (
      !data?.settings.configured ||
      busy ||
      stale ||
      blocked
    ) {
      return;
    }

    if (
      !window.confirm(
        'Excluir a configuração da mensagem de saída? Você poderá criar outra depois.',
      )
    ) {
      return;
    }

    const expectedRevision =
      data.settings.revision;

    busy = true;
    errorNotice.hidden = true;

    setStatus(
      'Excluindo configuração…',
    );

    render();

    try {
      const result = await request(
        'DELETE',
        { expectedRevision },
      );

      if (blocked) return;

      if (
        result.deleted !== true ||
        !validSnapshot(
          result.settings,
          guildId,
        ) ||
        result.settings.configured ||
        result.settings.revision !==
          expectedRevision + 1
      ) {
        throw new Error(
          'O servidor não confirmou a exclusão. Atualize a lista.',
        );
      }

      data.settings = result.settings;
      search.value = '';

      setStatus(
        'Configuração de saída excluída.',
        'success',
      );
    } catch (error) {
      if (
        ![
          400,
          403,
          413,
          415,
          429,
        ].includes(error.statusCode)
      ) {
        stale = true;
      }

      showError(error);
    } finally {
      busy = false;
      render();
    }
  }

  async function load() {
    if (
      busy ||
      blocked ||
      editor
    ) {
      return;
    }

    busy = true;
    errorNotice.hidden = true;

    setStatus(
      'Carregando configuração…',
    );

    render();

    try {
      const result = await request();

      if (blocked) return;

      if (
        !validData(
          result,
          guildId,
        )
      ) {
        throw new Error(
          'A configuração recebida é inválida. Atualize a lista.',
        );
      }

      data = result;
      stale = false;

      setStatus(
        data.settings.configured
          ? 'Configuração de saída carregada.'
          : 'Clique em + Configurar mensagem de saída para começar.',
      );
    } catch (error) {
      stale = true;

      setStatus(
        'Não foi possível carregar a configuração.',
        'error',
      );

      showError(error);
    } finally {
      busy = false;
      render();
    }
  }

  const controller = Object.freeze({
    disable() {
      blocked = true;
      stale = true;

      setStatus(
        'Sessão indisponível. Entre novamente com o Discord.',
        'error',
      );

      render();
    },
  });

  create.addEventListener(
    'click',
    openEditor,
  );

  search.addEventListener(
    'input',
    render,
  );

  refresh.addEventListener(
    'click',
    () => {
      void load();
    },
  );

  document.addEventListener(
    'click',
    (event) => {
      for (
        const menu of
        items.querySelectorAll(
          'details[open]',
        )
      ) {
        if (
          event.target instanceof Node &&
          !menu.contains(event.target)
        ) {
          menu.open = false;
        }
      }
    },
  );

  window.addEventListener(
    'beforeunload',
    (event) => {
      if (!busy && !dirty()) return;

      event.preventDefault();
      event.returnValue = '';
    },
  );

  await load();

  return controller;
}
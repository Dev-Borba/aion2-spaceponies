const byId = (id) => document.getElementById(id);

const welcomeIds = {
  enabled: 'welcome-enabled',
  channelId: 'welcome-channel',
  messageContent: 'welcome-message',
  embedEnabled: 'welcome-embed-enabled',
  embedColor: 'welcome-color',
  embedTitle: 'welcome-embed-title',
  embedDescription: 'welcome-description',
  embedFooter: 'welcome-footer',
  imageUrl: 'welcome-image',
  thumbnailUrl: 'welcome-thumbnail',
  showMemberAvatar: 'welcome-avatar',
};

const autoroleIds = {
  autoroleEnabled: 'autorole-enabled',
  autoroleId: 'autorole-select',
};

const allKeys = [
  ...Object.keys(welcomeIds),
  ...Object.keys(autoroleIds),
];

function isId(value) {
  return typeof value === 'string' && /^\d{17,20}$/.test(value);
}

function httpsUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;

  try {
    const url = new URL(value);

    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function validSettings(value, guildId) {
  return (
    value?.guildId === guildId &&
    Number.isSafeInteger(value.revision) &&
    value.revision >= 0 &&
    ['enabled', 'embedEnabled', 'showMemberAvatar', 'autoroleEnabled']
      .every((key) => typeof value[key] === 'boolean') &&
    ['messageContent', 'embedTitle', 'embedDescription', 'embedFooter']
      .every((key) => typeof value[key] === 'string') &&
    ['channelId', 'autoroleId']
      .every((key) => value[key] === null || isId(value[key])) &&
    ['imageUrl', 'thumbnailUrl']
      .every((key) => value[key] === null || httpsUrl(value[key])) &&
    Number.isInteger(value.embedColor) &&
    value.embedColor >= 0 &&
    value.embedColor <= 0xffffff
  );
}

function validContext(value, guildId) {
  return (
    value?.guildId === guildId &&
    isId(value.memberId) &&
    typeof value.memberName === 'string' &&
    typeof value.username === 'string' &&
    typeof value.guildName === 'string' &&
    Number.isSafeInteger(value.memberCount) &&
    value.memberCount >= 0 &&
    (value.avatarUrl === null || httpsUrl(value.avatarUrl))
  );
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Accept: 'application/json', ...options.headers },
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok || !data) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'O servidor não confirmou a solicitação.',
    );

    error.statusCode = response.status;
    throw error;
  }

  return data;
}

function makePanel(prefix, ids) {
  return {
    form: byId(`${prefix}-form`),
    fields: byId(`${prefix}-fields`),
    status: byId(`${prefix}-status`),
    error: byId(`${prefix}-error`),
    save: byId(`${prefix}-save`),
    result: byId(`${prefix}-save-status`),
    controls: Object.fromEntries(
      Object.entries(ids).map(([key, id]) => [key, byId(id)]),
    ),
  };
}

function option(value, label, disabled = false) {
  const item = new Option(label, value);
  item.disabled = disabled;
  return item;
}

function populateChannels(select, resources) {
  select.replaceChildren(option('', 'Sem canal configurado'));

  const groups = new Map();

  for (const category of resources.categories) {
    const group = document.createElement('optgroup');
    group.label = category.name;
    groups.set(category.id, group);
  }

  const others = document.createElement('optgroup');
  others.label = 'Outros canais';

  for (const channel of resources.channels) {
    const group = groups.get(channel.parentId) ?? others;
    group.append(option(channel.id, `# ${channel.name}`));
  }

  for (const group of [...groups.values(), others]) {
    if (group.children.length) select.append(group);
  }
}

function populateRoles(select, resources, guildId) {
  select.replaceChildren(option('', 'Sem cargo configurado'));

  for (const role of resources.roles) {
    const restricted = role.id === guildId || role.managed;

    select.append(option(
      role.id,
      restricted ? `${role.name} — indisponível` : role.name,
      restricted,
    ));
  }
}

function fillPanel(panel, settings) {
  for (const [key, control] of Object.entries(panel.controls)) {
    const value = settings[key];

    if (control.type === 'checkbox') {
      control.checked = value;
    } else if (key === 'embedColor') {
      control.value = `#${value.toString(16).padStart(6, '0')}`;
    } else if (control instanceof HTMLSelectElement) {
      if (value && !Array.from(control.options).some((o) => o.value === value)) {
        control.add(option(value, `Indisponível (${value}) — escolha outro`, true));
      }

      control.value = value ?? '';
    } else {
      control.value = value ?? '';
    }
  }
}

function readPanel(panel) {
  const values = {};

  for (const [key, control] of Object.entries(panel.controls)) {
    if (control.type === 'checkbox') {
      values[key] = control.checked;
    } else if (key === 'embedColor') {
      values[key] = Number.parseInt(control.value.slice(1), 16);
    } else if (['channelId', 'autoroleId', 'imageUrl', 'thumbnailUrl'].includes(key)) {
      values[key] = control.value.trim() || null;
    } else {
      values[key] = control.value;
    }
  }

  return values;
}

function drawPreview(container, settings, context) {
  const variables = {
    membro: `@${context.memberName}`,
    nome: context.memberName,
    usuario: context.username,
    servidor: context.guildName,
    total_membros: String(context.memberCount),
  };

  const fragment = document.createDocumentFragment();

  function text(parent, tag, className, template) {
    if (!template.trim()) return;

    const node = document.createElement(tag);
    node.className = className;
    node.textContent = template.replace(
      /\{(membro|nome|usuario|servidor|total_membros)\}/g,
      (_, key) => variables[key],
    );

    parent.append(node);
  }

  function image(parent, value, className, alt, width) {
    const url = httpsUrl(value);
    if (!url) return;

    const node = document.createElement('img');
    node.className = className;
    node.alt = alt;
    node.width = width;
    node.style.maxWidth = '100%';
    node.style.height = 'auto';
    node.loading = 'lazy';
    node.referrerPolicy = 'no-referrer';
    node.addEventListener('error', () => { node.hidden = true; }, { once: true });
    node.src = url;
    parent.append(node);
  }

  text(fragment, 'p', 'welcome-preview-content', settings.messageContent);

  if (settings.embedEnabled) {
    const embed = document.createElement('article');
    embed.className = 'welcome-preview-embed';
    embed.style.borderLeft =
      `4px solid #${settings.embedColor.toString(16).padStart(6, '0')}`;
    embed.style.paddingLeft = '12px';

    text(embed, 'h4', 'welcome-preview-title', settings.embedTitle);
    text(embed, 'p', 'welcome-preview-description', settings.embedDescription);

    const thumbnail = settings.thumbnailUrl ??
      (settings.showMemberAvatar ? context.avatarUrl : null);

    image(embed, thumbnail, 'welcome-preview-thumbnail', 'Miniatura', 64);
    image(embed, settings.imageUrl, 'welcome-preview-image', 'Imagem de boas-vindas', 400);
    text(embed, 'small', 'welcome-preview-footer', settings.embedFooter);

    if (embed.childNodes.length) fragment.append(embed);
  }

  if (!fragment.childNodes.length) {
    text(fragment, 'p', 'dashboard-description', 'Escreva uma mensagem para ver a prévia.');
  }

  container.replaceChildren(fragment);
}

export async function initializeWelcomeEditor({
  guildId,
  resources,
  onSessionExpired,
}) {
  const welcome = makePanel('welcome', welcomeIds);
  const autorole = makePanel('autorole', autoroleIds);
  const panels = [welcome, autorole];
  const preview = byId('welcome-preview');

  const endpoint = `/api/dashboard/welcome?${new URLSearchParams({
    guild_id: guildId,
  })}`;

  let saved = null;
  let revision = null;
  let csrfToken = null;
  let context = null;
  let busy = false;
  let locked = true;

  function dirty(panel) {
    if (!saved) return false;

    return Object.entries(readPanel(panel))
      .some(([key, value]) => value !== saved[key]);
  }

  function updateStatus(panel) {
    if (dirty(panel)) {
      panel.status.textContent = 'Alterações não salvas.';
      return;
    }

    if (panel === welcome) {
      panel.status.textContent = saved.enabled
        ? 'Mensagem de boas-vindas ativada.'
        : 'Mensagem de boas-vindas desativada.';
    } else {
      panel.status.textContent = saved.autoroleEnabled
        ? 'Cargo automático ativado.'
        : 'Cargo automático desativado.';
    }
  }

  function lockBoth(message) {
    locked = true;

    for (const panel of panels) {
      panel.fields.disabled = true;
      panel.status.textContent = message;
    }
  }

  function showError(panel, message) {
    panel.error.textContent = message;
    panel.error.hidden = false;
  }

  function expireSession() {
    csrfToken = null;
    lockBoth('Sessão expirada.');
    onSessionExpired?.();
  }

  function refreshPreview() {
    if (context) drawPreview(preview, readPanel(welcome), context);
  }

  async function savePanel(panel) {
    if (locked || busy || !saved || !csrfToken) return;
    if (!panel.form.reportValidity()) return;

    const changes = readPanel(panel);
    panel.error.hidden = true;
    panel.result.textContent = '';

    if (panel === welcome && changes.enabled && !changes.channelId) {
      showError(panel, 'Escolha um canal para ativar as boas-vindas.');
      panel.controls.channelId.focus();
      return;
    }

    if (panel === autorole && changes.autoroleEnabled && !changes.autoroleId) {
      showError(panel, 'Escolha o cargo de entrada antes de ativá-lo.');
      panel.controls.autoroleId.focus();
      return;
    }

    if (!dirty(panel)) {
      panel.result.textContent = 'Nenhuma alteração para salvar.';
      return;
    }

    // A API atual recebe a configuração completa. Os campos do outro
    // módulo vêm do último salvamento confirmado, nunca do rascunho.
    const settings = { ...saved, ...changes };
    const expectedRevision = revision;
    const buttonText = panel.save.textContent;

    busy = true;
    for (const item of panels) item.fields.disabled = true;

    panel.form.setAttribute('aria-busy', 'true');
    panel.save.textContent = 'Salvando…';
    panel.result.textContent = 'Conferindo permissões e salvando…';

    try {
      const result = await requestJson(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ expectedRevision, settings }),
      });

      if (
        result.saved !== true ||
        !validSettings(result.settings, guildId) ||
        result.settings.revision !== expectedRevision + 1
      ) {
        throw new Error('Não foi possível confirmar a nova versão.');
      }

      saved = Object.fromEntries(
        allKeys.map((key) => [key, result.settings[key]]),
      );
      revision = result.settings.revision;

      // Só preenche o formulário salvo. O outro mantém o que foi digitado.
      fillPanel(panel, saved);
      for (const item of panels) updateStatus(item);

      if (panel === welcome) refreshPreview();

      panel.result.textContent = panel === welcome
        ? 'Mensagem de boas-vindas salva.'
        : 'Configuração do cargo automático salva.';
    } catch (error) {
      panel.result.textContent = '';

      if (error.statusCode === 401) {
        expireSession();
      } else if (error.statusCode === 409) {
        lockBoth('Outra sessão alterou a configuração. Recarregue a página.');
        showError(panel, 'Suas alterações não foram salvas. Copie o que quiser manter antes de recarregar.');
      } else if ([400, 403, 413, 415].includes(error.statusCode)) {
        showError(panel, error.message);
      } else {
        lockBoth('Recarregue a página para conferir a configuração.');
        showError(panel, 'Não foi possível confirmar o salvamento. Confira os dados antes de tentar novamente.');
      }
    } finally {
      busy = false;
      panel.form.removeAttribute('aria-busy');
      panel.save.textContent = buttonText;

      for (const item of panels) item.fields.disabled = locked;
    }
  }

  for (const panel of panels) {
    panel.fields.disabled = true;
    panel.status.textContent = 'Carregando configuração…';

    panel.form.addEventListener('submit', (event) => {
      event.preventDefault();
      void savePanel(panel);
    });

    const onEdit = () => {
      if (locked || busy) return;

      panel.result.textContent = '';
      panel.error.hidden = true;
      updateStatus(panel);

      if (panel === welcome) refreshPreview();
    };

    panel.form.addEventListener('input', onEdit);
    panel.form.addEventListener('change', onEdit);
  }

  try {
    const data = await requestJson(endpoint);

    if (
      data?.guild?.id !== guildId ||
      !validSettings(data.settings, guildId) ||
      !validContext(data.previewContext, guildId) ||
      typeof data.csrfToken !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(data.csrfToken)
    ) {
      throw new Error('As configurações recebidas são inválidas.');
    }

    saved = Object.fromEntries(
      allKeys.map((key) => [key, data.settings[key]]),
    );
    revision = data.settings.revision;
    csrfToken = data.csrfToken;
    context = data.previewContext;

    populateChannels(welcome.controls.channelId, resources);
    populateRoles(autorole.controls.autoroleId, resources, guildId);

    for (const panel of panels) {
      fillPanel(panel, saved);
      updateStatus(panel);
      panel.error.hidden = true;
    }

    refreshPreview();
    locked = false;
    for (const panel of panels) panel.fields.disabled = false;
  } catch (error) {
    if (error.statusCode === 401) {
      expireSession();
      return;
    }

    lockBoth('Configuração indisponível.');

    for (const panel of panels) {
      showError(panel, error.name === 'TimeoutError'
        ? 'A consulta demorou demais. Recarregue a página.'
        : error.message);
    }

    return;
  }

  window.addEventListener('beforeunload', (event) => {
    if (!busy && !panels.some(dirty)) return;

    event.preventDefault();
    event.returnValue = '';
  });
}
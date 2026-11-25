function element(tag, className, text) {
  const node = document.createElement(tag);

  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;

  return node;
}

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...options.headers,
    },
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  });

  let data;

  try {
    data = await response.json();
  } catch {
    throw new Error('O servidor retornou uma resposta inválida.');
  }

  if (!response.ok) {
    const error = new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'Não foi possível concluir a operação.',
    );

    error.statusCode = response.status;
    throw error;
  }

  return data;
}

function previewText(value) {
  return String(value).replace(
    /<t:(-?\d+):([FR])>/g,
    (original, seconds, style) => {
      const date = new Date(Number(seconds) * 1000);

      if (!Number.isFinite(date.getTime())) {
        return original;
      }

      if (style === 'R') {
        const minutes = Math.round(
          (date.getTime() - Date.now()) / 60_000,
        );

        return new Intl.RelativeTimeFormat('pt-BR', {
          numeric: 'auto',
        }).format(minutes, 'minute');
      }

      return new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'long',
        timeStyle: 'short',
      }).format(date);
    },
  );
}

function createPreviewImage(url, className, alt) {
  const image = element('img', className);

  image.src = url;
  image.alt = alt;
  image.loading = 'lazy';
  image.referrerPolicy = 'no-referrer';

  image.addEventListener('error', () => {
    image.remove();
  }, { once: true });

  return image;
}

function renderPreview(container, embed) {
  const message = element('div', 'embed-preview-message mabel-embed-preview');

  if (
    Number.isInteger(embed.color) &&
    embed.color >= 0 &&
    embed.color <= 0xffffff
  ) {
    message.style.borderLeftColor =
      `#${embed.color.toString(16).padStart(6, '0')}`;
  }

  if (embed.thumbnail?.url) {
    message.append(createPreviewImage(
      embed.thumbnail.url,
      'embed-preview-thumbnail',
      'Miniatura do embed',
    ));
  }

  if (embed.author?.name) {
    message.append(element(
      'div',
      'embed-preview-author',
      previewText(embed.author.name),
    ));
  }

  if (embed.title) {
    message.append(element(
      'div',
      'embed-preview-title',
      previewText(embed.title),
    ));
  }

  if (embed.description) {
    message.append(element(
      'div',
      'embed-preview-description',
      previewText(embed.description),
    ));
  }

  if (Array.isArray(embed.fields) && embed.fields.length > 0) {
    const fields = element('div', 'embed-preview-fields');

    for (const field of embed.fields) {
      const item = element(
        'div',
        `embed-preview-field${field.inline ? ' is-inline' : ''}`,
      );

      item.append(
        element(
          'div',
          'embed-preview-field-name',
          previewText(field.name),
        ),
        element(
          'div',
          'embed-preview-field-value',
          previewText(field.value),
        ),
      );

      fields.append(item);
    }

    message.append(fields);
  }

  if (embed.image?.url) {
    message.append(createPreviewImage(
      embed.image.url,
      'embed-preview-image',
      'Imagem do embed',
    ));
  }

  const footerParts = [];

  if (embed.footer?.text) {
    footerParts.push(previewText(embed.footer.text));
  }

  if (embed.timestamp) {
    const date = new Date(embed.timestamp);

    if (Number.isFinite(date.getTime())) {
      footerParts.push(
        new Intl.DateTimeFormat('pt-BR', {
          dateStyle: 'short',
          timeStyle: 'short',
        }).format(date),
      );
    }
  }

  if (footerParts.length > 0) {
    message.append(element(
      'div',
      'embed-preview-footer',
      footerParts.join(' • '),
    ));
  }

  container.replaceChildren(message);
}

// Keep the original form control (and its save/preview listeners).
const colorOutputs = new WeakMap();
export function showEmbedColor(input) {
  let output = colorOutputs.get(input);
  if (!output) {
    const field = input.parentElement;
    field.classList.add('mabel-color-field');
    const hint = element('small', '', 'Padrão Mabel: #006400');
    const row = element('div', 'mabel-color-row');
    output = element('code');
    input.before(hint, row);
    row.append(input, output);
    input.title = 'Escolher cor personalizada';
    const update = () => { output.textContent = input.value.toUpperCase(); };
    input.addEventListener('input', update);
    input.addEventListener('change', update);
    colorOutputs.set(input, output);
  }
  output.textContent = input.value.toUpperCase();
}

// Native disclosure controls keep the existing inputs, listeners and form data intact.
export function embedGroup(parent, title) {
  const box = element('details', 'mabel-embed-group');
  const body = element('div', 'mabel-embed-group-body');
  box.append(element('summary', '', title), body);
  box.addEventListener('invalid', () => { box.open = true; }, true);
  parent.append(box);
  return body;
}

export function compactPanelFields(fields, actions) {
  const items = Array.from(fields.children);
  let group;
  for (const item of items) {
    if (item === actions) break;
    if (item.tagName === 'H3') {
      group = embedGroup(fields, item.textContent === 'Mensagem do painel' ? 'Embed' : item.textContent);
      item.replaceWith(group.parentElement);
    } else if (group) {
      group.append(item);
    }
  }
}

export function createShugoEmbedEditor({
  guildId,
  eventId,
  eventName,
  getLeadMinutes = () => 10,
  onSessionExpired = () => {},
}) {
  const details = element('details', 'embed-editor');
  const summary = element(
    'summary',
    '',
    '🎨 Personalizar embed',
  );

  const body = element('div', 'embed-editor-body');
  const status = element('p', 'embed-editor-status');

  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  details.append(summary, body);

  let initialized = false;
  let loading = false;
  let revision = 0;
  let csrfToken = null;

  const query = new URLSearchParams({
    guild_id: guildId,
    event_id: eventId,
  });

  function setStatus(text, state = '') {
    status.textContent = text;
    status.dataset.state = state;
  }

  function handleError(error, saving = false) {
    if (error.statusCode === 401) {
      onSessionExpired();
    }

    if (['TimeoutError', 'TypeError'].includes(error.name)) {
      setStatus(
        saving
          ? 'Não foi possível confirmar o salvamento. ' +
            'Recarregue a página para conferir o modelo antes de tentar novamente.'
          : 'Não foi possível concluir a consulta. Tente novamente.',
        'error',
      );

      return;
    }

    setStatus(error.message, 'error');
  }

  function buildEditor(savedTemplate) {
    const form = element('form', 'embed-editor-form');
    form.setAttribute(
      'aria-label',
      `Personalização do embed: ${eventName}`,
    );

    const fieldset = element('fieldset', 'embed-editor-fieldset');

    const controls = {};
    const extraFields = [];
    const textControls = new Set();

    let activeTextControl = null;
    let busy = false;

    const previewSection = element(
      'section',
      'embed-editor-preview',
    );

    const previewLabel = element(
      'span',
      'embed-editor-preview-label',
      'Prévia ilustrativa',
    );

    const previewContent = element('div');

    previewContent.append(element(
      'p',
      'embed-editor-help',
      'Clique em Atualizar prévia para visualizar o modelo.',
    ));

    previewSection.append(
      previewLabel,
      element('h3', '', 'Aparência da mensagem'),
      previewContent,
      element(
        'p',
        'embed-editor-help',
        'O horário e a duração são exemplos. ' +
          'A aparência e o Markdown podem variar no Discord.',
      ),
    );

    function markChanged() {
      setStatus('Alterações ainda não salvas.');
      previewLabel.textContent =
        'Prévia ilustrativa — atualize após editar';
    }

    const groups = Object.fromEntries(
      ['Embed', 'Campos da embed', 'Imagens', 'Rodapé', 'Variáveis']
        .map(title => [title, embedGroup(fieldset, title)]),
    );

    function addControl({
      parent = groups.Embed,
      key,
      label,
      type = 'text',
      maxLength,
      multiline = false,
      required = false,
    }) {
      const wrapper = element('div', 'embed-editor-field');

      const control = document.createElement(
        multiline ? 'textarea' : 'input',
      );

      if (!multiline) {
        control.type = type;
      }

      control.id = `embed-${eventId}-${key}`;
      control.required = required;

      if (maxLength) {
        control.maxLength = maxLength;
      }

      if (type === 'url') {
        control.placeholder = 'https://…';
      }

      const labelElement = element('label', '', label);
      labelElement.htmlFor = control.id;

      wrapper.append(labelElement, control);
      parent.append(wrapper);

      if (type === 'text' || multiline) {
        textControls.add(control);

        control.addEventListener('focus', () => {
          activeTextControl = control;
        });
      }

      return control;
    }

    function addToggle(parent, label, checked) {
      const wrapper = element('label', 'embed-editor-toggle');
      const input = document.createElement('input');

      input.type = 'checkbox';
      input.checked = checked;

      wrapper.append(
        input,
        element('span', '', label),
      );

      parent.append(wrapper);
      return input;
    }

    controls.enabled = addToggle(
      groups.Embed,
      'Usar este embed personalizado',
      savedTemplate.enabled,
    );

    groups.Embed.append(element(
      'p',
      'embed-editor-help',
      'Desmarque e salve para usar a aparência padrão da Mabel.',
    ));

    controls.color = addControl({
      key: 'color',
      label: 'Cor da embed',
      type: 'color',
    });

    controls.title = addControl({
      key: 'title',
      label: 'Título',
      maxLength: 256,
      required: true,
    });

    controls.description = addControl({
      key: 'description',
      label: 'Mensagem',
      multiline: true,
      maxLength: 4096,
    });

    const variables = element('div', 'embed-editor-variables');

    for (const name of [
      'evento',
      'horario',
      'tempo_relativo',
      'antecedencia',
      'regiao',
      'duracao',
    ]) {
      const token = `{${name}}`;
      const button = element(
        'button',
        'embed-editor-variable',
        token,
      );

      button.type = 'button';
      button.title = `Inserir ${token} no texto selecionado`;

      button.addEventListener('click', () => {
        const target =
          activeTextControl &&
          textControls.has(activeTextControl) &&
          fieldset.contains(activeTextControl)
            ? activeTextControl
            : controls.description;

        const start = target.selectionStart ?? target.value.length;
        const end = target.selectionEnd ?? start;

        const updated =
          target.value.slice(0, start) +
          token +
          target.value.slice(end);

        if (
          target.maxLength >= 0 &&
          updated.length > target.maxLength
        ) {
          setStatus(
            'Esse campo não tem espaço para a variável.',
            'error',
          );

          return;
        }

        target.value = updated;
        const section = target.closest('details');
        if (section) section.open = true;
        target.focus();

        const cursor = start + token.length;
        target.setSelectionRange(cursor, cursor);
        markChanged();
      });

      variables.append(button);
    }

    groups['Variáveis'].append(
      element(
        'p',
        'embed-editor-help',
        'Clique em um campo de texto e depois em uma variável para inseri-la. ' +
          '{antecedencia} contém apenas o número de minutos.',
      ),
      variables,
    );

    controls.authorName = addControl({
      key: 'authorName',
      label: 'Nome exibido acima do título',
      maxLength: 256,
    });

    controls.footerText = addControl({
      parent: groups['Rodapé'],
      key: 'footerText',
      label: 'Rodapé',
      maxLength: 2048,
    });

    controls.thumbnailUrl = addControl({
      parent: groups['Imagens'],
      key: 'thumbnailUrl',
      label: 'URL da miniatura',
      type: 'url',
      maxLength: 2048,
    });

    controls.imageUrl = addControl({
      parent: groups['Imagens'],
      key: 'imageUrl',
      label: 'URL da imagem grande',
      type: 'url',
      maxLength: 2048,
    });

    groups.Imagens.append(element(
      'p',
      'embed-editor-help',
      'Use links HTTPS de imagens. Elas serão carregadas ao gerar a prévia.',
    ));

    controls.showTimestamp = addToggle(
      groups['Rodapé'],
      'Mostrar data e hora de envio no rodapé',
      savedTemplate.showTimestamp,
    );

    groups['Campos da embed'].append(element(
      'span',
      'embed-editor-label',
      'Campos extras',
    ));

    const extrasContainer = element(
      'div',
      'embed-editor-extra-fields',
    );

    const addFieldButton = element(
      'button',
      'button button-outline',
      '+ Adicionar campo',
    );

    addFieldButton.type = 'button';

    function updateExtraLabels() {
      extraFields.forEach((field, index) => {
        field.legend.textContent = `Campo ${index + 1}`;
      });

      addFieldButton.disabled =
        busy || extraFields.length >= 25;
    }

    let extraSequence = 0;

    function addExtraField(initial = {
      name: '',
      value: '',
      inline: true,
    }) {
      if (extraFields.length >= 25) return;

      extraSequence += 1;

      const wrapper = element(
        'fieldset',
        'embed-editor-extra-field',
      );

      const legend = document.createElement('legend');
      wrapper.append(legend);

      const name = addControl({
        parent: wrapper,
        key: `extra-${extraSequence}-name`,
        label: 'Nome do campo',
        maxLength: 256,
        required: true,
      });

      const value = addControl({
        parent: wrapper,
        key: `extra-${extraSequence}-value`,
        label: 'Conteúdo do campo',
        multiline: true,
        maxLength: 1024,
        required: true,
      });

      name.value = initial.name;
      value.value = initial.value;

      const inline = addToggle(
        wrapper,
        'Permitir exibição ao lado de outro campo',
        initial.inline,
      );

      const remove = element(
        'button',
        'embed-editor-remove',
        'Remover campo',
      );

      remove.type = 'button';

      const field = {
        wrapper,
        legend,
        name,
        value,
        inline,
      };

      remove.addEventListener('click', () => {
        const index = extraFields.indexOf(field);

        if (index >= 0) {
          extraFields.splice(index, 1);
        }

        textControls.delete(name);
        textControls.delete(value);
        wrapper.remove();
        updateExtraLabels();
        markChanged();
        addFieldButton.focus();
      });

      wrapper.append(remove);
      extraFields.push(field);
      extrasContainer.append(wrapper);
      updateExtraLabels();
    }

    addFieldButton.addEventListener('click', () => {
      addExtraField();
      markChanged();
      extraFields.at(-1)?.name.focus();
    });

    groups['Campos da embed'].append(extrasContainer, addFieldButton);

    for (const key of [
      'color',
      'title',
      'description',
      'authorName',
      'footerText',
    ]) {
      controls[key].value = savedTemplate[key];
    }

    showEmbedColor(controls.color);
    controls.thumbnailUrl.value =
      savedTemplate.thumbnailUrl ?? '';

    controls.imageUrl.value =
      savedTemplate.imageUrl ?? '';

    for (const field of savedTemplate.fields) {
      addExtraField(field);
    }

    const actions = element('div', 'embed-editor-actions');

    const previewButton = element(
      'button',
      'button button-outline',
      'Atualizar prévia',
    );

    previewButton.type = 'button';

    const saveButton = element(
      'button',
      'button button-primary',
      'Salvar embed',
    );

    saveButton.type = 'submit';

    actions.append(previewButton, saveButton);
    fieldset.append(actions);

    function collectTemplate() {
      return {
        enabled: controls.enabled.checked,
        color: controls.color.value,
        title: controls.title.value,
        description: controls.description.value,
        authorName: controls.authorName.value,
        footerText: controls.footerText.value,
        thumbnailUrl: controls.thumbnailUrl.value.trim() || null,
        imageUrl: controls.imageUrl.value.trim() || null,
        showTimestamp: controls.showTimestamp.checked,
        fields: extraFields.map((field) => ({
          name: field.name.value,
          value: field.value.value,
          inline: field.inline.checked,
        })),
      };
    }

    async function runOperation(saving) {
      if (busy || !form.reportValidity()) return;

      const template = collectTemplate();

      busy = true;
      fieldset.disabled = true;
      form.setAttribute('aria-busy', 'true');

      setStatus(
        saving ? 'Salvando modelo…' : 'Gerando prévia…',
      );

      try {
        const path = saving
          ? `/api/dashboard/embeds?${query}`
          : `/api/dashboard/embeds/preview?${query}`;

        const payload = saving
          ? { template, expectedRevision: revision }
          : { template, leadMinutes: getLeadMinutes() };

        const data = await requestJson(path, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken,
          },
          body: JSON.stringify(payload),
        });

        if (saving) {
          if (
            data.saved !== true ||
            !Number.isSafeInteger(data.revision) ||
            data.revision < 1
          ) {
            throw new Error(
              'O servidor não confirmou o salvamento.',
            );
          }

          revision = data.revision;

          setStatus(
            template.enabled
              ? 'Embed personalizado salvo!'
              : 'Modelo salvo. A aparência padrão está selecionada.',
            'success',
          );
        } else {
          if (!data.embed || data.example !== true) {
            throw new Error('A prévia recebida é inválida.');
          }

          renderPreview(previewContent, data.embed);

          previewLabel.textContent = 'Prévia ilustrativa';
          setStatus(
            'Prévia atualizada. Isso não salva as alterações.',
          );
        }
      } catch (error) {
        handleError(error, saving);
      } finally {
        busy = false;
        fieldset.disabled = false;
        form.setAttribute('aria-busy', 'false');
        updateExtraLabels();
      }
    }

    previewButton.addEventListener('click', () => {
      void runOperation(false);
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void runOperation(true);
    });

    form.addEventListener('input', markChanged);
    form.addEventListener('change', markChanged);

    form.append(fieldset);
    body.replaceChildren(form, previewSection, status);

    setStatus(
      'Edite o modelo e salve para aplicar a personalização.',
    );
  }

  async function load() {
    if (initialized || loading) return;

    loading = true;
    body.replaceChildren(status);
    setStatus('Carregando modelo…');

    try {
      const data = await requestJson(
        `/api/dashboard/embeds?${query}`,
      );

      if (
        data.eventId !== eventId ||
        !data.template ||
        !Array.isArray(data.template.fields) ||
        !Number.isSafeInteger(data.revision) ||
        data.revision < 0 ||
        typeof data.csrfToken !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(data.csrfToken)
      ) {
        throw new Error('O modelo recebido é inválido.');
      }

      revision = data.revision;
      csrfToken = data.csrfToken;

      buildEditor(data.template);
      initialized = true;
    } catch (error) {
      handleError(error);

      const retry = element(
        'button',
        'button button-outline',
        'Tentar novamente',
      );

      retry.type = 'button';

      retry.addEventListener('click', () => {
        void load();
      });

      body.append(retry);
    } finally {
      loading = false;
    }
  }

  details.addEventListener('toggle', () => {
    if (details.open) {
      void load();
    }
  });

  return details;
}
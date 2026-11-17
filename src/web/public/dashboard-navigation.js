const AUTO_RESPONSE_SECTION = 'respostas-automaticas';

let panelStylesPromise = null;

function loadPanelStyles() {
  if (panelStylesPromise) return panelStylesPromise;

  panelStylesPromise = new Promise((resolve, reject) => {
    let link = [...document.querySelectorAll('link[rel="stylesheet"]')]
      .find((item) => {
        const url = new URL(item.href, window.location.origin);
        return url.pathname === '/panel-list.css';
      });

    if (link?.sheet) {
      resolve();
      return;
    }

    const created = !link;

    if (!link) {
      link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/panel-list.css';
    }

    const timer = window.setTimeout(() => {
      finish(new Error('O estilo da tela demorou para carregar.'));
    }, 15_000);

    function finish(error) {
      window.clearTimeout(timer);
      link.removeEventListener('load', onLoad);
      link.removeEventListener('error', onError);

      if (error) {
        if (created) link.remove();
        reject(error);
      } else {
        resolve();
      }
    }

    function onLoad() {
      finish();
    }

    function onError() {
      finish(new Error('Não foi possível carregar o estilo da tela.'));
    }

    link.addEventListener('load', onLoad, { once: true });
    link.addEventListener('error', onError, { once: true });

    if (created) document.head.append(link);
  }).catch((error) => {
    panelStylesPromise = null;
    throw error;
  });

  return panelStylesPromise;
}

function mountAutoResponses(main, sidebar) {
  let section = document.getElementById(AUTO_RESPONSE_SECTION);

  if (!section) {
    const announcements = main.querySelector('#mensagens');
    const content = announcements?.parentElement ??
      main.querySelector('.dashboard-content');

    if (!content) return null;

    section = document.createElement('section');
    section.id = AUTO_RESPONSE_SECTION;
    section.className = 'dashboard-section';
    section.hidden = true;
    section.setAttribute(
      'aria-label',
      'Respostas automáticas',
    );

    const heading = document.createElement('h2');
    heading.textContent = 'Respostas automáticas';

    const message = document.createElement('p');
    message.textContent = 'Abra esta seção para carregar suas respostas.';

    section.append(heading, message);

    if (announcements) {
      announcements.after(section);
    } else {
      content.append(section);
    }
  }

  if (
    !sidebar.querySelector(
      `a[href="#${AUTO_RESPONSE_SECTION}"]`,
    )
  ) {
    const announcementsLink = sidebar.querySelector(
      '.dashboard-nav-link[href="#mensagens"]',
    );

    if (!announcementsLink) return null;

    // Clona somente a estrutura visual do link existente.
    const link = announcementsLink.cloneNode(true);

    link.removeAttribute('id');
    link.removeAttribute('aria-current');
    link.removeAttribute('aria-disabled');
    link.removeAttribute('tabindex');

    link.href = `#${AUTO_RESPONSE_SECTION}`;
    link.className = 'dashboard-nav-link';

    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '↩';

    const label = document.createElement('span');
    label.textContent = 'Respostas automáticas';

    link.replaceChildren(icon, label);

    if (announcementsLink.parentElement?.tagName === 'LI') {
      const item = document.createElement('li');
      item.append(link);
      announcementsLink.parentElement.after(item);
    } else {
      announcementsLink.after(link);
    }
  }

  return section;
}

export function initializeDashboardNavigation() {
  const main = document.getElementById('conteudo');
  const sidebar = document.getElementById('dashboard-sidebar');

  if (!main || !sidebar) return;

  const autoSection = mountAutoResponses(main, sidebar);

  const sections = new Map(
    [...main.querySelectorAll(
      '.dashboard-content > .dashboard-section[id]',
    )].map((section) => [section.id, section]),
  );

  const overview = sections.get('visao-geral');

  if (!overview) return;

  const menuLinks = sidebar.querySelectorAll(
    '.dashboard-nav-link[href^="#"]',
  );

  let autoLoading = false;
  let autoLoaded = false;
  let autoController = null;
  let sessionExpired = false;

  function expireSession() {
    sessionExpired = true;
    autoController?.disable();

    const loginStatus = document.getElementById('login-status');

    if (loginStatus) {
      loginStatus.textContent = 'Entre novamente com o Discord.';
    }

    if (
      autoSection &&
      !autoSection.querySelector('[data-auto-response-login]')
    ) {
      const login = document.createElement('a');
      login.href = '/auth/discord';
      login.dataset.autoResponseLogin = '';
      login.textContent = 'Entrar novamente com o Discord';
      autoSection.append(login);
    }
  }

  async function loadAutoResponses() {
    if (
      !autoSection ||
      autoLoading ||
      autoLoaded ||
      sessionExpired
    ) {
      return;
    }

    autoLoading = true;

    const heading = document.createElement('h2');
    heading.textContent = 'Respostas automáticas';

    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    message.textContent = 'Carregando respostas automáticas…';

    autoSection.replaceChildren(heading, message);

    try {
      const match = window.location.pathname.match(
        /^\/dashboard\/servers\/(\d{17,20})\/?$/,
      );

      if (!match) {
        throw new Error(
          'Abra o dashboard de um servidor para configurar as respostas.',
        );
      }

      await loadPanelStyles();

      const { initializeAutoResponses } = await import(
        './auto-responses.js'
      );

      // Mantém o título e a mensagem de carregamento até
      // o módulo estar disponível.
      const root = document.createElement('div');
      autoSection.replaceChildren(root);

      autoController = await initializeAutoResponses({
        root,
        guildId: match[1],
        onSessionExpired: expireSession,
      });

      autoLoaded = true;

      if (sessionExpired) {
        autoController?.disable();
      }
    } catch (error) {
      const title = document.createElement('h2');
      title.textContent = 'Respostas automáticas';

      const notice = document.createElement('p');
      notice.setAttribute('role', 'alert');
      notice.textContent =
        error.message || 'Não foi possível abrir esta tela.';

      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Tentar novamente';
      retry.addEventListener('click', () => {
        void loadAutoResponses();
      });

      autoSection.replaceChildren(title, notice, retry);
    } finally {
      autoLoading = false;
    }
  }

  function showSection(id, moveFocus = false) {
    const selected = sections.get(id) ?? overview;

    for (const section of sections.values()) {
      section.hidden = section !== selected;
    }

    for (const link of menuLinks) {
      if (link.hash === `#${selected.id}`) {
        link.setAttribute('aria-current', 'page');

        const category = link.closest('details');
        if (category) category.open = true;
      } else {
        link.removeAttribute('aria-current');
      }
    }

    if (selected.id === AUTO_RESPONSE_SECTION) {
      void loadAutoResponses();
    }

    if (!moveFocus) return;

    const heading = selected.querySelector('h1, h2');

    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }

    if (window.matchMedia('(max-width: 760px)').matches) {
      main.scrollIntoView({ block: 'start' });
    } else {
      window.scrollTo(0, 0);
    }
  }

  function handleClick(event) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const link = event.target.closest?.('a[href^="#"]');
    if (!link) return;

    const id = link.hash.slice(1);

    if (!sections.has(id)) return;

    event.preventDefault();

    if (window.location.hash !== link.hash) {
      window.history.pushState(null, '', link.hash);
    }

    showSection(id, true);
  }

  sidebar.addEventListener('click', handleClick);
  main.addEventListener('click', handleClick);

  window.addEventListener('popstate', () => {
    showSection(window.location.hash.slice(1), true);
  });

  window.addEventListener('hashchange', () => {
    showSection(window.location.hash.slice(1), true);
  });

  showSection(window.location.hash.slice(1));
}
export function initializeDashboardNavigation() {
  const main = document.getElementById('conteudo');
  const sidebar = document.getElementById('dashboard-sidebar');

  if (!main || !sidebar) return;

  const sections = new Map(
    [...main.querySelectorAll('.dashboard-content > .dashboard-section[id]')]
      .map((section) => [section.id, section]),
  );

  const overview = sections.get('visao-geral');

  if (!overview) return;

  const menuLinks = sidebar.querySelectorAll(
    '.dashboard-nav-link[href^="#"]',
  );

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

    if (!moveFocus) return;

    const heading = selected.querySelector('h1, h2');

    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }

    // No celular, o menu fica acima do conteúdo.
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

    // Links como “Ir para o conteúdo” mantêm o comportamento normal.
    if (!sections.has(id)) return;

    event.preventDefault();

    if (window.location.hash !== link.hash) {
      window.history.pushState(null, '', link.hash);
    }

    showSection(id, true);
  }

  sidebar.addEventListener('click', handleClick);
  main.addEventListener('click', handleClick);

  // Voltar e Avançar também trocam a categoria exibida.
  window.addEventListener('popstate', () => {
    showSection(window.location.hash.slice(1), true);
  });

  showSection(window.location.hash.slice(1));
}
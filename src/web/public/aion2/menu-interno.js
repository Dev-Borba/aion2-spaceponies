(() => {
  const sidebar = document.getElementById('aion-sidebar');
  const toggle = document.getElementById('as-toggle');
  if (!sidebar || !toggle) return;

  function setOpen(open) {
    sidebar.classList.toggle('as-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '✕ Fechar' : '☰ Menu';
  }
  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });
  window.matchMedia('(max-width:800px)').addEventListener('change', () => setOpen(false));
})();
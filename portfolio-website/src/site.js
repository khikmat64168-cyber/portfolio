// Small progressive enhancements: mobile menu, sticky-nav state, active section, hero entrance.
(() => {
  const root = document.documentElement;
  const ready = () => requestAnimationFrame(() => root.classList.add('is-ready'));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(ready); else ready();

  const nav = document.querySelector('[data-nav]');
  const toggle = document.querySelector('[data-nav-toggle]');
  if (nav && toggle) {
    const close = () => { nav.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); };
    toggle.addEventListener('click', () => {
      const open = !nav.classList.contains('is-open');
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    });
    nav.querySelectorAll('.nav__links a').forEach((a) => a.addEventListener('click', close));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  const onScroll = () => nav && nav.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Highlight the nav link (home) or rail link (case study) of the section in view.
  const watch = (links, attr) => {
    const map = new Map();
    links.forEach((a) => { const el = document.getElementById(a.getAttribute(attr)); if (el) map.set(el, a); });
    if (!map.size || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((l) => l.classList.remove('is-active'));
        map.get(en.target).classList.add('is-active');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    map.forEach((_, el) => io.observe(el));
  };
  if (document.body.classList.contains('page-home')) watch([...document.querySelectorAll('[data-nav-link]')], 'data-nav-link');
  watch([...document.querySelectorAll('[data-rail-link]')], 'data-rail-link');
})();

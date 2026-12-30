/* Navigation and keyboard behavior for the public landing page. */
(() => {
  'use strict';
  const root = document.getElementById('tg-landing');
  if (!root) return;
  const menu = document.getElementById('tg-public-nav');
  const menuButton = root.querySelector('.tg-menu-toggle');
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const closeMenu = () => { menu.classList.remove('tg-nav-open'); menuButton.setAttribute('aria-expanded', 'false'); menuButton.setAttribute('aria-label', 'Abrir menu'); };
  menuButton.addEventListener('click', () => {
    const open = menu.classList.toggle('tg-nav-open');
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
  });
  root.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || link.getAttribute('href') === '#' || link.hasAttribute('onclick')) return;
    const target = document.getElementById(link.getAttribute('href').slice(1));
    if (!target) return;
    event.preventDefault(); closeMenu();
    target.scrollIntoView({behavior: reduced() ? 'auto' : 'smooth', block:'start'});
    if (target.id === 'tg-entrar') document.getElementById('landEmail').focus({preventScroll:true});
    else { target.setAttribute('tabindex','-1'); target.focus({preventScroll:true}); }
    history.replaceState(null,'',link.getAttribute('href'));
  });
  document.addEventListener('click', e => { if (!e.target.closest('.nav')) closeMenu(); });
  const preview = document.getElementById('tg-platform-preview');
  const screens = [
    ['ordens', 'Ordens de serviço', 'Consulte os trabalhos pendentes e atribua cada serviço a um técnico.'],
    ['tecnico', 'O meu dia', 'No telemóvel, o técnico vê a morada e inicia a intervenção.'],
    ['painel', 'Painel inicial', 'Acompanhe a agenda, os contratos e os alertas da equipa.'],
    ['scie', 'FireTrack · SCIE', 'Veja as manutenções por zona e por prazo. Extra com ativação a partir do Pack Pro.']
  ];
  let current = 0;
  const viewer = preview.querySelector(".tg-viewer");
  const zoom = preview.querySelector(".tg-zoom");
  function setZoom(active) {
    viewer.classList.toggle("expanded", active);
    zoom.setAttribute("aria-pressed", String(active));
    zoom.textContent = active ? "Ver imagem completa" : "Ampliar imagem";
    viewer.scrollTo(0, 0);
  }
  zoom.addEventListener("click", () => setZoom(!viewer.classList.contains("expanded")));
  function showScreen(index) {
    current = (index + screens.length) % screens.length;
    const [file, title, caption] = screens[current];
    const image = preview.querySelector('.tg-viewer img');
    image.alt = title;
    image.src = 'assets/app/' + file + '.webp';
    preview.querySelector('#tg-preview-title').textContent = (current + 1) + ' / ' + screens.length + ' · ' + title;
    preview.querySelector('.tg-controls span').textContent = caption;
    setZoom(false);
  }
  root.querySelectorAll('[data-tg-preview], [data-shot]').forEach(button => {
    button.addEventListener('click', () => {
      showScreen(Number(button.dataset.shot || 0));
      preview.showModal();
    });
  });
  preview.querySelectorAll('[data-step]').forEach(button => {
    button.addEventListener('click', () => showScreen(current + Number(button.dataset.step)));
  });
  preview.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      showScreen(current + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  root.querySelector('[data-tg-preview-close]').addEventListener('click', () => preview.close());
  preview.addEventListener('click', e => { if (e.target === preview) { const b=preview.getBoundingClientRect(); if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)preview.close(); } });

  const overlays = [
    {id:'tg-calc-wizard-overlay', close: () => fecharWizardCalc()},
    {id:'tg-signup-overlay', close: () => fecharModalSignup()}
  ];
  let returnFocus = null;
  // Capture before inline onclick handlers open a dialog.
  document.addEventListener('click', e => {
    if (!overlays.some(o => document.getElementById(o.id).classList.contains('open')) && !e.target.closest('#tg-platform-preview')) returnFocus = e.target.closest('a,button') || document.activeElement;
  }, true);
  overlays.forEach(o => {
    const overlay = document.getElementById(o.id);
    let wasOpen = false;
    new MutationObserver(() => {
      const open = overlay.classList.contains('open');
      if (open === wasOpen) return;
      wasOpen = open;
      if (open) {
        const dialog = overlay.querySelector('[role="dialog"]');
        if (!overlay.contains(document.activeElement)) dialog.focus();
      } else if (!overlays.some(x => document.getElementById(x.id).classList.contains('open')) && returnFocus?.isConnected) returnFocus.focus({preventScroll:true});
    }).observe(overlay,{attributes:true,attributeFilter:['class']});
    overlay.addEventListener('click', e => { if (e.target === overlay) o.close(); });
  });
  document.addEventListener('keydown', e => {
    const active = overlays.find(o => document.getElementById(o.id).classList.contains('open'));
    if (e.key === 'Escape') {
      if (active) { e.preventDefault(); active.close(); }
      else if (menu.classList.contains('tg-nav-open')) { closeMenu(); menuButton.focus(); }
      return;
    }
    if (e.key !== 'Tab' || !active) return;
    const overlay = document.getElementById(active.id);
    const nodes = [...overlay.querySelectorAll('a[href],button,input,select,textarea,[tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
    const first = nodes[0], last = nodes.at(-1);
    if (!first) return;
    if (e.shiftKey && (document.activeElement === first || !nodes.includes(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !nodes.includes(document.activeElement))) { e.preventDefault(); first.focus(); }
  });
})();

// SALAVERA · Landings /descubre: vídeo ligero en escritorio, contenido publicado desde el panel y botón «Empezar»
(() => {
  'use strict';
  const PROD_API = 'https://salavera-panel.info-salaveraphoto.workers.dev';
  const API = window.SLVR_API || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:8787' : PROD_API);
  const q = document.getElementById('quiz');
  const slug = q && q.dataset.landing;
  // 1) Vídeo de fondo solo en pantallas grandes, sin ahorro de datos ni movimiento reducido
  const v = document.querySelector('.dsc-hero video[data-src]');
  const saveData = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ''));
  if (v && matchMedia('(min-width: 900px)').matches && !saveData && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const go = () => { v.src = v.dataset.src; v.hidden = false; v.play().then(() => v.classList.add('on')).catch(() => {}); };
    document.readyState === 'complete' ? setTimeout(go, 300) : addEventListener('load', () => setTimeout(go, 300));
  }
  // 2) Botón «Empezar» de la cabecera: se oculta mientras el cuestionario está a la vista
  const btn = document.querySelector('.dsc-go');
  if (q && btn && 'IntersectionObserver' in window) new IntersectionObserver(es => btn.classList.toggle('off', es[0].isIntersecting), { threshold: .25 }).observe(q);
  // 3) Textos, imagen y vídeo publicados desde el panel (Captación › Landing pages)
  const custom = window.SLVR_LANDING_SLUG || slug;
  if (!custom) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => /^(https:\/\/|\/)[^\s"'<>]*$/.test(u || '');
  if (window.SLVR_PREVIEW) {
    // Vista previa: borradores guardados por el panel en este navegador
    const P = new URLSearchParams(location.search); let c = null;
    try { const d = JSON.parse(localStorage.getItem('slvr_prev_landing') || 'null'); if (P.get('l') && d && d.slug === P.get('l')) c = d.contenido; } catch (e) {}
    if (!c && P.get('f')) c = { form: P.get('f') };
    if (c) apply(c); else document.dispatchEvent(new CustomEvent('slvr:landing', { detail: null }));
    return;
  }
  fetch(API + '/api/captacion/publico?tipo=landing&slug=' + encodeURIComponent(custom)).then(r => r.json()).then(j => {
    const c = j && j.contenido; if (!c) { document.dispatchEvent(new CustomEvent('slvr:landing', { detail: null })); return; }
    apply(c);
  }).catch(() => document.dispatchEvent(new CustomEvent('slvr:landing', { detail: null })));
  function apply(c) {
    for (const k of ['kicker', 'h1', 'sub']) { const el = document.querySelector(`[data-ed="${k}"]`); if (el && c[k]) el.textContent = c[k]; }
    if (c.h1) document.title = c.h1 + ' · SALAVERA';
    const bl = document.querySelector('[data-ed-list="bul"]'); if (bl && Array.isArray(c.bul) && c.bul.length) bl.innerHTML = c.bul.slice(0, 4).map(b => `<li>${esc(b)}</li>`).join('');
    document.querySelectorAll('[data-ed-cta]').forEach(a => { if (c.cta) a.firstChild.textContent = c.cta + ' '; });
    const img = document.querySelector('[data-ed-img]');
    if (img && safeUrl(c.imagen)) img.src = c.imagen;
    if (v && c.video === '') { v.remove(); }
    else if (v && safeUrl(c.video)) { v.dataset.src = c.video; if (v.src) { v.src = c.video; v.play().catch(() => {}); } }
    if (Array.isArray(c.faq) && c.faq.length) { const f = document.querySelector('.dsc-faq'); if (f) f.innerHTML = c.faq.filter(x => x && x.q && x.a).map(x => `<details><summary>${esc(x.q)}</summary>${x.a.trim() === '{colaboraciones}' ? '<div data-colab>' + String(window.SLVR_COLAB || '').split(/\n\s*\n/).map(t => '<p>' + esc(t.trim()) + '</p>').join('') + '</div>' : '<p>' + esc(x.a) + '</p>'}</details>`).join(''); }
    document.dispatchEvent(new CustomEvent('slvr:landing', { detail: c }));
  }
})();

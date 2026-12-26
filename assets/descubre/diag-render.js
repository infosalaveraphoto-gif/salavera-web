// SALAVERA · Pinta las secciones del diagnóstico v2 (cuestionario, PDF, página del diagnóstico y panel)
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hex = h => /^#[0-9a-f]{3,8}$/i.test(h || '') ? h : '#888888';
  const K = {
    destacado: s => `<div class="dg-hl"><p class="dg-h">${esc(s.h)}</p>${s.p ? `<p>${esc(s.p)}</p>` : ''}</div>`,
    texto: s => `<p>${esc(s.p)}</p>`,
    parrafos: s => (s.items || []).map(p => `<p>${esc(p)}</p>`).join(''),
    lista: s => `<ul>${(s.items || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`,
    chips: s => `<ul class="dg-chips">${(s.items || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`,
    pilares: s => `<ol class="dg-pil">${(s.items || []).map(x => `<li><div class="dg-pt"><b>${esc(x.t)}</b>${x.p != null ? `<span>${esc(x.p)} %</span>` : ''}</div>${x.p != null ? `<i style="--w:${Math.max(0, Math.min(100, +x.p || 0))}%"></i>` : ''}<p>${esc(x.d)}</p></li>`).join('')}</ol>`,
    ideas: s => `<ol class="dg-ideas">${(s.items || []).map(x => `<li><b>${esc(x.t)}</b><p>${esc(x.d)}</p></li>`).join('')}</ol>`,
    semana: s => `<div class="dg-week">${(s.items || []).map(x => `<div class="${/^Descanso/.test(x.c) ? 'off' : ''}"><b>${esc(x.d)}</b><span>${esc(x.c)}</span></div>`).join('')}</div>${s.nota ? `<p class="dg-note">${esc(s.nota)}</p>` : ''}`,
    paleta: s => `<div class="dg-pal">${(s.items || []).map(x => `<figure><i style="background:${hex(x.hex)}"></i><figcaption>${esc(x.n)}<small>${esc(hex(x.hex))}</small></figcaption></figure>`).join('')}</div>`,
    timeline: s => `<ol class="dg-tl">${(s.items || []).map(x => `<li><span>${esc(x.w)}</span><b>${esc(x.t)}</b></li>`).join('')}</ol>${s.nota ? `<p class="dg-note">${esc(s.nota)}</p>` : ''}`
  };
  const WIDE = ['pilares', 'ideas', 'semana', 'paleta', 'timeline', 'destacado'];
  window.SLVR_DIAG = {
    sections(d) {
      if (!d || !Array.isArray(d.secciones)) return '';
      return `<div class="dg">${d.secciones.map(s => `<section class="dg-s dg-k-${esc(s.k)}${WIDE.includes(s.k) ? ' wide' : ''}" data-id="${esc(s.id)}"><h3>${esc(s.t)}</h3>${(K[s.k] || K.texto)(s)}</section>`).join('')}</div>`;
    },
    esc
  };
})();

// SALAVERA · Dossier del diagnóstico en PDF
// Construye un documento propio para imprimir (portada, resumen, secciones, siguiente paso),
// espera a que carguen las fotos y abre el diálogo de impresión. Limpia al terminar con «afterprint».
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WA = '34608408012';
  let FOTOS = null;
  const fotosJson = async () => { if (FOTOS) return FOTOS; try { FOTOS = await (await fetch('/assets/descubre/dossier.json')).json(); } catch (e) { FOTOS = {}; } return FOTOS; };
  // Carga una imagen (con tiempo máximo); si falla devuelve null
  const load = (src, ms = 3500) => new Promise(res => { if (!src) return res(null); const i = new Image(); let done = false; const fin = ok => { if (done) return; done = true; res(ok ? src : null); }; i.onload = () => fin(i.naturalWidth > 0); i.onerror = () => fin(false); setTimeout(() => fin(false), ms); i.src = src; });
  async function photos(sector, n) {
    const J = await fotosJson(); const set = J[sector] || J.otro || { fotos: [], local: [] };
    const out = [];
    for (const f of set.fotos || []) { if (out.length >= n) break; const ok = await load(f.src); if (ok) out.push({ src: ok, t: f.t }); }
    for (const l of set.local || []) { if (out.length >= n) break; const ok = await load(l, 3000); if (ok && !out.some(o => o.src === ok)) out.push({ src: ok, t: '' }); }
    return out;
  }
  const logo = () => { const s = document.querySelector('.dsc-top .logo svg'); return s ? s.outerHTML : '<b class="dp-wordmark">SALAVERA</b>'; };
  const SECTOR = { restaurante: 'Restauración', artista: 'Proyecto musical', empresa: 'Empresa', agencia: 'Agencia', 'marca-personal': 'Marca personal', creador: 'Creador de contenido', evento: 'Evento', boda: 'Boda', otro: 'Proyecto' };

  async function build(d, meta) {
    meta = meta || {};
    const sector = d.sector || 'otro';
    const ph = await photos(sector, 4);
    let fondo = null; for (const f of ((await fotosJson())[sector] || {}).fondo || []) if ((fondo = await load(f, 3000))) break;
    const fecha = (meta.fecha ? new Date(meta.fecha) : new Date()).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    const cliente = meta.cliente || 'Tu proyecto';
    const waTxt = `Hola Daniel, soy ${meta.nombre || cliente}. He leído mi diagnóstico${meta.ref ? ' (ref. ' + meta.ref + ')' : ''} y me gustaría comentarlo.`;
    const waUrl = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(waTxt);
    const meetUrl = meta.url ? meta.url + (meta.url.includes('?') ? '&' : '?') + 'reunion=1' : 'https://danielsalavera.com/descubre/';
    const el = document.createElement('div');
    el.id = 'dgPrint'; el.className = 'dp'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `
      <section class="dp-cover">
        ${ph[0] ? `<div class="dp-cover-img" style="background-image:url('${esc(ph[0].src)}')"></div>` : `<div class="dp-cover-img dp-noimg"><span>${esc(SECTOR[sector] || 'Proyecto')}</span></div>`}
        <div class="dp-cover-in">
          <div class="dp-logo">${logo()}</div>
          <div class="dp-cover-t">
            <span class="dp-k">Diagnóstico creativo · ${esc(SECTOR[sector] || 'Proyecto')}</span>
            <h1>${esc(cliente)}</h1>
            <p>${esc(d.titulo || '')}</p>
          </div>
          <dl class="dp-meta"><div><dt>Fecha</dt><dd>${esc(fecha)}</dd></div>${meta.ref ? `<div><dt>Referencia</dt><dd>${esc(meta.ref)}</dd></div>` : ''}<div><dt>Preparado por</dt><dd>Daniel Salavera · Director de fotografía</dd></div></dl>
        </div>
      </section>
      <section class="dp-intro">
        <span class="dp-k">Lo que nos has contado</span>
        <p class="dp-sum">${esc(d.resumen || '')}</p>
        ${ph.length > 1 ? `<div class="dp-photos"><div class="dp-strip">${ph.slice(1, 3).map(p => `<figure><img src="${esc(p.src)}" alt="">${p.t ? `<figcaption>${esc(p.t)}</figcaption>` : ''}</figure>`).join('')}</div><p class="dp-cap">Trabajo real del portfolio de SALAVERA.</p></div>` : ''}
      </section>
      <div class="dp-body">${window.SLVR_DIAG ? window.SLVR_DIAG.sections({ ...d, secciones: (d.secciones || []).filter(x => x.k !== 'chips') }) : ''}</div>
      <section class="dp-back">
        ${fondo ? `<div class="dp-back-img" style="background-image:url('${esc(fondo)}')"></div>` : ''}
        <div class="dp-back-in">
          <div class="dp-logo">${logo()}</div>
          <div class="dp-back-main"><div class="dp-back-extra"></div>
            ${(d.servicios || []).length ? `<span class="dp-k">${esc(d.t_servicios || 'Servicios recomendados')}</span><ul class="dp-serv">${d.servicios.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
            <span class="dp-k">Próximos pasos</span>
            <ol class="dp-pasos">${(d.pasos || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
            <h2>${d.modalidad === 'colaboracion' ? 'Hablemos de tu propuesta.' : 'Convirtamos este diagnóstico en un plan.'}</h2>
            <p>${d.modalidad === 'colaboracion' ? 'Cuéntanos la idea con más detalle y te diremos con claridad si podemos sumarnos.' : 'Hablamos 20 minutos para revisar tu proyecto, resolver dudas y acordar el siguiente paso, sin compromiso.'}</p>
            <div class="dp-btns"><a class="dp-btn solid" href="${esc(waUrl)}">Escribir por WhatsApp · 608 408 012</a><a class="dp-btn" href="${esc(meetUrl)}">Reservar una reunión</a><a class="dp-btn" href="https://danielsalavera.com/trabajo/">Ver el portfolio</a></div>
          </div>
          <div class="dp-back-foot"><p>Daniel Salavera · Director de fotografía · Madrid</p><p>danielsalavera.com · hello@danielsalavera.com · 608 408 012</p><p class="dp-aviso">${esc(d.aviso || '')}</p></div>
        </div>
      </section>`;
    // Todas las imágenes del documento cargadas antes de imprimir
    await Promise.all([...el.querySelectorAll('img')].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 3000); })));
    paginate(el);
    return el;
  }

  // Simula la paginación (A4 con márgenes de 16 y 18 mm: 263 mm útiles). Si la última página del cuerpo
  // queda casi vacía, sus secciones pasan a la contraportada, que tiene espacio libre.
  function paginate(el) {
    const PAGE = 263, MIN = 95, BREAKABLE = ['dg-k-ideas', 'dg-k-lista', 'dg-k-parrafos', 'dg-k-timeline'];
    el.style.cssText = 'display:block;position:absolute;left:-10000px;top:0;width:182mm;visibility:hidden';
    document.body.appendChild(el);
    const mm = px => px * 25.4 / 96;
    const simulate = () => {
      const blocks = [el.querySelector('.dp-intro'), ...el.querySelectorAll('.dp-body .dg-s')].filter(Boolean);
      let cur = 0, page = 1; const where = [];
      for (const b of blocks) {
        const cs = getComputedStyle(b); const h = mm(b.getBoundingClientRect().height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom));
        if (cur + h > PAGE) { if (BREAKABLE.some(c => b.classList.contains(c)) && PAGE - cur > 40) { cur = cur + h - PAGE; page++; } else { cur = h; page++; } } else cur += h;
        where.push({ b, page });
      }
      return { page, cur, where };
    };
    // La contraportada mide 296 mm; su contenido, con el margen de 16 mm incluido, tiene que caber en ella
    const cabe = () => { const i = el.querySelector('.dp-back-in'); i.style.cssText = 'position:relative;inset:auto;height:auto'; const h = mm(i.getBoundingClientRect().height); i.style.cssText = ''; return h <= 292; };
    try {
      const r = simulate();
      if (r.page > 1 && r.cur < MIN) {
        const extra = el.querySelector('.dp-back-extra');
        const back = el.querySelector('.dp-back'), ult = r.where.filter(w => w.page === r.page && !w.b.classList.contains('dp-intro')).map(w => ({ b: w.b, p: w.b.parentNode, n: w.b.nextSibling }));
        // Se prueba a pasar todas y, si no caben, una sola que baste para quitar esa página. Si nada encaja, conservan su página
        const probar = l => {
          l.forEach(x => extra.appendChild(x.b));
          for (const justa of [false, true]) { back.classList.toggle('dp-justa', justa); if (cabe() && simulate().page < r.page) return true; }
          back.classList.remove('dp-justa'); [...l].reverse().forEach(x => x.p.insertBefore(x.b, x.n)); return false;
        };
        [ult, ...ult.map(x => [x])].some(probar);
      }
      if (!cabe()) el.querySelector('.dp-back').classList.add('dp-justa');
    } catch (e) {}
    el.remove(); el.style.cssText = '';
  }

  async function prepare(d, meta) {
    cleanup();
    const el = await build(d, meta);
    document.body.appendChild(el);
    document.body.classList.add('qz-printing');
    if (document.fonts && document.fonts.ready) { try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]); } catch (e) {} }
    return el;
  }
  function cleanup() { const o = document.getElementById('dgPrint'); if (o) o.remove(); document.body.classList.remove('qz-printing'); }
  async function print(d, meta, btn) {
    const txt = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Preparando el PDF…'; }
    try {
      await prepare(d, meta);
      let done = false; const end = () => { if (done) return; done = true; cleanup(); if (btn) { btn.disabled = false; btn.textContent = txt; } };
      window.addEventListener('afterprint', end, { once: true });
      // Respaldo: algunos navegadores móviles no emiten afterprint; se limpia al volver a la página
      const mq = window.matchMedia && matchMedia('print'); if (mq && mq.addEventListener) { const f = e => { if (!e.matches) { mq.removeEventListener('change', f); setTimeout(end, 0); } }; mq.addEventListener('change', f); }
      document.addEventListener('visibilitychange', function v() { if (document.visibilityState === 'visible' && done === false && !matchMedia('print').matches) { setTimeout(end, 1000); document.removeEventListener('visibilitychange', v); } });
      window.print();
    } catch (e) { cleanup(); if (btn) { btn.disabled = false; btn.textContent = txt; } }
  }
  window.SLVR_DOSSIER = { prepare, print, cleanup };
})();

// SALAVERA · Motor de cuestionarios de /descubre
(() => {
  'use strict';
  const PROD_API = 'https://salavera-panel.info-salaveraphoto.workers.dev';
  const API = window.SLVR_API || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:8787' : PROD_API);
  const root = document.getElementById('quiz');
  if (!root || !window.SLVR_FORMS) return;
  let LANDING = root.dataset.landing || 'principal';
  const LANDING_SET = v => { LANDING = v; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 14));
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Foco: solo se mueve tras una interacción; con teclado va al primer control, con el dedo o el ratón al título
  let KB = false, INTERACTED = false;
  addEventListener('keydown', e => { INTERACTED = true; if (e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ' || /^[a-z]$/i.test(e.key)) KB = true; }, true);
  addEventListener('pointerdown', () => { INTERACTED = true; KB = false; }, true);
  // Vista previa desde el panel: no registra eventos ni guarda contactos
  const PREVIEW = !!window.SLVR_PREVIEW;
  const prevToken = () => { try { return localStorage.getItem('slvr_panel') || ''; } catch (e) { return ''; } };
  // Navegadores integrados (Instagram, Facebook, TikTok): no permiten imprimir ni descargar el PDF
  const INAPP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok/i.test(navigator.userAgent || '');
  const DIAG_URL = t => location.origin + (root.dataset.base ? new URL(root.dataset.base, location.href).pathname : '/') + 'descubre/diagnostico/?t=' + t;

  // ---------- Medición (sin datos personales) ----------
  const T = (() => {
    let ses; try { ses = sessionStorage.getItem('slvr_ses') || uid(); sessionStorage.setItem('slvr_ses', ses); } catch (e) { ses = uid(); }
    const u = new URLSearchParams(location.search); let utm = {};
    try { utm = JSON.parse(sessionStorage.getItem('slvr_utm') || '{}'); } catch (e) {}
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'].forEach(k => { if (u.get(k)) utm[k] = u.get(k).slice(0, 200); });
    if (!utm.referrer && document.referrer && !document.referrer.startsWith(location.origin)) utm.referrer = document.referrer.slice(0, 200);
    if (!utm.landing_url) utm.landing_url = location.pathname;
    try { sessionStorage.setItem('slvr_utm', JSON.stringify(utm)); } catch (e) {}
    const canal = utm.fbclid || /facebook|instagram|meta/i.test(utm.utm_source || '') ? 'meta' : utm.gclid || /google/i.test(utm.utm_source || '') ? 'google' : utm.utm_source ? 'otros' : utm.referrer ? 'referido' : 'directo';
    // Mapa de eventos internos → plataformas (solo si están configuradas y hay consentimiento)
    const MAP = { PageView: ['PageView', 'page_view'], ViewContent: ['ViewContent', 'view_item'], QuizStart: ['QuizStart', 'quiz_start'], QuizProgress: [null, 'quiz_progress'], QuizComplete: ['QuizComplete', 'quiz_complete'], Lead: ['Lead', 'generate_lead'], QualifiedLead: ['QualifiedLead', 'qualified_lead'], Schedule: ['Schedule', 'schedule'] };
    const sent = new Set();
    const send = (evento, paso) => {
      if (PREVIEW) return;
      const k = evento + '|' + (paso || ''); if (sent.has(k)) return; sent.add(k);
      const body = JSON.stringify({ sesion: ses, landing: LANDING, evento, paso: paso || '', utm, canal });
      try { fetch(API + '/api/captacion/evento', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {}); } catch (e) {}
      const cfg = window.SLVR_TRACKING || {};
      if (!cfg.consent) return; // sin consentimiento no se envía nada a terceros
      const [meta, ga] = MAP[evento] || [];
      const eid = ses + '-' + k; // id compartido para deduplicar con la API de conversiones
      if (meta && window.fbq) { ['PageView', 'ViewContent', 'Lead', 'Schedule'].includes(meta) ? fbq('track', meta, { content_name: LANDING }, { eventID: eid }) : fbq('trackCustom', meta, { content_name: LANDING }, { eventID: eid }); }
      if (ga && window.gtag) gtag('event', ga, { landing: LANDING, step: paso || undefined });
      if (window.dataLayer) dataLayer.push({ event: 'slvr_' + evento, landing: LANDING, step: paso || undefined });
    };
    return { send, utm, ses, canal };
  })();
  if (!root.dataset.wait) T.send('PageView');
  const pf = document.querySelector('[data-portfolio]');
  if (pf && 'IntersectionObserver' in window) { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { T.send('ViewContent'); io.disconnect(); } }, { threshold: .3 }); io.observe(pf); }

  // Versión publicada desde el panel (si existe) de un cuestionario; null si no hay o tarda demasiado
  const pubCache = {};
  const publicado = (slug, ms) => {
    if (PREVIEW) return Promise.resolve(null);
    return pubCache[slug] = pubCache[slug] || (async () => {
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
        const r = await fetch(API + '/api/captacion/publico?tipo=form&slug=' + encodeURIComponent(slug), { signal: ctl.signal });
        clearTimeout(t); const j = await r.json(); if (j && j.contenido && Array.isArray(j.contenido.steps)) return { ...j.contenido, id: j.contenido.id || slug };
      } catch (e) {}
      return null;
    })();
  };
  // Política de colaboraciones: texto por defecto o el publicado desde el panel
  let colabP = null;
  const colabTexto = () => colabP = colabP || (async () => {
    try { const r = await fetch(API + '/api/captacion/publico?tipo=colaboraciones'); const j = await r.json(); if (j && j.texto) window.SLVR_COLAB = j.texto; } catch (e) {}
    document.querySelectorAll('[data-colab]').forEach(el => el.innerHTML = colabHtml());
  })();
  const colabHtml = () => String(window.SLVR_COLAB || '').split(/\n\s*\n/).filter(x => x.trim()).map(x => `<p>${esc(x.trim())}</p>`).join('');

  const RUTAS = window.SLVR_RUTAS || {};
  const esGeneral = F => /^(vista-previa-)?general$/.test(F.id || '');
  let bound = false, gen = 0;
  // opt: { key, state, ruta } cuando se continúa desde el cuestionario general con uno especializado
  function boot(FORM, opt = {}) {
  const GEN = ++gen, RUTA = !!opt.ruta;
  const KEY = opt.key || 'slvr_quiz_' + FORM.id + '_' + LANDING;
  root.classList.remove('qz-done');
  // ---------- Estado ----------
  const preset = { ...(FORM.preset || {}) };
  if (root.dataset.sector && !preset.sector) {
    const so = SLVR_FORMS.general.steps[0].options.find(o => o.v === root.dataset.sector);
    if (so) preset.sector = { v: so.v, l: so.l, q: '¿Qué tipo de proyecto tienes?' };
  }
  let S = opt.state || { idem: uid(), answers: { ...preset }, i: 0, started: false, t0: Date.now(), done: false, result: null };
  let saved = null;
  if (!opt.state) try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
  if (saved && (Date.now() - (saved.ts || 0) > 7 * 864e5)) saved = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...S, ts: Date.now() })); } catch (e) {} };

  const ansV = id => { const a = S.answers[id]; return a ? a.v : undefined; };
  const visible = st => {
    if (preset[st.id] && st.id === 'sector') return false; // sector ya elegido por la landing
    const w = st.when; if (!w) return true;
    const v = ansV(w.id); const arr = Array.isArray(v) ? v : v == null ? [] : [v];
    if (w.in) return arr.some(x => w.in.includes(x));
    if (w.notIn) return !arr.some(x => w.notIn.includes(x));
    return true;
  };
  const steps = () => FORM.steps.filter(visible);
  // Pasos ya respondidos en el recorrido anterior: no se vuelven a preguntar, pero se pueden cambiar en la revisión
  const hecho = st => (S.carried || []).includes(st.id) && !!S.answers[st.id];
  const evento = id => RUTA ? FORM.id + ':' + id : id;
  if (FORM.steps.some(st => st.colab)) colabTexto();
  const encaja = w => { const v = ansV(w.id), a = Array.isArray(v) ? v : v == null ? [] : [v]; return w.only ? a.length > 0 && a.every(x => w.only.includes(x)) : a.some(x => (w.in || []).includes(x)); };
  const hoyISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const campoOk = (f, v) => !f.req || (!!v && (!f.futura || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= hoyISO() && v < '2100')));
  const qText = st => { const qv = (st.qVar || []).find(encaja); if (qv) return qv.q; if (st.qAlt) { const v = ansV(st.qAlt.when.id); if (st.qAlt.when.in.includes(v)) return st.qAlt.q; } return st.q; };

  // ---------- Pintado ----------
  const $ = s => root.querySelector(s);
  root.innerHTML = `<div class="qz-head"><button type="button" class="qz-back" aria-label="Volver a la pregunta anterior" hidden>←<span> Atrás</span></button><div class="qz-prog" role="progressbar" aria-label="Progreso del cuestionario" aria-valuemin="0" aria-valuemax="100"><i></i></div><span class="qz-count" aria-hidden="true"></span></div><div class="qz-stage" aria-live="polite"></div>`;
  const stage = $('.qz-stage'), back = $('.qz-back'), bar = $('.qz-prog i'), cnt = $('.qz-count'), prog = $('.qz-prog');

  const setProg = (n, total, phase) => {
    const pct = phase === 'review' ? 92 : phase === 'contact' ? 96 : phase === 'result' ? 100 : Math.round(((n + (RUTA ? 1 : 0)) / (total + 2 + (RUTA ? 1 : 0))) * 100);
    bar.style.width = pct + '%'; prog.setAttribute('aria-valuenow', pct);
    cnt.textContent = phase === 'q' ? `${n + 1 + (RUTA ? 1 : 0)} / ${total + (RUTA ? 1 : 0)}` : phase === 'review' ? 'Revisión' : phase === 'contact' ? 'Último paso' : '';
  };
  const swap = (html, dir = 1) => {
    stage.classList.remove('in'); stage.style.setProperty('--dir', dir);
    const run = () => { stage.innerHTML = html; void stage.offsetWidth; stage.classList.add('in'); if (!INTERACTED) return; const f = (KB && stage.querySelector('[data-focus]')) || stage.querySelector('h2'); if (f) f.focus({ preventScroll: true }); };
    RM ? run() : setTimeout(run, 140);
  };
  const scrollIn = () => { const r = root.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.4) root.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); };

  function render(dir = 1) {
    const list = steps();
    if (S.i >= list.length) return S.i === list.length ? review(dir) : contact(dir);
    const st = list[S.i];
    back.hidden = S.i === 0 && !RUTA;
    setProg(S.i, list.length, 'q');
    const a = S.answers[st.id];
    let body = '';
    if (st.type === 'single' || st.type === 'multi') {
      const sel = a ? (Array.isArray(a.v) ? a.v : [a.v]) : [];
      body = `<div class="qz-opts${st.options.length > 6 ? ' many' : ''}" role="${st.type === 'single' ? 'radiogroup' : 'group'}" aria-label="${esc(qText(st))}">${st.options.map((o, k) => `<button type="button" class="qz-opt" role="${st.type === 'single' ? 'radio' : 'checkbox'}" aria-checked="${sel.includes(o.v)}" data-v="${esc(o.v)}"${k === 0 ? ' data-focus' : ''}><span class="qz-k" aria-hidden="true">${String.fromCharCode(65 + k)}</span><span class="qz-l">${esc(o.l)}</span><span class="qz-tick" aria-hidden="true"></span></button>`).join('')}</div>`;
      const fopt = st.options.find(o => o.field && sel.includes(o.v));
      if (st.options.some(o => o.field)) { const of = st.options.find(o => o.field).field; body += `<label class="qz-field qz-extra"${fopt ? '' : ' hidden'}><span>${esc(of.l)}</span><input type="${of.type || 'text'}" data-fid="${of.id}" value="${esc(ansV(of.id) || '')}"${of.futura ? ` min="${hoyISO()}"` : ''}></label><p class="qz-err" role="alert"></p>`; }
      if (st.type === 'multi') body += `<div class="qz-nav"><button type="button" class="btn solid qz-next" ${sel.length ? '' : 'disabled'}>Continuar <span class="arr">→</span></button><small>${st.max ? 'Hasta ' + st.max : ''}</small></div>`;
      if (st.colab) body += `<details class="qz-colab"><summary>Cómo funcionan las colaboraciones</summary><div data-colab>${colabHtml()}</div></details>`;
      if (st.type === 'single' && st.options.some(o => o.field)) body += `<div class="qz-nav"><button type="button" class="btn solid qz-next" ${sel.length ? '' : 'disabled'}>Continuar <span class="arr">→</span></button></div>`;
    } else if (st.type === 'fields') {
      body = `<div class="qz-fields">${st.fields.map((f, k) => {
        const v = esc(ansV(f.id) || '');
        const inp = f.type === 'textarea' ? `<textarea data-fid="${f.id}" rows="3" placeholder="${esc(f.ph || '')}"${k === 0 ? ' data-focus' : ''}>${v}</textarea>` : `<input type="${f.type === 'url' ? 'url' : f.type || 'text'}" data-fid="${f.id}" value="${v}" placeholder="${esc(f.ph || '')}"${f.req ? ' required' : ''}${k === 0 ? ' data-focus' : ''} autocomplete="off">`;
        return `<label class="qz-field"><span>${esc(f.l)}${f.req ? ' <b aria-hidden="true">*</b>' : ' <em>(opcional)</em>'}</span>${inp}</label>`;
      }).join('')}</div>${st.private ? '<p class="qz-private">🔒 Privado: estos enlaces solo se guardan en el panel interno.</p>' : ''}<div class="qz-nav"><button type="button" class="btn solid qz-next">Continuar <span class="arr">→</span></button>${st.fields.every(f => !f.req) ? '<button type="button" class="link qz-skip">Saltar</button>' : ''}</div><p class="qz-err" role="alert"></p>`;
    } else if (st.type === 'location') {
      const v = ansV(st.id) || '';
      const chips = st.chips || ['Madrid', 'Otra ciudad de España', 'Fuera de España', 'En remoto', 'Aún no lo sé'];
      body = `<div class="qz-chips">${chips.map(c => `<button type="button" class="qz-chip" aria-pressed="${v === c}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div><label class="qz-field"><span>${esc(st.label || 'O escribe la ciudad o provincia')}</span><input type="text" data-fid="${st.id}" value="${esc(chips.includes(v) ? '' : v)}" placeholder="Ej.: Valencia, Toledo, Lisboa…" autocomplete="address-level2" data-focus></label><div class="qz-nav"><button type="button" class="btn solid qz-next" ${v ? '' : 'disabled'}>Continuar <span class="arr">→</span></button></div>`;
    }
    swap(`<div class="qz-step" data-type="${st.type}"><span class="qz-num">Pregunta ${S.i + 1 + (RUTA ? 1 : 0)}</span><h2 tabindex="-1">${esc(qText(st))}</h2>${st.sub ? `<p class="qz-sub">${esc(st.sub)}</p>` : ''}${body}</div>`, dir);
    setTimeout(() => bind(st), RM ? 0 : 150);
  }

  function markStart() { if (!S.started) { S.started = true; T.send('QuizStart'); } }
  function answered(st) { markStart(); T.send('QuizProgress', evento(st.id)); S.stash = { ...(S.stash || {}), ...S.answers }; persist(); if (st.id === 'relacion' && ansV('relacion') === 'colaboracion') delete S.answers.presupuesto; }
  function next() {
    if (esGeneral(FORM) && RUTAS[ansV('sector')] && SLVR_FORMS[RUTAS[ansV('sector')]]) return irA(RUTAS[ansV('sector')]);
    S.i++; const l = steps(); while (S.i < l.length && hecho(l[S.i])) S.i++;
    persist(); render(1); scrollIn();
  }
  // Conserva del recorrido anterior solo las respuestas que existen en el cuestionario de destino
  function compatibles(F, from) {
    const out = {}, ids = [];
    for (const st of F.steps) {
      if (st.id === 'sector') continue;
      if (st.options) {
        const a = from[st.id]; if (!a) continue;
        const vs = (Array.isArray(a.v) ? a.v : [a.v]).filter(v => st.options.some(o => o.v === v)); if (!vs.length) continue;
        const ls = vs.map(v => st.options.find(o => o.v === v).l);
        out[st.id] = st.type === 'multi' ? { v: vs, l: ls, q: st.q } : { v: vs[0], l: ls[0], q: st.q }; ids.push(st.id);
        const ex = st.options.find(o => o.field); if (ex && from[ex.field.id] && vs.includes(ex.v)) out[ex.field.id] = from[ex.field.id];
      } else if (st.type === 'fields') { const f = st.fields.filter(x => from[x.id]); f.forEach(x => out[x.id] = from[x.id]); if (f.length && st.fields.every(x => !x.req || from[x.id])) ids.push(st.id); }
      else if (from[st.id]) { out[st.id] = from[st.id]; ids.push(st.id); }
    }
    return { out, ids };
  }
  // Cambia de cuestionario sin recargar: misma sesión, misma landing, misma atribución y un único inicio
  async function irA(slug) {
    if (S.yendo) return; S.yendo = true;
    const F = await publicado(slug, 1200) || SLVR_FORMS[slug]; delete S.yendo; if (GEN !== gen) return;
    const stash = { ...(S.stash || {}), ...S.answers }, sec = S.answers.sector, { out, ids } = compatibles(F, stash);
    const st = { ...S, form: slug, stash, answers: { ...(F.preset || {}), ...out, ...(sec ? { sector: sec } : {}) }, carried: ids, i: 0 };
    // Servicios fijados por el cuestionario (videoclips) mandan sobre los del general
    const inst = boot(F, { key: KEY, state: st, ruta: true }); inst.continuar();
  }
  function volver() {
    const G = SLVR_FORMS.general, stash = { ...(S.stash || {}), ...S.answers };
    publicado('general', 1200).then(P => { if (GEN !== gen) return; const F = P || G; const { out, ids } = compatibles(F, stash);
      const st = { ...S, form: 'general', stash, answers: { ...out, ...(stash.sector ? { sector: stash.sector } : {}) }, carried: ids, i: 0 };
      boot(F, { key: KEY, state: st }).mostrar(-1); });
  }

  function bind(st) {
    const opts = [...stage.querySelectorAll('.qz-opt')];
    const nb = stage.querySelector('.qz-next');
    if (st.type === 'single') {
      opts.forEach(b => b.addEventListener('click', () => {
        if (stage.dataset.lock) return;
        const o = st.options.find(x => x.v === b.dataset.v);
        S.answers[st.id] = { v: o.v, l: o.l, q: qText(st) };
        opts.forEach(x => x.setAttribute('aria-checked', x === b));
        const ex = stage.querySelector('.qz-extra');
        if (o.field) { ex.hidden = false; nb.disabled = false; ex.querySelector('input').focus(); return; }
        if (ex) { ex.hidden = true; delete S.answers[ex.querySelector('input').dataset.fid]; }
        stage.dataset.lock = 1; b.classList.add('pop'); answered(st); setTimeout(() => { delete stage.dataset.lock; next(); }, RM ? 0 : 280);
      }));
      if (nb) nb.addEventListener('click', () => { const ex = stage.querySelector('.qz-extra input'); const of = (st.options.find(o => o.field && o.v === ansV(st.id)) || {}).field; if (of && !campoOk(of, ex.value)) { stage.querySelector('.qz-err').textContent = ex.value ? 'Esa fecha ya ha pasado. Revísala.' : 'Elige el día para continuar.'; ex.focus(); return; } if (ex && ex.value) S.answers[ex.dataset.fid] = { v: ex.value, l: ex.value, q: ex.closest('label').querySelector('span').textContent }; answered(st); next(); });
    }
    if (st.type === 'multi') {
      opts.forEach(b => b.addEventListener('click', () => {
        const o = st.options.find(x => x.v === b.dataset.v);
        let cur = S.answers[st.id] ? [...S.answers[st.id].v] : [];
        if (cur.includes(o.v)) cur = cur.filter(x => x !== o.v);
        else if (o.solo) cur = [o.v];
        else { cur = cur.filter(x => !(st.options.find(y => y.v === x) || {}).solo); if (st.max && cur.length >= st.max) cur.shift(); cur.push(o.v); }
        if (cur.length) S.answers[st.id] = { v: cur, l: cur.map(v => st.options.find(y => y.v === v).l), q: qText(st) }; else delete S.answers[st.id];
        opts.forEach(x => x.setAttribute('aria-checked', cur.includes(x.dataset.v)));
        nb.disabled = !cur.length; persist();
      }));
      nb.addEventListener('click', () => { if (S.answers[st.id]) { answered(st); next(); } });
    }
    if (st.type === 'fields') {
      const err = stage.querySelector('.qz-err');
      const collect = () => {
        for (const f of st.fields) {
          const el = stage.querySelector(`[data-fid="${f.id}"]`); const v = el.value.trim();
          if (f.req && !v) { err.textContent = 'Rellena «' + f.l + '» para continuar.'; el.focus(); return false; }
          if (f.type === 'url' && v && !/^https?:\/\/\S+\.\S+/i.test(v)) { err.textContent = 'Revisa el enlace de «' + f.l + '» (debe empezar por https://).'; el.focus(); return false; }
          if (v) S.answers[f.id] = { v, l: v, q: f.l }; else delete S.answers[f.id];
        }
        return true;
      };
      nb.addEventListener('click', () => { if (collect()) { answered(st); next(); } });
      const sk = stage.querySelector('.qz-skip'); if (sk) sk.addEventListener('click', () => { st.fields.forEach(f => delete S.answers[f.id]); answered(st); next(); });
      stage.querySelectorAll('input').forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); nb.click(); } }));
    }
    if (st.type === 'location') {
      const inp = stage.querySelector('input');
      const setV = v => { if (v) S.answers[st.id] = { v, l: v, q: qText(st) }; else delete S.answers[st.id]; nb.disabled = !v; persist(); };
      stage.querySelectorAll('.qz-chip').forEach(c => c.addEventListener('click', () => {
        stage.querySelectorAll('.qz-chip').forEach(x => x.setAttribute('aria-pressed', x === c)); inp.value = '';
        if (c.dataset.c === 'Otra ciudad de España' || c.dataset.c === 'Fuera de España') { setV(''); inp.focus(); inp.placeholder = c.dataset.c === 'Fuera de España' ? 'País y ciudad' : 'Ciudad o provincia'; return; }
        setV(c.dataset.c); stage.dataset.lock = 1; c.classList.add('pop'); answered(st); setTimeout(() => { delete stage.dataset.lock; next(); }, RM ? 0 : 280);
      }));
      inp.addEventListener('input', () => { stage.querySelectorAll('.qz-chip').forEach(x => x.setAttribute('aria-pressed', false)); setV(inp.value.trim()); });
      inp.addEventListener('keydown', e => { if (e.key === 'Enter' && inp.value.trim()) { e.preventDefault(); nb.click(); } });
      nb.addEventListener('click', () => { if (S.answers[st.id]) { answered(st); next(); } });
    }
  }
  // Teclado: A, B, C… eligen opción
  root.addEventListener('keydown', e => {
    if (GEN !== gen) return;
    if (e.target.matches('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toUpperCase(); if (k.length !== 1 || k < 'A' || k > 'Z') return;
    const b = stage.querySelectorAll('.qz-opt')[k.charCodeAt(0) - 65]; if (b) { e.preventDefault(); b.click(); }
  });
  back.addEventListener('click', () => { if (S.i > 0) { S.i--; persist(); render(-1); } else if (RUTA) volver(); });

  // ---------- Revisión ----------
  function review(dir) {
    const list = steps();
    back.hidden = false; setProg(0, list.length, 'review');
    const rows = [];
    if (RUTA) rows.push({ k: -1, q: '¿Qué tipo de proyecto tienes?', l: S.answers.sector.l, edit: 'ruta' });
    else if (preset.sector && FORM.id === 'general') rows.push({ k: -1, q: '¿Qué tipo de proyecto tienes?', l: preset.sector.l, edit: 'sector' });
    list.forEach((st, k) => {
      const ids = st.type === 'fields' ? st.fields.map(f => f.id) : [st.id];
      const txt = ids.map(id => S.answers[id] && (Array.isArray(S.answers[id].l) ? S.answers[id].l.join(', ') : S.answers[id].l)).filter(Boolean).join(' · ');
      const extra = st.options && st.options.find(o => o.field) ? S.answers[st.options.find(o => o.field).field.id] : null;
      rows.push({ k, q: qText(st), l: (txt || '—') + (extra ? ' (' + extra.l + ')' : '') });
    });
    swap(`<div class="qz-step"><span class="qz-num">Casi está</span><h2 tabindex="-1">Revisa tus respuestas</h2><p class="qz-sub">Puedes cambiar cualquiera antes de ver tu diagnóstico.</p>
      <ol class="qz-review">${rows.map(r => `<li><div><small>${esc(r.q)}</small><b>${esc(r.l)}</b></div><button type="button" class="link" data-k="${r.k}"${r.edit ? ` data-edit="${r.edit}"` : ''}>Cambiar</button></li>`).join('')}</ol>
      <div class="qz-nav"><button type="button" class="btn solid qz-next" data-focus>Ver mi diagnóstico <span class="arr">→</span></button></div></div>`, dir);
    setTimeout(() => {
      stage.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
        if (b.dataset.edit === 'ruta') return volver();
        if (b.dataset.edit === 'sector') { delete preset.sector; delete S.answers.sector; S.i = 0; persist(); render(-1); return; }
        S.i = +b.dataset.k; S.carried = steps().filter((x, k) => k !== S.i && FORM.steps.includes(x)).map(x => x.id); persist(); render(-1);
      }));
      stage.querySelector('.qz-next').addEventListener('click', () => { T.send('QuizComplete'); S.i = list.length + 1; persist(); contact(1); scrollIn(); });
    }, RM ? 0 : 150);
  }

  // ---------- Contacto ----------
  function contact(dir) {
    const C = window.SLVR_CONTACT; const c = S.contact || {};
    const art = ansV('nombre_artistico');
    back.hidden = false; setProg(0, 1, 'contact');
    swap(`<form class="qz-step qz-contact" novalidate><span class="qz-num">Último paso</span><h2 tabindex="-1">${esc(C.q)}</h2><p class="qz-sub">${esc(C.sub)}</p>
      <div class="qz-grid">
        <label class="qz-field"><span>Nombre <b aria-hidden="true">*</b></span><input name="nombre" required autocomplete="name" value="${esc(c.nombre || '')}" data-focus></label>
        <label class="qz-field"><span>${FORM.id === 'videoclips' ? 'Nombre artístico' : 'Empresa o nombre artístico'} <em>(opcional)</em></span><input name="empresa" autocomplete="organization" value="${esc(c.empresa || art || '')}"></label>
        <label class="qz-field"><span>Email</span><input name="email" type="email" autocomplete="email" inputmode="email" value="${esc(c.email || '')}"></label>
        <label class="qz-field"><span>Teléfono o WhatsApp</span><input name="telefono" type="tel" autocomplete="tel" inputmode="tel" value="${esc(c.telefono || '')}"></label>
        <label class="qz-field"><span>Instagram <em>(opcional)</em></span><input name="instagram" placeholder="@usuario" value="${esc(c.instagram || '')}"></label>
        <label class="qz-field"><span>Web <em>(opcional)</em></span><input name="web_url" type="url" placeholder="https://" value="${esc(c.web_url || '')}"></label>
      </div>
      <fieldset class="qz-pref"><legend>¿Cómo prefieres que te contactemos?</legend>${[['whatsapp', 'WhatsApp'], ['llamada', 'Llamada'], ['email', 'Email']].map(([v, l], k) => `<label><input type="radio" name="pref_contacto" value="${v}"${c.pref_contacto === v ? ' checked' : ''}><span>${l}</span></label>`).join('')}<small class="qz-prefhint" aria-live="polite"></small></fieldset>
      <label class="qz-field"><span>¿Algo más que debamos saber? <em>(opcional)</em></span><textarea name="mensaje" rows="3">${esc(c.mensaje || '')}</textarea></label>
      <input type="text" name="web_hp" tabindex="-1" autocomplete="off" class="qz-hp" aria-hidden="true">
      <label class="qz-check"><input type="checkbox" name="consent_privacidad" required${c.consent_privacidad ? ' checked' : ''}><span>${esc(C.privacidad)} <a href="/privacidad/" target="_blank" rel="noopener">Leer la política</a> <b aria-hidden="true">*</b></span></label>
      <label class="qz-check"><input type="checkbox" name="consent_comercial"${c.consent_comercial ? ' checked' : ''}><span>${esc(C.comercial)} <em>(opcional)</em></span></label>
      <p class="qz-err" role="alert"></p>
      <div class="qz-nav"><button type="submit" class="btn solid qz-send">Ver mi diagnóstico <span class="arr">→</span></button></div>
      <p class="qz-legal">Responsable: Daniel Salavera Villa. Finalidad: preparar tu diagnóstico, valorar y priorizar tu solicitud con una puntuación interna que siempre revisa una persona, y contactarte. No vendemos tus datos; solo los tratan los proveedores técnicos que hacen funcionar la web. Puedes acceder a ellos, corregirlos o borrarlos escribiendo a hello@danielsalavera.com.</p>
    </form>`, dir);
    setTimeout(bindContact, RM ? 0 : 150);
  }
  let sending = false;
  function deriveInicio() {
    if (ansV('inicio')) return;
    const f = ansV('fecha_rodaje'); if (!f) { S.answers.inicio = { v: 'valorando', l: 'Sin fecha de rodaje', q: 'Inicio' }; return; }
    const d = new Date(f + '-01'), m = (d - new Date()) / (30 * 864e5);
    const v = m <= 0.6 ? 'ya' : m <= 1.2 ? 'mes' : m <= 3.5 ? '3-meses' : 'valorando';
    S.answers.inicio = { v, l: 'Rodaje: ' + d.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }), q: 'Inicio' };
  }
  function bindContact() {
    const f = stage.querySelector('form'), err = f.querySelector('.qz-err'), btn = f.querySelector('.qz-send');
    const read = () => { const o = {}; new FormData(f).forEach((v, k) => o[k] = typeof v === 'string' ? v.trim() : v); o.consent_privacidad = f.consent_privacidad.checked; o.consent_comercial = f.consent_comercial.checked; return o; };
    // Método de contacto según los datos: WhatsApp y llamada con teléfono válido; email con correo válido
    const telOk = v => { const n = String(v || '').replace(/\D/g, '').length; return n >= 9 && n <= 15; };
    const mailOk = v => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(v || '').trim());
    const syncPref = () => {
      const t = telOk(f.telefono.value), m = mailOk(f.email.value), hint = f.querySelector('.qz-prefhint');
      const rs = [...f.querySelectorAll('input[name=pref_contacto]')];
      rs.forEach(r => { r.disabled = r.value === 'email' ? !m : !t; r.closest('label').classList.toggle('off', r.disabled); });
      const cur = rs.find(r => r.checked);
      if (!cur || cur.disabled) { rs.forEach(r => r.checked = false); const pick = t ? rs.find(r => r.value === 'whatsapp') : m ? rs.find(r => r.value === 'email') : null; if (pick) pick.checked = true; }
      hint.textContent = !t && !m ? 'Escribe tu teléfono o tu email para elegir cómo te contactamos.' : !t ? 'Sin teléfono te contactaremos por email.' : !m ? 'Sin email te contactaremos por WhatsApp o llamada.' : '';
    };
    f.telefono.addEventListener('input', syncPref); f.email.addEventListener('input', syncPref); syncPref();
    f.addEventListener('input', () => { S.contact = read(); delete S.contact.web_hp; persist(); });
    f.addEventListener('submit', async e => {
      e.preventDefault(); if (sending) return;
      const c = read(); err.textContent = '';
      const bad = (m, el) => { err.textContent = m; if (el) el.focus(); };
      if (!c.nombre) return bad('Escribe tu nombre.', f.nombre);
      if (!c.email && !c.telefono) return bad('Déjanos un email o un teléfono para poder enviarte el diagnóstico.', f.email);
      if (c.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c.email)) return bad('Revisa el email.', f.email);
      if (c.telefono && !telOk(c.telefono)) return bad('Revisa el teléfono.', f.telefono);
      if (['whatsapp', 'llamada'].includes(c.pref_contacto) && !telOk(c.telefono)) return bad('Para contactarte por ' + (c.pref_contacto === 'whatsapp' ? 'WhatsApp' : 'llamada') + ' necesitamos tu teléfono.', f.telefono);
      if (c.pref_contacto === 'email' && !mailOk(c.email)) return bad('Para contactarte por email necesitamos tu correo.', f.email);
      if (!c.pref_contacto) c.pref_contacto = telOk(c.telefono) ? 'whatsapp' : 'email';
      if (c.web_url && !/^https?:\/\//i.test(c.web_url)) c.web_url = 'https://' + c.web_url;
      if (!c.consent_privacidad) return bad('Para continuar, acepta la política de privacidad.', f.consent_privacidad);
      deriveInicio();
      { const vis = new Set(steps().flatMap(st => [st.id, ...(st.fields || []).map(x => x.id), ...(st.options || []).filter(o => o.field).map(o => o.field.id)])); FORM.steps.forEach(st => { if (!vis.has(st.id) && !preset[st.id]) delete S.answers[st.id]; }); }
      sending = true; btn.disabled = true; btn.innerHTML = 'Preparando tu diagnóstico…';
      try {
        if (PREVIEW) {
          const r = await fetch(API + '/api/captacion/admin/docs/diag-prueba', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + prevToken() }, body: JSON.stringify({ respuestas: S.answers }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) throw new Error(r.status === 401 ? 'Vista previa: entra en el panel en esta misma ventana para ver el diagnóstico.' : (j.error || 'Error'));
          S.done = true; S.result = { ref: 'VISTA PREVIA', d: j.diagnostico, nombre: c.nombre.trim().split(/\s+/)[0], cliente: c.empresa || ansV('nombre_artistico') || c.nombre.trim().split(/\s+/)[0] }; result(S.result); return;
        }
        const r = await fetch(API + '/api/captacion/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
          idem: S.idem, landing: LANDING, formulario: FORM.id, sector: ansV('sector'), respuestas: S.answers, utm: T.utm, t_ms: Date.now() - S.t0,
          contacto: { nombre: c.nombre, empresa: c.empresa, email: c.email, telefono: c.telefono, instagram: c.instagram, web_url: c.web_url, pref_contacto: c.pref_contacto, mensaje: c.mensaje },
          consent_privacidad: c.consent_privacidad, consent_comercial: c.consent_comercial,
          consent_texto: '[' + (window.SLVR_CONTACT.version || '') + '] ' + window.SLVR_CONTACT.privacidad + (c.consent_comercial ? ' | ' + window.SLVR_CONTACT.comercial : ''), web_hp: c.web_hp }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || 'No hemos podido enviar tu solicitud.');
        S.done = true; S.result = { ref: j.ref, d: j.diagnostico, nombre: c.nombre.trim().split(/\s+/)[0], token: j.token, tel: telOk(c.telefono), pref: c.pref_contacto, cliente: c.empresa || ansV('nombre_artistico') || c.nombre.trim().split(/\s+/)[0] }; S.contact = { nombre: c.nombre };
        persist();
        T.send('Lead'); if (j.cualificado) T.send('QualifiedLead');
        result(S.result);
      } catch (x) {
        bad((x && x.message) || 'No hemos podido enviar tu solicitud. Prueba otra vez o escríbenos por WhatsApp.');
        sending = false; btn.disabled = false; btn.innerHTML = 'Ver mi diagnóstico <span class="arr">→</span>';
      }
    });
  }

  // ---------- Resultado ----------
  const WA = (root.dataset.wa || '34608408012');
  function result(R) {
    const d = R.d || {};
    back.hidden = true; setProg(0, 1, 'result');
    root.classList.add('qz-done'); document.body.classList.add('qz-finished');
    const waTxt = `Hola Daniel, soy ${R.nombre}. Acabo de hacer el diagnóstico en tu web (ref. ${R.ref}) y me gustaría comentarlo.`;
    const li = a => (a || []).map(x => `<li>${esc(x)}</li>`).join('');
    const hoy = new Date(); const min = new Date(hoy.getTime() + 864e5).toISOString().slice(0, 10);
    swap(`<article class="qz-result" id="diag"><div class="qz-printhead"><b>SALAVERA</b><span>danielsalavera.com · hello@danielsalavera.com · WhatsApp 608 408 012</span></div><span class="qz-num">Ref. ${esc(R.ref)} · ${hoy.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
      <h2 tabindex="-1">${esc(d.titulo || 'Tu diagnóstico')}</h2>
      <p class="qz-sum">${esc(d.resumen || '')}</p>
      ${d.secciones && window.SLVR_DIAG ? SLVR_DIAG.sections(d) : `<div class="qz-dgrid">
        <section><h3>Lo que necesitas</h3><ul>${li(d.necesidades)}</ul></section>
        <section><h3>${esc(d.t_servicios || 'Servicios recomendados')}</h3><ul class="qz-tags">${li(d.servicios)}</ul></section>
        <section><h3>Formatos sugeridos</h3><ul>${li(d.formatos)}</ul></section>
      </div>
      <section class="qz-ideas"><h3>Tres ideas para empezar</h3><ol>${(d.ideas || []).map(i => `<li><b>${esc(i.t)}</b><p>${esc(i.d)}</p></li>`).join('')}</ol></section>`}
      <section class="qz-steps"><h3>Próximos pasos</h3><ol>${li(d.pasos)}</ol></section>
      <p class="qz-aviso">${esc(d.aviso || '')}</p>
      <div class="qz-acts qz-noprint">
        <button type="button" class="btn solid" id="qzMeet">Reservar una reunión</button>
        <a class="btn" href="https://wa.me/${WA}?text=${encodeURIComponent(waTxt)}" target="_blank" rel="noopener" id="qzWa">Hablar por WhatsApp</a>
        <button type="button" class="btn" id="qzPdf">Descargar en PDF</button>
      </div>
      ${R.token ? `<div class="qz-link qz-noprint"><p><b>Tu enlace privado</b> para volver a ver este diagnóstico cuando quieras${INAPP ? '. Desde Instagram no se puede descargar el PDF: copia el enlace y ábrelo en Safari o Chrome' : ''}.</p><div class="qz-linkrow"><input readonly value="${esc(DIAG_URL(R.token))}" aria-label="Enlace a tu diagnóstico" id="qzLinkI"><button type="button" class="btn sm" id="qzCopy">Copiar enlace</button></div></div>` : ''}
      <div class="qz-noprint" id="qzAg" hidden></div>
      <form class="qz-meet qz-noprint" id="qzMeetF" hidden><h3>¿Cuándo te viene bien?</h3><p class="qz-sub">Te confirmamos el día y la hora por ${esc({ whatsapp: 'WhatsApp', llamada: 'teléfono', email: 'email' }[R.pref] || 'WhatsApp o email')}.</p>
        <div class="qz-grid"><label class="qz-field"><span>Día preferido</span><input type="date" name="dia" min="${min}" required></label>
        <label class="qz-field"><span>Franja</span><select name="franja"><option>Mañana (10:00-14:00)</option><option>Tarde (16:00-20:00)</option><option>Me adapto</option></select></label>
        <label class="qz-field"><span>Formato</span><select name="formato"><option>Videollamada</option>${R.tel === false ? '' : '<option>Llamada</option>'}<option>En persona (Madrid)</option></select></label></div>
        <p class="qz-err" role="alert"></p><div class="qz-nav"><button type="submit" class="btn solid">Solicitar reunión <span class="arr">→</span></button></div></form>
    </article>`, 1);
    setTimeout(() => {
      scrollIn();
      stage.querySelector('#qzPdf').addEventListener('click', () => {
        if (INAPP) { const l = stage.querySelector('.qz-link'); if (l) { l.classList.add('flash'); l.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'center' }); } return; }
        if (window.SLVR_DOSSIER) SLVR_DOSSIER.print(R.d, { cliente: R.cliente || R.nombre, nombre: R.nombre, ref: R.ref, url: R.token ? DIAG_URL(R.token) : '' }, stage.querySelector('#qzPdf'));
      });
      const cp = stage.querySelector('#qzCopy');
      if (cp) cp.addEventListener('click', async () => { const i = stage.querySelector('#qzLinkI'); try { await navigator.clipboard.writeText(i.value); cp.textContent = 'Copiado'; } catch (e) { i.select(); try { document.execCommand('copy'); cp.textContent = 'Copiado'; } catch (x) { cp.textContent = 'Selecciona y copia'; } } setTimeout(() => cp.textContent = 'Copiar enlace', 2500); });
      const mf = stage.querySelector('#qzMeetF');
      stage.querySelector('#qzMeet').addEventListener('click', async () => {
        const ag = stage.querySelector('#qzAg'), ver = x => x.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
        if (!ag.hidden) return ver(ag); if (!mf.hidden) return ver(mf);
        // Con Google Calendar conectado se elige un hueco libre; si no, el formulario de siempre
        if (window.SLVR_AGENDA && await SLVR_AGENDA.montar(ag, { quien: { idem: S.idem }, alternativa: mf, base: root.dataset.base || '/', onOk: (c, cambio) => { if (!cambio) T.send('Schedule'); } })) return ver(ag);
        mf.hidden = false; mf.querySelector('input').focus();
      });
      mf.addEventListener('submit', async e => {
        e.preventDefault(); const b = mf.querySelector('button'), er = mf.querySelector('.qz-err');
        if (!mf.dia.value) { er.textContent = 'Elige un día.'; return; }
        b.disabled = true; b.textContent = 'Enviando…';
        try {
          const r = await fetch(API + '/api/captacion/reunion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idem: S.idem, dia: mf.dia.value, franja: mf.franja.value, formato: mf.formato.value }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) throw new Error(j.error);
          T.send('Schedule');
          location.href = (root.dataset.base || '/') + 'descubre/gracias/?r=reunion&ref=' + encodeURIComponent(R.ref);
        } catch (x) { er.textContent = 'No se ha podido enviar. Escríbenos por WhatsApp y lo cerramos ahí.'; b.disabled = false; b.textContent = 'Solicitar reunión →'; }
      });
    }, RM ? 0 : 160);
  }

  // ---------- Arranque ----------
  function start() { render(1); }
  const api = { touched: () => S.started || S.done || !!saved, continuar: () => { const l = steps(); while (S.i < l.length && hecho(l[S.i])) S.i++; persist(); render(1); scrollIn(); }, mostrar: dir => { persist(); S.i > steps().length ? contact(dir) : render(dir); scrollIn(); } };
  if (opt.state) return api;
  if (saved && saved.done && saved.result) { S = saved; result(S.result); }
  else if (saved && (saved.started || Object.keys(saved.answers || {}).length > Object.keys(preset).length)) {
    stage.innerHTML = `<div class="qz-step qz-resume"><span class="qz-num">Bienvenido de nuevo</span><h2 tabindex="-1">¿Seguimos donde lo dejaste?</h2><p class="qz-sub">Guardamos tus respuestas en este dispositivo.</p><div class="qz-nav"><button type="button" class="btn solid" id="qzCont">Continuar <span class="arr">→</span></button><button type="button" class="link" id="qzNew">Empezar de cero</button></div></div>`;
    stage.classList.add('in');
    $('#qzCont').onclick = async () => {
      if (esGeneral(FORM) && saved.form && saved.form !== 'general' && SLVR_FORMS[saved.form]) { const F = await publicado(saved.form, 1200) || SLVR_FORMS[saved.form]; const n = boot(F, { key: KEY, ruta: true, state: { ...saved, t0: Date.now() - 60000 } }); return n.mostrar(1); }
      S = { ...saved, t0: Date.now() - 60000 }; Object.assign(preset, FORM.preset || {}); S.i > steps().length ? contact(1) : render(1); };
    $('#qzNew').onclick = () => { try { localStorage.removeItem(KEY); } catch (e) {} start(); };
  } else start();
  if (bound) return api;
  bound = true;
  // En móvil se oculta el botón flotante de WhatsApp mientras se rellena el cuestionario
  if ('IntersectionObserver' in window) new IntersectionObserver(es => document.body.classList.toggle('qz-visible', es[0].isIntersecting && !root.classList.contains('qz-done')), { threshold: .15 }).observe(root);
  // El botón principal de la landing lleva al cuestionario
  document.querySelectorAll('[data-quiz-go]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); root.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); setTimeout(() => { const f = root.querySelector('.qz-stage [data-focus]'); if (f) f.focus({ preventScroll: true }); }, 500); }));
  // "Empezar otro diagnóstico" desde la pantalla de resultados guardada
  window.SLVR_QUIZ_RESET = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
  return api;
  }

  // ---------- Cuestionario: versión incluida en la página + versión publicada desde el panel ----------
  const start = () => {
  const slugF = root.dataset.form || 'general';
  if (PREVIEW) { try { const dr = JSON.parse(localStorage.getItem('slvr_prev_form') || 'null'); if (dr && dr.slug === slugF && dr.form) { boot({ ...dr.form, id: 'vista-previa-' + slugF }); return; } } catch (e) {} }
  const local = SLVR_FORMS[slugF];
  let inst = local ? boot(local) : null;
  if (!inst) root.innerHTML = '<p class="qz-loading">Cargando el cuestionario…</p>';
  (async () => {
    const pub = await publicado(slugF, 2500);
    if (pub && (!inst || !inst.touched())) inst = boot(pub);
    else if (!inst) inst = boot(SLVR_FORMS.general);
  })();
  };
  // Landing de campaña creada en el panel: espera a saber qué cuestionario usa
  if (root.dataset.wait) {
    root.innerHTML = '<p class="qz-loading">Cargando el cuestionario…</p>';
    let done = false;
    const go = c => { if (done) return; done = true; if (c && c.form) root.dataset.form = c.form; if (window.SLVR_LANDING_SLUG) { root.dataset.landing = window.SLVR_LANDING_SLUG; LANDING_SET(window.SLVR_LANDING_SLUG); } T.send('PageView'); start(); };
    document.addEventListener('slvr:landing', e => go(e.detail));
    setTimeout(() => go(null), 3000);
  } else start();
})();

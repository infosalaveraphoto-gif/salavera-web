/* SALAVERA · Facturas dentro del panel (danielsalavera.com/admin)
   Usa API, H() y logout() de index.html y SLVRQ (presupuestos.js) para la navegación. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ST = { borrador: 'Borrador', emitida: 'Emitida', pagada: 'Pagada', anulada: 'Anulada' };
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  // 1.234,50 € (siempre con dos decimales, como en la plantilla)
  const eur = n => {
    n = r2(n); const neg = n < 0; const [i, d] = Math.abs(n).toFixed(2).split('.');
    return (neg ? '−' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d + ' €';
  };
  const num = n => String(r2(n)).replace('.', ',');
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const hoy = () => iso(new Date());
  const plus = (s, days) => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d + days)); };
  const dmy = s => { if (!s) return '—'; const [y, m, d] = s.split('-'); return [d, m, y].join('/'); };
  const clone = o => JSON.parse(JSON.stringify(o));

  const MIS = ['emisor', 'formaPago', 'iban', 'notas', 'iva', 'irpf', 'diasPago', 'pieWeb', 'pieIg', 'pieTel'];
  const DEF = {
    num: '', fecha: '', vence: '', diasPago: 15, proyecto: '',
    emisor: { nombre: 'Daniel Salavera', nif: '', dir: '', cp: 'Madrid', tel: '608 408 012', email: '' },
    cliente: { nombre: '', nif: '', dir: '', cp: '', email: '' },
    lineas: [
      { c: 'Sesión de fotografía', det: '', q: 1, p: 0 },
      { c: 'Grabación de vídeo', det: '', q: 1, p: 0 },
      { c: 'Edición y postproducción', det: '', q: 1, p: 0 }
    ],
    iva: 21, irpf: 15, legal: '',
    formaPago: 'Transferencia bancaria', iban: '',
    notas: 'Pago a {dias} días desde la fecha de emisión.\nGracias por confiar en mi trabajo.',
    pieWeb: 'danielsalavera.com', pieIg: '@salaveraphoto', pieTel: '608 408 012'
  };
  const fill = d => { const o = clone(DEF); for (const k in d) { if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) Object.assign(o[k], d[k]); else o[k] = d[k]; } return o; };
  const calc = d => {
    const base = r2((d.lineas || []).reduce((s, l) => s + r2((Number(l.q) || 0) * (Number(l.p) || 0)), 0));
    const iva = r2(base * (Number(d.iva) || 0) / 100), irpf = r2(base * (Number(d.irpf) || 0) / 100);
    return { base, iva, irpf, total: r2(base + iva - irpf) };
  };

  // ---------- Hoja ----------
  function sheet(d, estado) {
    const c = calc(d), e = d.emisor, k = d.cliente;
    const lines = (...a) => a.filter(x => String(x || '').trim()).map(esc).join('<br>');
    const notas = esc(String(d.notas || '').replace(/\{dias\}/g, d.diasPago)).replace(/\n/g, '<br>');
    return `<section class="qp fx${estado === 'anulada' ? ' anulada' : ''}"><div class="body">
<div class="f-top"><div><div class="f-logo">SALAVERA</div><div class="f-tag">Director de fotografía · Madrid</div></div><div><div class="f-fac">FACTURA</div><div class="f-num">Nº ${esc(d.num || '—')}</div></div></div>
<div class="f-meta"><div><div class="f-l">Fecha de emisión</div><span>${dmy(d.fecha)}</span></div><div><div class="f-l">Vencimiento</div><span>${dmy(d.vence)}</span></div><div><div class="f-l">Proyecto</div><span>${esc(d.proyecto || '—')}</span></div></div>
<div class="f-parts"><div><div class="f-l">Emisor</div><h4>${esc(e.nombre)}</h4><p>${lines(e.nif ? 'NIF: ' + e.nif : 'NIF: [PENDIENTE]', e.dir, e.cp, [e.tel, e.email].filter(Boolean).join(' · '))}</p></div>
<div><div class="f-l">Cliente</div><h4>${esc(k.nombre || '[Nombre o razón social]')}</h4><p>${lines(k.nif ? 'CIF / NIF: ' + k.nif : '', k.dir, k.cp, k.email)}</p></div></div>
<div class="f-th"><div>CONCEPTO</div><div>CANT.</div><div>PRECIO</div><div>IMPORTE</div></div>
<div>${(d.lineas || []).map(l => `<div class="f-rw"><div><b>${esc(l.c)}</b>${l.det ? `<small>${esc(l.det)}</small>` : ''}</div><div>${num(l.q)}</div><div>${eur(l.p)}</div><div>${eur((Number(l.q) || 0) * (Number(l.p) || 0))}</div></div>`).join('')}</div>
<div class="f-tot"><div><span>Base imponible</span><span>${eur(c.base)}</span></div><div><span>IVA (${num(d.iva)} %)</span><span>${eur(c.iva)}</span></div>${Number(d.irpf) ? `<div><span>Retención IRPF (−${num(d.irpf)} %)</span><span>${eur(-c.irpf)}</span></div>` : ''}<div class="t"><span>TOTAL</span><b data-fit>${eur(c.total)}</b></div></div>
${d.legal ? `<div class="f-legal">${esc(d.legal)}</div>` : ''}
<div class="f-pay"><div><div class="f-l">Forma de pago</div><p>${lines(d.formaPago, d.iban ? 'IBAN: ' + d.iban : '', 'Concepto: Factura ' + (d.num || ''))}</p></div><div><div class="f-l">Notas</div><p>${notas}</p></div></div>
</div><div class="f-foot"><span>${esc(d.pieWeb)}</span><span>${esc(d.pieIg)}</span><span>${esc(d.pieTel)}</span></div></section>`;
  }

  // Si no cabe, compacta espaciados; devuelve true si sigue sin caber
  function compact(pg) {
    const b = pg.querySelector('.body'); pg.classList.remove('compact');
    if (b.scrollHeight <= b.clientHeight + 1) return false;
    pg.classList.add('compact'); return b.scrollHeight > b.clientHeight + 1;
  }

  // ---------- Estado ----------
  let LIST = [], cur = null, saveT = null, dirty = false, prevT = null;
  const view = () => $('#vFact');
  const req = async (path, opt = {}) => {
    const r = await fetch(API + path, { ...opt, headers: { ...H(), ...(opt.body ? { 'content-type': 'application/json' } : {}) } });
    if (r.status === 401) { logout(); throw new Error('401'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j;
  };
  const refresh = async () => { LIST = (await req('/api/facturas')).facturas || []; };
  const nextNum = () => {
    const y = new Date().getFullYear();
    const n = LIST.map(p => String(p.num || '')).filter(s => s.startsWith(y + '-')).map(s => +s.split('-')[1] || 0);
    return y + '-' + String((n.length ? Math.max(...n) : 0) + 1).padStart(3, '0');
  };
  const vencida = p => p.estado === 'emitida' && p.vence && p.vence < hoy();

  // ---------- Lista ----------
  async function enter() { if (cur) return; try { await refresh(); } catch (e) { if (e.message !== '401') view().innerHTML = '<p class="empty">No se han podido cargar las facturas. ' + esc(e.message) + '</p>'; return; } renderList(); }
  function renderList() {
    cur = null; const v = view(), y = String(new Date().getFullYear());
    const vivas = LIST.filter(p => p.estado !== 'anulada' && p.estado !== 'borrador');
    const pend = vivas.filter(p => p.estado === 'emitida');
    const anio = vivas.filter(p => String(p.num || '').startsWith(y));
    v.innerHTML = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px"><div><span class="kicker">Panel privado</span><h1 style="font-size:clamp(32px,4vw,48px);margin-top:8px">Facturas</h1></div><button class="btn solid" id="fnew">+ Nueva factura</button></div>
<div class="kpis"><div><b style="font-size:30px">${eur(pend.reduce((s, p) => s + (+p.total || 0), 0))}</b><span>Pendiente de cobro (${pend.length})</span></div><div><b>${LIST.filter(vencida).length}</b><span>Vencidas</span></div><div><b style="font-size:30px">${eur(anio.filter(p => p.estado === 'pagada').reduce((s, p) => s + (+p.total || 0), 0))}</b><span>Cobrado en ${y}</span></div><div><b style="font-size:30px">${eur(anio.reduce((s, p) => s + (+p.total || 0), 0))}</b><span>Facturado en ${y}</span></div></div>
<div class="list">${LIST.length ? LIST.map(p => { const st = vencida(p) ? 'vencida' : p.estado; return SLVRG.fila(`<button class="qrow" data-id="${p.id}"><span class="num">${esc(p.num || '—')}</span><span><b>${esc(p.cliente || 'Sin cliente')}</b><small>${esc(p.titulo || '')}</small></span><span class="c3"><small>${p.vence ? 'Vence ' + dmy(p.vence) : ''}</small></span><span class="imp">${eur(p.total)}</span><span><span class="pill pst-${st}">${st === 'vencida' ? 'Vencida' : esc(ST[p.estado] || p.estado)}</span></span></button>`, p.id, p.estado === 'borrador', 'el borrador ' + (p.num || '')); }).join('') : '<p class="empty">Todavía no hay facturas. Crea la primera o conviértela desde un presupuesto con «Crear factura».</p>'}</div>`;
    $('#fnew').onclick = () => openNew({});
    v.querySelectorAll('.qrow').forEach(b => b.onclick = () => openId(+b.dataset.id));
    v.querySelectorAll('[data-qx]').forEach(b => b.onclick = async () => { const p = LIST.find(x => x.id === +b.dataset.qx); if (await SLVRG.borrarDoc('/api/facturas/', p.id, 'el borrador ' + (p.num || '') + (p.cliente ? ' de ' + p.cliente : ''))) loadList(); });
  }

  async function openId(id) {
    view().innerHTML = '<p class="empty">Abriendo factura…</p>';
    try { const p = (await req('/api/facturas/' + id)).factura; cur = { id: p.id, estado: p.estado, lead_id: p.lead_id, presupuesto_id: p.presupuesto_id, d: fill(p.datos || {}) }; cur.d.num = cur.d.num || p.num; dirty = false; editor(); }
    catch (e) { if (e.message !== '401') view().innerHTML = '<p class="empty">No se ha podido abrir: ' + esc(e.message) + '</p>'; }
  }
  async function openNew(over, links = {}) {
    try { await refresh(); } catch (e) { if (e.message === '401') return; }
    let mis = {};
    if (LIST.length) { try { const last = (await req('/api/facturas/' + LIST[0].id)).factura.datos || {}; MIS.forEach(k => { if (last[k] !== undefined) mis[k] = last[k]; }); } catch (e) { } }
    const d = fill({ ...mis, ...over }); d.num = nextNum(); d.fecha = hoy(); d.vence = plus(d.fecha, Number(d.diasPago) || 0);
    cur = { id: null, estado: 'borrador', lead_id: links.lead_id || null, presupuesto_id: links.presupuesto_id || null, d };
    dirty = true; editor(); save();
  }
  function fromQuote(q) {
    const d = q.d, lineas = (d.lineas || []).map(l => ({ c: l.c, det: '', q: 1, p: Number(l.i) || 0 }));
    if (d.dosOpciones && Number(d.optB.extra)) lineas.push({ c: d.optB.extraConcepto, det: 'Opción B', q: 1, p: Number(d.optB.extra) || 0 });
    window.SLVRQ.show('fact');
    openNew({ proyecto: [d.titulo1, d.titulo2].filter(Boolean).join(' '), cliente: { nombre: d.cliente || '' }, lineas }, { lead_id: q.lead_id, presupuesto_id: q.id });
  }

  // ---------- Guardar ----------
  const status = t => { const s = $('#fsv'); if (s) s.textContent = t; };
  function touch() { dirty = true; status('Cambios sin guardar'); clearTimeout(saveT); saveT = setTimeout(save, 1200); }
  async function save() {
    if (!cur) return; clearTimeout(saveT);
    const snap = cur, d = snap.d;
    const body = JSON.stringify({ num: d.num, cliente: d.cliente.nombre, titulo: d.proyecto, estado: snap.estado, total: calc(d).total, lead_id: snap.lead_id, presupuesto_id: snap.presupuesto_id, vence: d.vence, datos: d });
    status('Guardando…');
    try {
      if (snap.id) await req('/api/facturas/' + snap.id, { method: 'PUT', body });
      else snap.id = (await req('/api/facturas', { method: 'POST', body })).id;
      dirty = false; if (cur === snap) status('Guardado');
      await refresh();
    } catch (e) { if (e.message !== '401') status('No se ha podido guardar: ' + e.message); }
  }

  // ---------- Editor ----------
  const get = (o, k) => k.split('.').reduce((a, b) => a?.[b], o);
  const set = (o, k, v) => { const p = k.split('.'); const l = p.pop(); p.reduce((a, b) => a[b], o)[l] = v; };
  const F = (k, label, type = 'text', extra = '') => {
    const v = get(cur.d, k);
    if (type === 'area') return `<label>${label}<textarea data-k="${k}"${extra}>${esc(v)}</textarea></label>`;
    return `<label>${label}<input data-k="${k}" type="${type}" value="${esc(v)}"${type === 'number' ? ' step="0.01" inputmode="decimal"' : ''}${extra}></label>`;
  };
  const sel = (k, label, opts) => `<label>${label}<select data-k="${k}" data-num>${opts.map(([v, t]) => `<option value="${v}"${Number(get(cur.d, k)) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
  const sec = (t, body, open) => `<details${open ? ' open' : ''}><summary>${t}</summary><div class="fs">${body}</div></details>`;

  function editor() {
    const d = cur.d, v = view();
    v.innerHTML = `<div class="qbar"><button class="btn sm" id="fback">← Facturas</button><h2 id="ftit"></h2><span class="saved" id="fsv" style="min-height:0"></span>
<select id="fst" aria-label="Estado de la factura">${Object.entries(ST).map(([k, l]) => `<option value="${k}"${k === cur.estado ? ' selected' : ''}>${l}</option>`).join('')}</select>
<button class="btn sm" id="fdup">Duplicar</button>${cur.estado === 'borrador' ? '<button class="btn sm" id="fdel">Eliminar</button>' : ''}<button class="btn solid sm" id="fpdf">Exportar PDF</button></div>
<div class="qed"><form class="qform" id="ff" onsubmit="return false">
${sec('Factura', `<div class="two">${F('num', 'Nº de factura')}${F('proyecto', 'Proyecto')}</div>
<div class="two">${F('fecha', 'Fecha de emisión', 'date')}${F('vence', 'Vencimiento', 'date')}</div>
${F('diasPago', 'Días para pagar (recalcula el vencimiento)', 'number')}`, true)}
${sec('Cliente', `${F('cliente.nombre', 'Nombre o razón social')}${F('cliente.nif', 'CIF / NIF')}${F('cliente.dir', 'Dirección')}<div class="two">${F('cliente.cp', 'CP y ciudad')}${F('cliente.email', 'Email')}</div>`, true)}
${sec('Conceptos', `<div class="qlines" id="flines"></div><button type="button" class="btn sm" id="fadd">+ Añadir concepto</button>
<div class="two">${sel('iva', 'IVA', [[21, '21 %'], [10, '10 %'], [4, '4 %'], [0, '0 % (exento)']])}${sel('irpf', 'Retención IRPF', [[15, '15 %'], [7, '7 % (inicio de actividad)'], [0, 'Sin retención']])}</div>
<p class="hint">La retención solo se aplica si el cliente es empresa o profesional. A un particular, «Sin retención».</p>
${F('legal', 'Mención legal (p. ej. motivo de exención de IVA)')}
<div class="qsum" id="fsum"></div>`, true)}
${sec('Emisor (tus datos)', `<p class="hint">Se copian solos a las facturas nuevas.</p>${F('emisor.nombre', 'Nombre')}<div class="two">${F('emisor.nif', 'NIF')}${F('emisor.tel', 'Teléfono')}</div>${F('emisor.dir', 'Dirección fiscal')}<div class="two">${F('emisor.cp', 'CP y ciudad')}${F('emisor.email', 'Email')}</div>`)}
${sec('Pago y notas', `${F('formaPago', 'Forma de pago')}${F('iban', 'IBAN')}${F('notas', 'Notas ({dias} = días para pagar)', 'area')}
<div class="two">${F('pieWeb', 'Pie · web')}${F('pieIg', 'Pie · Instagram')}</div>${F('pieTel', 'Pie · teléfono')}`)}
</form><div class="qprevw"><div id="fwarn"></div><div class="qprev qt-factura" id="fprev"></div></div></div>`;
    lines(); preview(); status(dirty ? 'Cambios sin guardar' : 'Guardado');
    const f = $('#ff');
    f.addEventListener('input', e => {
      const k = e.target.dataset.k; if (!k) return;
      let val = e.target.type === 'number' || e.target.dataset.num !== undefined ? (e.target.value === '' ? 0 : +e.target.value) : e.target.value;
      set(cur.d, k, val);
      if (k === 'diasPago' || (k === 'fecha' && val)) { cur.d.vence = plus(cur.d.fecha || hoy(), Number(cur.d.diasPago) || 0); const vi = f.querySelector('[data-k=vence]'); if (vi) vi.value = cur.d.vence; }
      touch(); schedule();
    });
    $('#fback').onclick = async () => { if (dirty) await save(); cur = null; renderList(); };
    $('#fst').onchange = async e => {
      cur.estado = e.target.value; await save(); editor();
      if (cur.estado === 'pagada' && cur.lead_id) { try { await req('/api/leads/' + cur.lead_id, { method: 'PATCH', body: JSON.stringify({ estado: 'cerrado' }) }); window.dispatchEvent(new Event('slvr:leads')); } catch (x) { } }
    };
    $('#fdup').onclick = async () => { if (dirty) await save(); await refresh(); const d2 = clone(cur.d); d2.num = nextNum(); d2.fecha = hoy(); d2.vence = plus(d2.fecha, Number(d2.diasPago) || 0); cur = { id: null, estado: 'borrador', lead_id: cur.lead_id, presupuesto_id: cur.presupuesto_id, d: d2 }; dirty = true; editor(); await save(); };
    const del = $('#fdel'); if (del) del.onclick = async () => {
      if (!confirm('¿Eliminar el borrador ' + (cur.d.num || '') + '? No se puede deshacer.')) return;
      clearTimeout(saveT);
      try { if (cur.id) await req('/api/facturas/' + cur.id, { method: 'DELETE' }); cur = null; await refresh(); renderList(); } catch (e) { status(e.message); }
    };
    $('#fpdf').onclick = exportPDF;
  }

  function lines() {
    const box = $('#flines'), L = cur.d.lineas;
    box.innerHTML = L.map((l, i) => `<div class="fqline" data-i="${i}"><input class="full" data-l="c" value="${esc(l.c)}" placeholder="Concepto" aria-label="Concepto ${i + 1}"><button type="button" class="qmini" data-a="up" aria-label="Subir">↑</button><button type="button" class="qmini" data-a="dn" aria-label="Bajar">↓</button><button type="button" class="qmini" data-a="rm" aria-label="Quitar">✕</button>
<input data-l="det" value="${esc(l.det)}" placeholder="Detalle (opcional)" aria-label="Detalle ${i + 1}"><input data-l="q" type="number" step="0.01" inputmode="decimal" value="${esc(l.q)}" aria-label="Cantidad ${i + 1}" title="Cantidad"><input data-l="p" type="number" step="0.01" inputmode="decimal" value="${esc(l.p)}" aria-label="Precio ${i + 1}" title="Precio (€)"></div>`).join('');
    box.oninput = e => { const r = e.target.closest('.fqline'); const k = e.target.dataset.l; if (!r || !k) return; L[+r.dataset.i][k] = (k === 'q' || k === 'p') ? (e.target.value === '' ? 0 : +e.target.value) : e.target.value; touch(); schedule(); };
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const i = +b.closest('.fqline').dataset.i;
      if (b.dataset.a === 'rm') L.splice(i, 1);
      if (b.dataset.a === 'up' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
      if (b.dataset.a === 'dn' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
      lines(); touch(); preview();
    };
    $('#fadd').onclick = () => { L.push({ c: '', det: '', q: 1, p: 0 }); lines(); touch(); preview(); const ins = box.querySelectorAll('input[data-l=c]'); ins[ins.length - 1].focus(); };
  }

  function schedule() { clearTimeout(prevT); prevT = setTimeout(preview, 120); }
  function preview() {
    const box = $('#fprev'); if (!box) return;
    const w = Math.min(794, box.clientWidth - 12 || 794), s = w / 794;
    const tmp = document.createElement('div'); tmp.innerHTML = sheet(cur.d, cur.estado);
    box.innerHTML = '';
    const pg = tmp.firstElementChild, wr = document.createElement('div'); wr.className = 'qpw'; wr.style.width = 794 * s + 'px'; wr.style.height = 1123 * s + 'px';
    pg.style.transform = 'scale(' + s + ')'; wr.appendChild(pg); box.appendChild(wr);
    window.__qfit && window.__qfit(box);
    const over = compact(pg); wr.classList.toggle('over', over);
    const c = calc(cur.d);
    $('#fsum').innerHTML = `<span>Base: <b>${eur(c.base)}</b></span><span>IVA: <b>${eur(c.iva)}</b></span>${c.irpf ? `<span>IRPF: <b>−${eur(c.irpf)}</b></span>` : ''}<span>Total: <b>${eur(c.total)}</b></span>`;
    $('#ftit').textContent = 'Factura ' + (cur.d.num || '') + (cur.d.cliente.nombre ? ' · ' + cur.d.cliente.nombre : '');
    const falta = [!cur.d.emisor.nif && 'tu NIF', !cur.d.cliente.nombre && 'el nombre del cliente', !cur.d.iban && /transferencia/i.test(cur.d.formaPago) && 'el IBAN'].filter(Boolean);
    $('#fwarn').innerHTML = (over ? '<div class="qwarn">La factura no cabe en un A4: quita conceptos o acorta los detalles.</div>' : '') + (falta.length ? `<div class="qwarn">Falta ${falta.join(', ')} antes de enviarla.</div>` : '');
  }

  async function exportPDF() {
    if (dirty) save();
    let root = $('#qprint'); if (!root) { root = document.createElement('div'); root.id = 'qprint'; document.body.appendChild(root); }
    root.className = 'qt-factura'; root.innerHTML = sheet(cur.d, cur.estado);
    const old = document.title;
    document.title = ('Factura ' + (cur.d.num || '') + ' ' + (cur.d.cliente.nombre || '')).replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, ' ').trim();
    document.body.classList.add('qprinting');
    try { await Promise.all(['400 40px Anton', "400 12px 'IBM Plex Mono'", '400 14px Archivo', '700 14px Archivo', '800 14px Archivo'].map(f => document.fonts.load(f, 'ÁÑabc0123€'))); await document.fonts.ready; } catch (e) { }
    root.style.cssText = 'display:block;position:absolute;left:-10000px;top:0'; window.__qfit && window.__qfit(root); root.querySelectorAll('.fx').forEach(compact); root.style.cssText = '';
    const done = () => { document.body.classList.remove('qprinting'); document.title = old; root.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  }

  window.addEventListener('resize', () => { if (cur && !$('#vFact').hidden) schedule(); });
  window.addEventListener('beforeunload', e => { if (dirty) { save(); e.preventDefault(); e.returnValue = ''; } });
  window.SLVRF = { enter, fromQuote };
  window.__fsheet = sheet; window.__ffill = fill; window.__fcalc = calc;
})();

// SALAVERA · Panel · Captación (leads, pipeline, reuniones, analítica)
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = () => $('#vCapt');
  const req = async (path, opt = {}) => {
    const r = await fetch(API + path, { ...opt, headers: { ...H(), ...(opt.body ? { 'content-type': 'application/json' } : {}) } });
    if (r.status === 401) { logout(); throw new Error('401'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error(j.error || 'Error ' + r.status);
    return j;
  };
  const fmtD = iso => iso ? new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const fmtDT = iso => iso ? new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const eur = n => (Number(n) || 0).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const pct = (a, b) => b ? Math.round((a / b) * 1000) / 10 + ' %' : '—';
  const toast = t => { let el = $('#cpToast'); if (!el) { el = document.createElement('div'); el.id = 'cpToast'; el.className = 'cp-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); } el.textContent = t; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2600); };

  const ETAPAS = [['nuevo', 'Nuevo lead'], ['pendiente', 'Pendiente de revisar'], ['contactado', 'Contactado'], ['reunion_agendada', 'Reunión agendada'], ['reunion_realizada', 'Reunión realizada'], ['presupuesto_enviado', 'Presupuesto enviado'], ['negociacion', 'Negociación'], ['ganado', 'Cliente ganado'], ['perdido', 'Cliente perdido'], ['seguimiento', 'Seguimiento futuro']];
  const ET = Object.fromEntries(ETAPAS);
  const EST2ET = { nuevo: 'nuevo', contactado: 'contactado', presupuesto: 'presupuesto_enviado', cerrado: 'ganado', descartado: 'perdido' };
  const etapa = l => l.etapa || EST2ET[l.estado] || 'nuevo';
  const PRIO = { maxima: ['Prioridad máxima', 'p-max'], alta: ['Alta prioridad', 'p-alta'], seguimiento: ['Seguimiento', 'p-seg'], baja: ['Baja prioridad', 'p-baja'] };
  const SECT = { restaurante: 'Restaurante', empresa: 'Empresa', artista: 'Artista', 'marca-personal': 'Marca personal', creador: 'Creador', agencia: 'Agencia', evento: 'Evento', boda: 'Boda', otro: 'Otro' };
  const LANDINGS = [
    ['principal', '/descubre/', 'general', '¿Qué necesita tu marca para destacar?'], ['negocios', '/descubre/negocios/', 'general', 'Empresas y negocios'],
    ['restaurantes', '/descubre/restaurantes/', 'restaurantes', 'Restaurantes'], ['videoclips', '/descubre/videoclips/', 'videoclips', 'Videoclips'],
    ['marca-personal', '/descubre/marca-personal/', 'general', 'Marca personal'], ['creadores', '/descubre/creadores/', 'creadores', 'Creadores'], ['redes-sociales', '/descubre/redes-sociales/', 'general', 'Gestión de redes'],
    ['eventos', '/descubre/eventos/', 'eventos', 'Eventos'], ['bodas', '/descubre/bodas/', 'bodas', 'Bodas'], ['proyecto', '/descubre/proyecto/', 'general', 'Proyecto (genérica)']];
  const REL = { contratacion: 'Contratación profesional', colaboracion: 'Colaboración creativa', mixta: 'Colaboración mixta' };
  const esColab = l => l.relacion === 'colaboracion';
  // En colaboraciones las etapas son las mismas, con otro nombre: no hay presupuesto ni cliente
  const ET_COL = { nuevo: 'Propuesta nueva', pendiente: 'Pendiente de valorar', contactado: 'Respondida', presupuesto_enviado: 'Condiciones enviadas', negociacion: 'Ajustando condiciones', ganado: 'Colaboración aceptada', perdido: 'No aceptada' };
  const etTxt = l => (esColab(l) && ET_COL[etapa(l)]) || ET[etapa(l)];
  const telOk = t => { const n = String(t || '').replace(/\D/g, '').length; return n >= 9 && n <= 15; };
  const MOTIVOS = ['Precio', 'Eligió otra opción', 'No respondió', 'Proyecto cancelado o aplazado', 'No encaja con nuestros servicios', 'Fechas no disponibles', 'Otro'];
  const SITE = location.origin.includes('localhost') ? location.origin : 'https://danielsalavera.com';
  const SUBS = [
    ['resumen', 'Resumen'], ['leads', 'Leads'], ['pipeline', 'Pipeline comercial'], ['seguimiento', 'Seguimiento comercial'], ['reuniones', 'Calendario de reuniones'],
    ['landings', 'Landing pages'], ['formularios', 'Cuestionarios'], ['diagnosticos', 'Diagnósticos'],
    ['campanas', 'Campañas'], ['creatividades', 'Creatividades'], ['automatizaciones', 'Automatizaciones'],
    ['analitica', 'Analítica'], ['privacidad', 'Privacidad'], ['config', 'Configuración']];

  let L = [], REU = [], built = false, sub = 'resumen', range = '30', custom = { d: '', h: '' }, filt = { sector: '', landing: '', fuente: '' }, origen = 'todos', q = '', modal = '', tablero = 'comercial';

  function shell() {
    view().innerHTML = `<div class="cp"><aside class="cp-side"><span class="kicker">Captación</span><nav aria-label="Captación">${SUBS.map(([k, l]) => `<button data-s="${k}" aria-pressed="false">${l}<span class="cp-badge" data-badge="${k}"></span></button>`).join('')}</nav></aside><section class="cp-main" id="cpMain" aria-live="polite"></section></div><div class="cp-drawer" id="cpDrawer" hidden><div class="cp-dback" data-close></div><aside class="cp-dpanel" role="dialog" aria-modal="true" aria-label="Ficha del lead"><button class="cp-x" data-close aria-label="Cerrar">×</button><div id="cpFicha"></div></aside></div>`;
    $$('.cp-side button').forEach(b => b.onclick = () => go(b.dataset.s));
    $('#cpDrawer').addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#cpDrawer').hidden) close(); });
    built = true;
  }
  async function loadLeads() { const j = await req('/api/leads'); ALL = j.leads || []; L = ALL.filter(l => !l.archivado); badges(); }
  let ALL = [], vista = 'activos', SEL = null;
  const VISTA = { activos: l => !l.archivado, archivados: l => l.archivado && !l.papelera, papelera: l => l.papelera };
  async function loadReu() { try { REU = (await req('/api/reuniones')).reuniones || []; } catch (e) { REU = []; } }
  function badges() {
    const n = L.filter(l => etapa(l) === 'nuevo' && String(l.origen || '').startsWith('descubre')).length;
    const b = $('[data-badge="leads"]'); if (b) b.textContent = n || '';
    const s = REU.filter(r => r.estado === 'solicitada').length; const br = $('[data-badge="reuniones"]'); if (br) br.textContent = s || '';
  }
  function go(s) {
    sub = s; window.SLVRC.sub = s;
    $$('.cp-side button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === s));
    try { history.replaceState(null, '', '#captacion/' + s); } catch (e) {}
    const f = R[s] || R.resumen; f();
  }
  const main = () => $('#cpMain');
  const head = (k, t, extra = '') => `<div class="cp-head"><div><span class="kicker">${esc(k)}</span><h1>${esc(t)}</h1></div>${extra}</div>`;
  const empty = (t, d = '') => `<div class="cp-empty"><b>${esc(t)}</b>${d ? `<p>${d}</p>` : ''}</div>`;

  // ---------- Rango de fechas ----------
  function rangeDates() {
    const now = new Date(); const end = new Date(now.getTime() + 864e5);
    const start = new Date(now); start.setHours(0, 0, 0, 0);
    if (range === 'hoy') {} else if (range === 'ano') start.setMonth(0, 1); else if (range === 'custom') { return { d: custom.d ? new Date(custom.d).toISOString() : '1970-01-01', h: custom.h ? new Date(new Date(custom.h).getTime() + 864e5).toISOString() : end.toISOString() }; }
    else start.setDate(start.getDate() - (+range - 1));
    return { d: start.toISOString(), h: end.toISOString() };
  }
  const rangeBar = () => `<div class="cp-range" role="group" aria-label="Periodo">${[['hoy', 'Hoy'], ['7', '7 días'], ['30', '30 días'], ['90', '90 días'], ['ano', 'Este año'], ['custom', 'Rango']].map(([k, l]) => `<button data-r="${k}" aria-pressed="${range === k}">${l}</button>`).join('')}<span class="cp-custom"${range === 'custom' ? '' : ' hidden'}><input type="date" id="cpD" value="${custom.d}" aria-label="Desde"><input type="date" id="cpH" value="${custom.h}" aria-label="Hasta"></span></div>`;
  function bindRange(cb) {
    $$('.cp-range [data-r]').forEach(b => b.onclick = () => { range = b.dataset.r; cb(); });
    const d = $('#cpD'), h = $('#cpH'); if (d) { d.onchange = () => { custom.d = d.value; cb(); }; h.onchange = () => { custom.h = h.value; cb(); }; }
  }

  // ---------- Vistas ----------
  const R = {};
  R.resumen = async () => {
    main().innerHTML = head('Captación', 'Resumen') + rangeBar() + '<div id="cpRes"><p class="cp-load">Cargando métricas…</p></div>';
    bindRange(R.resumen);
    const { d, h } = rangeDates();
    let st;
    try { st = await req('/api/captacion/admin/stats?desde=' + encodeURIComponent(d) + '&hasta=' + encodeURIComponent(h) + (filt.landing ? '&landing=' + encodeURIComponent(filt.landing) : '')); }
    catch (e) { if ($('#cpRes')) $('#cpRes').innerHTML = empty('No se han podido cargar las métricas', esc(e.message)); return; }
    const ev = Object.fromEntries((st.eventos || []).map(x => [x.evento, x.n]));
    let leads = st.leads || [];
    if (filt.sector) leads = leads.filter(l => l.sector === filt.sector);
    const vis = ev.PageView || 0, ini = ev.QuizStart || 0, comp = ev.Lead || 0;
    const cols = leads.filter(esColab), com = leads.filter(l => !esColab(l));
    const cual = com.filter(l => (l.puntuacion || 0) >= 60).length;
    const ids = new Set(leads.map(l => l.id));
    const pres = (st.presupuestos || []).filter(p => ids.has(p.lead_id) && ['enviado', 'aceptado', 'rechazado'].includes(p.estado));
    const ganados = com.filter(l => l.etapa === 'ganado' || l.es_cliente).length;
    const perdidos = com.filter(l => l.etapa === 'perdido').length;
    const fact = (st.facturas || []).filter(f => ids.has(f.lead_id) && ['emitida', 'pagada'].includes(f.estado)).reduce((a, f) => a + (+f.total || 0), 0);
    const pot = com.filter(l => !['ganado', 'perdido'].includes(l.etapa)).reduce((a, l) => a + (+l.valor_estimado || 0), 0);
    const reus = (st.reuniones || []).filter(r => ids.has(r.lead_id)).length;
    const K = [
      ['Visitantes', vis, 'Sesiones únicas en las landings'], ['Formularios iniciados', ini, pct(ini, vis) + ' de los visitantes'], ['Formularios completados', comp, pct(comp, ini) + ' de los iniciados'],
      ['Tasa de abandono', ini ? pct(ini - comp, ini) : '—', 'Iniciados que no terminan'], ['Conversión', pct(comp, vis), 'Visitantes que dejan sus datos'], ['Leads recibidos', leads.length, 'En el periodo'],
      ['Leads cualificados', cual, '60 puntos o más, sin colaboraciones'], ['Colaboraciones', cols.length, 'Propuestas sin remuneración'], ['Reuniones', reus, 'Solicitadas o agendadas'], ['Presupuestos enviados', pres.length, 'Desde el módulo de presupuestos'],
      ['Clientes ganados', ganados, pct(ganados, com.length) + ' de los leads comerciales'], ['Clientes perdidos', perdidos, ''], ['Facturación atribuida', eur(fact), 'Facturas emitidas o pagadas'],
      ['Valor potencial', eur(pot), 'Suma de valores estimados abiertos, sin colaboraciones'], ['Inversión publicitaria', '—', 'Se registrará en Campañas'], ['Coste por lead', '—', 'Necesita la inversión'],
      ['Coste por lead cualificado', '—', 'Necesita la inversión'], ['Coste de adquisición', '—', 'Necesita la inversión'], ['ROAS / ROI', '—', 'Necesita la inversión']];
    const sectores = [...new Set((st.leads || []).map(l => l.sector).filter(Boolean))];
    // Leads por día
    const days = {}; leads.forEach(l => { const k = l.creado.slice(0, 10); days[k] = (days[k] || 0) + 1; });
    const start = new Date(d.startsWith('1970') ? (leads.map(l => l.creado).sort()[0] || new Date().toISOString()) : d); const endD = new Date(h);
    const serie = []; for (let t = new Date(start); t < endD && serie.length < 370; t.setDate(t.getDate() + 1)) { const k = t.toISOString().slice(0, 10); serie.push([k, days[k] || 0]); }
    const mx = Math.max(1, ...serie.map(x => x[1]));
    const chart = serie.length ? `<svg class="cp-chart" viewBox="0 0 ${serie.length * 10} 100" preserveAspectRatio="none" role="img" aria-label="Leads por día">${serie.map(([k, n], i) => `<rect x="${i * 10 + 1}" y="${100 - (n / mx) * 92}" width="8" height="${(n / mx) * 92 || 0.5}" rx="1.5"><title>${k}: ${n}</title></rect>`).join('')}</svg><div class="cp-axis"><span>${fmtD(serie[0][0])}</span><span>${fmtD(serie[serie.length - 1][0])}</span></div>` : '';
    const funnel = [['Visitantes', vis], ['Iniciados', ini], ['Completados', comp], ['Cualificados', cual], ['Ganados', ganados]];
    const fmx = Math.max(1, ...funnel.map(x => x[1]));
    if (!$('#cpRes')) return; // se cambió de sección mientras cargaba
    $('#cpRes').innerHTML = `<div class="cp-filters"><label>Sector<select id="cpFs"><option value="">Todos</option>${sectores.map(s => `<option value="${esc(s)}"${filt.sector === s ? ' selected' : ''}>${esc(SECT[s] || s)}</option>`).join('')}</select></label><label>Landing<select id="cpFl"><option value="">Todas</option>${LANDINGS.map(([k, , , t]) => `<option value="${k}"${filt.landing === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
      ${!vis && !leads.length ? empty('Todavía no hay datos en este periodo', 'Las métricas aparecerán cuando lleguen visitas y leads a las landings de <b>/descubre</b>. No se muestran cifras estimadas.') : ''}
      <div class="cp-kpis">${K.map(([t, v, s]) => `<div><span>${esc(t)}</span><b>${esc(String(v))}</b><small>${esc(s)}</small></div>`).join('')}</div>
      <div class="cp-two"><section class="cp-card"><h3>Leads por día</h3>${leads.length ? chart : '<p class="cp-muted">Sin leads en el periodo.</p>'}</section>
      <section class="cp-card"><h3>Embudo</h3><div class="cp-funnel">${funnel.map(([t, n]) => `<div><span>${t}</span><i style="width:${Math.max(2, (n / fmx) * 100)}%"></i><b>${n}</b></div>`).join('')}</div></section></div>
      <section class="cp-card"><h3>Por procedencia</h3>${(st.porFuente || []).length ? `<table class="cp-table"><thead><tr><th>Fuente</th><th>Campaña</th><th>Visitas</th><th>Leads</th><th>Conversión</th></tr></thead><tbody>${st.porFuente.map(r => `<tr><td>${esc(r.fuente)}</td><td>${esc(r.campana || '—')}</td><td>${r.n}</td><td>${r.leads || 0}</td><td>${pct(r.leads || 0, r.n)}</td></tr>`).join('')}</tbody></table>` : '<p class="cp-muted">Sin visitas registradas en el periodo.</p>'}</section>`;
    $('#cpFs').onchange = e => { filt.sector = e.target.value; R.resumen(); };
    $('#cpFl').onchange = e => { filt.landing = e.target.value; R.resumen(); };
  };

  R.leads = async () => {
    main().innerHTML = head('Captación', 'Leads', '<button class="btn sm" id="cpCsv">Exportar CSV</button>') + '<p class="cp-load">Cargando…</p>';
    try { await loadLeads(); } catch (e) { main().innerHTML = head('Captación', 'Leads') + empty('No se han podido cargar los leads', esc(e.message)); return; }
    const draw = () => {
      if (!$('#cpList')) return;
      let list = ALL.filter(VISTA[vista]);
      if (origen === 'cuestionario') list = list.filter(l => String(l.origen || '').startsWith('descubre'));
      if (origen === 'contacto') list = list.filter(l => !String(l.origen || '').startsWith('descubre'));
      if (filt.sector) list = list.filter(l => l.sector === filt.sector);
      if (modal) list = list.filter(l => (l.relacion || 'contratacion') === modal);
      const qq = q.trim().toLowerCase();
      if (qq) list = list.filter(l => [l.nombre, l.empresa, l.email, l.telefono, l.instagram, l.tipo, l.notas].join(' ').toLowerCase().includes(qq));
      $('#cpList').innerHTML = list.length ? `<table class="cp-table cp-click"><thead><tr><th>Lead</th><th>Sector</th><th>Etapa</th><th>Puntuación</th><th>Declarado</th><th>Valor estimado</th><th>Presupuesto enviado</th><th>Entrada</th></tr></thead><tbody>${list.map(l => {
        const pr = PRIO[l.prioridad]; return `<tr data-id="${l.id}" tabindex="0"><td><div class="gs-td">${SEL.caja(l)}<div><b>${esc(l.empresa || l.nombre)}${SLVRG.chip(l)}</b><small>${esc(l.empresa ? l.nombre : (l.email || l.telefono || ''))}</small>${l.relacion && l.relacion !== 'contratacion' ? `<span class="cp-chip cp-rel">${REL[l.relacion]}</span>` : ''}</div></div></td><td>${esc(SECT[l.sector] || l.tipo || '—')}</td><td><span class="cp-et et-${etapa(l)}">${esc(etTxt(l))}</span></td><td>${l.puntuacion != null ? `<span class="cp-score ${pr ? pr[1] : ''}" title="${pr ? pr[0] : ''}">${l.puntuacion}</span>` : '<span class="cp-muted">—</span>'}</td><td>${esc(esColab(l) ? 'No aplica' : l.presupuesto || '—')}</td><td>${esColab(l) || l.valor_estimado == null ? '—' : eur(l.valor_estimado) + (l.valor_manual ? '<small>editado</small>' : '')}</td><td>${l.enviado_total != null ? eur(l.enviado_total) : '—'}</td><td>${fmtD(l.creado)}${l.proximo_seguimiento ? `<small>Seguimiento: ${fmtD(l.proximo_seguimiento)}</small>` : ''}</td></tr>`; }).join('')}</tbody></table>`
        : empty(vista === 'papelera' ? 'La papelera está vacía' : vista === 'archivados' ? 'No hay nada archivado' : ALL.length ? 'No hay leads con este filtro' : 'Todavía no hay leads', ALL.length ? '' : 'Cuando alguien complete el cuestionario de /descubre aparecerá aquí automáticamente.');
      SEL.lista(list, vista); SEL.escuchar($('#cpList'));
      $$('#cpList tr[data-id]').forEach(tr => { tr.onclick = () => open(+tr.dataset.id); tr.onkeydown = e => { if (e.key === 'Enter') open(+tr.dataset.id); }; });
    };
    SEL = SLVRG.seleccion(draw);
    const sectores = [...new Set(L.map(l => l.sector).filter(Boolean))];
    main().innerHTML = head('Captación', 'Leads', '<div class="cp-acts"><button class="btn solid sm" id="cpNew">+ Nuevo contacto</button><button class="btn sm" id="cpCsv">Exportar CSV</button></div>') + `<nav class="cp-tabs cp-subtabs">${[['activos', 'Activos'], ['archivados', 'Archivados'], ['papelera', 'Papelera']].map(([k, t]) => `<button data-vs="${k}" aria-selected="${vista === k}">${t} · ${ALL.filter(VISTA[k]).length}</button>`).join('')}</nav><div class="cp-filters"><input type="search" id="cpQ" placeholder="Buscar por nombre, empresa, email, teléfono…" value="${esc(q)}" aria-label="Buscar leads"><label>Origen<select id="cpO"><option value="todos">Todos</option><option value="cuestionario"${origen === 'cuestionario' ? ' selected' : ''}>Cuestionario /descubre</option><option value="contacto"${origen === 'contacto' ? ' selected' : ''}>Formulario de contacto</option></select></label><label>Sector<select id="cpS"><option value="">Todos</option>${sectores.map(s => `<option value="${esc(s)}"${filt.sector === s ? ' selected' : ''}>${esc(SECT[s] || s)}</option>`).join('')}</select></label><label>Modalidad<select id="cpM"><option value="">Todas</option>${Object.entries(REL).map(([k, t]) => `<option value="${k}"${modal === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div><div id="cpList"></div>`;
    $('#cpList').before(SEL.bar); $$('[data-vs]').forEach(b => b.onclick = () => { vista = b.dataset.vs; R.leads(); });
    $('#cpNew').onclick = async () => { const id = await SLVRG.formulario(); if (id) open(id); };
    $('#cpQ').oninput = e => { q = e.target.value; draw(); };
    $('#cpO').onchange = e => { origen = e.target.value; draw(); };
    $('#cpS').onchange = e => { filt.sector = e.target.value; draw(); };
    $('#cpM').onchange = e => { modal = e.target.value; draw(); };
    $('#cpCsv').onclick = () => { const cols = ['creado', 'nombre', 'empresa', 'email', 'telefono', 'instagram', 'sector', 'landing', 'etapa', 'puntuacion', 'prioridad', 'relacion', 'presupuesto', 'valor_estimado', 'enviado_total', 'proximo_seguimiento']; const qv = v => '"' + String(v ?? '').replace(/"/g, '""') + '"'; const CAB = { relacion: 'modalidad', presupuesto: 'presupuesto_declarado', enviado_total: 'presupuesto_enviado' }; const csv = [cols.map(c => CAB[c] || c).join(';'), ...ALL.filter(VISTA[vista]).map(x => cols.map(c => qv(c === 'etapa' ? etTxt(x) : c === 'relacion' ? REL[x.relacion] || '' : x[c])).join(';'))].join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'leads-salavera.csv'; a.click(); };
    draw();
  };

  R.pipeline = async () => {
    main().innerHTML = head('Captación', 'Pipeline comercial') + '<p class="cp-load">Cargando…</p>';
    try { await loadLeads(); } catch (e) { main().innerHTML = head('Captación', 'Pipeline comercial') + empty('No se han podido cargar los leads', esc(e.message)); return; }
    const COL = tablero === 'colaboraciones', LT = L.filter(l => esColab(l) === COL), nCol = L.filter(esColab).length;
    const total = (et) => COL ? 0 : LT.filter(l => etapa(l) === et).reduce((a, l) => a + (+l.valor_estimado || 0), 0);
    main().innerHTML = head('Captación', 'Pipeline comercial', '<p class="cp-muted" style="margin:0">Arrastra las tarjetas entre columnas. En el móvil, usa «Mover a».</p>') + `<nav class="cp-tabs cp-subtabs"><button data-tb="comercial" aria-selected="${!COL}">Oportunidades comerciales · ${L.length - nCol}</button><button data-tb="colaboraciones" aria-selected="${COL}">Colaboraciones creativas · ${nCol}</button></nav>${COL ? '<p class="cp-muted">Propuestas sin remuneración: se valoran aparte y no suman facturación potencial.</p>' : ''}<div class="cp-kanban">${ETAPAS.map(([k, t0]) => { const t = (COL && ET_COL[k]) || t0; const items = LT.filter(l => etapa(l) === k); return `<section class="cp-col" data-et="${k}"><header><span class="cp-et et-${k}">${t}</span><b>${items.length}</b>${total(k) ? `<small>${eur(total(k))}</small>` : ''}</header><div class="cp-drop" data-et="${k}">${items.map(l => `<article class="cp-kcard" draggable="true" data-id="${l.id}" tabindex="0"><b>${esc(l.empresa || l.nombre)}</b><small>${esc(SECT[l.sector] || l.tipo || '')}${COL ? '' : l.valor_estimado != null ? ' · ' + eur(l.valor_estimado) : l.presupuesto ? ' · ' + esc(l.presupuesto) : ''}${l.relacion === 'mixta' ? ' · mixta' : ''}</small><div class="cp-krow">${l.puntuacion != null ? `<span class="cp-score ${(PRIO[l.prioridad] || [])[1] || ''}">${l.puntuacion}</span>` : ''}<select aria-label="Mover a" data-mv="${l.id}">${ETAPAS.map(([kk, tt]) => `<option value="${kk}"${kk === k ? ' selected' : ''}>${(COL && ET_COL[kk]) || tt}</option>`).join('')}</select></div></article>`).join('')}</div></section>`; }).join('')}</div>`;
    $$('[data-tb]').forEach(b => b.onclick = () => { tablero = b.dataset.tb; R.pipeline(); });
    let dragId = null;
    $$('.cp-kcard').forEach(c => {
      c.addEventListener('dragstart', e => { dragId = +c.dataset.id; e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('drag'); });
      c.addEventListener('dragend', () => c.classList.remove('drag'));
      c.addEventListener('click', e => { if (!e.target.closest('select')) open(+c.dataset.id); });
      c.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.target.closest('select')) open(+c.dataset.id); });
    });
    $$('.cp-drop').forEach(z => {
      z.addEventListener('dragover', e => { e.preventDefault(); z.classList.add('over'); });
      z.addEventListener('dragleave', () => z.classList.remove('over'));
      z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('over'); const id = +(e.dataTransfer.getData('text/plain') || dragId); if (id) move(id, z.dataset.et); });
    });
    $$('[data-mv]').forEach(s => s.onchange = () => move(+s.dataset.mv, s.value));
  };
  async function move(id, et, motivo) {
    const l = L.find(x => x.id === id); if (!l || etapa(l) === et) return;
    const body = { etapa: et };
    if (et === 'perdido' && motivo === undefined) { const m = await ask('¿Por qué se ha perdido?', MOTIVOS); if (m === null) { if (sub === 'pipeline') R.pipeline(); return; } body.motivo_perdida = m; }
    try { const j = await req('/api/leads/' + id, { method: 'PATCH', body: JSON.stringify(body) }); l.etapa = j.etapa; l.estado = j.estado; if (body.motivo_perdida) l.motivo_perdida = body.motivo_perdida; toast('Movido a «' + ET[et] + '»'); window.dispatchEvent(new Event('slvr:leads')); }
    catch (e) { toast('No se ha podido mover: ' + e.message); }
    if (sub === 'pipeline') R.pipeline();
  }
  function ask(title, options) {
    return new Promise(res => {
      const d = document.createElement('div'); d.className = 'cp-ask';
      d.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><select>${options.map(o => `<option>${esc(o)}</option>`).join('')}</select><div class="cp-acts"><button class="btn solid sm" data-ok>Guardar</button><button class="btn sm" data-no>Cancelar</button></div></div>`;
      document.body.appendChild(d); d.querySelector('select').focus();
      d.querySelector('[data-ok]').onclick = () => { const v = d.querySelector('select').value; d.remove(); res(v); };
      d.querySelector('[data-no]').onclick = () => { d.remove(); res(null); };
    });
  }

  let CAL = null;
  const loadCal = async () => { try { CAL = await req('/api/captacion/admin/calendario'); } catch (e) { CAL = null; } return CAL; };
  const RESP = { accepted: 'Aceptada', declined: 'Rechazada', tentative: 'Quizás', needsAction: 'Sin responder' };
  R.reuniones = async () => {
    main().innerHTML = head('Captación', 'Calendario de reuniones') + '<p class="cp-load">Cargando…</p>';
    await loadCal(); let errCal = '';
    if (CAL && CAL.conectado) try { await req('/api/captacion/admin/calendario/sincronizar', { method: 'POST', body: '{}' }); } catch (e) { errCal = e.message; }
    await loadReu(); badges();
    const now = Date.now();
    const sol = REU.filter(r => r.estado === 'solicitada');
    const prox = REU.filter(r => r.estado === 'agendada' && new Date(r.inicio) >= now - 3600e3).sort((a, b) => new Date(a.inicio) - new Date(b.inicio));
    const pas = REU.filter(r => r.inicio && (r.estado !== 'agendada' || new Date(r.inicio) < now - 3600e3) && r.estado !== 'solicitada').sort((a, b) => new Date(b.inicio) - new Date(a.inicio)).slice(0, 30);
    const who = r => `<b>${esc(r.empresa || r.nombre || 'Lead #' + r.lead_id)}</b>`;
    const pref = r => { try { const p = JSON.parse(r.preferencia || '{}'); return [p.dia && fmtD(p.dia), p.franja, p.formato].filter(Boolean).join(' · '); } catch (e) { return ''; } };
    main().innerHTML = head('Captación', 'Calendario de reuniones') + `${window.SLVRCAL ? SLVRCAL.html(CAL, errCal) : ''}
      <section class="cp-card"><h3>Solicitudes desde las landings ${sol.length ? `<span class="cp-badge on">${sol.length}</span>` : ''}</h3>${sol.length ? `<ul class="cp-mlist">${sol.map(r => `<li>${who(r)}<span>Prefiere: ${esc(pref(r) || '—')}</span><div class="cp-acts"><input type="datetime-local" data-dt="${r.id}" aria-label="Fecha y hora"><button class="btn solid sm" data-conf="${r.id}" data-lead="${r.lead_id}" data-fmt="${esc(r.formato || '')}">Confirmar</button><button class="btn sm" data-open="${r.lead_id}">Ver ficha</button><button class="btn sm" data-st="cancelada" data-r="${r.id}">Descartar</button><button class="btn sm gs-rojo" data-rx="${r.id}">Eliminar</button></div></li>`).join('')}</ul>` : '<p class="cp-muted">No hay solicitudes pendientes.</p>'}</section>
      <section class="cp-card"><h3>Próximas reuniones</h3>${prox.length ? `<ul class="cp-mlist">${prox.map(r => `<li><time>${fmtDT(r.inicio)}</time>${who(r)}<span>${esc(r.formato || '')}${r.lugar && r.lugar !== 'Madrid' ? ' · ' + esc(r.lugar) : ''}${r.gcal_id ? ` · En Google Calendar${r.invitado ? ' · ' + (RESP[r.respuesta] || 'Invitación enviada') : ''}` : ''}</span><div class="cp-acts">${r.meet ? `<a class="btn solid sm" href="${esc(r.meet)}" target="_blank" rel="noopener">Entrar a la videollamada</a>` : ''}${r.gcal_link ? `<a class="btn sm" href="${esc(r.gcal_link)}" target="_blank" rel="noopener">Ver en Google Calendar</a>` : ''}<button class="btn sm"${r.gcal_id ? ' hidden' : ''} data-ics="${r.id}">Añadir al calendario (.ics)</button><button class="btn sm" data-st="realizada" data-r="${r.id}">Realizada</button><button class="btn sm" data-st="cancelada" data-r="${r.id}">Cancelar</button><button class="btn sm" data-rc="${r.id}">Cambiar fecha</button><button class="btn sm gs-rojo" data-rx="${r.id}">Eliminar</button><button class="btn sm" data-open="${r.lead_id}">Ver ficha</button></div></li>`).join('')}</ul>` : '<p class="cp-muted">No hay reuniones agendadas. Puedes agendarlas desde la ficha de cada lead.</p>'}</section>
      <section class="cp-card"><h3>Historial</h3>${pas.length ? `<ul class="cp-mlist">${pas.map(r => `<li><time>${fmtDT(r.inicio)}</time>${who(r)}<span class="cp-et">${esc(r.estado)}</span><div class="cp-acts"><button class="btn sm" data-open="${r.lead_id}">Ver ficha</button><button class="btn sm gs-rojo" data-rx="${r.id}">Eliminar</button></div></li>`).join('')}</ul>` : '<p class="cp-muted">Sin reuniones pasadas.</p>'}</section>`;
    if (window.SLVRCAL) SLVRCAL.bind(CAL);
    $$('[data-open]').forEach(b => b.onclick = () => open(+b.dataset.open));
    $$('[data-st]').forEach(b => b.onclick = async () => { const rg = REU.find(x => x.id === +b.dataset.r); if (b.dataset.st === 'cancelada' && rg && rg.gcal_id && !await SLVRG.confirmar('¿Cancelar esta cita?', 'Se quita de Google Calendar' + (rg.invitado ? ' y Google avisa a ' + rg.invitado + '.' : '.'), 'Cancelar la cita')) return; try { await req('/api/reuniones/' + b.dataset.r, { method: 'PATCH', body: JSON.stringify({ estado: b.dataset.st }) }); toast('Reunión actualizada'); R.reuniones(); } catch (e) { toast(e.message); } });
    $$('[data-conf]').forEach(b => b.onclick = async () => { const dt = $(`[data-dt="${b.dataset.conf}"]`).value; if (!dt) { toast('Elige fecha y hora'); return; } try { await req('/api/reuniones', { method: 'POST', body: JSON.stringify({ lead_id: +b.dataset.lead, inicio: new Date(dt).toISOString(), formato: b.dataset.fmt, solicitud_id: +b.dataset.conf, invitar: !!(CAL && CAL.conectado) }) }); toast(CAL && CAL.conectado ? 'Agendada y añadida a Google Calendar' : 'Reunión agendada'); R.reuniones(); } catch (e) { toast(e.message); } });
    $$('[data-ics]').forEach(b => b.onclick = () => ics(REU.find(r => r.id === +b.dataset.ics)));
    $$('[data-rx]').forEach(b => b.onclick = async () => { if (await SLVRG.borrarDoc('/api/reuniones/', +b.dataset.rx, 'esta reunión', (REU.find(x => x.id === +b.dataset.rx) || {}).gcal_id ? 'También se quita de Google Calendar y, si era futura, Google avisa a la otra persona. No se puede deshacer.' : '')) R.reuniones(); });
    $$('[data-rc]').forEach(b => b.onclick = async () => {
      const r = REU.find(x => x.id === +b.dataset.rc), d = new Date(r.inicio), loc = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
      const v = await SLVRG.ventana(`<form><h2>Cambiar la reunión</h2><p>${r.gcal_id && r.invitado ? 'Se cambia en Google Calendar y Google avisa a ' + esc(r.invitado) + '.' : r.gcal_id ? 'Se cambia también en Google Calendar.' : 'El panel no avisa a la otra persona: escríbele tú.'}</p><label>Fecha y hora<input type="datetime-local" name="i" value="${loc}" required></label><label>Formato<select name="f">${[...new Set(['Videollamada', 'Llamada', 'En persona', r.formato].filter(Boolean))].map(x => `<option${x === r.formato ? ' selected' : ''}>${x}</option>`).join('')}</select></label><div class="gs-f"><button type="button" class="btn sm" data-no>Cancelar</button><button class="btn solid sm">Guardar</button></div></form>`, (w, fin) => { w.querySelector('form').onsubmit = e => { e.preventDefault(); fin(Object.fromEntries(new FormData(e.target))); }; });
      if (v) try { await req('/api/reuniones/' + r.id, { method: 'PATCH', body: JSON.stringify({ inicio: new Date(v.i).toISOString(), formato: v.f }) }); toast('Reunión cambiada'); R.reuniones(); } catch (e) { toast(e.message); }
    });
  };
  function ics(r) {
    if (!r) return; const s = new Date(r.inicio), e = new Date(s.getTime() + (r.duracion || 30) * 6e4);
    const f = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SALAVERA//Panel//ES', 'BEGIN:VEVENT', 'UID:reunion-' + r.id + '@danielsalavera.com', 'DTSTAMP:' + f(new Date()), 'DTSTART:' + f(s), 'DTEND:' + f(e), 'SUMMARY:Reunión con ' + (r.empresa || r.nombre || 'lead').replace(/[,;\n]/g, ' '), 'DESCRIPTION:' + [r.formato, r.telefono, r.email].filter(Boolean).join(' · ').replace(/[,;\n]/g, ' '), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/calendar' })); a.download = 'reunion-' + r.id + '.ics'; a.click();
  }

  R.landings = async () => {
    main().innerHTML = head('Captación', 'Landing pages') + '<p class="cp-load">Cargando…</p>';
    const { d, h } = rangeDates();
    let st = { porLanding: [] }; try { st = await req('/api/captacion/admin/stats?desde=' + encodeURIComponent(d) + '&hasta=' + encodeURIComponent(h)); } catch (e) {}
    const m = {}; (st.porLanding || []).forEach(r => { (m[r.landing] = m[r.landing] || {})[r.evento] = r.n; });
    main().innerHTML = head('Captación', 'Landing pages') + rangeBar() + `<table class="cp-table"><thead><tr><th>Landing</th><th>Formulario</th><th>Visitas</th><th>Iniciados</th><th>Leads</th><th>Conversión</th><th></th></tr></thead><tbody>${LANDINGS.map(([k, path, form, t]) => { const x = m[k] || {}; return `<tr><td><b>${esc(t)}</b><small>${esc(path)}</small></td><td>${esc((window.SLVR_FORMS && SLVR_FORMS[form] || {}).nombre || form)}</td><td>${x.PageView || 0}</td><td>${x.QuizStart || 0}</td><td>${x.Lead || 0}</td><td>${pct(x.Lead || 0, x.PageView || 0)}</td><td class="cp-acts"><a class="btn sm" href="${SITE}${path}" target="_blank" rel="noopener">Abrir</a><button class="btn sm" data-utm="${esc(path)}">Enlace con UTM</button></td></tr>`; }).join('')}</tbody></table>
      <section class="cp-card" id="cpUtm" hidden><h3>Enlace para campañas</h3><div class="cp-grid"><label>Landing<input id="uP" readonly></label><label>Fuente (utm_source)<input id="uS" placeholder="instagram, facebook, google…"></label><label>Medio (utm_medium)<input id="uM" placeholder="paid, organic, story…"></label><label>Campaña (utm_campaign)<input id="uC" placeholder="restaurantes-enero"></label><label>Contenido (utm_content)<input id="uT" placeholder="video-piri-piri"></label></div><div class="cp-acts" style="margin-top:12px"><input id="uOut" readonly style="flex:1"><button class="btn solid sm" id="uCopy">Copiar</button></div></section>
      <p class="cp-note">Edición de landings y formularios desde el panel (titulares, imágenes, preguntas, borradores y publicación): <b>fase 8</b>. Ahora se editan en el código del proyecto.</p>`;
    bindRange(R.landings);
    const build = () => { const u = new URL(SITE + $('#uP').value); [['utm_source', '#uS'], ['utm_medium', '#uM'], ['utm_campaign', '#uC'], ['utm_content', '#uT']].forEach(([k, s]) => { const v = $(s).value.trim(); if (v) u.searchParams.set(k, v.toLowerCase().replace(/\s+/g, '-')); }); $('#uOut').value = u.toString(); };
    $$('[data-utm]').forEach(b => b.onclick = () => { $('#cpUtm').hidden = false; $('#uP').value = b.dataset.utm; build(); $('#uS').focus(); });
    $$('#cpUtm input').forEach(i => i.oninput = build);
    $('#uCopy').onclick = async () => { try { await navigator.clipboard.writeText($('#uOut').value); toast('Enlace copiado'); } catch (e) { $('#uOut').select(); } };
  };

  R.formularios = () => {
    const F = window.SLVR_FORMS || {};
    const cond = w => w ? ` <span class="cp-chip">Solo si «${esc(w.id)}» ${w.in ? 'es ' + esc(w.in.join(' / ')) : 'no es ' + esc((w.notIn || []).join(' / '))}</span>` : '';
    main().innerHTML = head('Captación', 'Formularios') + Object.values(F).map(f => `<section class="cp-card"><h3>${esc(f.nombre)} <small class="cp-muted">${f.steps.length} preguntas + contacto</small></h3>${f.preset ? `<p class="cp-muted">Preseleccionado: ${Object.values(f.preset).map(p => esc(Array.isArray(p.l) ? p.l.join(', ') : p.l)).join(' · ')}</p>` : ''}<ol class="cp-qs">${f.steps.map(s => `<li><b>${esc(s.q)}</b>${cond(s.when)}${s.qAlt ? ` <span class="cp-chip">Variante: «${esc(s.qAlt.q)}»</span>` : ''}<small>${esc({ single: 'Una respuesta', multi: 'Varias respuestas' + (s.max ? ' (máx. ' + s.max + ')' : ''), fields: 'Campos de texto', location: 'Ubicación' }[s.type])}${s.private ? ' · privado' : ''}</small>${s.options ? `<div class="cp-opts">${s.options.map(o => `<span>${esc(o.l)}</span>`).join('')}</div>` : ''}${s.fields ? `<div class="cp-opts">${s.fields.map(x => `<span>${esc(x.l)}${x.req ? ' *' : ''}</span>`).join('')}</div>` : ''}</li>`).join('')}</ol></section>`).join('') + '<p class="cp-note">Añadir, quitar, reordenar preguntas y configurar la lógica condicional desde aquí: <b>fase 8</b>. La estructura ya está separada en datos para permitirlo.</p>';
  };

  R.diagnosticos = async () => {
    main().innerHTML = head('Captación', 'Diagnósticos') + '<p class="cp-load">Cargando…</p>';
    try { await loadLeads(); } catch (e) {}
    const list = L.filter(l => l.diagnostico);
    main().innerHTML = head('Captación', 'Diagnósticos') + (list.length ? `<table class="cp-table cp-click"><thead><tr><th>Lead</th><th>Diagnóstico</th><th>Servicios recomendados</th><th>Fecha</th></tr></thead><tbody>${list.map(l => { let dg = {}; try { dg = JSON.parse(l.diagnostico); } catch (e) {} return `<tr data-id="${l.id}" tabindex="0"><td><b>${esc(l.empresa || l.nombre)}</b></td><td>${esc(dg.titulo || '')}</td><td>${esc((dg.servicios || []).join(' · '))}</td><td>${fmtD(l.creado)}</td></tr>`; }).join('')}</tbody></table>` : empty('Todavía no hay diagnósticos', 'Se generan automáticamente al completar el cuestionario.')) + '<p class="cp-note">Las recomendaciones salen de reglas por sector, objetivo y dificultad. Editar esas reglas desde el panel: <b>fase 8</b>. Preparado para conectar IA más adelante, sin depender de APIs de pago.</p>';
    $$('#cpMain tr[data-id]').forEach(tr => tr.onclick = () => open(+tr.dataset.id, 'diag'));
  };

  const pend = (t, fase, items, creds) => () => { main().innerHTML = head('Captación', t) + `<section class="cp-card cp-pend"><span class="cp-chip">Pendiente · ${esc(fase)}</span><p>Este apartado todavía no está activo. No muestra datos ni botones de ejemplo.</p><h3>Qué incluirá</h3><ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>${creds ? `<h3>Qué hará falta</h3><ul>${creds.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</section>`; };
  R.campanas = pend('Campañas', 'fase 9', ['Registro de campañas: plataforma, sector, objetivo, presupuesto diario y total, fechas, landing de destino y estado.', 'Introducción manual de inversión y resultados para calcular coste por lead, coste de adquisición, ROAS y ROI.', 'Integración posterior con Meta Marketing API (solo lectura; nunca se activan campañas ni se gasta dinero desde el panel).'], ['Acceso de lectura a la cuenta publicitaria de Meta (token de la Marketing API).']);
  R.creatividades = pend('Creatividades', 'fase 9', ['Biblioteca de anuncios: vídeos, fotografías, guiones, hooks, copies, CTA y formato.', 'Resultados por creatividad y comparativa de rendimiento.'], null);
  R.automatizaciones = pend('Automatizaciones', 'fase 10', ['Aviso de nuevo lead y aviso prioritario para leads de alto valor.', 'Envío del diagnóstico por email, confirmación y recordatorio de reuniones.', 'Seguimiento de presupuestos, alertas de leads sin contactar y resumen semanal.', 'Todas desactivadas hasta configurar y validar credenciales. Sin envíos reales en pruebas.'], ['WhatsApp Business API (número verificado y token).', 'Gmail o un servicio de envío de email con dominio verificado (hello@danielsalavera.com).', 'Google Calendar o Calendly para reservas automáticas.', 'Opcional: n8n o Make (URL de webhook).']);

  R.analitica = async () => {
    main().innerHTML = head('Captación', 'Analítica') + rangeBar() + '<p class="cp-load">Cargando…</p>';
    bindRange(R.analitica);
    const { d, h } = rangeDates();
    let st; try { st = await req('/api/captacion/admin/stats?desde=' + encodeURIComponent(d) + '&hasta=' + encodeURIComponent(h) + (filt.landing ? '&landing=' + encodeURIComponent(filt.landing) : '')); } catch (e) { main().innerHTML += empty('No se han podido cargar los datos', esc(e.message)); return; }
    const ev = Object.fromEntries((st.eventos || []).map(x => [x.evento, x.n]));
    const pasos = Object.fromEntries((st.pasos || []).map(x => [x.paso, x.n]));
    const forms = window.SLVR_FORMS || {};
    const fl = filt.landing ? (LANDINGS.find(x => x[0] === filt.landing) || [])[2] : null;
    // Con enrutamiento, quien elige restaurante, artista o creador en el cuestionario general continúa en el especializado (pasos «cuestionario:pregunta»)
    const RUT = Object.values(window.SLVR_RUTAS || {});
    const blocks = Object.values(forms).filter(f => !fl || f.id === fl || (fl === 'general' && RUT.includes(f.id))).map(f => {
      const ruta = fl === 'general' && f.id !== 'general';
      const rut = f.steps.map(s => pasos[f.id + ':' + s.id] || 0);
      const rows = f.steps.map((s, i) => [s.q, (ruta ? 0 : pasos[s.id] || 0) + rut[i]]);
      const ini = ruta ? Math.max(0, ...rut) : ev.QuizStart || 0;
      if (!rows.some(r => r[1])) return '';
      const mx = Math.max(1, ini, ...rows.map(r => r[1]));
      let prev = ini;
      return `<section class="cp-card"><h3>${esc(f.nombre)}: dónde se abandona${ruta ? ' (continuación desde el general)' : ''}</h3><div class="cp-funnel">${rows.map(([t, n]) => { const drop = prev ? Math.max(0, prev - n) : 0; const out = `<div><span>${esc(t)}</span><i style="width:${Math.max(2, (n / mx) * 100)}%"></i><b>${n}</b>${drop && prev ? `<em>−${drop} (${pct(drop, prev)})</em>` : ''}</div>`; prev = n; return out; }).join('')}<div><span>Datos de contacto enviados</span><i style="width:${Math.max(2, ((ev.Lead || 0) / mx) * 100)}%"></i><b>${ev.Lead || 0}</b></div></div></section>`;
    }).join('');
    main().innerHTML = head('Captación', 'Analítica') + rangeBar() + `<div class="cp-filters"><label>Landing<select id="cpFl"><option value="">Todas</option>${LANDINGS.map(([k, , , t]) => `<option value="${k}"${filt.landing === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label></div>
      <div class="cp-kpis small">${[['PageView', 'Visitas'], ['ViewContent', 'Ven el portfolio'], ['QuizStart', 'Inician'], ['QuizComplete', 'Terminan preguntas'], ['Lead', 'Leads'], ['QualifiedLead', 'Cualificados'], ['Schedule', 'Piden reunión']].map(([k, t]) => `<div><span>${t}</span><b>${ev[k] || 0}</b><small>${k}</small></div>`).join('')}</div>
      ${blocks || empty('Sin datos de abandono en este periodo', 'Se registra en qué pregunta se queda cada visitante, sin datos personales.')}
      <section class="cp-card"><h3>Medición externa</h3><table class="cp-table"><tbody>${[['Meta Pixel', 'Preparado (desactivado)'], ['Meta Conversions API', 'Preparado (desactivado)'], ['Google Analytics 4', 'Preparado (desactivado)'], ['Google Tag Manager', 'Preparado (desactivado)']].map(([a, b]) => `<tr><td>${a}</td><td><span class="cp-chip">${b}</span></td></tr>`).join('')}</tbody></table><p class="cp-muted">Los eventos internos ya se mapean a los de cada plataforma, con identificador común para deduplicar. Se activarán al añadir los IDs y un banner de consentimiento. Nunca se envían datos personales ni las respuestas privadas.</p></section>`;
    bindRange(R.analitica); $('#cpFl').onchange = e => { filt.landing = e.target.value; R.analitica(); };
  };

  R.config = async () => {
    main().innerHTML = head('Captación', 'Configuración') + '<p class="cp-load">Cargando…</p>';
    let c; try { c = await req('/api/captacion/admin/config'); } catch (e) { main().innerHTML = head('Captación', 'Configuración') + empty('No se ha podido cargar', esc(e.message)); return; }
    const SEC = { general: 'General y otros', restaurante: 'Restaurantes', artista: 'Videoclips', empresa: 'Empresas y agencias', 'marca-personal': 'Marca personal', creador: 'Creadores', evento: 'Eventos', boda: 'Bodas' };
    const AYUDA = { valor: 'Importe estimado del encargo (si es recurrente, cuenta cuatro meses).', rentabilidad: 'Presupuesto frente a todo lo que pide: mucho alcance con poco presupuesto puntúa menos.', recurrencia: 'Servicio mensual, varias veces al mes o encargo único.', urgencia: 'Cuándo quiere empezar.', capacidad: 'Presupuesto declarado, trayectoria, audiencia o número de locales.', encaje: 'Si lo que pide forma parte de nuestros servicios.' };
    let colab = c.colab_texto; let cur = 'general'; const W = JSON.parse(JSON.stringify(c.pesos));
    const draw = () => {
      main().innerHTML = head('Captación', 'Configuración') + `<section class="cp-card"><h3>Puntuación de leads por sector (0-100)</h3><p class="cp-muted">Cada sector tiene sus propios pesos, que deben sumar 100. Clasificación: 80 o más, prioridad máxima; de 60 a 79, alta; de 40 a 59, seguimiento; menos de 40, baja. Cada ficha explica de dónde sale su puntuación. Los contactos nunca se eliminan por tener una puntuación baja.</p>
        <nav class="cp-tabs cp-subtabs">${Object.entries(SEC).map(([k, t]) => `<button data-ps="${k}" aria-selected="${k === cur}">${t}</button>`).join('')}</nav>
        <div class="cp-fgrid" id="cpW">${Object.entries(c.criterios).map(([k, t]) => `<label>${esc(t)} <small class="cp-muted">${esc(AYUDA[k] || '')}</small><input type="number" min="0" max="100" name="${k}" value="${W[cur][k]}"></label>`).join('')}</div>
        <p id="cpSum" class="cp-muted"></p><div class="cp-acts"><button class="btn solid sm" id="cpWs">Guardar todos los sectores</button><button class="btn sm" id="cpWd">Restaurar este sector</button><button class="btn sm" id="cpWr">Recalcular los leads existentes</button></div></section>
        <section class="cp-card"><h3>Política de colaboraciones</h3><p class="cp-muted">Texto público para artistas y creadores: aparece en sus landings, en el cuestionario y en su diagnóstico. Separa los párrafos con una línea en blanco. En las colaboraciones sin remuneración, el diagnóstico omite el párrafo económico salvo que haya una campaña de marca o una necesidad recurrente.</p><label class="cp-notes">Texto público<textarea id="cpCol" rows="11">${esc(colab)}</textarea></label><div class="cp-acts"><button class="btn solid sm" id="cpColS">Guardar texto</button><button class="btn sm" id="cpColR">Restaurar el original</button></div></section>
        <section class="cp-card"><h3>Integraciones</h3><table class="cp-table"><tbody>${[['WhatsApp Business API', 'Desactivada · requiere credenciales'], ['Gmail / envío de email', 'Desactivada · requiere credenciales'], ['Google Calendar', 'Desactivada · requiere credenciales'], ['Calendly', 'Desactivada · requiere credenciales'], ['n8n', 'Desactivada · requiere URL de webhook'], ['Make', 'Desactivada · requiere URL de webhook'], ['Meta Pixel / Conversions API', 'Desactivada · requiere ID y token'], ['Google Analytics 4 / GTM', 'Desactivada · requiere ID']].map(([a, b]) => `<tr><td>${a}</td><td><span class="cp-chip">${b}</span></td></tr>`).join('')}</tbody></table></section>`;
      const sum = () => { const t = $$('#cpW input').reduce((a, i) => a + (+i.value || 0), 0); $('#cpSum').textContent = SEC[cur] + ': suman ' + t + (t === 100 ? ' ✓' : ' (deben sumar 100)'); return t; };
      $$('#cpW input').forEach(i => i.oninput = () => { W[cur][i.name] = +i.value || 0; sum(); }); sum();
      $$('[data-ps]').forEach(b => b.onclick = () => { cur = b.dataset.ps; draw(); });
      $('#cpCol').oninput = e => { colab = e.target.value; };
      $('#cpColR').onclick = () => { colab = c.colab_defecto; $('#cpCol').value = colab; toast('Texto original recuperado: pulsa Guardar para publicarlo'); };
      $('#cpColS').onclick = async () => { try { await req('/api/captacion/admin/config', { method: 'PUT', body: JSON.stringify({ colab_texto: colab }) }); toast('Política guardada y publicada'); } catch (e) { toast(e.message); } };
      $('#cpWd').onclick = () => { W[cur] = { ...c.defecto[cur] }; draw(); };
      $('#cpWs').onclick = async () => { const mal = Object.entries(W).find(([, w]) => Object.values(w).reduce((a, b) => a + (+b || 0), 0) !== 100); if (mal) { toast('Los pesos de ' + SEC[mal[0]] + ' deben sumar 100'); cur = mal[0]; draw(); return; } try { await req('/api/captacion/admin/config', { method: 'PUT', body: JSON.stringify({ pesos: W }) }); toast('Pesos guardados. Se aplican a los leads nuevos.'); } catch (e) { toast(e.message); } };
      $('#cpWr').onclick = async () => { try { const j = await req('/api/captacion/admin/recalcular', { method: 'POST' }); toast(j.n + ' leads recalculados'); } catch (e) { toast(e.message); } };
    };
    draw();
  };

  // ---------- Ficha del lead ----------
  let F = null;
  async function open(id, tab) {
    const dr = $('#cpDrawer'); dr.hidden = false; document.body.style.overflow = 'hidden';
    $('#cpFicha').innerHTML = '<p class="cp-load">Cargando ficha…</p>';
    try { F = await req('/api/leads/' + id); } catch (e) { $('#cpFicha').innerHTML = empty('No se ha podido abrir', esc(e.message)); return; }
    ficha(tab); $('.cp-x').focus();
  }
  function close() { $('#cpDrawer').hidden = true; document.body.style.overflow = ''; if (['leads', 'pipeline', 'diagnosticos'].includes(sub)) go(sub); }
  function waLink(l, txt) { if (!telOk(l.telefono)) return ''; const t = l.telefono.replace(/[^0-9+]/g, ''); const n = t.startsWith('+') ? t.slice(1) : t.length === 9 ? '34' + t : t; return 'https://wa.me/' + n + '?text=' + encodeURIComponent(txt); }
  const mailTo = (l, a, t) => 'mailto:' + l.email + '?subject=' + encodeURIComponent(a || 'SALAVERA') + '&body=' + encodeURIComponent(t);
  function ficha(tab) {
    const l = F.lead, et = etapa(l), pr = PRIO[l.prioridad], dg = l.diagnostico || {}, R0 = l.respuestas || {}, u = l.utm || {};
    const first = (l.nombre || '').split(' ')[0];
    const wa = waLink(l, `Hola ${first}, soy Daniel Salavera. He visto tu diagnóstico en la web${l.empresa ? ' para ' + l.empresa : ''} y me gustaría comentarlo contigo. ¿Te viene bien hablar?`);
    const ml = l.email ? 'mailto:' + l.email + '?subject=' + encodeURIComponent('Tu diagnóstico · SALAVERA') + '&body=' + encodeURIComponent(`Hola ${first},\n\nGracias por completar el diagnóstico en danielsalavera.com. Me gustaría comentarlo contigo y proponerte los siguientes pasos.\n\n¿Qué día te viene bien para hablar 20 minutos?\n\nDaniel Salavera\nhello@danielsalavera.com · 608 408 012`) : '';
    const ans = Object.entries(R0).filter(([, a]) => a && a.l && String(a.l).length);
    const ACT = { alta: 'Alta', cuestionario: 'Cuestionario', cambio: 'Cambio', nota: 'Nota', llamada: 'Llamada', email: 'Email', whatsapp: 'WhatsApp', recordatorio: 'Recordatorio', reunion: 'Reunión' };
    $('#cpFicha').innerHTML = `
      <header class="cp-fh"><div><span class="kicker">${esc(SECT[l.sector] || l.tipo || 'Lead')}${l.landing ? ' · /descubre/' + esc(l.landing === 'principal' ? '' : l.landing) : ''}${l.relacion && l.relacion !== 'contratacion' ? ' · ' + REL[l.relacion] : ''}</span><h2>${esc(l.empresa || l.nombre)}</h2><p class="cp-muted">${l.empresa ? esc(l.nombre) + ' · ' : ''}Entró el ${fmtDT(l.creado)}${l.es_cliente ? ` · <b class="cp-ok">Cliente desde ${fmtD(l.cliente_desde)}</b>` : ''}</p></div>${l.puntuacion != null ? `<div class="cp-ring ${pr ? pr[1] : ''}"><b>${l.puntuacion}</b><small>${pr ? pr[0] : ''}</small></div>` : ''}</header>
      <div class="cp-qa">${wa ? `<button class="btn solid sm" data-a="wa">WhatsApp</button>` : ''}${ml ? `<button class="btn sm" data-a="ml">Redactar correo</button>` : ''}<button class="btn sm" data-a="rec">Crear tarea</button><button class="btn sm" data-a="reu">Agendar reunión</button>${esColab(l) ? '' : '<button class="btn sm" data-a="pre">Generar presupuesto</button>'}${l.es_cliente || esColab(l) ? '' : '<button class="btn sm" data-a="cli">Convertir en cliente</button>'}<button class="btn sm" data-a="priv">Privacidad</button></div>
      <div class="gs-acts" id="cpGs">${SLVRG.botones(l)}</div>
      <div class="cp-inline" id="cpIn" hidden></div>
      <div class="cp-fgrid">
        <label>Etapa<select id="cpEt">${ETAPAS.map(([k, t]) => `<option value="${k}"${k === et ? ' selected' : ''}>${(esColab(l) && ET_COL[k]) || t}</option>`).join('')}</select></label>
        <label>Modalidad<select id="cpRel">${Object.entries(REL).map(([k, t]) => `<option value="${k}"${(l.relacion || 'contratacion') === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Próximo seguimiento<input type="date" id="cpNx" value="${esc((l.proximo_seguimiento || '').slice(0, 10))}"></label>
        ${et === 'perdido' ? `<label>Motivo de pérdida<select id="cpMot"><option value="">—</option>${MOTIVOS.map(m => `<option${l.motivo_perdida === m ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></label>` : ''}
      </div>
      <dl class="cp-money" aria-label="Importes">
        <div><dt>Presupuesto declarado</dt><dd>${esc(esColab(l) ? 'No aplica' : l.presupuesto || 'Sin indicar')}</dd><small>${esColab(l) ? 'Colaboración sin remuneración' : 'Lo que indicó en el cuestionario'}</small></div>
        <div><dt>Valor estimado</dt>${esColab(l) ? '<dd>No computa</dd><small>Cambia la modalidad si pasa a contratarse</small>' : `<dd><input type="number" min="0" step="50" id="cpVal" inputmode="decimal" value="${l.valor_estimado ?? ''}" placeholder="Sin estimar" aria-label="Valor estimado en euros"> €</dd><small>${l.valor_manual ? `Editado por ti · <button type="button" class="link" id="cpValR">volver al automático${l.valor_auto != null ? ' (' + eur(l.valor_auto) + ')' : ''}</button>` : l.valor_estimado != null ? 'Automático, según el tramo declarado' : 'Escribe un importe cuando lo tengas claro'}</small>`}</div>
        <div><dt>Presupuesto enviado</dt><dd>${l.presupuesto_enviado ? eur(l.presupuesto_enviado.total) : '—'}</dd><small>${l.presupuesto_enviado ? esc((l.presupuesto_enviado.num || '#' + l.presupuesto_enviado.id) + ' · ' + l.presupuesto_enviado.estado) : 'Aún no has enviado ninguno'}</small></div>
      </dl>
      <nav class="cp-tabs" role="tablist">${[['datos', 'Datos'], ['prep', 'Preparación comercial'], ['resp', 'Respuestas'], ['diag', 'Diagnóstico'], ['act', 'Actividad'], ['reu', 'Reuniones y presupuestos']].map(([k, t]) => `<button role="tab" data-t="${k}" aria-selected="${(tab || 'datos') === k}">${t}</button>`).join('')}</nav>
      <div class="cp-tab" data-p="datos"><dl class="cp-dl">
        <dt>Nombre</dt><dd>${esc(l.nombre)}</dd><dt>Empresa</dt><dd>${esc(l.empresa || '—')}</dd><dt>Email</dt><dd>${l.email ? `<a href="mailto:${esc(l.email)}">${esc(l.email)}</a>` : '—'}</dd><dt>Teléfono</dt><dd>${esc(l.telefono || '—')}</dd>
        <dt>Instagram</dt><dd>${l.instagram ? `<a href="https://instagram.com/${esc(l.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">${esc(l.instagram)}</a>` : '—'}</dd><dt>Web</dt><dd>${l.web_url ? `<a href="${esc(l.web_url)}" target="_blank" rel="noopener nofollow">${esc(l.web_url)}</a>` : '—'}</dd>
        <dt>Prefiere</dt><dd>${esc(l.pref_contacto || l.canal || '—')}</dd><dt>Urgencia</dt><dd>${esc(l.fecha || '—')}</dd>
        <dt>Procedencia</dt><dd>${esc(l.origen || '—')}${u.utm_source ? `<br><small>${['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].filter(k => u[k]).map(k => esc(k.replace('utm_', '')) + ': ' + esc(u[k])).join(' · ')}</small>` : ''}${u.fbclid ? '<br><small>Clic desde Meta (fbclid)</small>' : ''}${u.referrer ? '<br><small>Viene de ' + esc(u.referrer) + '</small>' : ''}</dd>
        <dt>Campaña</dt><dd>${F.campana ? `<b>${esc(F.campana.nombre)}</b>${F.campana.plataforma ? ' · ' + esc(F.campana.plataforma) : ''}` : u.utm_campaign ? `<span class="cp-muted">utm_campaign «${esc(u.utm_campaign)}» sin campaña registrada</span>` : '<span class="cp-muted">Sin atribución</span>'}</dd>
        <dt>Consentimientos</dt><dd>${l.consent_privacidad ? 'Privacidad aceptada el ' + fmtDT(l.consent_ts) : 'Formulario de contacto'}${l.consent_privacidad ? `<br><small>Comunicaciones comerciales: ${l.consent_comercial ? 'sí' : 'no'}</small>` : ''}</dd>
        ${l.mensaje ? `<dt>Mensaje</dt><dd class="cp-pre">${esc(l.mensaje)}</dd>` : ''}
        ${l.puntos_motivos ? `<dt>Puntuación</dt><dd><ul class="cp-mot">${l.puntos_motivos.map(m => `<li><span>${esc(m.k)}</span><i style="--w:${m.max ? (m.p / m.max) * 100 : 0}%"></i><b>${m.p}/${m.max}</b><small>${esc(m.t)}</small></li>`).join('')}</ul></dd>` : ''}
      </dl></div>
      <div class="cp-tab cp-prep" data-p="prep" hidden>${(() => { const P = F.preparacion; if (!P) return '<p class="cp-muted">No hay datos suficientes para preparar la venta.</p>'; const li = a => (a || []).map(x => `<li>${esc(x)}</li>`).join('');
        return `<p class="cp-muted">Privado: solo lo ves tú en el panel. Generado con las respuestas reales de este contacto.</p>
        <section><h4>Resumen del cliente</h4><p>${esc(P.resumen)}</p></section>
        <section><h4>Necesidad principal</h4><p>${esc(P.necesidad)}</p></section>
        <section><h4>Presupuesto declarado y valor estimado</h4><p><b>${esc(P.presupuesto.declarado)}</b> · ${esc(P.presupuesto.tipo)}</p>${P.presupuesto.estimado != null ? `<p>Valor estimado: <b>${eur(P.presupuesto.estimado)}</b> (${P.presupuesto.manual ? 'editado por ti' : 'automático'})</p>` : ''}${P.presupuesto.enviado ? `<p>Presupuesto enviado: <b>${eur(P.presupuesto.enviado.total)}</b></p>` : ''}${P.presupuesto.nota ? `<p class="cp-muted">${esc(P.presupuesto.nota)}</p>` : ''}</section>
        <section><h4>Servicios recomendados</h4><p>${P.servicios.map(x => `<span class="cp-chip">${esc(x)}</span>`).join(' ') || '—'}</p></section>
        <section><h4>Estrategia de venta</h4><ul>${li(P.estrategia)}</ul></section>
        <section><h4>Posibles objeciones</h4><dl class="cp-obj">${P.objeciones.map(o => `<dt>${esc(o.o)}</dt><dd>${esc(o.a)}</dd>`).join('')}</dl></section>
        <section><h4>Argumentos comerciales</h4><ul>${li(P.argumentos)}</ul></section>
        <section><h4>Preguntas para la reunión</h4><ol>${li(P.preguntas)}</ol></section>
        <section><h4>Mensaje inicial personalizado</h4><p class="cp-muted">Canal recomendado: ${esc(P.canal_txt)}.</p><p class="cp-msg" id="pm1">${esc(P.mensaje_inicial)}</p><div class="cp-acts"><button class="btn sm" data-cpy="pm1">Copiar</button>${l.email ? `<a class="btn sm" href="${esc(mailTo(l, P.asunto, P.mensaje_inicial))}" data-log="email">Abrir en el correo</a>` : ''}${telOk(l.telefono) ? `<a class="btn sm" href="${esc(waLink(l, P.mensaje_inicial))}" target="_blank" rel="noopener" data-log="whatsapp">Abrir en WhatsApp</a>` : ''}</div></section>
        <section><h4>Mensaje de seguimiento</h4><p class="cp-msg" id="pm2">${esc(P.mensaje_seguimiento)}</p><div class="cp-acts"><button class="btn sm" data-cpy="pm2">Copiar</button>${l.email ? `<a class="btn sm" href="${esc(mailTo(l, P.asunto, P.mensaje_seguimiento))}" data-log="email">Abrir en el correo</a>` : ''}${telOk(l.telefono) ? `<a class="btn sm" href="${esc(waLink(l, P.mensaje_seguimiento))}" target="_blank" rel="noopener" data-log="whatsapp">Abrir en WhatsApp</a>` : ''}</div></section>
        <section><h4>Oportunidades de venta adicional</h4><ul>${li(P.venta_adicional)}</ul></section>
        <section class="cp-next"><h4>Próxima acción recomendada</h4><p><b>${esc(P.proxima_accion)}</b></p></section>`; })()}</div>
      <div class="cp-tab" data-p="resp" hidden>${ans.length ? `<dl class="cp-dl">${ans.map(([k, a]) => `<dt>${esc(a.q || ({ sector: 'Tipo de proyecto', servicios: 'Servicio', inicio: 'Inicio' }[k]) || k)}</dt><dd>${/^link_|^referencias$/.test(k) ? String(Array.isArray(a.l) ? a.l.join(', ') : a.l).split(/\s+/).map(w => /^https?:\/\//.test(w) ? `<a href="${esc(w)}" target="_blank" rel="noopener nofollow">${esc(w)}</a>` : esc(w)).join(' ') : esc(Array.isArray(a.l) ? a.l.join(', ') : a.l)}</dd>`).join('')}</dl>` : '<p class="cp-muted">Este contacto llegó desde el formulario de contacto, sin cuestionario.</p>'}</div>
      <div class="cp-tab" data-p="diag" hidden>${dg.secciones && window.SLVR_DIAG ? `<h3>${esc(dg.titulo)}</h3><p>${esc(dg.resumen)}</p>${SLVR_DIAG.sections(dg)}<h4>Próximos pasos</h4><ol>${(dg.pasos || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>${l.diag_token ? `<p class="cp-muted">Enlace privado del diagnóstico: <a href="${esc(SITE + '/descubre/diagnostico/?t=' + l.diag_token)}" target="_blank" rel="noopener">abrir</a></p>` : ''}` : dg.resumen ? `<h3>${esc(dg.titulo)}</h3><p>${esc(dg.resumen)}</p><h4>Necesidades</h4><ul>${(dg.necesidades || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul><h4>Servicios recomendados</h4><p>${(dg.servicios || []).map(x => `<span class="cp-chip">${esc(x)}</span>`).join(' ')}</p><h4>Formatos</h4><ul>${(dg.formatos || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul><h4>Ideas</h4><ol>${(dg.ideas || []).map(i => `<li><b>${esc(i.t)}</b> — ${esc(i.d)}</li>`).join('')}</ol><h4>Próximos pasos</h4><ol>${(dg.pasos || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '<p class="cp-muted">Sin diagnóstico.</p>'}</div>
      <div class="cp-tab" data-p="act" hidden>${(F.tareas || []).length ? `<h4>Tareas</h4><ul class="cp-tasks">${F.tareas.map(t => `<li class="${t.estado === 'hecha' ? 'done' : ''}"><label><input type="checkbox" data-task="${t.id}"${t.estado === 'hecha' ? ' checked' : ''}> <span>${esc(t.titulo)}</span></label><time>${t.vence ? fmtDT(t.vence.length > 10 ? t.vence : t.vence + 'T09:00') : 'Sin fecha'}</time></li>`).join('')}</ul>` : ''}<form id="cpNote" class="cp-note-f"><select name="tipo" aria-label="Tipo"><option value="nota">Nota privada</option><option value="llamada">Llamada</option><option value="email">Email</option><option value="whatsapp">WhatsApp</option></select><input name="texto" placeholder="Añadir al historial…" aria-label="Texto"><button class="btn solid sm">Añadir</button></form><ol class="cp-act">${F.actividad.map(a => `<li><span class="cp-chip">${esc(ACT[a.tipo] || a.tipo)}</span><p>${esc(a.texto)}</p><time>${fmtDT(a.creado)}</time></li>`).join('') || '<li class="cp-muted">Sin actividad.</li>'}</ol><label class="cp-notes">Notas privadas<textarea id="cpNotes" placeholder="Solo las ves tú">${esc(l.notas || '')}</textarea></label></div>
      <div class="cp-tab" data-p="reu" hidden><h4>Reuniones</h4>${F.reuniones.length ? `<ul class="cp-mlist">${F.reuniones.map(r => `<li><time>${r.inicio ? fmtDT(r.inicio) : 'Solicitada'}</time><span class="cp-et">${esc(r.estado)}</span><span>${esc(r.formato || '')}</span></li>`).join('')}</ul>` : '<p class="cp-muted">Sin reuniones.</p>'}<h4>Presupuestos</h4>${F.presupuestos.length ? `<ul class="cp-mlist">${F.presupuestos.map(p => `<li><b>${esc(p.num || '#' + p.id)}</b><span>${esc(p.titulo || '')}</span><span class="cp-et">${esc(p.estado)}</span><span>${eur(p.total)}</span></li>`).join('')}</ul>` : '<p class="cp-muted">Sin presupuestos.</p>'}<h4>Facturas</h4>${F.facturas.length ? `<ul class="cp-mlist">${F.facturas.map(p => `<li><b>${esc(p.num || '#' + p.id)}</b><span class="cp-et">${esc(p.estado)}</span><span>${eur(p.total)}</span></li>`).join('')}</ul>` : '<p class="cp-muted">Sin facturas.</p>'}</div>`;
    const patch = async (body, msg) => { try { const j = await req('/api/leads/' + l.id, { method: 'PATCH', body: JSON.stringify(body) }); Object.assign(l, body, { etapa: j.etapa, estado: j.estado }); toast(msg || 'Guardado'); window.dispatchEvent(new Event('slvr:leads')); return true; } catch (e) { toast('No se ha podido guardar: ' + e.message); return false; } };
    const reload = async t => { F = await req('/api/leads/' + l.id); ficha(t); };
    $$('#cpFicha .cp-tabs button').forEach(b => b.onclick = () => { $$('#cpFicha .cp-tabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $$('.cp-tab').forEach(p => p.hidden = p.dataset.p !== b.dataset.t); });
    $$('#cpFicha .cp-tabs button').find(b => b.getAttribute('aria-selected') === 'true').click();
    $('#cpEt').onchange = async e => { let body = { etapa: e.target.value }; if (body.etapa === 'perdido') { const m = await ask('¿Por qué se ha perdido?', MOTIVOS); if (m === null) { e.target.value = et; return; } body.motivo_perdida = m; } if (await patch(body, 'Etapa: ' + ET[body.etapa])) reload('act'); };
    $('#cpNx').onchange = async e => { if (await patch({ proximo_seguimiento: e.target.value || null }, e.target.value ? 'Seguimiento el ' + fmtD(e.target.value) : 'Seguimiento quitado')) reload(); };
    $('#cpRel').onchange = async e => { if (await patch({ relacion: e.target.value }, 'Modalidad: ' + REL[e.target.value])) reload(); };
    if ($('#cpVal')) $('#cpVal').onchange = async e => { if (await patch({ valor_estimado: e.target.value === '' ? null : +e.target.value }, 'Valor estimado guardado')) reload(); };
    if ($('#cpValR')) $('#cpValR').onclick = async () => { if (await patch({ valor_estimado: null }, 'Valor automático recuperado')) reload(); };
    if ($('#cpMot')) $('#cpMot').onchange = e => patch({ motivo_perdida: e.target.value }, 'Motivo guardado');
    $$('[data-task]').forEach(c => c.onchange = async () => { try { await req('/api/captacion/admin/tareas/' + c.dataset.task, { method: 'PATCH', body: JSON.stringify({ estado: c.checked ? 'hecha' : 'pendiente' }) }); reload('act'); } catch (e) { toast(e.message); } });
    $$('[data-cpy]').forEach(b => b.onclick = async () => { const t = $('#' + b.dataset.cpy).textContent; try { await navigator.clipboard.writeText(t); toast('Copiado'); } catch (e) { toast('Selecciona el texto y cópialo'); } });
    let tn; $('#cpNotes').oninput = e => { clearTimeout(tn); tn = setTimeout(() => patch({ notas: e.target.value }, 'Nota guardada'), 700); };
    $('#cpNote').onsubmit = async e => { e.preventDefault(); const f = e.target; if (!f.texto.value.trim()) return; try { await req('/api/leads/' + l.id + '/actividad', { method: 'POST', body: JSON.stringify({ tipo: f.tipo.value, texto: f.texto.value }) }); reload('act'); } catch (x) { toast(x.message); } };
    $$('[data-log]').forEach(a => a.addEventListener('click', () => req('/api/leads/' + l.id + '/actividad', { method: 'POST', body: JSON.stringify({ tipo: a.dataset.log, texto: a.dataset.log === 'whatsapp' ? 'Abierto WhatsApp para contactar.' : 'Redactado un correo.' }) }).catch(() => {})));
    SLVRG.enlazar($('#cpGs'), l, a => ['papelera', 'restaurar', 'borrar', 'archivar', 'desarchivar'].includes(a) ? close() : reload());
    const inl = $('#cpIn');
    $$('[data-a]').forEach(b => b.onclick = async () => {
      const a = b.dataset.a;
      if (a === 'wa' || a === 'ml') { if (window.SLVRC2) SLVRC2.compose(l, a === 'wa' ? 'whatsapp' : 'email', inl, () => reload('act')); return; }
      if (a === 'rec' && window.SLVRC2) { SLVRC2.newTask(l, inl, () => reload('act')); return; }
      if (a === 'rec') { inl.hidden = false; inl.innerHTML = `<label>Fecha<input type="date" id="rD" value="${new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10)}"></label><label style="flex:1">Qué hay que hacer<input id="rT" placeholder="Llamar para comentar el diagnóstico"></label><button class="btn solid sm" id="rOk">Guardar recordatorio</button>`; $('#rT').focus(); $('#rOk').onclick = async () => { const d = $('#rD').value; if (!d) return; await patch({ proximo_seguimiento: d }, 'Recordatorio el ' + fmtD(d)); await req('/api/leads/' + l.id + '/actividad', { method: 'POST', body: JSON.stringify({ tipo: 'recordatorio', texto: fmtD(d) + ': ' + ($('#rT').value || 'Seguimiento') }) }); reload('act'); }; }
      if (a === 'reu') { inl.hidden = false; inl.innerHTML = `<label>Fecha y hora<input type="datetime-local" id="mD"></label><label>Formato<select id="mF"><option>Videollamada</option><option>Llamada</option><option>En persona</option></select></label><label>Duración<select id="mL"><option value="20">20 min</option><option value="30" selected>30 min</option><option value="60">1 hora</option></select></label><label class="cal-inv" id="mInvL" hidden><input type="checkbox" id="mInv" checked> ${l.email ? 'Añadir a Google Calendar e invitar a ' + esc(l.email) : 'Añadir a mi Google Calendar (no hay correo para invitarle)'}</label><button class="btn solid sm" id="mOk">Agendar</button>`; loadCal().then(c => { const x = $('#mInvL'); if (x && c && c.conectado) x.hidden = false; }); $('#mD').focus(); $('#mOk').onclick = async () => { const d = $('#mD').value; if (!d) { toast('Elige fecha y hora'); return; } try { const r = await req('/api/reuniones', { method: 'POST', body: JSON.stringify({ lead_id: l.id, inicio: new Date(d).toISOString(), formato: $('#mF').value, duracion: +$('#mL').value, invitar: !$('#mInvL').hidden && $('#mInv').checked }) }); toast(r.google ? 'Agendada y añadida a Google Calendar' : 'Reunión agendada'); await loadReu(); badges(); const nr = REU.find(x => x.id === r.id); if (nr && !r.google) ics(nr); reload('reu'); } catch (e) { toast(e.message); } }; }
      if (a === 'pre') { if (!window.SLVRQ) return; const servs = (R0.servicios && R0.servicios.l) ? [].concat(R0.servicios.l).join(', ') : l.tipo; close(); SLVRQ.fromLead({ id: l.id, nombre: l.empresa || l.nombre, tipo: servs, lugar: l.lugar, fecha: l.fecha }); }
      if (a === 'cli') { if (await patch({ es_cliente: true }, 'Convertido en cliente')) reload('act'); }
      if (a === 'priv') { $('#cpDrawer').hidden = true; document.body.style.overflow = ''; go('privacidad'); SLVRPV.ficha(l.id); return; }
    });
  }
  function confirmInline(btn, msg) { if (btn.dataset.sure) return true; btn.dataset.sure = 1; const t = btn.textContent; btn.textContent = 'Pulsa otra vez para confirmar'; btn.title = msg; setTimeout(() => { delete btn.dataset.sure; btn.textContent = t; }, 4000); return false; }

  window.SLVRC_ = { cerrar: () => { $('#cpDrawer').hidden = true; document.body.style.overflow = ''; }, sub: () => sub, etTxt, REL, R, SUBS, req, esc, head, empty, toast, fmtD, fmtDT, eur, pct, main, go: s => go(s), getL: () => L, loadLeads, open: id => open(id), LANDINGS, SECT, ETAPAS, ET, etapa, waLink, confirmInline, SITE, $, $$, ask, F: () => F };
  window.SLVRC = {
    sub: 'resumen',
    async enter() {
      if (!built) shell();
      const h = (location.hash.split('/')[1] || '').trim();
      try { await Promise.all([loadLeads(), loadReu()]); } catch (e) {}
      go(SUBS.some(s => s[0] === h) ? h : sub);
    },
    open: async id => { if (!built) await window.SLVRC.enter(); open(id); }
  };
})();

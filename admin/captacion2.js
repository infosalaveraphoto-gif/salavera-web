// SALAVERA · Panel · Captación (2): editor de cuestionarios, landings y diagnósticos con versiones,
// campañas, creatividades, seguimiento comercial, plantillas y copia de seguridad.
// Todo manual: nada envía mensajes ni toca plataformas publicitarias.
(() => {
  'use strict';
  const C = window.SLVRC_; if (!C) return;
  const { R, req, esc, head, empty, toast, fmtD, fmtDT, eur, main, $, $$, confirmInline, SITE, ETAPAS, ET, etapa, etTxt } = C;
  const n2 = v => v == null || v === '' ? '—' : (Math.round(v * 100) / 100).toLocaleString('es-ES');
  const money = v => v == null ? '—' : eur(v);
  const slugify = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  const ESTADO_DOC = d => d.publicado_ok ? (d.cambios ? `<span class="cp-et warn">Publicado v${d.version} · cambios sin publicar</span>` : `<span class="cp-et ok">Publicado v${d.version}</span>`) : '<span class="cp-et">Borrador</span>';
  const tabsBar = (items, cur, attr) => `<nav class="cp-tabs cp-subtabs">${items.map(([k, t]) => `<button ${attr}="${k}" aria-selected="${k === cur}">${t}</button>`).join('')}</nav>`;
  const copy = async (txt, btn) => { try { await navigator.clipboard.writeText(txt); toast('Copiado'); } catch (e) { const i = document.createElement('textarea'); i.value = txt; document.body.appendChild(i); i.select(); try { document.execCommand('copy'); toast('Copiado'); } catch (x) { toast('No se ha podido copiar'); } i.remove(); } };
  const dl = (name, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  let DOCS = [], LJSON = null;
  const loadDocs = async tipo => { DOCS = (await req('/api/captacion/admin/docs' + (tipo ? '?tipo=' + tipo : ''))).docs || []; return DOCS; };
  const landingsJson = async () => { if (LJSON) return LJSON; try { LJSON = await (await fetch('/assets/descubre/landings.json', { cache: 'no-store' })).json(); } catch (e) { LJSON = []; } return LJSON; };
  const BUILTIN_FORMS = () => Object.values(window.SLVR_FORMS || {});

  // =============================================================
  // Barra común del editor (guardar, vista previa, publicar, versiones…)
  // =============================================================
  function editorBar(doc, opts) {
    return `<div class="ed-bar"><div><span class="kicker">${esc(opts.kicker)}</span><h1>${esc(doc.nombre || doc.slug)}</h1><p class="cp-muted">Identificador: <code>${esc(doc.slug)}</code> · ${ESTADO_DOC({ publicado_ok: !!doc.publicado, cambios: JSON.stringify(doc.borrador) !== JSON.stringify(doc.publicado), version: doc.version })}${opts.extra || ''}</p></div>
      <div class="ed-acts"><button class="btn sm" data-ed="back">← Volver</button><button class="btn sm" data-ed="save">Guardar borrador</button>${opts.preview ? '<button class="btn sm" data-ed="preview">Vista previa</button>' : ''}<button class="btn solid sm" data-ed="publish">Publicar</button><button class="btn sm" data-ed="more" aria-expanded="false">Más ▾</button></div>
      <div class="ed-more" hidden><button class="btn sm" data-ed="versions">Versiones anteriores</button>${opts.dup !== false ? '<button class="btn sm" data-ed="dup">Duplicar</button>' : ''}${doc.publicado ? '<button class="btn sm" data-ed="unpub">Despublicar</button>' : '<button class="btn sm" data-ed="del">Eliminar borrador</button>'}${opts.moreBtns || ''}</div>
      <div class="cp-inline" id="edIn" hidden></div></div>`;
  }
  function bindEditorBar(doc, get, opts) {
    const inl = $('#edIn');
    let dirty = false; const mark = () => { dirty = true; const b = $('[data-ed="save"]'); if (b) b.textContent = 'Guardar borrador •'; };
    const save = async (quiet) => { const c = get(); await req('/api/captacion/admin/docs/' + doc.id, { method: 'PUT', body: JSON.stringify({ nombre: c.nombre || doc.nombre, contenido: c.contenido }) }); dirty = false; const b = $('[data-ed="save"]'); if (b) b.textContent = 'Guardar borrador'; if (!quiet) toast('Borrador guardado'); return c; };
    $('[data-ed="back"]').onclick = () => { if (dirty && !confirmInline($('[data-ed="back"]'), 'Hay cambios sin guardar. Pulsa otra vez para salir sin guardar.')) return; opts.back(); };
    $('[data-ed="save"]').onclick = async () => { try { await save(); } catch (e) { toast(e.message); } };
    if ($('[data-ed="preview"]')) $('[data-ed="preview"]').onclick = async () => { try { const c = get(); opts.preview(c); } catch (e) { toast(e.message); } };
    $('[data-ed="more"]').onclick = e => { const m = $('.ed-more'); m.hidden = !m.hidden; e.target.setAttribute('aria-expanded', !m.hidden); };
    $('[data-ed="publish"]').onclick = () => {
      inl.hidden = false; inl.innerHTML = `<label style="flex:1">Nota de esta versión (opcional)<input id="edNota" placeholder="Qué has cambiado"></label><button class="btn solid sm" id="edPub">Publicar ahora</button><button class="btn sm" id="edX">Cancelar</button>`;
      $('#edX').onclick = () => inl.hidden = true;
      $('#edPub').onclick = async () => { try { await save(true); const j = await req('/api/captacion/admin/docs/' + doc.id + '/publicar', { method: 'POST', body: JSON.stringify({ nota: $('#edNota').value }) }); toast('Publicado · versión ' + j.version); opts.reopen(); } catch (e) { toast(e.message); } };
    };
    $('[data-ed="versions"]').onclick = async () => {
      const j = await req('/api/captacion/admin/docs/' + doc.id);
      inl.hidden = false; inl.innerHTML = j.versiones.length ? `<div style="flex:1"><b>Versiones publicadas</b><ul class="cp-mlist">${j.versiones.map(v => `<li><b>v${v.version}</b><span>${fmtDT(v.creado)}</span><span>${esc(v.nota || '')}</span><button class="btn sm" data-rv="${v.version}">Recuperar en el borrador</button></li>`).join('')}</ul><p class="cp-muted">Recuperar copia esa versión en el borrador; no cambia nada publicado hasta que vuelvas a publicar.</p></div>` : '<p class="cp-muted">Todavía no hay versiones publicadas.</p>';
      $$('[data-rv]', inl).forEach(b => b.onclick = async () => { try { await req('/api/captacion/admin/docs/' + doc.id + '/restaurar', { method: 'POST', body: JSON.stringify({ version: +b.dataset.rv }) }); toast('Versión ' + b.dataset.rv + ' recuperada en el borrador'); opts.reopen(); } catch (e) { toast(e.message); } });
    };
    if ($('[data-ed="dup"]')) $('[data-ed="dup"]').onclick = () => {
      inl.hidden = false; inl.innerHTML = `<label>Nombre de la copia<input id="dN" value="${esc((doc.nombre || doc.slug) + ' (copia)')}"></label><label>Identificador<input id="dS" value="${esc(doc.slug + '-2')}" pattern="[a-z0-9-]+"></label><button class="btn solid sm" id="dOk">Duplicar</button>`;
      $('#dN').oninput = () => $('#dS').value = slugify($('#dN').value);
      $('#dOk').onclick = async () => { try { await save(true); const j = await req('/api/captacion/admin/docs/' + doc.id + '/duplicar', { method: 'POST', body: JSON.stringify({ slug: $('#dS').value, nombre: $('#dN').value }) }); toast('Copia creada'); opts.openId(j.id); } catch (e) { toast(e.message); } };
    };
    if ($('[data-ed="unpub"]')) $('[data-ed="unpub"]').onclick = async e => { if (!confirmInline(e.target, 'La web volverá a usar la versión incluida por defecto.')) return; try { await req('/api/captacion/admin/docs/' + doc.id + '/despublicar', { method: 'POST' }); toast('Despublicado'); opts.reopen(); } catch (x) { toast(x.message); } };
    if ($('[data-ed="del"]')) $('[data-ed="del"]').onclick = async e => { if (!confirmInline(e.target, 'Se borrará el borrador y su historial.')) return; try { await req('/api/captacion/admin/docs/' + doc.id, { method: 'DELETE' }); toast('Eliminado'); opts.back(); } catch (x) { toast(x.message); } };
    return { mark, save };
  }

  // =============================================================
  // CUESTIONARIOS
  // =============================================================
  const TIPO_TXT = { single: 'Respuesta única', multi: 'Varias respuestas', fields: 'Campos de texto', location: 'Ubicación' };
  const USADAS = { relacion: 'modalidad y colaboraciones', sector: 'tipo de proyecto', servicios: 'servicios recomendados', objetivo: 'objetivo', dificultad: 'necesidades', colaboracion: 'puntuación y diagnóstico', presupuesto: 'puntuación', inicio: 'puntuación (urgencia)', ubicacion: 'resumen', tipo_restaurante: 'diagnóstico de restaurantes', problema: 'objetivo de restaurantes', redes_actuales: 'estrategia', frecuencia: 'estrategia', locales: 'potencial', genero: 'dirección creativa', tipo_videoclip: 'narrativa', concepto: 'concepto visual', produccion: 'localizaciones y piezas', fecha_rodaje: 'calendario', fecha_lanzamiento: 'calendario', nombre_artistico: 'resumen' };
  const VALORES = { presupuesto: ['menos-500', '500-1000', '1000-2000', '2000-3500', '3500-5000', '5000-10000', 'mas-10000', 'asesoramiento'], relacion: ['contratacion', 'colaboracion', 'mixta'], inicio: ['ya', '2-semanas', 'mes', '3-meses', 'fecha', 'valorando'], colaboracion: ['puntual', 'mensual', 'campana', 'integral', 'no-claro'] };

  R.formularios = async () => {
    main().innerHTML = head('Captación', 'Cuestionarios') + '<p class="cp-load">Cargando…</p>';
    let docs = []; try { docs = await loadDocs('form'); } catch (e) { main().innerHTML = head('Captación', 'Cuestionarios') + empty('No se ha podido cargar', esc(e.message)); return; }
    const by = Object.fromEntries(docs.map(d => [d.slug, d]));
    const rows = [...BUILTIN_FORMS().map(f => ({ slug: f.id, nombre: f.nombre, n: f.steps.length, builtin: true, doc: by[f.id] })), ...docs.filter(d => !(window.SLVR_FORMS || {})[d.slug]).map(d => ({ slug: d.slug, nombre: d.nombre, builtin: false, doc: d }))];
    main().innerHTML = head('Captación', 'Cuestionarios', '<button class="btn solid sm" id="fNew">Nuevo cuestionario</button>') + `<div class="cp-inline" id="fIn" hidden></div>
      <p class="cp-muted">Edita preguntas, respuestas, orden y condiciones sin tocar código. Los cambios se guardan como borrador y solo llegan a la web al publicar. Siempre puedes recuperar una versión anterior.</p>
      <table class="cp-table stk"><thead><tr><th>Cuestionario</th><th>Identificador</th><th>Estado</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(r.nombre)}</b>${r.builtin ? '<br><small class="cp-muted">Incluido en la web</small>' : ''}</td><td><code>${esc(r.slug)}</code></td><td>${r.doc ? ESTADO_DOC(r.doc) : '<span class="cp-et">Versión de la web</span>'}</td><td class="cp-acts"><button class="btn sm" data-fe="${esc(r.slug)}">Editar</button></td></tr>`).join('')}</tbody></table>`;
    $$('[data-fe]').forEach(b => b.onclick = async () => {
      const r = rows.find(x => x.slug === b.dataset.fe);
      try { if (r.doc) return editForm(r.doc.id); const f = window.SLVR_FORMS[r.slug]; const j = await req('/api/captacion/admin/docs', { method: 'POST', body: JSON.stringify({ tipo: 'form', slug: r.slug, nombre: f.nombre, contenido: f }) }); editForm(j.id); } catch (e) { toast(e.message); }
    });
    $('#fNew').onclick = () => {
      const inl = $('#fIn'); inl.hidden = false;
      inl.innerHTML = `<label>Nombre<input id="nN" placeholder="Ej.: Clínicas estéticas"></label><label>Identificador<input id="nS" placeholder="clinicas"></label><label>Partir de<select id="nB">${BUILTIN_FORMS().map(f => `<option value="${esc(f.id)}">${esc(f.nombre)}</option>`).join('')}</select></label><button class="btn solid sm" id="nOk">Crear</button>`;
      $('#nN').oninput = () => $('#nS').value = slugify($('#nN').value);
      $('#nOk').onclick = async () => { const base = JSON.parse(JSON.stringify(window.SLVR_FORMS[$('#nB').value])); base.id = $('#nS').value; base.nombre = $('#nN').value || base.nombre; try { const j = await req('/api/captacion/admin/docs', { method: 'POST', body: JSON.stringify({ tipo: 'form', slug: $('#nS').value, nombre: base.nombre, contenido: base }) }); editForm(j.id); } catch (e) { toast(e.message); } };
    };
  };

  async function editForm(id) {
    let j; try { j = await req('/api/captacion/admin/docs/' + id); } catch (e) { toast(e.message); return; }
    const doc = j.doc; const F = JSON.parse(JSON.stringify(doc.borrador || { steps: [] }));
    F.steps = F.steps || [];
    const open = new Set();
    let bar;
    const render = () => {
      main().innerHTML = editorBar(doc, { kicker: 'Cuestionario', preview: true }) + `
        <label class="ed-name">Nombre interno<input id="fNm" value="${esc(F.nombre || doc.nombre || '')}"></label>
        ${F.preset ? `<p class="cp-muted">Preguntas resueltas por la landing (no se muestran): ${Object.keys(F.preset).map(k => `<code>${esc(k)}</code>`).join(' ')}</p>` : ''}
        <ol class="ed-qs">${F.steps.map((s, i) => qCard(s, i)).join('')}</ol>
        <div class="ed-add"><button class="btn sm" data-add="single">+ Respuesta única</button><button class="btn sm" data-add="multi">+ Varias respuestas</button><button class="btn sm" data-add="fields">+ Campos de texto</button><button class="btn sm" data-add="location">+ Ubicación</button></div>`;
      bar = bindEditorBar(doc, () => ({ nombre: F.nombre, contenido: F }), {
        back: () => R.formularios(), reopen: () => editForm(id), openId: x => editForm(x),
        preview: c => { try { localStorage.setItem('slvr_prev_form', JSON.stringify({ slug: doc.slug, form: c.contenido })); } catch (e) {} window.open('/descubre/vista-previa/?f=' + encodeURIComponent(doc.slug), '_blank', 'noopener'); }
      });
      bindQs();
    };
    const prevQs = i => F.steps.slice(0, i).filter(s => s.type === 'single' || s.type === 'multi');
    const qCard = (s, i) => {
      const isOpen = open.has(i);
      const used = USADAS[s.id];
      const cond = s.when ? `Solo si «${esc((F.steps.find(x => x.id === s.when.id) || {}).q || s.when.id)}» ${s.when.in ? 'es' : 'no es'} ${esc((s.when.in || s.when.notIn || []).join(', '))}` : '';
      return `<li class="ed-q${isOpen ? ' open' : ''}" data-i="${i}">
        <div class="ed-qh"><button class="ed-tg" data-tg="${i}" aria-expanded="${isOpen}"><span class="n">${i + 1}</span><span><b>${esc(s.q || 'Pregunta sin texto')}</b><small>${TIPO_TXT[s.type] || s.type} · <code>${esc(s.id)}</code>${s.options ? ' · ' + s.options.length + ' respuestas' : ''}${cond ? ' · ' + cond : ''}</small></span></button>
        <div class="ed-mv"><button class="btn sm" data-up="${i}" aria-label="Subir"${i === 0 ? ' disabled' : ''}>↑</button><button class="btn sm" data-dn="${i}" aria-label="Bajar"${i === F.steps.length - 1 ? ' disabled' : ''}>↓</button></div></div>
        ${isOpen ? `<div class="ed-qb">
          <div class="cp-fgrid"><label>Texto de la pregunta<input data-k="q" value="${esc(s.q || '')}"></label><label>Ayuda (opcional)<input data-k="sub" value="${esc(s.sub || '')}"></label>
          <label>Identificador${used ? ` <small class="cp-muted">(lo usa: ${esc(used)})</small>` : ''}<input data-k="id" value="${esc(s.id)}"${used ? ' readonly title="Este identificador lo usa la puntuación o el diagnóstico"' : ''}></label>
          <label>Tipo<select data-k="type">${Object.entries(TIPO_TXT).map(([k, t]) => `<option value="${k}"${s.type === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          ${s.type === 'multi' ? `<label>Máximo de respuestas<input type="number" min="1" max="12" data-k="max" value="${esc(s.max || '')}"></label>` : ''}
          ${s.qAlt ? `<label>Texto alternativo (si «${esc(s.qAlt.when.id)}» es ${esc(s.qAlt.when.in.join(', '))})<input data-k="qalt" value="${esc(s.qAlt.q)}"></label>` : ''}</div>
          ${s.type === 'single' || s.type === 'multi' ? `<h4>Respuestas</h4>${VALORES[s.id] ? `<p class="cp-muted">Para que la puntuación funcione, usa estos valores internos: ${VALORES[s.id].map(v => `<code>${v}</code>`).join(' ')}</p>` : ''}<table class="ed-opts"><thead><tr><th>Texto que ve la persona</th><th>Valor interno</th><th title="Si se elige, desmarca las demás">Exclusiva</th><th></th></tr></thead><tbody>${(s.options || []).map((o, k) => `<tr><td><input data-o="${k}" data-ok="l" value="${esc(o.l)}"></td><td><input data-o="${k}" data-ok="v" value="${esc(o.v)}"${VALORES[s.id] ? ' list="dl-' + s.id + '"' : ''}></td><td><input type="checkbox" data-o="${k}" data-ok="solo"${o.solo ? ' checked' : ''}></td><td class="ed-mv"><button class="btn sm" data-oup="${k}"${k === 0 ? ' disabled' : ''}>↑</button><button class="btn sm" data-odn="${k}"${k === s.options.length - 1 ? ' disabled' : ''}>↓</button><button class="btn sm" data-odel="${k}" aria-label="Quitar">×</button></td></tr>`).join('')}</tbody></table>${VALORES[s.id] ? `<datalist id="dl-${s.id}">${VALORES[s.id].map(v => `<option value="${v}">`).join('')}</datalist>` : ''}<button class="btn sm" data-oadd>+ Añadir respuesta</button>` : ''}
          ${s.type === 'fields' ? `<h4>Campos</h4><table class="ed-opts"><thead><tr><th>Etiqueta</th><th>Identificador</th><th>Tipo</th><th>Obligatorio</th><th>Ejemplo</th><th></th></tr></thead><tbody>${(s.fields || []).map((f, k) => `<tr><td><input data-f="${k}" data-fk="l" value="${esc(f.l || '')}"></td><td><input data-f="${k}" data-fk="id" value="${esc(f.id || '')}"></td><td><select data-f="${k}" data-fk="type">${[['text', 'Texto'], ['textarea', 'Texto largo'], ['url', 'Enlace'], ['email', 'Email'], ['tel', 'Teléfono'], ['date', 'Fecha'], ['month', 'Mes']].map(([v, t]) => `<option value="${v}"${(f.type || 'text') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></td><td><input type="checkbox" data-f="${k}" data-fk="req"${f.req ? ' checked' : ''}></td><td><input data-f="${k}" data-fk="ph" value="${esc(f.ph || '')}"></td><td><button class="btn sm" data-fdel="${k}">×</button></td></tr>`).join('')}</tbody></table><button class="btn sm" data-fadd>+ Añadir campo</button><label class="ed-chk"><input type="checkbox" data-k="private"${s.private ? ' checked' : ''}> Privado: no se usa en analítica ni en páginas públicas</label>` : ''}
          <h4>Lógica condicional</h4>
          <label class="ed-chk"><input type="checkbox" data-cond${s.when ? ' checked' : ''}${prevQs(i).length ? '' : ' disabled'}> Mostrar esta pregunta solo si…${prevQs(i).length ? '' : ' <small class="cp-muted">(no hay preguntas anteriores con respuestas)</small>'}</label>
          ${s.when ? (() => { const src = F.steps.find(x => x.id === s.when.id) || prevQs(i)[0]; const sel = s.when.in || s.when.notIn || []; return `<div class="cp-fgrid"><label>Pregunta<select data-cw="id">${prevQs(i).map(p => `<option value="${esc(p.id)}"${p.id === s.when.id ? ' selected' : ''}>${esc(p.q)}</option>`).join('')}</select></label><label>Condición<select data-cw="op"><option value="in"${s.when.in ? ' selected' : ''}>la respuesta es una de</option><option value="notIn"${s.when.notIn ? ' selected' : ''}>la respuesta no es ninguna de</option></select></label></div><div class="ed-cv">${((src && src.options) || []).map(o => `<label class="ed-chk"><input type="checkbox" data-cv="${esc(o.v)}"${sel.includes(o.v) ? ' checked' : ''}> ${esc(o.l)}</label>`).join('')}</div>`; })() : ''}
          <div class="ed-qf"><button class="btn sm" data-qdup>Duplicar pregunta</button><button class="btn sm" data-qdel>Eliminar pregunta</button></div>
        </div>` : ''}
      </li>`;
    };
    const bindQs = () => {
      $('#fNm').oninput = e => { F.nombre = e.target.value; bar.mark(); };
      $$('[data-tg]').forEach(b => b.onclick = () => { const i = +b.dataset.tg; open.has(i) ? open.delete(i) : open.add(i); render(); });
      const swapQ = (a, b) => { [F.steps[a], F.steps[b]] = [F.steps[b], F.steps[a]]; const oa = open.has(a), ob = open.has(b); open.delete(a); open.delete(b); if (oa) open.add(b); if (ob) open.add(a); bar.mark(); render(); };
      $$('[data-up]').forEach(b => b.onclick = () => swapQ(+b.dataset.up, +b.dataset.up - 1));
      $$('[data-dn]').forEach(b => b.onclick = () => swapQ(+b.dataset.dn, +b.dataset.dn + 1));
      $$('[data-add]').forEach(b => b.onclick = () => {
        const t = b.dataset.add; let base = 'pregunta-' + (F.steps.length + 1); while (F.steps.some(s => s.id === base)) base += '-b';
        const s = { id: base, type: t, q: '' };
        if (t === 'single' || t === 'multi') s.options = [{ v: 'opcion-1', l: 'Opción 1' }, { v: 'opcion-2', l: 'Opción 2' }];
        if (t === 'fields') s.fields = [{ id: base + '-texto', l: 'Respuesta', type: 'text' }];
        F.steps.push(s); open.add(F.steps.length - 1); bar.mark(); render();
        setTimeout(() => { const el = $(`.ed-q[data-i="${F.steps.length - 1}"] [data-k="q"]`); if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); } }, 50);
      });
      $$('.ed-q.open').forEach(li => {
        const i = +li.dataset.i, s = F.steps[i];
        $$('[data-k]', li).forEach(inp => inp.oninput = inp.onchange = () => {
          const k = inp.dataset.k;
          if (k === 'type') { s.type = inp.value; if ((s.type === 'single' || s.type === 'multi') && !s.options) s.options = [{ v: 'opcion-1', l: 'Opción 1' }, { v: 'opcion-2', l: 'Opción 2' }]; if (s.type === 'fields' && !s.fields) s.fields = [{ id: s.id + '-texto', l: 'Respuesta', type: 'text' }]; bar.mark(); render(); return; }
          if (k === 'max') s.max = +inp.value || undefined;
          else if (k === 'qalt') s.qAlt.q = inp.value;
          else if (k === 'private') s.private = inp.checked || undefined;
          else if (k === 'id') s.id = inp.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
          else s[k] = inp.value || (k === 'sub' ? undefined : '');
          bar.mark();
          if (k === 'q') { const t = li.querySelector('.ed-tg b'); if (t) t.textContent = inp.value || 'Pregunta sin texto'; }
        });
        $$('[data-o]', li).forEach(inp => inp.oninput = inp.onchange = () => { const o = s.options[+inp.dataset.o]; const k = inp.dataset.ok; if (k === 'solo') o.solo = inp.checked || undefined; else o[k] = k === 'v' ? inp.value.trim() : inp.value; if (k === 'l' && !o._vEdit && /^opcion-\d+$/.test(o.v || '')) { /* deja el valor */ } bar.mark(); });
        const mvO = (a, b) => { [s.options[a], s.options[b]] = [s.options[b], s.options[a]]; bar.mark(); render(); };
        $$('[data-oup]', li).forEach(b => b.onclick = () => mvO(+b.dataset.oup, +b.dataset.oup - 1));
        $$('[data-odn]', li).forEach(b => b.onclick = () => mvO(+b.dataset.odn, +b.dataset.odn + 1));
        $$('[data-odel]', li).forEach(b => b.onclick = () => { s.options.splice(+b.dataset.odel, 1); bar.mark(); render(); });
        const oa = $('[data-oadd]', li); if (oa) oa.onclick = () => { const n = s.options.length + 1; s.options.push({ v: 'opcion-' + n, l: 'Opción ' + n }); bar.mark(); render(); };
        $$('[data-f]', li).forEach(inp => inp.oninput = inp.onchange = () => { const f = s.fields[+inp.dataset.f]; const k = inp.dataset.fk; f[k] = k === 'req' ? (inp.checked || undefined) : (k === 'id' ? inp.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') : inp.value); bar.mark(); });
        $$('[data-fdel]', li).forEach(b => b.onclick = () => { s.fields.splice(+b.dataset.fdel, 1); bar.mark(); render(); });
        const fa = $('[data-fadd]', li); if (fa) fa.onclick = () => { s.fields.push({ id: s.id + '-' + (s.fields.length + 1), l: 'Campo', type: 'text' }); bar.mark(); render(); };
        const cc = $('[data-cond]', li); if (cc) cc.onchange = () => { if (cc.checked) { const p = prevQs(i)[prevQs(i).length - 1]; s.when = { id: p.id, in: [] }; } else delete s.when; bar.mark(); render(); };
        const cw = $('[data-cw="id"]', li); if (cw) cw.onchange = () => { s.when = { id: cw.value, [s.when.notIn ? 'notIn' : 'in']: [] }; bar.mark(); render(); };
        const co = $('[data-cw="op"]', li); if (co) co.onchange = () => { const vals = s.when.in || s.when.notIn || []; s.when = { id: s.when.id, [co.value]: vals }; bar.mark(); };
        $$('[data-cv]', li).forEach(c => c.onchange = () => { const key = s.when.in ? 'in' : 'notIn'; const set = new Set(s.when[key]); c.checked ? set.add(c.dataset.cv) : set.delete(c.dataset.cv); s.when[key] = [...set]; bar.mark(); });
        $('[data-qdup]', li).onclick = () => { const c = JSON.parse(JSON.stringify(s)); c.id = s.id + '-copia'; F.steps.splice(i + 1, 0, c); open.add(i + 1); bar.mark(); render(); };
        $('[data-qdel]', li).onclick = e => { if (!confirmInline(e.target, 'Se quitará la pregunta del borrador.')) return; F.steps.splice(i, 1); open.clear(); bar.mark(); render(); };
      });
    };
    render();
  }

  // =============================================================
  // LANDINGS
  // =============================================================
  R.landings = async () => {
    main().innerHTML = head('Captación', 'Landing pages') + '<p class="cp-load">Cargando…</p>';
    let docs = [], st = { porLanding: [] }, LJ = [];
    try { [docs, st, LJ] = await Promise.all([loadDocs('landing'), req('/api/captacion/admin/stats'), landingsJson()]); } catch (e) { main().innerHTML = head('Captación', 'Landing pages') + empty('No se ha podido cargar', esc(e.message)); return; }
    const by = Object.fromEntries(docs.map(d => [d.slug, d]));
    const met = slug => { const g = ev => (st.porLanding.find(x => x.landing === slug && x.evento === ev) || {}).n || 0; return { v: g('PageView'), s: g('QuizStart'), l: g('Lead') }; };
    const rows = [...LJ.map(l => ({ slug: l.slug, nombre: l.h1, url: l.path, builtin: true, doc: by[l.slug] })), ...docs.filter(d => !LJ.some(l => l.slug === d.slug)).map(d => ({ slug: d.slug, nombre: d.nombre, url: '/descubre/c/?l=' + d.slug, builtin: false, doc: d }))];
    main().innerHTML = head('Captación', 'Landing pages', '<button class="btn solid sm" id="lNew">Nueva landing para una campaña</button>') + `<div class="cp-inline" id="lIn" hidden></div>
      <p class="cp-muted">Edita titulares, textos, imagen, vídeo, botón, preguntas frecuentes y el cuestionario de cada landing. Lo que no cambies se queda como está en la web.</p>
      <table class="cp-table stk"><thead><tr><th>Landing</th><th>Dirección</th><th>Contenido</th><th>Visitas</th><th>Empiezan</th><th>Leads</th><th>Conversión</th><th></th></tr></thead><tbody>${rows.map(r => { const m = met(r.slug); return `<tr><td><b>${esc(r.nombre)}</b>${r.builtin ? '' : '<br><small class="cp-muted">Landing de campaña</small>'}</td><td><a href="${esc(SITE + r.url)}" target="_blank" rel="noopener"><code>${esc(r.url)}</code></a></td><td>${r.doc ? ESTADO_DOC(r.doc) : '<span class="cp-et">Por defecto</span>'}</td><td>${m.v}</td><td>${m.s}</td><td>${m.l}</td><td>${m.v ? Math.round(m.l / m.v * 1000) / 10 + ' %' : '—'}</td><td class="cp-acts"><button class="btn sm" data-le="${esc(r.slug)}">Editar</button><button class="btn sm" data-lc="${esc(r.url)}">Copiar enlace</button></td></tr>`; }).join('')}</tbody></table>
      <p class="cp-muted">Los enlaces con parámetros UTM para cada anuncio se generan en Campañas.</p>`;
    $$('[data-lc]').forEach(b => b.onclick = () => copy(SITE + b.dataset.lc));
    $$('[data-le]').forEach(b => b.onclick = async () => {
      const r = rows.find(x => x.slug === b.dataset.le);
      try { if (r.doc) return editLanding(r.doc.id); const l = LJ.find(x => x.slug === r.slug); const j = await req('/api/captacion/admin/docs', { method: 'POST', body: JSON.stringify({ tipo: 'landing', slug: r.slug, nombre: l.h1, contenido: { kicker: l.kicker, h1: l.h1, sub: l.sub, cta: l.cta, bul: l.bul, imagen: l.imagen, video: l.video, form: l.form, faq: l.faq } }) }); editLanding(j.id); } catch (e) { toast(e.message); }
    });
    $('#lNew').onclick = () => {
      const inl = $('#lIn'); inl.hidden = false;
      inl.innerHTML = `<label>Nombre<input id="nN" placeholder="Ej.: Restaurantes Madrid enero"></label><label>Identificador<input id="nS" placeholder="restaurantes-enero"></label><label>Partir de<select id="nB">${LJ.map(l => `<option value="${esc(l.slug)}">${esc(l.slug)}</option>`).join('')}</select></label><button class="btn solid sm" id="nOk">Crear</button>`;
      $('#nN').oninput = () => $('#nS').value = slugify($('#nN').value);
      $('#nOk').onclick = async () => { const l = LJ.find(x => x.slug === $('#nB').value); try { const j = await req('/api/captacion/admin/docs', { method: 'POST', body: JSON.stringify({ tipo: 'landing', slug: $('#nS').value, nombre: $('#nN').value || $('#nS').value, contenido: { kicker: l.kicker, h1: l.h1, sub: l.sub, cta: l.cta, bul: l.bul, imagen: l.imagen, video: l.video, form: l.form, faq: l.faq } }) }); editLanding(j.id); } catch (e) { toast(e.message); } };
    };
  };

  async function editLanding(id) {
    let j, forms = []; try { [j, forms] = await Promise.all([req('/api/captacion/admin/docs/' + id), loadDocs('form')]); } catch (e) { toast(e.message); return; }
    const doc = j.doc, L = JSON.parse(JSON.stringify(doc.borrador || {}));
    const LJ = await landingsJson(); const builtin = LJ.some(l => l.slug === doc.slug);
    const url = builtin ? LJ.find(l => l.slug === doc.slug).path : '/descubre/c/?l=' + doc.slug;
    const formOpts = [...BUILTIN_FORMS().map(f => [f.id, f.nombre]), ...forms.filter(d => !(window.SLVR_FORMS || {})[d.slug] && d.publicado_ok).map(d => [d.slug, d.nombre])];
    L.bul = L.bul || []; L.faq = L.faq || [];
    let bar;
    const render = () => {
      main().innerHTML = editorBar(doc, { kicker: 'Landing', preview: true, extra: ` · <a href="${esc(SITE + url)}" target="_blank" rel="noopener">${esc(url)}</a>` }) + `
      <div class="ed-land">
        <div class="cp-card"><h3>Primer pantallazo</h3><div class="cp-fgrid one">
          <label>Antetítulo<input data-l="kicker" value="${esc(L.kicker || '')}" maxlength="60"></label>
          <label>Titular <small class="cp-muted">(corto y directo: se ve antes que nada en el móvil)</small><textarea data-l="h1" rows="2" maxlength="120">${esc(L.h1 || '')}</textarea></label>
          <label>Propuesta de valor<textarea data-l="sub" rows="2" maxlength="220">${esc(L.sub || '')}</textarea></label>
          <label>Texto del botón<input data-l="cta" value="${esc(L.cta || '')}" maxlength="40"></label>
          ${[0, 1, 2].map(k => `<label>Ventaja ${k + 1}<input data-b="${k}" value="${esc(L.bul[k] || '')}" maxlength="50"></label>`).join('')}
        </div></div>
        <div class="cp-card"><h3>Imagen, vídeo y cuestionario</h3><div class="cp-fgrid one">
          <label>Imagen de fondo (enlace https:// o ruta de la web)<input data-l="imagen" value="${esc(L.imagen || '')}" placeholder="https://…"></label>
          ${L.imagen ? `<img class="ed-thumb" src="${esc(L.imagen)}" alt="">` : ''}
          <label>Vídeo de fondo (solo escritorio; vacío = sin vídeo)<input data-l="video" value="${esc(L.video || '')}" placeholder="/assets/descubre/hero-loop.mp4"></label>
          <label>Cuestionario<select data-l="form">${formOpts.map(([v, t]) => `<option value="${esc(v)}"${L.form === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
          <p class="cp-muted">Usa fotos y vídeos reales de tu portfolio. En el móvil solo se carga la imagen, para que la página abra rápido desde los anuncios.</p>
        </div></div>
        <div class="cp-card wide"><h3>Preguntas frecuentes</h3><ol class="ed-faq">${L.faq.map((f, k) => `<li><input data-fq="${k}" value="${esc(f.q)}" placeholder="Pregunta"><textarea data-fa="${k}" rows="2" placeholder="Respuesta">${esc(f.a)}</textarea><button class="btn sm" data-fdel="${k}">×</button></li>`).join('')}</ol><button class="btn sm" id="faqAdd">+ Añadir pregunta</button></div>
      </div>`;
      bar = bindEditorBar(doc, () => ({ nombre: doc.nombre, contenido: { ...L, bul: L.bul.filter(Boolean), faq: L.faq.filter(f => f.q && f.a) } }), {
        back: () => R.landings(), reopen: () => editLanding(id), openId: x => editLanding(x),
        preview: c => { try { localStorage.setItem('slvr_prev_landing', JSON.stringify({ slug: doc.slug, contenido: c.contenido })); } catch (e) {} window.open('/descubre/vista-previa/?l=' + encodeURIComponent(doc.slug), '_blank', 'noopener'); }
      });
      $$('[data-l]').forEach(i => i.oninput = i.onchange = () => { L[i.dataset.l] = i.value; bar.mark(); });
      $$('[data-b]').forEach(i => i.oninput = () => { L.bul[+i.dataset.b] = i.value; bar.mark(); });
      $$('[data-fq]').forEach(i => i.oninput = () => { L.faq[+i.dataset.fq].q = i.value; bar.mark(); });
      $$('[data-fa]').forEach(i => i.oninput = () => { L.faq[+i.dataset.fa].a = i.value; bar.mark(); });
      $$('[data-fdel]').forEach(b => b.onclick = () => { L.faq.splice(+b.dataset.fdel, 1); bar.mark(); render(); });
      $('#faqAdd').onclick = () => { L.faq.push({ q: '', a: '' }); bar.mark(); render(); };
    };
    render();
  }

  // =============================================================
  // DIAGNÓSTICOS: recibidos + contenido editable
  // =============================================================
  const oldDiag = R.diagnosticos;
  let dTab = 'recibidos';
  const MUESTRAS = {
    restaurante: { sector: { v: 'restaurante', l: 'Restaurante' }, tipo_restaurante: { v: 'asiatico', l: 'Japonés o asiático' }, locales: { v: '1', l: 'Uno' }, ubicacion: { v: 'Madrid', l: 'Madrid' }, redes_actuales: { v: ['instagram', 'google'], l: ['Instagram', 'Ficha de Google'] }, frecuencia: { v: 'poco', l: 'De vez en cuando' }, problema: { v: 'mesas-vacias', l: 'Llenar mesas entre semana' }, servicios: { v: ['contenido-redes', 'foto'], l: ['Reels', 'Fotografía'] }, colaboracion: { v: 'mensual', l: 'Un servicio mensual' }, presupuesto: { v: '1000-2000', l: 'Entre 1.000 y 2.000 €' }, inicio: { v: 'ya', l: 'Lo antes posible' } },
    artista: { sector: { v: 'artista', l: 'Artista musical' }, servicios: { v: ['videoclip'], l: ['Videoclips'] }, nombre_artistico: { v: 'Ejemplo', l: 'Ejemplo' }, genero: { v: 'Urbano', l: 'Urbano' }, tipo_videoclip: { v: ['narrativo', 'teaser'], l: ['Videoclip narrativo', 'Teaser'] }, produccion: { v: ['localizacion'], l: ['Buscar localización'] }, ubicacion: { v: 'Madrid', l: 'Madrid' }, presupuesto: { v: '2000-3500', l: '2.000 a 3.500 €' }, fecha_rodaje: { v: '2027-03', l: '2027-03' }, fecha_lanzamiento: { v: '2027-05', l: '2027-05' } },
    empresa: { sector: { v: 'empresa', l: 'Empresa' }, servicios: { v: ['audiovisual', 'contenido-redes'], l: ['Producción audiovisual', 'Contenido para redes'] }, objetivo: { v: ['clientes'], l: ['Conseguir clientes'] }, dificultad: { v: ['tiempo'], l: ['Falta de tiempo'] }, colaboracion: { v: 'mensual', l: 'Servicio mensual' }, presupuesto: { v: '1000-2000', l: 'Entre 1.000 y 2.000 €' }, inicio: { v: 'mes', l: 'Durante el próximo mes' }, ubicacion: { v: 'Madrid', l: 'Madrid' } },
    'marca-personal': { sector: { v: 'marca-personal', l: 'Marca personal' }, servicios: { v: ['contenido-redes', 'foto'], l: ['Contenido', 'Foto'] }, objetivo: { v: ['clientes'], l: ['Conseguir clientes'] }, colaboracion: { v: 'puntual', l: 'Proyecto puntual' }, presupuesto: { v: '500-1000', l: 'Entre 500 y 1.000 €' }, inicio: { v: 'ya', l: 'Lo antes posible' } }
  };
  MUESTRAS.creador = { sector: { v: 'creador', l: 'Creador de contenido' }, plataforma: { v: 'youtube', l: 'YouTube' }, audiencia: { v: '10-100k', l: 'De 10.000 a 100.000' }, servicios: { v: ['foto'], l: ['Sesiones de fotos'] }, relacion: { v: 'colaboracion', l: 'Colaboración creativa' }, frecuencia_c: { v: 'puntual', l: 'Una vez' }, volumen: { v: '5-12', l: 'De 5 a 12' }, inicio: { v: 'ya', l: 'Lo antes posible' } };
  const SECC = [['servicios', 'Nombres de los servicios'], ['aviso', 'Aviso legal'], ['restaurante', 'Restaurantes'], ['artista', 'Videoclips'], ['empresa', 'Empresas'], ['marca-personal', 'Marca personal'], ['creador', 'Creadores'], ['evento', 'Eventos'], ['boda', 'Bodas'], ['modalidades', 'Modalidades'], ['modulos', 'Textos por servicio']];
  R.diagnosticos = async () => {
    const bar = tabsBar([['recibidos', 'Diagnósticos recibidos'], ['contenido', 'Contenido y servicios recomendados']], dTab, 'data-dt');
    if (dTab === 'recibidos') { await oldDiag(); main().querySelector('.cp-head').insertAdjacentHTML('afterend', bar); }
    else await diagEditor(bar);
    $$('[data-dt]').forEach(b => b.onclick = () => { dTab = b.dataset.dt; R.diagnosticos(); });
  };
  async function diagEditor(bar) {
    main().innerHTML = head('Captación', 'Diagnósticos') + bar + '<p class="cp-load">Cargando…</p>';
    let def, docs;
    try { [def, docs] = await Promise.all([req('/api/captacion/admin/docs/diag-defecto'), loadDocs('diag')]); } catch (e) { main().innerHTML = head('Captación', 'Diagnósticos') + bar + empty('No se ha podido cargar', esc(e.message)); return; }
    let d = docs.find(x => x.slug === 'diagnostico');
    if (!d) { const j = await req('/api/captacion/admin/docs', { method: 'POST', body: JSON.stringify({ tipo: 'diag', slug: 'diagnostico', nombre: 'Contenido del diagnóstico', contenido: def.contenido }) }); d = { id: j.id }; }
    const j = await req('/api/captacion/admin/docs/' + d.id);
    const doc = j.doc;
    const merge = (a, b) => { if (Array.isArray(a) || Array.isArray(b) || typeof a !== 'object' || typeof b !== 'object' || !a || !b) return b === undefined ? a : b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = merge(a[k], b[k]); return o; };
    const D = merge(def.contenido, doc.borrador || {});
    let sec = 'restaurante', muestra = 'restaurante', ebar;
    const render = () => {
      main().innerHTML = head('Captación', 'Diagnósticos') + bar + editorBar(doc, { kicker: 'Contenido del diagnóstico', dup: false, moreBtns: '<button class="btn sm" data-ed="reset">Volver a los textos originales</button>' }) + `
        <p class="cp-muted">Estos textos forman el diagnóstico que recibe cada persona según sus respuestas. Escribe solo lo que puedas cumplir: sin precios cerrados, sin promesas de resultados y sin afirmar que has revisado sus redes.</p>
        <div class="ed-diag"><div>${tabsBar(SECC, sec, 'data-sec')}<div class="ed-tree">${tree(D[sec], [sec])}</div></div>
        <aside class="cp-card ed-prev"><h3>Vista previa</h3><label>Ejemplo<select id="dMu">${Object.keys(MUESTRAS).map(k => `<option value="${k}"${k === muestra ? ' selected' : ''}>${{ restaurante: 'Restaurante', artista: 'Videoclip', empresa: 'Empresa', 'marca-personal': 'Marca personal', creador: 'Creador (colaboración)' }[k]}</option>`).join('')}</select></label><button class="btn sm" id="dPr">Actualizar vista previa</button><div id="dOut" class="ed-dout"></div></aside></div>`;
      ebar = bindEditorBar(doc, () => ({ nombre: doc.nombre, contenido: D }), { back: () => { dTab = 'recibidos'; R.diagnosticos(); }, reopen: () => diagEditor(bar), openId: () => diagEditor(bar) });
      const rs = $('[data-ed="reset"]'); if (rs) rs.onclick = e => { if (!confirmInline(e.target, 'El borrador volverá a los textos originales (no se publica hasta que pulses Publicar).')) return; Object.keys(D).forEach(k => delete D[k]); Object.assign(D, JSON.parse(JSON.stringify(def.contenido))); ebar.mark(); render(); };
      $$('[data-sec]').forEach(b => b.onclick = () => { sec = b.dataset.sec; render(); });
      bindTree();
      $('#dMu').onchange = e => { muestra = e.target.value; prev(); };
      $('#dPr').onclick = prev; prev();
      $$('[data-dt]').forEach(b => b.onclick = () => { dTab = b.dataset.dt; R.diagnosticos(); });
    };
    const prev = async () => { const o = $('#dOut'); if (!o) return; o.innerHTML = '<p class="cp-load">Generando…</p>'; try { const r = await req('/api/captacion/admin/docs/diag-prueba', { method: 'POST', body: JSON.stringify({ respuestas: MUESTRAS[muestra], contenido: D }) }); const g = r.diagnostico; o.innerHTML = `<h4>${esc(g.titulo)}</h4><p>${esc(g.resumen)}</p>${window.SLVR_DIAG ? SLVR_DIAG.sections(g) : ''}<p class="cp-muted">${esc(g.aviso)}</p>`; } catch (e) { o.innerHTML = empty('No se ha podido generar', esc(e.message)); } };
    const getAt = path => path.reduce((o, k) => o && o[k], D);
    const setAt = (path, v) => { const last = path[path.length - 1]; const o = getAt(path.slice(0, -1)); o[last] = v; };
    const LBL = { contratacion: 'Contratación profesional', colaboracion: 'Colaboración creativa', mixta: 'Colaboración mixta', pasos_colaboracion: 'Próximos pasos en colaboración', pasos_mixta: 'Próximos pasos en modalidad mixta', aviso_colaboracion: 'Aviso en colaboraciones', alcance_artista: 'Alcance (artistas)', alcance_creador: 'Alcance (creadores)', necesidades: 'Necesidades (texto general)', necesidades_redes: 'Necesidades si pide redes', necesidades_video: 'Necesidades si pide vídeo', necesidades_foto: 'Necesidades si pide fotografía', video: 'Vídeo', edicion: 'Edición', web: 'Web y marca', foto_mensual: 'Fotografía mensual', pasos: 'Último paso según el servicio', ideas: 'Ideas', items: 'Propuesta', ritmo: 'Ritmo', plataforma: 'Perfil si pide vídeo', plataforma_foto: 'Perfil si pide fotografía', plataforma_edicion: 'Perfil si pide edición', plataforma_cobertura: 'Perfil si pide eventos, viajes o marcas', servicio: 'Descripción de cada servicio', formato: 'Formato de trabajo (vídeo)', formato_foto: 'Formato de trabajo (fotografía)', formato_edicion: 'Formato de trabajo (edición)', capacidad: 'Volumen y capacidad', flujo: 'Flujo de producción', objetivo: 'Objetivo según el reto', estrategia: 'Estrategia', base: 'Texto principal', frecuencia: 'Frecuencia', pilares: 'Pilares de contenido', _base: 'Nombre y peso de cada pilar', reels: 'Ideas de reels', extra: 'Idea extra según el reto', foto: 'Propuesta de fotografía', semana: 'Plan semanal', dias: 'Días', tipos: 'Contenido de cada día', familias: 'Estilos por género musical', claves: 'Palabras que lo detectan', direccion: 'Dirección creativa', estetica: 'Estética', luz: 'Iluminación', paleta: 'Paleta (nombre y color)', lugares: 'Localizaciones', concepto: 'Conceptos', narrativa: 'Narrativa por tipo de producción', promo: 'Piezas de lanzamiento (texto y días respecto al estreno)', tiers: 'Recomendación según presupuesto', produccion: 'Producción', retrato: 'Sesión de retrato', piezas: 'Piezas', plazo: 'Entregas', nota: 'Nota', alta: 'Nivel alto', media: 'Nivel medio' };
    const tree = (v, path) => {
      const id = path.join('.');
      if (typeof v === 'string') return v.length > 70 ? `<textarea data-p="${esc(id)}" rows="${Math.min(6, Math.ceil(v.length / 80))}">${esc(v)}</textarea>` : `<input data-p="${esc(id)}" value="${esc(v)}">`;
      if (typeof v === 'number') return `<input type="number" data-p="${esc(id)}" data-num value="${v}">`;
      if (Array.isArray(v)) {
        const flatStr = v.every(x => typeof x === 'string');
        return `<ol class="ed-arr">${v.map((x, k) => `<li>${tree(x, [...path, k])}${flatStr || v.every(y => Array.isArray(y)) ? `<button class="btn sm" data-del="${esc(id + '.' + k)}" aria-label="Quitar">×</button>` : ''}</li>`).join('')}</ol>${flatStr || v.every(y => Array.isArray(y)) ? `<button class="btn sm" data-addi="${esc(id)}">+ Añadir</button>` : ''}`;
      }
      if (v && typeof v === 'object') return `<div class="ed-obj">${Object.entries(v).map(([k, x]) => `<details${path.length < 3 ? ' open' : ''}><summary>${esc(LBL[k] || k)}</summary>${tree(x, [...path, k])}</details>`).join('')}</div>`;
      return '';
    };
    const parsePath = id => id.split('.').map(x => /^\d+$/.test(x) ? +x : x);
    const bindTree = () => {
      $$('.ed-tree [data-p]').forEach(i => i.oninput = () => { setAt(parsePath(i.dataset.p), i.dataset.num != null ? +i.value : i.value); ebar.mark(); });
      $$('.ed-tree [data-del]').forEach(b => b.onclick = () => { const p = parsePath(b.dataset.del); getAt(p.slice(0, -1)).splice(p[p.length - 1], 1); ebar.mark(); render(); });
      $$('.ed-tree [data-addi]').forEach(b => b.onclick = () => { const arr = getAt(parsePath(b.dataset.addi)); const tpl = arr.length ? JSON.parse(JSON.stringify(arr[arr.length - 1])) : ''; arr.push(Array.isArray(tpl) ? tpl.map(x => typeof x === 'string' ? '' : x) : ''); ebar.mark(); render(); });
    };
    render();
  }

  // =============================================================
  // CAMPAÑAS
  // =============================================================
  const PLAT = ['Meta (Instagram y Facebook)', 'Google Ads', 'TikTok Ads', 'Orgánico', 'Email', 'Otra'];
  const EST_C = { borrador: 'Borrador', activa: 'Activa', pausada: 'Pausada', finalizada: 'Finalizada' };
  const utmUrl = (c, content) => { const base = SITE + (c.landing && c.landing.startsWith('/') ? c.landing : '/descubre/' + (c.landing && c.landing !== 'principal' ? c.landing + '/' : '')); const u = new URL(base); if (c.utm_source) u.searchParams.set('utm_source', c.utm_source); if (c.utm_medium) u.searchParams.set('utm_medium', c.utm_medium); if (c.utm_campaign) u.searchParams.set('utm_campaign', c.utm_campaign); if (content) u.searchParams.set('utm_content', content); return u.toString(); };
  const landingOpts = async () => { const LJ = await landingsJson(); let ds = []; try { ds = (await loadDocs('landing')).filter(d => d.publicado_ok && !LJ.some(l => l.slug === d.slug)); } catch (e) {} return [...LJ.map(l => [l.slug === 'principal' ? 'principal' : l.slug, l.path]), ...ds.map(d => ['/descubre/c/?l=' + d.slug, '/descubre/c/?l=' + d.slug + ' (campaña)'])]; };
  R.campanas = async () => {
    main().innerHTML = head('Captación', 'Campañas') + '<p class="cp-load">Cargando…</p>';
    let cs; try { cs = (await req('/api/captacion/admin/campanas')).campanas; } catch (e) { main().innerHTML = head('Captación', 'Campañas') + empty('No se ha podido cargar', esc(e.message)); return; }
    const tot = cs.reduce((a, c) => { for (const k of ['leads', 'cualificados', 'reuniones', 'clientes', 'facturacion']) a[k] += c.m[k] || 0; a.gasto += c.m.gasto || 0; return a; }, { leads: 0, cualificados: 0, reuniones: 0, clientes: 0, facturacion: 0, gasto: 0 });
    main().innerHTML = head('Captación', 'Campañas', '<button class="btn solid sm" id="cNew">Nueva campaña</button>') + `
      <p class="cp-muted">Registro manual de campañas. Los contactos se vinculan solos cuando llegan con el mismo <code>utm_campaign</code>. La inversión se introduce a mano: el panel no se conecta a Meta ni gasta dinero.</p>
      ${cs.length ? `<div class="cp-kpis">${[['Inversión registrada', money(tot.gasto || null)], ['Leads atribuidos', tot.leads], ['Cualificados', tot.cualificados], ['Reuniones', tot.reuniones], ['Clientes', tot.clientes], ['Facturación atribuida', money(tot.facturacion)], ['Coste por lead', tot.gasto && tot.leads ? money(tot.gasto / tot.leads) : '—'], ['ROAS', tot.gasto ? n2(tot.facturacion / tot.gasto) : '—']].map(([k, v]) => `<div class="cp-card"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
      <div class="cp-camps">${cs.map(c => `<article class="cp-card cp-camp"><header><div><span class="cp-et ${c.estado === 'activa' ? 'ok' : ''}">${EST_C[c.estado] || c.estado}</span><h3>${esc(c.nombre)}</h3><p class="cp-muted">${[c.plataforma, c.sector, c.objetivo].filter(Boolean).map(esc).join(' · ')}${c.inicio ? ' · ' + fmtD(c.inicio) + (c.fin ? ' → ' + fmtD(c.fin) : '') : ''}</p></div><div class="cp-acts"><button class="btn sm" data-ce="${c.id}">Editar</button></div></header>
        <div class="cp-metr">${[['Visitas', c.m.visitas], ['Leads', c.m.leads], ['Cualificados', c.m.cualificados], ['Reuniones', c.m.reuniones], ['Clientes', c.m.clientes], ['Cierre', c.m.cierre != null ? c.m.cierre + ' %' : '—'], ['Facturación', money(c.m.facturacion)], ['Inversión', money(c.m.gasto)], ['Coste por lead', money(c.m.cpl)], ['Por lead cualificado', money(c.m.cpl_cualificado)], ['Por reunión', money(c.m.coste_reunion)], ['Por cliente', money(c.m.cac)], ['ROAS', c.m.roas != null ? n2(c.m.roas) : '—'], ['Rentabilidad', c.m.rentabilidad != null ? money(c.m.rentabilidad) : '—']].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
        ${c.m.gasto == null ? '<p class="cp-muted">Introduce la inversión real para calcular costes, ROAS y rentabilidad.</p>' : ''}
        ${c.utm_campaign ? `<div class="cp-url"><code>${esc(utmUrl(c))}</code><button class="btn sm" data-cu="${esc(utmUrl(c))}">Copiar URL</button></div>` : '<p class="cp-muted">Sin utm_campaign: no se pueden atribuir contactos.</p>'}
        <p class="cp-muted">${c.creatividades} creatividad${c.creatividades === 1 ? '' : 'es'} asociada${c.creatividades === 1 ? '' : 's'}</p></article>`).join('')}</div>` : empty('Todavía no hay campañas', 'Crea la primera para generar sus enlaces con UTM y ver qué contactos llegan desde ella.')}
      <div id="cForm"></div>`;
    $$('[data-cu]').forEach(b => b.onclick = () => copy(b.dataset.cu));
    $$('[data-ce]').forEach(b => b.onclick = () => campForm(cs.find(c => c.id === +b.dataset.ce)));
    $('#cNew').onclick = () => campForm(null);
  };
  async function campForm(c) {
    const L = await landingOpts();
    const v = c || { estado: 'borrador', plataforma: PLAT[0], utm_source: 'instagram', utm_medium: 'paid' };
    const box = $('#cForm'); box.innerHTML = `<section class="cp-card cp-form" id="cFrm"><h3>${c ? 'Editar campaña' : 'Nueva campaña'}</h3><form class="cp-fgrid">
      <label>Nombre<input name="nombre" required value="${esc(v.nombre || '')}"></label>
      <label>Plataforma<select name="plataforma">${PLAT.map(p => `<option${v.plataforma === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Sector<select name="sector"><option value="">—</option>${Object.entries(C.SECT).map(([k, t]) => `<option value="${k}"${v.sector === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Objetivo<select name="objetivo">${['Leads', 'Reuniones', 'Tráfico', 'Reconocimiento', 'Ventas'].map(o => `<option${v.objetivo === o ? ' selected' : ''}>${o}</option>`).join('')}</select></label>
      <label>Presupuesto diario (€)<input name="presupuesto_diario" type="number" min="0" step="0.01" value="${esc(v.presupuesto_diario ?? '')}"></label>
      <label>Presupuesto total (€)<input name="presupuesto_total" type="number" min="0" step="0.01" value="${esc(v.presupuesto_total ?? '')}"></label>
      <label>Inicio<input name="inicio" type="date" value="${esc(v.inicio || '')}"></label><label>Fin<input name="fin" type="date" value="${esc(v.fin || '')}"></label>
      <label>Landing vinculada<select name="landing">${L.map(([k, t]) => `<option value="${esc(k)}"${v.landing === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
      <label>Estado<select name="estado">${Object.entries(EST_C).map(([k, t]) => `<option value="${k}"${v.estado === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>utm_source<input name="utm_source" value="${esc(v.utm_source || '')}"></label><label>utm_medium<input name="utm_medium" value="${esc(v.utm_medium || '')}"></label>
      <label>utm_campaign<input name="utm_campaign" value="${esc(v.utm_campaign || '')}" placeholder="se genera con el nombre"></label>
      <label>Inversión real registrada (€)<input name="gasto" type="number" min="0" step="0.01" value="${esc(v.gasto ?? '')}" placeholder="Lo que has gastado de verdad"></label>
      <label class="wide">Notas<textarea name="notas" rows="2">${esc(v.notas || '')}</textarea></label>
      <div class="wide cp-url"><code id="cUrl"></code><button type="button" class="btn sm" id="cCp">Copiar URL</button></div>
      <p class="cp-err wide" role="alert"></p>
      <div class="wide cp-acts"><button class="btn solid">${c ? 'Guardar cambios' : 'Crear campaña'}</button><button type="button" class="btn" id="cX">Cancelar</button>${c ? '<button type="button" class="btn" id="cDel">Eliminar</button>' : ''}</div></form></section>`;
    const f = $('#cFrm form');
    const upd = () => { if (!c && !f.utm_campaign.dataset.touched) f.utm_campaign.value = slugify(f.nombre.value); $('#cUrl').textContent = utmUrl({ landing: f.landing.value, utm_source: f.utm_source.value, utm_medium: f.utm_medium.value, utm_campaign: f.utm_campaign.value }); };
    f.oninput = e => { if (e.target.name === 'utm_campaign') e.target.dataset.touched = 1; upd(); }; upd();
    $('#cCp').onclick = () => copy($('#cUrl').textContent);
    $('#cX').onclick = () => box.innerHTML = '';
    if ($('#cDel')) $('#cDel').onclick = async e => { if (!confirmInline(e.target, 'Se borra la campaña (los contactos no se tocan).')) return; try { await req('/api/captacion/admin/campanas/' + c.id, { method: 'DELETE' }); toast('Campaña eliminada'); R.campanas(); } catch (x) { toast(x.message); } };
    f.onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(f)); try { await req('/api/captacion/admin/campanas' + (c ? '/' + c.id : ''), { method: c ? 'PUT' : 'POST', body: JSON.stringify(d) }); toast(c ? 'Campaña guardada' : 'Campaña creada'); R.campanas(); } catch (x) { $('.cp-err', f).textContent = x.message; } };
    $('#cFrm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // =============================================================
  // CREATIVIDADES
  // =============================================================
  const TIPO_CR = { video: 'Vídeo', imagen: 'Imagen', carrusel: 'Carrusel', miniatura: 'Miniatura' };
  const EST_CR = { idea: 'Idea', produccion: 'En producción', lista: 'Lista', activa: 'Activa', pausada: 'Pausada', archivada: 'Archivada' };
  let crFilt = { tipo: '', sector: '', campana: '' }, crSort = 'clientes';
  R.creatividades = async () => {
    main().innerHTML = head('Captación', 'Creatividades') + '<p class="cp-load">Cargando…</p>';
    let cr, cs; try { [cr, cs] = await Promise.all([req('/api/captacion/admin/creatividades'), req('/api/captacion/admin/campanas')]); cr = cr.creatividades; cs = cs.campanas; } catch (e) { main().innerHTML = head('Captación', 'Creatividades') + empty('No se ha podido cargar', esc(e.message)); return; }
    const list = cr.filter(c => (!crFilt.tipo || c.tipo === crFilt.tipo) && (!crFilt.sector || c.sector === crFilt.sector) && (!crFilt.campana || String(c.campana_id) === crFilt.campana))
      .sort((a, b) => crSort === 'facturacion' ? b.m.facturacion - a.m.facturacion : crSort === 'leads' ? b.m.leads - a.m.leads : crSort === 'cpl' ? (a.m.cpl ?? 1e9) - (b.m.cpl ?? 1e9) : (b.m.clientes - a.m.clientes) || (b.m.facturacion - a.m.facturacion));
    const bestC = cr.filter(c => c.m.clientes).sort((a, b) => b.m.clientes - a.m.clientes)[0], bestF = cr.filter(c => c.m.facturacion).sort((a, b) => b.m.facturacion - a.m.facturacion)[0];
    main().innerHTML = head('Captación', 'Creatividades', '<button class="btn solid sm" id="crNew">Nueva creatividad</button>') + `
      <p class="cp-muted">Registra cada anuncio con su <code>utm_content</code>: así sabrás qué pieza trae más contactos, clientes y facturación. Los resultados se calculan solos; impresiones, clics e inversión se introducen a mano.</p>
      ${bestC || bestF ? `<div class="cp-kpis">${bestC ? `<div class="cp-card"><span>Más clientes</span><b>${esc(bestC.nombre)}</b><small>${bestC.m.clientes} cliente${bestC.m.clientes === 1 ? '' : 's'}</small></div>` : ''}${bestF ? `<div class="cp-card"><span>Más facturación</span><b>${esc(bestF.nombre)}</b><small>${money(bestF.m.facturacion)}</small></div>` : ''}</div>` : ''}
      <div class="cp-filters"><label>Tipo<select data-cf="tipo"><option value="">Todos</option>${Object.entries(TIPO_CR).map(([k, t]) => `<option value="${k}"${crFilt.tipo === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Sector<select data-cf="sector"><option value="">Todos</option>${Object.entries(C.SECT).map(([k, t]) => `<option value="${k}"${crFilt.sector === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Campaña<select data-cf="campana"><option value="">Todas</option>${cs.map(c => `<option value="${c.id}"${crFilt.campana === String(c.id) ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label><label>Ordenar por<select id="crS">${[['clientes', 'Clientes'], ['facturacion', 'Facturación'], ['leads', 'Leads'], ['cpl', 'Coste por lead']].map(([k, t]) => `<option value="${k}"${crSort === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
      ${list.length ? `<div class="cp-scroll"><table class="cp-table"><thead><tr><th>Creatividad</th><th>Campaña</th><th>Hook</th><th>Leads</th><th>Cualif.</th><th>Clientes</th><th>Facturación</th><th>CTR</th><th>Coste/lead</th><th>ROAS</th><th></th></tr></thead><tbody>${list.map(c => `<tr><td>${c.url_miniatura ? `<img class="cp-mini" src="${esc(c.url_miniatura)}" alt="">` : ''}<b>${esc(c.nombre)}</b><br><small class="cp-muted">${[TIPO_CR[c.tipo], c.formato, c.duracion ? c.duracion + ' s' : '', EST_CR[c.estado]].filter(Boolean).join(' · ')}${c.utm_content ? ' · <code>' + esc(c.utm_content) + '</code>' : ''}</small></td><td>${esc(c.campana || '—')}</td><td class="cp-hook">${esc(c.hook || '—')}</td><td>${c.m.leads}</td><td>${c.m.cualificados}</td><td>${c.m.clientes}</td><td>${money(c.m.facturacion)}</td><td>${c.m.ctr != null ? c.m.ctr + ' %' : '—'}</td><td>${money(c.m.cpl)}</td><td>${c.m.roas != null ? n2(c.m.roas) : '—'}</td><td><button class="btn sm" data-cre="${c.id}">Editar</button></td></tr>`).join('')}</tbody></table></div>` : empty(cr.length ? 'Ninguna coincide con los filtros' : 'Todavía no hay creatividades', 'Registra vídeos, imágenes, hooks, guiones y copies de tus anuncios.')}
      <div id="crForm"></div>`;
    $$('[data-cf]').forEach(s => s.onchange = () => { crFilt[s.dataset.cf] = s.value; R.creatividades(); });
    $('#crS').onchange = e => { crSort = e.target.value; R.creatividades(); };
    $$('[data-cre]').forEach(b => b.onclick = () => creForm(cr.find(c => c.id === +b.dataset.cre), cs));
    $('#crNew').onclick = () => creForm(null, cs);
  };
  function creForm(c, cs) {
    const v = c || { tipo: 'video', formato: '9:16', estado: 'idea' };
    const box = $('#crForm'); box.innerHTML = `<section class="cp-card cp-form" id="crFrm"><h3>${c ? 'Editar creatividad' : 'Nueva creatividad'}</h3><form class="cp-fgrid">
      <label>Nombre<input name="nombre" required value="${esc(v.nombre || '')}"></label>
      <label>Tipo<select name="tipo">${Object.entries(TIPO_CR).map(([k, t]) => `<option value="${k}"${v.tipo === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Formato<select name="formato">${['9:16', '4:5', '1:1', '16:9'].map(o => `<option${v.formato === o ? ' selected' : ''}>${o}</option>`).join('')}</select></label>
      <label>Duración (segundos)<input name="duracion" type="number" min="0" value="${esc(v.duracion ?? '')}"></label>
      <label>Sector<select name="sector"><option value="">—</option>${Object.entries(C.SECT).map(([k, t]) => `<option value="${k}"${v.sector === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Campaña<select name="campana_id"><option value="">—</option>${cs.map(k => `<option value="${k.id}"${v.campana_id === k.id ? ' selected' : ''}>${esc(k.nombre)}</option>`).join('')}</select></label>
      <label>Estado<select name="estado">${Object.entries(EST_CR).map(([k, t]) => `<option value="${k}"${v.estado === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>utm_content<input name="utm_content" value="${esc(v.utm_content || '')}" placeholder="se genera con el nombre"></label>
      <label class="wide">Hook (primeros segundos)<input name="hook" value="${esc(v.hook || '')}"></label>
      <label class="wide">Guion<textarea name="guion" rows="3">${esc(v.guion || '')}</textarea></label>
      <label class="wide">Copy del anuncio<textarea name="copy" rows="3">${esc(v.copy || '')}</textarea></label>
      <label>CTA<input name="cta" value="${esc(v.cta || '')}" placeholder="Hacer el diagnóstico"></label>
      <label>Enlace al vídeo o imagen (Drive, Frame.io…)<input name="url_media" value="${esc(v.url_media || '')}" placeholder="https://…"></label>
      <label>Enlace a la miniatura<input name="url_miniatura" value="${esc(v.url_miniatura || '')}" placeholder="https://…"></label>
      <label>Inversión (€)<input name="gasto" type="number" min="0" step="0.01" value="${esc(v.gasto ?? '')}"></label><label>Impresiones<input name="impresiones" type="number" min="0" value="${esc(v.impresiones ?? '')}"></label><label>Clics<input name="clics" type="number" min="0" value="${esc(v.clics ?? '')}"></label>
      <label class="wide">Notas y aprendizajes<textarea name="notas" rows="2">${esc(v.notas || '')}</textarea></label>
      <div class="wide cp-url"><code id="crUrl"></code><button type="button" class="btn sm" id="crCp">Copiar URL del anuncio</button></div>
      <p class="cp-err wide" role="alert"></p>
      <div class="wide cp-acts"><button class="btn solid">${c ? 'Guardar cambios' : 'Crear creatividad'}</button><button type="button" class="btn" id="crX">Cancelar</button>${c ? '<button type="button" class="btn" id="crDel">Eliminar</button>' : ''}</div></form></section>`;
    const f = $('#crFrm form');
    const upd = () => { if (!c && !f.utm_content.dataset.touched) f.utm_content.value = slugify(f.nombre.value); const k = cs.find(x => String(x.id) === f.campana_id.value); $('#crUrl').textContent = k ? utmUrl(k, f.utm_content.value) : 'Asocia una campaña para generar la URL del anuncio'; };
    f.oninput = e => { if (e.target.name === 'utm_content') e.target.dataset.touched = 1; upd(); }; f.onchange = upd; upd();
    $('#crCp').onclick = () => copy($('#crUrl').textContent);
    $('#crX').onclick = () => box.innerHTML = '';
    if ($('#crDel')) $('#crDel').onclick = async e => { if (!confirmInline(e.target, 'Se borra la creatividad (los contactos no se tocan).')) return; try { await req('/api/captacion/admin/creatividades/' + c.id, { method: 'DELETE' }); toast('Eliminada'); R.creatividades(); } catch (x) { toast(x.message); } };
    f.onsubmit = async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(f)); try { await req('/api/captacion/admin/creatividades' + (c ? '/' + c.id : ''), { method: c ? 'PUT' : 'POST', body: JSON.stringify(d) }); toast(c ? 'Guardada' : 'Creatividad creada'); R.creatividades(); } catch (x) { $('.cp-err', f).textContent = x.message; } };
    $('#crFrm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // =============================================================
  // SEGUIMIENTO COMERCIAL
  // =============================================================
  let segTab = 'hoy';
  R.seguimiento = async () => {
    main().innerHTML = head('Captación', 'Seguimiento comercial') + '<p class="cp-load">Cargando…</p>';
    let s; try { s = await req('/api/captacion/admin/seguimiento'); } catch (e) { main().innerHTML = head('Captación', 'Seguimiento comercial') + empty('No se ha podido cargar', esc(e.message)); return; }
    const nm = x => esc(x.empresa || x.nombre || 'Sin nombre');
    const leadLi = (x, extra) => `<li class="sg-i" data-open="${x.id}"><div><b>${nm(x)}</b><small>${esc(etTxt(x))}${x.puntuacion != null ? ' · ' + x.puntuacion + ' pts' : ''}${extra ? ' · ' + extra : ''}</small></div><span class="sg-go">Abrir ficha →</span></li>`;
    const taskLi = t => `<li class="sg-i${t.prioridad === 'alta' ? ' hi' : ''}"><label><input type="checkbox" data-done="${t.id}"> <span><b>${esc(t.titulo)}</b><small>${t.vence ? fmtDT(t.vence.length > 10 ? t.vence : t.vence + 'T09:00') : 'Sin fecha'}${t.lead_id ? ' · ' + nm(t) : ''}</small></span></label>${t.lead_id ? `<button class="btn sm" data-open="${t.lead_id}">Ficha</button>` : ''}<button class="btn sm" data-tdel="${t.id}" aria-label="Eliminar tarea">×</button></li>`;
    const box = (t, n, body, hint) => `<section class="cp-card sg-box"><h3>${t} <span class="cp-badge">${n || ''}</span></h3>${n ? `<ul class="sg-list">${body}</ul>` : `<p class="cp-muted">${hint}</p>`}</section>`;
    const counts = { hoy: s.tareas_hoy.length + s.tareas_vencidas.length + s.seguimientos_hoy.length + s.seguimientos_vencidos.length, pipeline: s.pendientes.length + s.sin_respuesta.length + s.presupuestos.length + s.estancadas.length, colab: (s.colaboraciones || []).length, reuniones: s.reuniones.length };
    main().innerHTML = head('Captación', 'Seguimiento comercial', '<button class="btn solid sm" id="tNew">Nueva tarea</button>') + `<div class="cp-inline" id="tIn" hidden></div>
      ${tabsBar([['hoy', 'Hoy' + (counts.hoy ? ' · ' + counts.hoy : '')], ['pipeline', 'Oportunidades' + (counts.pipeline ? ' · ' + counts.pipeline : '')], ['colaboraciones', 'Colaboraciones' + (counts.colab ? ' · ' + counts.colab : '')], ['reuniones', 'Reuniones' + (counts.reuniones ? ' · ' + counts.reuniones : '')], ['plantillas', 'Plantillas de mensajes'], ['ajustes', 'Recordatorios']], segTab, 'data-sg')}
      <div id="sgB"></div>`;
    const B = $('#sgB');
    if (segTab === 'hoy') B.innerHTML = `<div class="sg-grid">${box('Tareas vencidas', s.tareas_vencidas.length, s.tareas_vencidas.map(taskLi).join(''), 'Nada vencido.')}${box('Tareas de hoy', s.tareas_hoy.length, s.tareas_hoy.map(taskLi).join(''), 'No hay tareas para hoy.')}${box('Seguimientos de hoy y atrasados', s.seguimientos_hoy.length + s.seguimientos_vencidos.length, [...s.seguimientos_vencidos, ...s.seguimientos_hoy].map(x => leadLi(x, 'seguimiento ' + fmtD(x.proximo_seguimiento))).join(''), 'Sin seguimientos marcados para hoy.')}${box('Próximas tareas', s.tareas_proximas.length, s.tareas_proximas.slice(0, 20).map(taskLi).join(''), 'Sin tareas pendientes.')}</div>`;
    if (segTab === 'pipeline') B.innerHTML = `<div class="sg-grid">${box('Pendientes de contactar', s.pendientes.length, s.pendientes.map(x => leadLi(x, 'entró ' + fmtD(x.creado))).join(''), 'Todos los leads nuevos están contactados.')}${box(`Contactados sin respuesta (+${s.cfg.sin_respuesta_dias} días)`, s.sin_respuesta.length, s.sin_respuesta.map(x => leadLi(x, 'último movimiento ' + fmtD(x.ult || x.actualizado))).join(''), 'Ningún contacto esperando respuesta.')}${box(`Presupuestos sin respuesta (+${s.cfg.presupuesto_dias} días)`, s.presupuestos.length, s.presupuestos.map(p => `<li class="sg-i"${p.lead_id ? ` data-open="${p.lead_id}"` : ''}><div><b>${esc(p.num || '#' + p.id)} · ${esc(p.empresa || p.nombre || p.titulo || '')}</b><small>${eur(p.total)} · enviado ${fmtD(p.actualizado || p.creado)}</small></div>${p.lead_id ? '<span class="sg-go">Abrir ficha →</span>' : ''}</li>`).join(''), 'Ningún presupuesto enviado pendiente.')}${box(`Oportunidades estancadas (+${s.cfg.estancada_dias} días)`, s.estancadas.length, s.estancadas.map(x => leadLi(x, 'sin cambios desde ' + fmtD(x.actualizado || x.creado))).join(''), 'Ninguna oportunidad parada.')}</div>`;
    if (segTab === 'colaboraciones') B.innerHTML = '<p class="cp-muted">Propuestas sin remuneración. Se siguen aparte y no cuentan como facturación potencial, leads cualificados ni clientes.</p>' + `<div class="sg-grid">${box('Por valorar', (s.colaboraciones || []).filter(x => ['nuevo', 'pendiente', '', null].includes(x.etapa)).length, (s.colaboraciones || []).filter(x => ['nuevo', 'pendiente', '', null].includes(x.etapa)).map(x => leadLi(x, 'entró ' + fmtD(x.creado))).join(''), 'No hay propuestas por valorar.')}${box('En conversación', (s.colaboraciones || []).filter(x => x.etapa && !['nuevo', 'pendiente'].includes(x.etapa)).length, (s.colaboraciones || []).filter(x => x.etapa && !['nuevo', 'pendiente'].includes(x.etapa)).map(x => leadLi(x, 'último cambio ' + fmtD(x.actualizado || x.creado))).join(''), 'Ninguna colaboración en conversación.')}</div>`;
    if (segTab === 'reuniones') B.innerHTML = box('Reuniones de los próximos 7 días', s.reuniones.length, s.reuniones.map(r => `<li class="sg-i" data-open="${r.lead_id}"><div><b>${fmtDT(r.inicio)} · ${esc(r.empresa || r.nombre || '')}</b><small>${esc(r.formato || '')}</small></div><span class="sg-go">Abrir ficha →</span></li>`).join(''), 'No hay reuniones agendadas esta semana.');
    if (segTab === 'plantillas') await plantillas(B);
    if (segTab === 'ajustes') {
      B.innerHTML = `<section class="cp-card"><h3>Cuándo avisar</h3><form class="cp-fgrid" id="sgCfg"><label>Contactado sin respuesta después de (días)<input type="number" min="1" max="90" name="sin_respuesta_dias" value="${s.cfg.sin_respuesta_dias}"></label><label>Presupuesto sin respuesta después de (días)<input type="number" min="1" max="90" name="presupuesto_dias" value="${s.cfg.presupuesto_dias}"></label><label>Oportunidad estancada después de (días)<input type="number" min="1" max="90" name="estancada_dias" value="${s.cfg.estancada_dias}"></label><div class="wide cp-acts"><button class="btn solid">Guardar</button></div></form><p class="cp-muted">Los avisos se ven aquí, en el panel. No se envía ningún mensaje automático.</p></section>`;
      $('#sgCfg').onsubmit = async e => { e.preventDefault(); try { await req('/api/captacion/admin/seguimiento', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) }); toast('Guardado'); } catch (x) { toast(x.message); } };
    }
    $$('[data-sg]').forEach(b => b.onclick = () => { segTab = b.dataset.sg; R.seguimiento(); });
    $$('[data-open]', B).forEach(el => el.addEventListener('click', e => { if (e.target.closest('input,[data-tdel]')) return; C.open(+el.dataset.open); }));
    $$('[data-done]', B).forEach(c => c.onchange = async () => { try { await req('/api/captacion/admin/tareas/' + c.dataset.done, { method: 'PATCH', body: JSON.stringify({ estado: 'hecha' }) }); toast('Tarea completada'); R.seguimiento(); } catch (x) { toast(x.message); } });
    $$('[data-tdel]', B).forEach(b => b.onclick = async e => { if (!confirmInline(e.target, '¿Eliminar la tarea?')) return; try { await req('/api/captacion/admin/tareas/' + b.dataset.tdel, { method: 'DELETE' }); R.seguimiento(); } catch (x) { toast(x.message); } });
    $('#tNew').onclick = () => newTask(null, $('#tIn'), () => R.seguimiento());
  };
  // Tras gestionar un contacto se repinta la sección abierta
  window.addEventListener('slvr:leads', () => { if (C.go && window.SLVRC && ['leads', 'pipeline', 'reuniones'].includes(SLVRC.sub) && !document.getElementById('vCapt').hidden && C.R && C.R[SLVRC.sub]) C.R[SLVRC.sub](); });

  function newTask(l, inl, done) {
    const tm = new Date(Date.now() + 864e5); const def = tm.toLocaleDateString('en-CA') + 'T10:00';
    inl.hidden = false; inl.innerHTML = `<label style="flex:1">Tarea<input id="tT" placeholder="${l ? (C.waLink(l, '') ? 'Llamar para comentar el diagnóstico' : 'Escribir un correo de seguimiento') : 'Qué hay que hacer'}"></label><label>Fecha y hora<input type="datetime-local" id="tD" value="${def}"></label><label>Prioridad<select id="tP"><option value="normal">Normal</option><option value="alta">Alta</option><option value="baja">Baja</option></select></label>${l ? '<label class="ed-chk"><input type="checkbox" id="tS" checked> Marcar como próximo seguimiento</label>' : ''}<button class="btn solid sm" id="tOk">Guardar tarea</button>`;
    $('#tT').focus();
    $('#tOk').onclick = async () => {
      const t = $('#tT').value.trim(); if (!t) { toast('Escribe la tarea'); return; }
      try {
        await req('/api/captacion/admin/tareas', { method: 'POST', body: JSON.stringify({ lead_id: l ? l.id : null, titulo: t, vence: $('#tD').value, prioridad: $('#tP').value }) });
        if (l && $('#tS') && $('#tS').checked) await req('/api/leads/' + l.id, { method: 'PATCH', body: JSON.stringify({ proximo_seguimiento: $('#tD').value.slice(0, 10) }) });
        toast('Tarea guardada'); done && done();
      } catch (e) { toast(e.message); }
    };
  }

  // ---------- Plantillas ----------
  let PL = null;
  const loadPl = async () => { PL = (await req('/api/captacion/admin/plantillas')).plantillas; return PL; };
  const VARS = '{nombre} {empresa} {empresa_para} {ref} {diagnostico_url}';
  const fill = (txt, l) => String(txt || '').replace(/\{nombre\}/g, (l.nombre || '').split(' ')[0]).replace(/\{empresa\}/g, l.empresa || '').replace(/\{empresa_para\}/g, l.empresa ? ' para ' + l.empresa : '').replace(/\{ref\}/g, l.id).replace(/\{diagnostico_url\}/g, l.diag_token ? SITE + '/descubre/diagnostico/?t=' + l.diag_token : SITE + '/descubre/');
  async function plantillas(B) {
    await loadPl();
    B.innerHTML = `<section class="cp-card"><h3>Plantillas de WhatsApp y correo</h3><p class="cp-muted">Se usan desde la ficha de cada lead. Variables: <code>${VARS}</code>. El mensaje se abre en WhatsApp o en tu correo para que lo envíes tú.</p>
      <ul class="pl-list">${PL.map(p => `<li><span class="cp-chip">${p.canal === 'whatsapp' ? 'WhatsApp' : 'Correo'}</span><b>${esc(p.nombre)}</b><p>${esc(p.cuerpo.slice(0, 140))}${p.cuerpo.length > 140 ? '…' : ''}</p><button class="btn sm" data-pe="${p.id}">Editar</button></li>`).join('')}</ul><button class="btn sm" id="plNew">+ Nueva plantilla</button><div id="plF"></div></section>`;
    const form = p => {
      const v = p || { canal: 'whatsapp' };
      $('#plF').innerHTML = `<form class="cp-fgrid cp-form" id="plFrm"><label>Canal<select name="canal"><option value="whatsapp"${v.canal === 'whatsapp' ? ' selected' : ''}>WhatsApp</option><option value="email"${v.canal === 'email' ? ' selected' : ''}>Correo</option></select></label><label>Nombre<input name="nombre" required value="${esc(v.nombre || '')}"></label><label class="wide">Asunto (solo correo)<input name="asunto" value="${esc(v.asunto || '')}"></label><label class="wide">Texto<textarea name="cuerpo" rows="6" required>${esc(v.cuerpo || '')}</textarea></label><p class="cp-err wide" role="alert"></p><div class="wide cp-acts"><button class="btn solid">Guardar</button><button type="button" class="btn" id="plX">Cancelar</button>${p ? '<button type="button" class="btn" id="plDel">Eliminar</button>' : ''}</div></form>`;
      $('#plX').onclick = () => $('#plF').innerHTML = '';
      if ($('#plDel')) $('#plDel').onclick = async e => { if (!confirmInline(e.target, '¿Eliminar la plantilla?')) return; await req('/api/captacion/admin/plantillas/' + p.id, { method: 'DELETE' }); toast('Eliminada'); plantillas(B); };
      $('#plFrm').onsubmit = async e => { e.preventDefault(); try { await req('/api/captacion/admin/plantillas' + (p ? '/' + p.id : ''), { method: p ? 'PUT' : 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) }); toast('Plantilla guardada'); plantillas(B); } catch (x) { $('.cp-err', e.target).textContent = x.message; } };
    };
    $$('[data-pe]', B).forEach(b => b.onclick = () => form(PL.find(p => p.id === +b.dataset.pe)));
    $('#plNew').onclick = () => form(null);
  }
  async function compose(l, canal, inl, done) {
    try { await loadPl(); } catch (e) { PL = []; }
    const ps = PL.filter(p => p.canal === canal);
    inl.hidden = false;
    inl.innerHTML = `<div class="cp-compose"><label>Plantilla<select id="pS">${ps.map(p => `<option value="${p.id}">${esc(p.nombre)}</option>`).join('')}<option value="">Mensaje en blanco</option></select></label>${canal === 'email' ? '<label>Asunto<input id="pA"></label>' : ''}<label>Mensaje<textarea id="pT" rows="5"></textarea></label><div class="cp-acts"><a class="btn solid sm" id="pGo" target="_blank" rel="noopener">${canal === 'whatsapp' ? 'Abrir en WhatsApp' : 'Abrir en el correo'}</a><button class="btn sm" id="pCp">Copiar texto</button><small class="cp-muted">Se abre para que lo envíes tú. Queda anotado en el historial.</small></div></div>`;
    const setT = () => { const p = ps.find(x => String(x.id) === $('#pS').value); $('#pT').value = p ? fill(p.cuerpo, l) : ''; if ($('#pA')) $('#pA').value = p ? fill(p.asunto, l) : 'SALAVERA'; link(); };
    const link = () => { $('#pGo').href = canal === 'whatsapp' ? C.waLink(l, $('#pT').value) : 'mailto:' + (l.email || '') + '?subject=' + encodeURIComponent($('#pA').value) + '&body=' + encodeURIComponent($('#pT').value); };
    $('#pS').onchange = setT; $('#pT').oninput = link; if ($('#pA')) $('#pA').oninput = link; setT();
    $('#pCp').onclick = () => copy($('#pT').value);
    $('#pGo').onclick = () => { req('/api/leads/' + l.id + '/actividad', { method: 'POST', body: JSON.stringify({ tipo: canal === 'whatsapp' ? 'whatsapp' : 'email', texto: (canal === 'whatsapp' ? 'WhatsApp abierto' : 'Correo redactado') + ': ' + ($('#pS').selectedOptions[0] || {}).textContent }) }).then(() => setTimeout(done, 400)).catch(() => {}); };
  }
  window.SLVRC2 = { compose, newTask };

  // =============================================================
  // CONFIGURACIÓN: copia de seguridad
  // =============================================================
  const oldConfig = R.config;
  R.config = async () => {
    await oldConfig();
    main().insertAdjacentHTML('beforeend', `<section class="cp-card"><h3>Copia de seguridad</h3><p class="cp-muted">Descarga todos los contactos, presupuestos, facturas, campañas, creatividades, tareas, plantillas y versiones del editor en un archivo JSON. Guárdalo en un lugar seguro: contiene datos personales.</p><button class="btn solid sm" id="bkGo">Descargar copia</button><p class="cp-muted">Además, Cloudflare D1 permite volver la base de datos a cualquier minuto de los últimos días (Time Travel) desde la consola de Cloudflare.</p></section>`);
    $('#bkGo').onclick = async () => { try { const r = await fetch(API + '/api/captacion/admin/backup', { headers: H() }); if (!r.ok) throw new Error('Error ' + r.status); dl('salavera-copia-' + new Date().toLocaleDateString('en-CA') + '.json', await r.blob()); toast('Copia descargada'); } catch (e) { toast(e.message); } };
  };
})();

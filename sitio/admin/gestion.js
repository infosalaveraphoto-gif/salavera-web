/* Gestión de contactos: descartar, archivar, papelera, pruebas, edición, alta y selección múltiple.
   Lo usan Contactos y Captación. Todo lo reversible lleva «Deshacer». */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MOT = ['No responde', 'Precio', 'Eligió a otra persona', 'No encaja conmigo', 'Fechas', 'Ya no lo necesita'];
  const CL = { prueba: ['Es una prueba', 'Lo mandé yo o alguien probando la web'], spam: ['Es spam', 'Publicidad, robots o mensajes sin sentido'], duplicado: ['Está repetido', 'Ya tengo a esta persona en otro contacto'], otro: ['Otro motivo', 'Es una persona real, pero no lo quiero aquí'] };
  const CLT = { prueba: 'Prueba', spam: 'Spam', duplicado: 'Duplicado', otro: 'Otro motivo' };
  const req = async (path, body, method = 'POST') => {
    const r = await fetch(API + path, { method, headers: { ...H(), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) { logout(); throw new Error('Sesión caducada'); }
    const j = await r.json().catch(() => ({})); if (!r.ok || j.ok === false) throw new Error(j.error || 'No se ha podido hacer'); return j;
  };
  const refresh = () => window.dispatchEvent(new Event('slvr:leads'));

  // ---------- Aviso con «Deshacer» ----------
  function aviso(txt, undo) {
    let el = document.getElementById('gsT'); if (!el) { el = document.createElement('div'); el.id = 'gsT'; el.className = 'gs-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = `<span>${esc(txt)}</span>${undo ? '<button type="button">Deshacer</button>' : ''}`; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), undo ? 9000 : 4000);
    if (undo) el.querySelector('button').onclick = async () => { el.classList.remove('on'); try { await undo(); refresh(); aviso('Deshecho'); } catch (e) { aviso(e.message); } };
  }

  // ---------- Ventana ----------
  function ventana(html, setup) {
    return new Promise(res => {
      const d = document.createElement('dialog'); d.className = 'gs-dlg'; d.innerHTML = html; document.body.appendChild(d);
      let val = null; const fin = v => { val = v; d.close(); };
      d.addEventListener('close', () => { d.remove(); res(val); });
      d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-no]')) d.close(); });
      d.querySelectorAll('[data-v]').forEach(b => b.onclick = () => fin(b.dataset.v));
      if (setup) setup(d, fin); d.showModal();
    });
  }
  const confirmar = (t, p, b = 'Eliminar') => ventana(`<h2>${esc(t)}</h2><p>${esc(p)}</p><div class="gs-f"><button class="btn sm" data-no autofocus>Cancelar</button><button class="btn sm gs-rojo" data-v="si">${esc(b)}</button></div>`).then(v => v === 'si');
  const quien = ls => ls.length === 1 ? (ls[0].empresa || ls[0].nombre || 'este contacto') : ls.length + ' contactos';

  // ---------- Acciones (uno o varios) ----------
  async function lote(accion, ls, valor, extra = {}) {
    const hechos = [], fallidos = [], ids = ls.map(l => l.id);
    for (let i = 0; i < ids.length; i += 50) { const r = await req('/api/captacion/admin/contactos/lote', { ids: ids.slice(i, i + 50), accion, valor, ...extra }); hechos.push(...r.hechos); fallidos.push(...r.fallidos); }
    return { hechos, fallidos };
  }
  async function hacer(accion, ls, valor, txt, undo, extra) {
    if (!ls.length) return false;
    let r; try { r = await lote(accion, ls, valor, extra); } catch (e) { aviso(e.message); return false; }
    const ok = ls.filter(l => r.hechos.includes(l.id));
    if (ok.length) refresh();
    if (r.fallidos.length) {
      if (ls.length === 1) await ventana(`<h2>No se ha podido</h2><p>${esc(r.fallidos[0].error)}</p><div class="gs-f"><button class="btn sm" data-no autofocus>Entendido</button></div>`);
      else await ventana(`<h2>${ok.length} hechos, ${r.fallidos.length} sin cambiar</h2><ul class="gs-ul">${r.fallidos.map(f => `<li><b>${esc(f.nombre)}</b><span>${esc(f.error)}</span></li>`).join('')}</ul><div class="gs-f"><button class="btn sm" data-no autofocus>Entendido</button></div>`);
    }
    if (ok.length) aviso(txt.replace('%', quien(ok)), undo && (() => undo(ok)));
    return ok.length > 0;
  }
  const etapaDe = l => l.etapa || ({ contactado: 'contactado', presupuesto: 'presupuesto', cerrado: 'ganado', descartado: 'perdido' }[l.estado] || 'nuevo');
  const volverEtapa = async ls => { for (const e of new Set(ls.map(l => l._et))) await lote('etapa', ls.filter(l => l._et === e), e); };
  const con = ls => ls.map(l => ({ ...l, _et: etapaDe(l) }));
  const DO = {
    async descartar(ls) {
      const v = await ventana(`<h2>Descartar ${esc(quien(ls))}</h2><p>Pasa a «Descartado» y se conserva. Puedes reabrirlo cuando quieras.</p><div class="gs-ch">${MOT.map(m => `<button class="btn sm" data-v="${esc(m)}">${esc(m)}</button>`).join('')}<button class="btn sm" data-v="">Sin motivo</button></div><div class="gs-f"><button class="btn sm" data-no>Cancelar</button></div>`);
      if (v === null) return false; return hacer('descartar', con(ls), v, 'Descartado: %', volverEtapa);
    },
    reabrir: ls => hacer('reabrir', con(ls), null, 'Reabierto: %', volverEtapa),
    archivar: ls => hacer('archivar', ls, null, 'Archivado: %', o => lote('desarchivar', o)),
    desarchivar: ls => hacer('desarchivar', ls, null, 'Fuera del archivo: %', o => lote('archivar', o)),
    prueba: ls => hacer('clase', ls, 'prueba', 'Marcado como prueba: %', o => lote('clase', o, null)),
    noprueba: ls => hacer('clase', ls, null, 'Ya no es una prueba: %', o => lote('clase', o, 'prueba')),
    async papelera(ls) {
      const v = await ventana(`<h2>Eliminar ${esc(quien(ls))}</h2><p>Va a la papelera. ¿Qué es?</p><div class="gs-op">${Object.entries(CL).map(([k, [t, s]]) => `<button data-v="${k}"><b>${t}</b><small>${s}</small></button>`).join('')}</div><div class="gs-f"><button class="btn sm" data-no>Cancelar</button></div>`);
      if (!v) return false; return hacer('papelera', ls, v, 'En la papelera: %', o => lote('restaurar', o));
    },
    restaurar: ls => hacer('restaurar', ls, null, 'Recuperado: %'),
    async borrar(ls) {
      const reales = ls.filter(l => l.clase === 'otro'), otros = ls.filter(l => l.clase !== 'otro');
      if (!otros.length) {
        const v = await ventana(`<h2>Es una persona real</h2><p>Sus datos no se borran directamente: la ley pide bloquearlos antes durante un plazo. En la papelera ya no aparecen en ninguna lista.</p><div class="gs-op"><button data-v="cambiar"><b>En realidad es una prueba, spam o un repetido</b><small>Cambia el motivo y podrás eliminarlo para siempre</small></button>${ls.length === 1 ? '<button data-v="priv"><b>Ha pedido que borre sus datos</b><small>Abre su ficha de Privacidad para bloquearlo y eliminarlo</small></button>' : ''}</div><div class="gs-f"><button class="btn sm" data-no>Dejarlo en la papelera</button></div>`);
        if (v === 'cambiar') return DO.papelera(ls); if (v === 'priv') { SLVRQ.show('capt'); await SLVRC.enter(); SLVRC_.cerrar(); SLVRC_.go('privacidad'); SLVRPV.ficha(ls[0].id); } return false;
      }
      if (!await confirmar(`¿Eliminar ${quien(otros)} para siempre?`, `Se borran sus datos, tareas, reuniones y presupuestos en borrador o sin aceptar. No se puede deshacer.${reales.length ? ` Se quedan en la papelera ${reales.length} que son personas reales.` : ''}`, 'Eliminar para siempre')) return false;
      return hacer('eliminar', otros, null, 'Eliminado para siempre: %', null, { confirmar: 'ELIMINAR' });
    },
    cliente: ls => hacer('cliente', ls, true, 'Ahora es cliente: %'),
    nocliente: ls => hacer('cliente', ls, false, 'Ya no figura como cliente: %', o => lote('cliente', o, true)),
    async editar(ls) { return formulario(ls[0]); }
  };

  // Botones de un contacto, según dónde esté
  function botones(l) {
    const b = (a, t, c = '') => `<button type="button" class="btn sm ${c}" data-gs="${a}">${t}</button>`;
    if (l.papelera) return `<p class="gs-nota">En la papelera desde el ${new Date(l.papelera).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })} · ${CLT[l.clase] || ''}</p>` + b('restaurar', 'Recuperar', 'solid') + b('borrar', 'Eliminar para siempre', 'gs-rojo');
    const desc = etapaDe(l) === 'perdido';
    return b('editar', 'Editar datos') + (desc ? b('reabrir', 'Reabrir') : b('descartar', 'Descartar')) + (l.archivado ? b('desarchivar', 'Sacar del archivo') : b('archivar', 'Archivar')) + (l.clase === 'prueba' ? b('noprueba', 'No es una prueba') : b('prueba', 'Marcar como prueba')) + (l.es_cliente ? b('nocliente', 'Quitar de clientes') : '') + b('papelera', 'Eliminar', 'gs-rojo');
  }
  function enlazar(root, l, despues) { root.querySelectorAll('[data-gs]').forEach(x => x.onclick = async () => { if (await DO[x.dataset.gs]([l]) && despues) despues(x.dataset.gs); }); }

  // ---------- Editar / alta ----------
  function formulario(l) {
    const f = (k, t, o = '') => `<label>${t}<input name="${k}" value="${esc(l ? l[k] || '' : '')}" ${o}></label>`;
    return ventana(`<form><h2>${l ? 'Editar datos' : 'Nuevo contacto'}</h2>${l ? '' : '<p>Para quien te escribe por WhatsApp, Instagram o en persona.</p>'}<div class="gs-g">${f('nombre', 'Nombre', 'required maxlength="120"')}${f('empresa', 'Empresa')}${f('telefono', 'Teléfono', 'type="tel"')}${f('email', 'Email', 'type="email"')}${f('instagram', 'Instagram')}${f('web_url', 'Web')}${f('tipo', 'Tipo de proyecto')}${f('fecha', 'Fecha del proyecto')}${f('lugar', 'Lugar')}${f('presupuesto', 'Presupuesto que indica')}</div>${l ? '' : `<label>Cómo ha llegado<select name="canal"><option value="">Sin indicar</option>${['WhatsApp', 'Instagram', 'Llamada', 'En persona', 'Recomendación', 'Email'].map(x => `<option>${x}</option>`).join('')}</select></label><label>Qué necesita<textarea name="mensaje"></textarea></label>`}<p class="gs-err" role="alert"></p><div class="gs-f"><button type="button" class="btn sm" data-no>Cancelar</button><button class="btn solid sm">${l ? 'Guardar cambios' : 'Añadir contacto'}</button></div></form>`, (d, fin) => {
      d.querySelector('form').onsubmit = async e => {
        e.preventDefault(); const bd = Object.fromEntries(new FormData(e.target)), er = d.querySelector('.gs-err'), bt = e.submitter || d.querySelector('.solid');
        if (l) for (const k of Object.keys(bd)) if (bd[k] === (l[k] || '')) delete bd[k];
        if (l && !Object.keys(bd).length) return fin(true);
        bt.disabled = true; er.textContent = '';
        try { const r = l ? await req('/api/leads/' + l.id, bd, 'PATCH') : await req('/api/captacion/admin/contactos', bd); if (l) Object.assign(l, bd); refresh(); aviso(l ? 'Datos guardados' : 'Contacto añadido'); fin(l ? true : r.id); } catch (x) { er.textContent = x.message; bt.disabled = false; }
      };
    });
  }

  // ---------- Selección múltiple ----------
  // vista: activos | archivados | papelera
  function seleccion(onChange) {
    const S = new Set(); let lista = [], vista = 'activos';
    const bar = document.createElement('div'); bar.className = 'gs-bar'; bar.hidden = true; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Acciones para los contactos elegidos');
    const pinta = () => {
      const ls = lista.filter(l => S.has(l.id)); bar.hidden = !ls.length; if (!ls.length) { bar.innerHTML = ''; return; }
      const b = (a, t, c = '') => `<button type="button" class="btn sm ${c}" data-gs="${a}">${t}</button>`;
      bar.innerHTML = `<b>${ls.length} ${ls.length === 1 ? 'elegido' : 'elegidos'}</b><div>${ls.length < lista.length ? '<button type="button" class="btn sm" data-all>Elegir los ' + lista.length + '</button>' : ''}${vista === 'papelera' ? b('restaurar', 'Recuperar') + b('borrar', 'Eliminar para siempre', 'gs-rojo') : `<select aria-label="Cambiar etapa" data-et><option value="">Cambiar etapa…</option>${(window.SLVRC_ ? SLVRC_.ETAPAS : []).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select>` + b('descartar', 'Descartar') + (vista === 'archivados' ? b('desarchivar', 'Sacar del archivo') : b('archivar', 'Archivar')) + b('prueba', 'Marcar como prueba') + b('papelera', 'Eliminar', 'gs-rojo')}<button type="button" class="btn sm" data-x>Quitar selección</button></div>`;
      bar.querySelectorAll('[data-gs]').forEach(x => x.onclick = async () => { if (await DO[x.dataset.gs](ls)) { S.clear(); pinta(); onChange(); } });
      const all = bar.querySelector('[data-all]'); if (all) all.onclick = () => { lista.forEach(l => S.add(l.id)); pinta(); onChange(); };
      bar.querySelector('[data-x]').onclick = () => { S.clear(); pinta(); onChange(); };
      const et = bar.querySelector('[data-et]'); if (et) et.onchange = async () => { const v = et.value; if (!v) return; if (await hacer('etapa', con(ls), v, 'Etapa cambiada: %', volverEtapa)) { S.clear(); pinta(); onChange(); } };
    };
    return {
      bar, caja: l => `<label class="gs-ck"><input type="checkbox" data-ck="${l.id}"${S.has(l.id) ? ' checked' : ''} aria-label="Elegir a ${esc(l.empresa || l.nombre)}"></label>`,
      // Al repintar la lista: olvida lo que ya no se ve
      lista(ls, v) { lista = ls; if (v !== vista) { vista = v; S.clear(); } const vis = new Set(ls.map(l => l.id)); [...S].forEach(i => vis.has(i) || S.delete(i)); pinta(); },
      escuchar(root) { root.querySelectorAll('[data-ck]').forEach(c => { c.closest('label').onclick = e => e.stopPropagation(); c.onkeydown = e => e.stopPropagation(); c.onchange = () => { c.checked ? S.add(+c.dataset.ck) : S.delete(+c.dataset.ck); pinta(); }; }); }
    };
  }
  const chip = l => l.clase && !l.papelera ? '<span class="gs-chip">Prueba</span>' : l.papelera ? `<span class="gs-chip">${CLT[l.clase] || ''}</span>` : '';
  const vaciar = ls => DO.borrar(ls);

  // ---------- Papelera pequeña en listas de documentos ----------
  const ICO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/></svg>';
  const fila = (html, id, puede, nombre) => `<div class="gs-q">${html}${puede ? `<button type="button" class="gs-del" data-qx="${id}" aria-label="Eliminar ${esc(nombre)}" title="Eliminar">${ICO}</button>` : '<span class="gs-del"></span>'}</div>`;
  async function borrarDoc(ruta, id, titulo, nota) {
    if (!await confirmar(`¿Eliminar ${titulo}?`, nota || 'No se puede deshacer.')) return false;
    try { await req(ruta + id, null, 'DELETE'); aviso('Eliminado'); return true; } catch (e) { aviso(e.message); return false; }
  }

  window.SLVRG = { DO, botones, enlazar, formulario, seleccion, chip, vaciar, aviso, confirmar, fila, borrarDoc, ventana };
})();

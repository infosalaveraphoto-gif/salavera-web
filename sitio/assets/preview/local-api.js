/* Previsualización local de Captación.
   Ejecuta el mismo código del Worker del panel dentro del navegador, sobre SQLite (sql.js).
   Los datos se guardan solo en este navegador (IndexedDB de http://localhost:8020).
   Este archivo solo existe en la carpeta de previsualización; no se publica en producción. */
(function () {
  'use strict';
  const API = 'http://localhost:8787';
  const PASS = 'prueba-123';
  const DBNAME = 'slvr-previsualizacion', STORE = 'db', KEY = 'sqlite';
  const realFetch = window.fetch.bind(window);
  let ready = null, worker = null, sq = null;

  const idb = () => new Promise((res, rej) => {
    const r = indexedDB.open(DBNAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  // Guardado: la escritura solo se da por buena cuando IndexedDB confirma la transacción. Un número de versión y un
  // candado entre pestañas evitan que una pestaña con datos antiguos pise lo que ha guardado otra.
  const VKEY = 'version';
  let SQL = null, version = 0;
  const leer = async () => { const d = await idb(); try { return await new Promise((res, rej) => { const s = d.transaction(STORE).objectStore(STORE), a = s.get(KEY), b = s.get(VKEY); a.transaction.oncomplete = () => res({ bytes: a.result || null, v: b.result || 0 }); a.transaction.onerror = a.transaction.onabort = () => rej(a.transaction.error); }); } finally { d.close(); } };
  const leerVersion = async () => { const d = await idb(); try { return await new Promise((res, rej) => { const g = d.transaction(STORE).objectStore(STORE).get(VKEY); g.onsuccess = () => res(g.result || 0); g.onerror = () => rej(g.error); }); } finally { d.close(); } };
  const save = async () => { const d = await idb(), v = version + 1; try { await new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'), s = t.objectStore(STORE); s.put(sq.export(), KEY); s.put(v, VKEY); t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error || new Error('Guardado interrumpido')); }); version = v; } finally { d.close(); } };
  const recargar = async () => { const { bytes, v } = await leer(); if (sq) sq.close(); sq = bytes ? new SQL.Database(new Uint8Array(bytes)) : new SQL.Database(); version = v; };
  let cola = Promise.resolve();
  const turno = fn => { if (navigator.locks) return navigator.locks.request('slvr-previsualizacion', fn); const p = cola.then(fn, fn); cola = p.catch(() => {}); return p; };

  const rows = (sql, a) => { const st = sq.prepare(sql); try { st.bind(a); const out = []; while (st.step()) out.push(st.getAsObject()); return out; } finally { st.free(); } };
  const stmt = (sql, a = []) => ({
    bind: (...b) => stmt(sql, b.map(v => v === undefined ? null : v === true ? 1 : v === false ? 0 : v)),
    run: async () => { sq.run(sql, a); const id = rows('SELECT last_insert_rowid() id', [])[0].id; return { meta: { last_row_id: Number(id), changes: sq.getRowsModified() } }; },
    all: async () => ({ results: rows(sql, a) }),
    first: async () => rows(sql, a)[0] ?? null
  });
  const env = { DB: { prepare: sql => stmt(sql), batch: async l => { const r = []; for (const s of l) r.push(await s.run()); return r; } }, PANEL_PASSWORD: PASS,
    // Google Calendar simulado: no crea citas ni envía invitaciones de verdad
    GCAL: async b => ({ probar: { cuenta: 'simulado' }, ocupado: { ocupado: [] }, crear: { id: b.id, link: '', meet: b.meet ? 'https://meet.google.com/' : null }, mover: { meet: b.meet ? 'https://meet.google.com/' : null }, cancelar: {}, estado: { citas: {} } }[b.accion]) };

  function boot() {
    if (!ready) ready = (async () => {
      await new Promise((res, rej) => { if (window.initSqlJs) return res(); const s = document.createElement('script'); s.src = '/assets/preview/sql-wasm.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      SQL = await window.initSqlJs({ locateFile: f => '/assets/preview/' + f });
      await recargar();
      worker = (await import('/assets/preview/worker.mjs')).default;
    })();
    return ready;
  }

  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : input && input.url;
    if (!url || !url.startsWith(API)) return realFetch(input, init);
    await boot();
    const req0 = new Request(input, init);
    const h = new Headers(req0.headers);
    h.set('origin', 'https://danielsalavera.com');
    h.set('cf-connecting-ip', 'prev-' + Math.random().toString(36).slice(2)); // sin límite por IP en pruebas locales
    const body = ['GET', 'HEAD'].includes(req0.method) ? undefined : await req0.arrayBuffer();
    return turno(async () => {
    if (await leerVersion() !== version) await recargar();
    const res = await worker.fetch(new Request('https://api.local' + url.slice(API.length), { method: req0.method, headers: h, body }), env);
    if (req0.method !== 'GET') {
      try { await save(); } catch (e) {
        // Sin guardar no hay éxito: se deshace en memoria y se avisa, para que la página no muestre el agradecimiento
        console.error('No se pudo guardar la base local', e); await recargar().catch(() => {});
        return new Response(JSON.stringify({ ok: false, error: 'No se ha podido guardar en este navegador. Inténtalo de nuevo.' }), { status: 507, headers: { 'content-type': 'application/json' } });
      }
    }
    const out = new Headers(res.headers); out.set('access-control-allow-origin', location.origin);
    return new Response(await res.arrayBuffer(), { status: res.status, headers: out });
    });
  };
  if (navigator.sendBeacon) { const sb = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => { if (String(u).startsWith(API)) { window.fetch(u, { method: 'POST', body: d, headers: { 'content-type': 'application/json' } }); return true; } return sb(u, d); }; }

  window.SLVR_LOCALPREV = {
    password: PASS,
    async reset() { try { const d = await idb(); await new Promise(r => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(KEY); t.objectStore(STORE).put(Date.now(), VKEY); t.oncomplete = r; }); } catch (e) {} for (const k of Object.keys(localStorage)) if (k.startsWith('slvr_')) localStorage.removeItem(k); sessionStorage.clear(); location.reload(); }
  };

  // Aviso fijo y discreto: deja claro que es una copia local de pruebas.
  const badge = () => {
    if (document.getElementById('slvrPrev')) return;
    const b = document.createElement('div'); b.id = 'slvrPrev';
    b.innerHTML = '<span>Previsualización local</span><button type="button">Borrar datos de prueba</button>';
    b.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483000;display:flex;gap:8px;align-items:center;font:600 11px/1 system-ui,sans-serif;color:#efe9df;background:rgba(20,19,18,.86);border:1px solid rgba(239,233,223,.18);border-radius:999px;padding:6px 6px 6px 12px;backdrop-filter:blur(6px)';
    const btn = b.querySelector('button'); btn.style.cssText = 'font:inherit;color:#efe9df;background:#AA4A36;border:0;border-radius:999px;padding:6px 10px;cursor:pointer';
    let armed = false; btn.onclick = () => { if (!armed) { armed = true; btn.textContent = 'Pulsa otra vez para confirmar'; setTimeout(() => { armed = false; btn.textContent = 'Borrar datos de prueba'; }, 3000); return; } window.SLVR_LOCALPREV.reset(); };
    if (!matchMedia('print').matches) document.body.appendChild(b);
    const st = document.createElement('style'); st.textContent = '@media print{#slvrPrev{display:none!important}}'; document.head.appendChild(st);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', badge); else badge();
  if (/\/admin\//.test(location.pathname)) document.addEventListener('DOMContentLoaded', () => { const f = document.querySelector('#lf'); if (f && !f.querySelector('.slvr-prevpass')) { const p = document.createElement('p'); p.className = 'slvr-prevpass'; p.style.cssText = 'margin:10px 0 0;font-size:13px;opacity:.75'; p.textContent = 'Contraseña de la previsualización: ' + PASS + ' (solo en esta copia local; el panel real usa la tuya)'; f.appendChild(p); } });
})();

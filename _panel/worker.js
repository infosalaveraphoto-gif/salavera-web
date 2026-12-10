// SALAVERA · Panel de contactos
// Cloudflare Worker + D1. Bindings necesarios: DB (D1) y la variable secreta PANEL_PASSWORD.
const ORIGINS = ['https://danielsalavera.com', 'https://www.danielsalavera.com', 'https://infosalaveraphoto-gif.github.io'];
const ESTADOS = ['nuevo', 'contactado', 'presupuesto', 'cerrado', 'descartado'];
const SCHEMA = `CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado TEXT NOT NULL,
  nombre TEXT NOT NULL, email TEXT, telefono TEXT,
  tipo TEXT, fecha TEXT, lugar TEXT, presupuesto TEXT, mensaje TEXT,
  canal TEXT, origen TEXT,
  estado TEXT NOT NULL DEFAULT 'nuevo', notas TEXT DEFAULT '', actualizado TEXT
)`;

const SCHEMA_P = `CREATE TABLE IF NOT EXISTS presupuestos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado TEXT NOT NULL, actualizado TEXT,
  num TEXT, cliente TEXT, titulo TEXT,
  estado TEXT NOT NULL DEFAULT 'borrador', total REAL DEFAULT 0,
  lead_id INTEGER, datos TEXT
)`;
const ESTADOS_P = ['borrador', 'enviado', 'aceptado', 'rechazado'];
const SCHEMA_F = `CREATE TABLE IF NOT EXISTS facturas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creado TEXT NOT NULL, actualizado TEXT,
  num TEXT, cliente TEXT, titulo TEXT,
  estado TEXT NOT NULL DEFAULT 'borrador', total REAL DEFAULT 0,
  lead_id INTEGER, presupuesto_id INTEGER, vence TEXT, datos TEXT
)`;
const ESTADOS_F = ['borrador', 'emitida', 'pagada', 'anulada'];

let ready = false;
async function db(env) {
  if (!ready) {
    await env.DB.batch([env.DB.prepare(SCHEMA), env.DB.prepare(SCHEMA_P), env.DB.prepare(SCHEMA_F)]);
    try { await env.DB.prepare('ALTER TABLE leads ADD COLUMN modalidad TEXT').run(); } catch (e) { /* ya existe */ }
    ready = true;
  }
  return env.DB;
}
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });
const cors = (req) => {
  const o = req.headers.get('origin') || '';
  return ORIGINS.includes(o) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type, authorization', 'access-control-max-age': '86400', vary: 'origin' } : {};
};
const clip = (v, n) => String(v ?? '').trim().slice(0, n);

// --- Sesión: cookie firmada con HMAC usando la contraseña como clave
const enc = new TextEncoder();
async function sign(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(s))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
}
function same(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
}
async function authed(req, env) {
  if (!env.PANEL_PASSWORD) return false;
  const b = (req.headers.get('authorization') || '').match(/^Bearer\s+(\S+)$/);
  const c = (req.headers.get('cookie') || '').match(/(?:^|;\s*)slvr=([^;]+)/);
  const tok = b ? b[1] : c ? decodeURIComponent(c[1]) : '';
  if (!tok) return false;
  const [exp, sig] = tok.split('.');
  if (!exp || !sig || Date.now() > +exp) return false;
  return same(sig, await sign(env.PANEL_PASSWORD, 'panel:' + exp));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname.replace(/\/+$/, '') || '/';

    // Formulario público de la web
    if (p === '/api/contacto') {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
      if (req.method !== 'POST') return json({ ok: false }, 405, cors(req));
      let d; try { d = await req.json(); } catch { return json({ ok: false, error: 'Datos no válidos' }, 400, cors(req)); }
      if (d.web) return json({ ok: true }, 200, cors(req)); // trampa para bots
      if (!clip(d.nombre, 120) || !clip(d.mensaje, 4000)) return json({ ok: false, error: 'Falta el nombre o el mensaje' }, 400, cors(req));
      if (!d.consentimiento) return json({ ok: false, error: 'Falta aceptar la política de privacidad' }, 400, cors(req));
      const now = new Date().toISOString();
      await (await db(env)).prepare('INSERT INTO leads (creado,nombre,email,telefono,tipo,fecha,lugar,presupuesto,mensaje,canal,origen,actualizado,modalidad) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .bind(now, clip(d.nombre, 120), clip(d.email, 160), clip(d.telefono, 40), clip(d.tipo, 80), clip(d.fecha, 80), clip(d.lugar, 120), clip(d.presupuesto, 60), clip(d.mensaje, 4000), clip(d.canal, 20), clip(req.headers.get('origin'), 80), now, clip(d.modalidad, 40)).run();
      return json({ ok: true }, 200, cors(req));
    }

    // Login para el panel de danielsalavera.com/admin (token)
    if (p === '/api/login') {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
      let d = {}; try { d = await req.json(); } catch {}
      await new Promise(r => setTimeout(r, 400));
      if (!env.PANEL_PASSWORD || !same(String(d.password || ''), env.PANEL_PASSWORD)) return json({ ok: false, error: 'Contraseña incorrecta' }, 401, cors(req));
      const exp = Date.now() + 1000 * 60 * 60 * 24 * 30;
      return json({ ok: true, token: exp + '.' + await sign(env.PANEL_PASSWORD, 'panel:' + exp) }, 200, cors(req));
    }
    if ((p.startsWith('/api/leads') || p.startsWith('/api/presupuestos') || p.startsWith('/api/facturas')) && req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    // Login del panel
    if (p === '/login' && req.method === 'POST') {
      const f = await req.formData();
      const pw = String(f.get('password') || '');
      await new Promise(r => setTimeout(r, 400));
      if (!env.PANEL_PASSWORD || !same(pw, env.PANEL_PASSWORD)) return new Response(page(loginHTML('Contraseña incorrecta.')), { status: 401, headers: { 'content-type': 'text/html; charset=utf-8' } });
      const exp = Date.now() + 1000 * 60 * 60 * 24 * 30;
      const val = exp + '.' + await sign(env.PANEL_PASSWORD, 'panel:' + exp);
      return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': `slvr=${encodeURIComponent(val)}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict` } });
    }
    if (p === '/logout') return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': 'slvr=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict' } });

    const ok = await authed(req, env);
    if (p === '/') return new Response(page(ok ? panelHTML() : loginHTML(env.PANEL_PASSWORD ? '' : 'Falta configurar la contraseña del panel (PANEL_PASSWORD).')), { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    if (!ok) return json({ ok: false, error: 'No autorizado' }, 401, cors(req));

    // API privada
    if (p === '/api/leads' && req.method === 'GET') {
      const { results } = await (await db(env)).prepare('SELECT * FROM leads ORDER BY creado DESC LIMIT 2000').all();
      return json({ ok: true, leads: results }, 200, cors(req));
    }
    const m = p.match(/^\/api\/leads\/(\d+)$/);
    if (m && req.method === 'PATCH') {
      const d = await req.json();
      const sets = [], vals = [];
      if (d.estado !== undefined) { if (!ESTADOS.includes(d.estado)) return json({ ok: false }, 400, cors(req)); sets.push('estado=?'); vals.push(d.estado); }
      if (d.notas !== undefined) { sets.push('notas=?'); vals.push(clip(d.notas, 4000)); }
      if (!sets.length) return json({ ok: false }, 400, cors(req));
      sets.push('actualizado=?'); vals.push(new Date().toISOString());
      await (await db(env)).prepare(`UPDATE leads SET ${sets.join(',')} WHERE id=?`).bind(...vals, +m[1]).run();
      return json({ ok: true }, 200, cors(req));
    }

    // Presupuestos
    const pres = (d) => {
      const datos = JSON.stringify(d.datos ?? {});
      if (datos.length > 900000) return null;
      return [clip(d.num, 40), clip(d.cliente, 160), clip(d.titulo, 200), ESTADOS_P.includes(d.estado) ? d.estado : 'borrador', Number(d.total) || 0, d.lead_id ? +d.lead_id : null, datos];
    };
    if (p === '/api/presupuestos' && req.method === 'GET') {
      const { results } = await (await db(env)).prepare('SELECT id,creado,actualizado,num,cliente,titulo,estado,total,lead_id FROM presupuestos ORDER BY creado DESC LIMIT 2000').all();
      return json({ ok: true, presupuestos: results }, 200, cors(req));
    }
    if (p === '/api/presupuestos' && req.method === 'POST') {
      let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
      const v = pres(d); if (!v) return json({ ok: false, error: 'El presupuesto es demasiado grande (revisa el logo)' }, 413, cors(req));
      const now = new Date().toISOString();
      const r = await (await db(env)).prepare('INSERT INTO presupuestos (creado,actualizado,num,cliente,titulo,estado,total,lead_id,datos) VALUES (?,?,?,?,?,?,?,?,?)').bind(now, now, ...v).run();
      return json({ ok: true, id: r.meta.last_row_id }, 200, cors(req));
    }
    const mp = p.match(/^\/api\/presupuestos\/(\d+)$/);
    if (mp && req.method === 'GET') {
      const row = await (await db(env)).prepare('SELECT * FROM presupuestos WHERE id=?').bind(+mp[1]).first();
      if (!row) return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
      try { row.datos = JSON.parse(row.datos || '{}'); } catch { row.datos = {}; }
      return json({ ok: true, presupuesto: row }, 200, cors(req));
    }
    if (mp && req.method === 'PUT') {
      let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
      const v = pres(d); if (!v) return json({ ok: false, error: 'El presupuesto es demasiado grande (revisa el logo)' }, 413, cors(req));
      await (await db(env)).prepare('UPDATE presupuestos SET actualizado=?,num=?,cliente=?,titulo=?,estado=?,total=?,lead_id=?,datos=? WHERE id=?').bind(new Date().toISOString(), ...v, +mp[1]).run();
      return json({ ok: true }, 200, cors(req));
    }
    if (mp && req.method === 'DELETE') {
      await (await db(env)).prepare('DELETE FROM presupuestos WHERE id=?').bind(+mp[1]).run();
      return json({ ok: true }, 200, cors(req));
    }

    // Facturas
    const fac = (d) => {
      const datos = JSON.stringify(d.datos ?? {});
      if (datos.length > 900000) return null;
      return [clip(d.num, 40), clip(d.cliente, 160), clip(d.titulo, 200), ESTADOS_F.includes(d.estado) ? d.estado : 'borrador', Number(d.total) || 0, d.lead_id ? +d.lead_id : null, d.presupuesto_id ? +d.presupuesto_id : null, clip(d.vence, 20), datos];
    };
    if (p === '/api/facturas' && req.method === 'GET') {
      const { results } = await (await db(env)).prepare('SELECT id,creado,actualizado,num,cliente,titulo,estado,total,lead_id,presupuesto_id,vence FROM facturas ORDER BY num DESC, creado DESC LIMIT 5000').all();
      return json({ ok: true, facturas: results }, 200, cors(req));
    }
    if (p === '/api/facturas' && req.method === 'POST') {
      let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
      const v = fac(d); if (!v) return json({ ok: false, error: 'La factura es demasiado grande' }, 413, cors(req));
      const now = new Date().toISOString();
      const r = await (await db(env)).prepare('INSERT INTO facturas (creado,actualizado,num,cliente,titulo,estado,total,lead_id,presupuesto_id,vence,datos) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(now, now, ...v).run();
      return json({ ok: true, id: r.meta.last_row_id }, 200, cors(req));
    }
    const mf = p.match(/^\/api\/facturas\/(\d+)$/);
    if (mf && req.method === 'GET') {
      const row = await (await db(env)).prepare('SELECT * FROM facturas WHERE id=?').bind(+mf[1]).first();
      if (!row) return json({ ok: false, error: 'No encontrada' }, 404, cors(req));
      try { row.datos = JSON.parse(row.datos || '{}'); } catch { row.datos = {}; }
      return json({ ok: true, factura: row }, 200, cors(req));
    }
    if (mf && req.method === 'PUT') {
      let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
      const v = fac(d); if (!v) return json({ ok: false, error: 'La factura es demasiado grande' }, 413, cors(req));
      await (await db(env)).prepare('UPDATE facturas SET actualizado=?,num=?,cliente=?,titulo=?,estado=?,total=?,lead_id=?,presupuesto_id=?,vence=?,datos=? WHERE id=?').bind(new Date().toISOString(), ...v, +mf[1]).run();
      return json({ ok: true }, 200, cors(req));
    }
    if (mf && req.method === 'DELETE') {
      const row = await (await db(env)).prepare('SELECT estado FROM facturas WHERE id=?').bind(+mf[1]).first();
      if (row && row.estado !== 'borrador') return json({ ok: false, error: 'Solo se pueden eliminar borradores. Una factura emitida se anula.' }, 409, cors(req));
      await (await db(env)).prepare('DELETE FROM facturas WHERE id=?').bind(+mf[1]).run();
      return json({ ok: true }, 200, cors(req));
    }
    return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
  }
};

const SEAL = `<svg viewBox="-240 -150 480 300" aria-hidden="true"><ellipse rx="229" ry="139" fill="none" stroke="#AA4A36" stroke-width="22"/><path fill="#AA4A36" fill-rule="evenodd" d="M-100.00,-20.53 L-126.41,-20.53 L-126.41,-44.10 C-126.41,-57.79 -130.92,-64.63 -138.00,-64.63 C-145.08,-64.63 -149.59,-57.79 -149.59,-44.10 L-149.59,-33.45 C-149.59,-23.57 -145.08,-19.01 -135.42,-15.97 C-113.53,-9.12 -100.00,3.04 -100.00,34.21 L-100.00,41.82 C-100.00,74.51 -116.10,92.00 -138.00,92.00 C-159.90,92.00 -176.00,74.51 -176.00,41.82 L-176.00,20.53 L-149.59,20.53 L-149.59,44.10 C-149.59,57.79 -145.08,64.63 -138.00,64.63 C-130.92,64.63 -126.41,57.79 -126.41,44.10 L-126.41,33.45 C-126.41,23.57 -130.92,19.01 -140.58,15.97 C-162.47,9.12 -176.00,-3.04 -176.00,-34.21 L-176.00,-41.82 C-176.00,-74.51 -159.90,-92.00 -138.00,-92.00 C-116.10,-92.00 -100.00,-74.51 -100.00,-41.82 Z M-78,104 L-78,-104 L-51,-109 L-51,73 L-16,75 L-16,112 Z M19,112 L-2,-112 L26,-111 L38,74 L43,74 L55,-108 L83,-103 L62,107 Z M102,99 L102,-99 C146,-84 175,-66 175,-33 L175,-14 C175,0 170,11 160,19 L177,63 L148,81 L135,28 L129,29 L129,90 Z M129,-1 L134,-1 C143,-1 148,-6 148,-15 L148,-42 C148,-52 142,-58 129,-60 Z"/></svg>`;

function page(body) {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Panel · SALAVERA</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Archivo:wght@400..800&display=swap" rel="stylesheet">
<style>
:root{--carbon:#282723;--carbon2:#1d1c19;--carbon3:#33322d;--marfil:#E8DCC5;--oxido:#AA4A36;--kraft:#B1855E;--mostaza:#EAB948;--line:rgba(232,220,197,.14);--soft:rgba(232,220,197,.66)}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--carbon);color:var(--marfil);font:15px/1.5 Archivo,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
h1,h2,h3{font-family:'Archivo Black',Archivo,sans-serif;font-weight:400;margin:0;line-height:1.05}
button,input,select,textarea{font:inherit;color:inherit}
.brand{display:flex;align-items:center;gap:10px;font:400 20px 'Archivo Black';letter-spacing:.02em}.brand svg{width:34px;height:auto}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 18px;border-radius:999px;border:1.5px solid var(--marfil);background:none;font-weight:700;font-size:14px;cursor:pointer;text-decoration:none;color:var(--marfil)}
.btn:hover{background:var(--marfil);color:var(--carbon)}.btn.solid{background:var(--oxido);border-color:var(--oxido)}.btn.solid:hover{background:var(--marfil);border-color:var(--marfil);color:var(--carbon)}
.btn.sm{min-height:34px;padding:0 13px;font-size:13px}
:focus-visible{outline:2px solid var(--mostaza);outline-offset:2px}
.kicker{font-weight:700;font-size:11.5px;letter-spacing:.28em;text-transform:uppercase;color:var(--kraft)}
input,select,textarea{background:var(--carbon2);border:1px solid var(--line);border-radius:12px;min-height:44px;padding:0 14px;font-size:16px;width:100%}
textarea{padding:12px 14px;min-height:110px;resize:vertical}
</style></head><body>${body}</body></html>`;
}

function loginHTML(err) {
  return `<main style="min-height:100svh;display:grid;place-items:center;padding:24px">
<form method="post" action="/login" style="width:min(380px,100%);display:grid;gap:18px">
<div class="brand">${SEAL}SALAVERA</div>
<div><span class="kicker">Panel privado</span><h1 style="font-size:34px;margin-top:8px">Contactos</h1></div>
<label style="display:grid;gap:8px;font-weight:700">Contraseña<input type="password" name="password" autocomplete="current-password" required autofocus></label>
${err ? `<p style="color:var(--mostaza);margin:0">${err}</p>` : ''}
<button class="btn solid" type="submit">Entrar</button>
</form></main>`;
}

function panelHTML() {
  return `<style>
.top{position:sticky;top:0;z-index:5;background:rgba(29,28,25,.92);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top .in{max-width:1320px;margin:0 auto;padding:14px 24px;display:flex;justify-content:space-between;align-items:center;gap:16px}
.wrap{max-width:1320px;margin:0 auto;padding:28px 24px 64px}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:22px 0 28px}
.kpis div{border:1px solid var(--line);padding:18px 18px 16px;background:var(--carbon2)}
.kpis b{display:block;font:400 38px/1 'Archivo Black';color:var(--oxido)}.kpis span{color:var(--soft);font-size:13px}
.tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:14px}
.tools input{flex:1 1 260px;border-radius:999px}.tools select{width:auto;border-radius:999px;cursor:pointer}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:18px}
.tabs button{min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:none;font-weight:600;font-size:13px;cursor:pointer}
.tabs button[aria-pressed=true]{background:var(--marfil);color:var(--carbon)}.tabs button span{opacity:.6;margin-left:4px}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,440px);gap:18px;align-items:start}
.list{border:1px solid var(--line);background:var(--carbon2)}
.row{display:grid;grid-template-columns:10px minmax(0,1.3fr) minmax(0,1fr) 110px 92px;gap:14px;align-items:center;padding:14px 16px;border-bottom:1px solid var(--line);cursor:pointer;width:100%;text-align:left;background:none;border-left:0;border-right:0;border-top:0}
.row:hover{background:var(--carbon3)}.row[aria-current=true]{background:var(--carbon3);box-shadow:inset 3px 0 0 var(--oxido)}
.row b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.row small{color:var(--soft);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dot{width:10px;height:10px;border-radius:50%}
.pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap}
.st-nuevo{background:var(--oxido);color:var(--marfil)}.st-contactado{background:var(--kraft);color:var(--carbon)}.st-presupuesto{background:var(--mostaza);color:var(--carbon)}.st-cerrado{background:#6f8f5e;color:var(--marfil)}.st-descartado{background:var(--carbon3);color:var(--soft)}
.d-nuevo{background:var(--oxido)}.d-contactado{background:var(--kraft)}.d-presupuesto{background:var(--mostaza)}.d-cerrado{background:#6f8f5e}.d-descartado{background:#555}
.det{position:sticky;top:84px;border:1px solid var(--line);background:var(--carbon2);padding:22px}
.det dl{display:grid;grid-template-columns:110px minmax(0,1fr);gap:8px 12px;margin:18px 0}
.det dt{color:var(--soft);font-size:13px}.det dd{margin:0;overflow-wrap:anywhere}
.msg{white-space:pre-wrap;background:var(--carbon);border:1px solid var(--line);padding:14px;margin:0 0 16px;overflow-wrap:anywhere}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
.empty{padding:40px 20px;color:var(--soft);text-align:center}
.saved{color:var(--kraft);font-size:13px;min-height:1.4em}
@media(max-width:980px){.grid{grid-template-columns:minmax(0,1fr)}.det{position:static}.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.row{grid-template-columns:10px minmax(0,1fr) 84px}.row .c3,.row .c4{display:none}.top .in,.wrap{padding-left:16px;padding-right:16px}}
</style>
<header class="top"><div class="in"><div class="brand">${SEAL}SALAVERA</div><div style="display:flex;gap:8px"><button class="btn sm" id="csv">Exportar CSV</button><a class="btn sm" href="/logout">Salir</a></div></div></header>
<main class="wrap">
<span class="kicker">Panel privado</span><h1 style="font-size:clamp(32px,4vw,48px);margin-top:8px">Contactos de la web</h1>
<div class="kpis"><div><b id="k1">—</b><span>Sin responder</span></div><div><b id="k2">—</b><span>Este mes</span></div><div><b id="k3">—</b><span>Presupuestos enviados</span></div><div><b id="k4">—</b><span>Total recibidos</span></div></div>
<div class="tools"><input id="q" type="search" placeholder="Buscar por nombre, email, tipo o mensaje" aria-label="Buscar contactos"><select id="ft" aria-label="Filtrar por tipo de proyecto"><option value="">Todos los tipos</option></select></div>
<div class="tabs" id="tabs" role="group" aria-label="Filtrar por estado"></div>
<div class="grid"><div class="list" id="list"></div><aside class="det" id="det"><p style="color:var(--soft);margin:0">Elige un contacto para ver el detalle.</p></aside></div>
</main>
<script>
{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ST={nuevo:'Nuevo',contactado:'Contactado',presupuesto:'Presupuesto enviado',cerrado:'Cerrado',descartado:'Descartado'};
let L=[],estado='abiertos',sel=null;
const when=iso=>{const d=new Date(iso);return d.toLocaleDateString('es-ES',{day:'numeric',month:'short'})+' · '+d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'})};
const load=async()=>{const r=await fetch('/api/leads');if(r.status===401){location.reload();return}L=(await r.json()).leads||[];render()};
const render=()=>{
 const m=new Date();const mes=L.filter(x=>{const d=new Date(x.creado);return d.getMonth()===m.getMonth()&&d.getFullYear()===m.getFullYear()}).length;
 $('#k1').textContent=L.filter(x=>x.estado==='nuevo').length;$('#k2').textContent=mes;$('#k3').textContent=L.filter(x=>x.estado==='presupuesto').length;$('#k4').textContent=L.length;
 const tipos=[...new Set(L.map(x=>x.tipo).filter(Boolean))].sort();const ft=$('#ft');const cur=ft.value;
 ft.innerHTML='<option value="">Todos los tipos</option>'+tipos.map(t=>'<option'+(t===cur?' selected':'')+'>'+esc(t)+'</option>').join('');
 const cnt=k=>k==='abiertos'?L.filter(x=>!['cerrado','descartado'].includes(x.estado)).length:k==='todos'?L.length:L.filter(x=>x.estado===k).length;
 $('#tabs').innerHTML=[['abiertos','Abiertos'],...Object.entries(ST),['todos','Todos']].map(([k,l])=>'<button data-k="'+k+'" aria-pressed="'+(k===estado)+'">'+esc(l)+'<span>'+cnt(k)+'</span></button>').join('');
 const q=$('#q').value.trim().toLowerCase();
 const list=L.filter(x=>(estado==='todos'||(estado==='abiertos'?!['cerrado','descartado'].includes(x.estado):x.estado===estado))&&(!ft.value||x.tipo===ft.value)&&(!q||[x.nombre,x.email,x.telefono,x.tipo,x.mensaje,x.lugar,x.notas].join(' ').toLowerCase().includes(q)));
 $('#list').innerHTML=list.length?list.map(x=>'<button class="row" data-id="'+x.id+'" aria-current="'+(sel===x.id)+'"><span class="dot d-'+x.estado+'"></span><span><b>'+esc(x.nombre)+'</b><small>'+esc(x.mensaje)+'</small></span><span class="c3"><b style="font-weight:600">'+esc(x.tipo||'—')+'</b><small>'+esc([x.fecha,x.lugar].filter(Boolean).join(' · ')||'Sin fecha')+'</small></span><span class="c4"><small>'+when(x.creado)+'</small></span><span><span class="pill st-'+x.estado+'">'+esc(ST[x.estado]||x.estado)+'</span></span></button>').join(''):'<p class="empty">'+(L.length?'No hay contactos con este filtro.':'Todavía no ha llegado ningún contacto desde la web.')+'</p>';
 if(sel)detail(sel);
};
const detail=id=>{
 const x=L.find(y=>y.id===id);if(!x)return;sel=id;
 const tel=(x.telefono||'').replace(/[^0-9+]/g,'');
 const wa=tel?'https://wa.me/'+(tel.startsWith('+')?tel.slice(1):(tel.length===9?'34'+tel:tel))+'?text='+encodeURIComponent('Hola '+x.nombre+', soy Daniel Salavera. Gracias por escribirme sobre tu proyecto ('+(x.tipo||'')+').'):'';
 const ml=x.email?'mailto:'+x.email+'?subject='+encodeURIComponent('Tu proyecto · SALAVERA')+'&body='+encodeURIComponent('Hola '+x.nombre+',\\n\\nGracias por escribirme sobre tu proyecto.\\n\\nDaniel Salavera'):'';
 $('#det').innerHTML='<span class="kicker">'+esc(x.tipo||'Contacto')+'</span><h2 style="font-size:28px;margin:8px 0 4px">'+esc(x.nombre)+'</h2><small style="color:var(--soft)">Recibido el '+when(x.creado)+(x.canal?' · eligió '+esc(x.canal):'')+'</small>'
 +'<dl><dt>Email</dt><dd>'+esc(x.email||'—')+'</dd><dt>Teléfono</dt><dd>'+esc(x.telefono||'—')+'</dd><dt>Fecha</dt><dd>'+esc(x.fecha||'—')+'</dd><dt>Lugar</dt><dd>'+esc(x.lugar||'—')+'</dd><dt>Presupuesto</dt><dd>'+esc(x.presupuesto||'Prefiere hablarlo')+'</dd></dl>'
 +'<p class="msg">'+esc(x.mensaje)+'</p>'
 +'<div class="acts">'+(wa?'<a class="btn solid sm" target="_blank" rel="noopener" href="'+esc(wa)+'">Responder por WhatsApp</a>':'')+(ml?'<a class="btn sm" href="'+esc(ml)+'">Responder por email</a>':'')+'</div>'
 +'<label style="display:grid;gap:8px;font-weight:700;margin-bottom:12px">Estado<select id="dst">'+Object.entries(ST).map(([k,l])=>'<option value="'+k+'"'+(k===x.estado?' selected':'')+'>'+l+'</option>').join('')+'</select></label>'
 +'<label style="display:grid;gap:8px;font-weight:700">Notas internas<textarea id="dno" placeholder="Llamada pendiente, presupuesto enviado el…">'+esc(x.notas||'')+'</textarea></label><p class="saved" id="sv"></p>';
 document.querySelectorAll('.row').forEach(r=>r.setAttribute('aria-current',+r.dataset.id===id));
 const save=async body=>{$('#sv').textContent='Guardando…';const r=await fetch('/api/leads/'+id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(body)});if(r.ok){Object.assign(x,body);$('#sv').textContent='Guardado';if(body.estado)render()}else $('#sv').textContent='No se ha podido guardar'};
 $('#dst').onchange=e=>save({estado:e.target.value});
 let t;$('#dno').oninput=e=>{clearTimeout(t);t=setTimeout(()=>save({notas:e.target.value}),700)};
};
$('#list').addEventListener('click',e=>{const r=e.target.closest('.row');if(r)detail(+r.dataset.id)});
$('#tabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b){estado=b.dataset.k;render()}});
$('#q').addEventListener('input',render);$('#ft').addEventListener('change',render);
$('#csv').addEventListener('click',()=>{const cols=['creado','nombre','email','telefono','tipo','fecha','lugar','presupuesto','mensaje','estado','notas'];const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const csv=[cols.join(';'),...L.map(x=>cols.map(c=>q(x[c])).join(';'))].join('\\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\\ufeff'+csv],{type:'text/csv'}));a.download='contactos-salavera.csv';a.click()});
load();setInterval(load,60000);
}
</script>`;
}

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
    const ap = await agendaPublica(req, env, p); if (ap) return ap;
    const cp = await capPublic(req, env, p); if (cp) return cp;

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
      if (await loginBloqueado(req, env)) return json({ ok: false, error: 'Demasiados intentos. Espera 15 minutos.' }, 429, cors(req));
      if (!env.PANEL_PASSWORD || !same(String(d.password || ''), env.PANEL_PASSWORD)) { await loginFallo(req, env); return json({ ok: false, error: 'Contraseña incorrecta' }, 401, cors(req)); }
      const exp = Date.now() + 1000 * 60 * 60 * 24 * 30;
      return json({ ok: true, token: exp + '.' + await sign(env.PANEL_PASSWORD, 'panel:' + exp) }, 200, cors(req));
    }
    if ((p.startsWith('/api/leads') || p.startsWith('/api/presupuestos') || p.startsWith('/api/facturas') || p.startsWith('/api/reuniones') || p.startsWith('/api/captacion/admin')) && req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    // Login del panel
    if (p === '/login' && req.method === 'POST') {
      const f = await req.formData();
      const pw = String(f.get('password') || '');
      await new Promise(r => setTimeout(r, 400));
      if (await loginBloqueado(req, env)) return new Response(page(loginHTML('Demasiados intentos. Espera 15 minutos.')), { status: 429, headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (!env.PANEL_PASSWORD || !same(pw, env.PANEL_PASSWORD)) { await loginFallo(req, env); return new Response(page(loginHTML('Contraseña incorrecta.')), { status: 401, headers: { 'content-type': 'text/html; charset=utf-8' } }); }
      const exp = Date.now() + 1000 * 60 * 60 * 24 * 30;
      const val = exp + '.' + await sign(env.PANEL_PASSWORD, 'panel:' + exp);
      return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': `slvr=${encodeURIComponent(val)}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict` } });
    }
    if (p === '/logout') return new Response(null, { status: 303, headers: { location: '/', 'set-cookie': 'slvr=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict' } });

    const ok = await authed(req, env);
    if (p === '/') return new Response(page(ok ? panelHTML() : loginHTML(env.PANEL_PASSWORD ? '' : 'Falta configurar la contraseña del panel (PANEL_PASSWORD).')), { headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    if (!ok) return json({ ok: false, error: 'No autorizado' }, 401, cors(req));

    // API privada
    const cpp = await capPrivate(req, env, p, url); if (cpp) return cpp;
    if (p === '/api/leads' && req.method === 'GET') {
      const { results } = await (await capdb(env)).prepare("SELECT l.*, (SELECT p.total FROM presupuestos p WHERE p.lead_id=l.id AND p.estado IN ('enviado','aceptado','rechazado') ORDER BY p.creado DESC LIMIT 1) enviado_total FROM leads l WHERE l.priv_estado IS NULL ORDER BY l.creado DESC LIMIT 2000").all();
      return json({ ok: true, leads: results }, 200, cors(req));
    }
    const m = p.match(/^\/api\/leads\/(\d+)$/);
    if (m && req.method === 'PATCH') return capPatchLead(req, env, +m[1]);

    // Presupuestos
    // La fecha de aceptación la pone el servidor y ya no se quita: un presupuesto aceptado alguna vez queda protegido aunque cambie de estado
    const pres = (d, old) => {
      const dd = d.datos && typeof d.datos === 'object' ? { ...d.datos } : {}; delete dd.aceptado_en;
      const desde = old && presAceptado(old); if (desde || d.estado === 'aceptado') dd.aceptado_en = desde || new Date().toISOString();
      if (desde && !d.lead_id) d.lead_id = old.lead_id;
      const datos = JSON.stringify(dd);
      if (datos.length > 900000) return null;
      return [clip(d.num, 40), clip(d.cliente, 160), clip(d.titulo, 200), ESTADOS_P.includes(d.estado) ? d.estado : 'borrador', Number(d.total) || 0, d.lead_id ? +d.lead_id : null, datos];
    };
    if (p === '/api/presupuestos' && req.method === 'GET') {
      const { results } = await (await capdb(env)).prepare("SELECT id,creado,actualizado,num,cliente,titulo,estado,total,lead_id FROM presupuestos WHERE IFNULL(lead_id,0) NOT IN (SELECT id FROM leads WHERE priv_estado='bloqueado') ORDER BY creado DESC LIMIT 2000").all();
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
    if (mp) { const D0 = await capdb(env), g = await privGuard(D0, (await D0.prepare('SELECT lead_id FROM presupuestos WHERE id=?').bind(+mp[1]).first())?.lead_id); if (g) return json({ ok: false, error: g }, 423, cors(req)); }
    if (mp && req.method === 'GET') {
      const row = await (await db(env)).prepare('SELECT * FROM presupuestos WHERE id=?').bind(+mp[1]).first();
      if (!row) return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
      try { row.datos = JSON.parse(row.datos || '{}'); } catch { row.datos = {}; }
      return json({ ok: true, presupuesto: row }, 200, cors(req));
    }
    if (mp && req.method === 'PUT') {
      let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
      const old = await (await db(env)).prepare('SELECT estado,lead_id,actualizado,creado,datos FROM presupuestos WHERE id=?').bind(+mp[1]).first();
      if (!old) return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
      const v = pres(d, old); if (!v) return json({ ok: false, error: 'El presupuesto es demasiado grande (revisa el logo)' }, 413, cors(req));
      await (await db(env)).prepare('UPDATE presupuestos SET actualizado=?,num=?,cliente=?,titulo=?,estado=?,total=?,lead_id=?,datos=? WHERE id=?').bind(new Date().toISOString(), ...v, +mp[1]).run();
      return json({ ok: true }, 200, cors(req));
    }
    if (mp && req.method === 'DELETE') {
      const row = await (await db(env)).prepare('SELECT estado,actualizado,creado,datos FROM presupuestos WHERE id=?').bind(+mp[1]).first();
      if (row && presAceptado(row)) return json({ ok: false, error: 'Este presupuesto se aceptó y no se puede eliminar. Si ya no sigue adelante, márcalo como rechazado.' }, 409, cors(req));
      if (await (await db(env)).prepare("SELECT id FROM facturas WHERE presupuesto_id=? AND estado<>'borrador' LIMIT 1").bind(+mp[1]).first()) return json({ ok: false, error: 'Este presupuesto tiene una factura emitida y no se puede eliminar.' }, 409, cors(req));
      await (await db(env)).prepare("DELETE FROM presupuestos WHERE id=? AND estado<>'aceptado'").bind(+mp[1]).run();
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

// ================== CAPTACIÓN ==================
// Módulo de captación: leads del cuestionario /descubre, puntuación, diagnóstico,
// actividad, reuniones, eventos de embudo y configuración. Reutiliza la tabla `leads`
// (la misma de Contactos) para no duplicar contactos.

const CAP_VERSION = 7;
const REU_COLS = ['gcal_id', 'gcal_link', 'meet', 'invitado', 'respuesta', 'ip_hash'];
const ETAPAS = ['nuevo', 'pendiente', 'contactado', 'reunion_agendada', 'reunion_realizada', 'presupuesto_enviado', 'negociacion', 'ganado', 'perdido', 'seguimiento'];
const ETAPA_A_ESTADO = { nuevo: 'nuevo', pendiente: 'nuevo', contactado: 'contactado', reunion_agendada: 'contactado', reunion_realizada: 'contactado', seguimiento: 'contactado', presupuesto_enviado: 'presupuesto', negociacion: 'presupuesto', ganado: 'cerrado', perdido: 'descartado' };
const ESTADO_A_ETAPA = { nuevo: 'nuevo', contactado: 'contactado', presupuesto: 'presupuesto_enviado', cerrado: 'ganado', descartado: 'perdido' };
const EVENTOS = ['PageView', 'ViewContent', 'QuizStart', 'QuizProgress', 'QuizComplete', 'Lead', 'QualifiedLead', 'Schedule'];
const LEAD_COLS = [
  ['etapa', 'TEXT'], ['empresa', 'TEXT'], ['instagram', 'TEXT'], ['web_url', 'TEXT'], ['pref_contacto', 'TEXT'],
  ['sector', 'TEXT'], ['landing', 'TEXT'], ['formulario', 'TEXT'], ['respuestas', 'TEXT'], ['diagnostico', 'TEXT'],
  ['puntuacion', 'INTEGER'], ['puntos_motivos', 'TEXT'], ['prioridad', 'TEXT'], ['utm', 'TEXT'],
  ['consent_privacidad', 'INTEGER'], ['consent_comercial', 'INTEGER'], ['consent_ts', 'TEXT'], ['consent_texto', 'TEXT'],
  ['ip_hash', 'TEXT'], ['idem', 'TEXT'], ['idem_prev', 'TEXT'], ['proximo_seguimiento', 'TEXT'], ['motivo_perdida', 'TEXT'],
  ['archivado', 'INTEGER DEFAULT 0'], ['es_cliente', 'INTEGER DEFAULT 0'], ['cliente_desde', 'TEXT'], ['valor_estimado', 'REAL'], ['diag_token', 'TEXT'],
  ['relacion', 'TEXT'], ['valor_manual', 'INTEGER DEFAULT 0'],
  ['priv_estado', 'TEXT'], ['priv_motivo', 'TEXT'], ['priv_desde', 'TEXT'], ['bloqueo_revision', 'TEXT'], ['consent_com_baja', 'TEXT'],
  ['papelera', 'TEXT'], ['clase', 'TEXT']
];
const CAP_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS cap_meta (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS cap_actividad (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER NOT NULL, creado TEXT NOT NULL, tipo TEXT NOT NULL, texto TEXT, meta TEXT)`,
  `CREATE INDEX IF NOT EXISTS cap_act_lead ON cap_actividad(lead_id)`,
  `CREATE TABLE IF NOT EXISTS cap_eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, creado TEXT NOT NULL, sesion TEXT, landing TEXT, evento TEXT, paso TEXT, utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, utm_content TEXT, canal TEXT)`,
  `CREATE INDEX IF NOT EXISTS cap_ev_fecha ON cap_eventos(creado)`,
  `CREATE TABLE IF NOT EXISTS cap_reuniones (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER, creado TEXT NOT NULL, actualizado TEXT, inicio TEXT, duracion INTEGER DEFAULT 30, formato TEXT, lugar TEXT, notas TEXT, estado TEXT NOT NULL DEFAULT 'solicitada', preferencia TEXT)`,
  `CREATE TABLE IF NOT EXISTS cap_config (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS cap_priv_solicitudes (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER, tipo TEXT NOT NULL, canal TEXT, recibida TEXT NOT NULL, vence TEXT, estado TEXT NOT NULL DEFAULT 'recibida', detalle TEXT, resolucion TEXT, resuelta_en TEXT, creado TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS cap_priv_registro (id INTEGER PRIMARY KEY AUTOINCREMENT, creado TEXT NOT NULL, lead_id INTEGER, solicitud_id INTEGER, accion TEXT NOT NULL, detalle TEXT)`
];

let capReady = false;
async function capdb(env) {
  const d = await db(env);
  if (capReady) return d;
  await d.batch(CAP_SCHEMA.map(s => d.prepare(s)));
  const row = await d.prepare("SELECT v FROM cap_meta WHERE k='version'").first();
  if (!row || +row.v < CAP_VERSION) {
    // Solo las columnas que faltan y en una sola operación: o se añaden todas o ninguna
    const hay = new Set((await d.prepare('PRAGMA table_info(leads)').all()).results.map(x => x.name));
    const faltan = LEAD_COLS.filter(([c]) => !hay.has(c));
    if (faltan.length) await d.batch(faltan.map(([c, t]) => d.prepare(`ALTER TABLE leads ADD COLUMN ${c} ${t}`)));
    const hayR = new Set((await d.prepare('PRAGMA table_info(cap_reuniones)').all()).results.map(x => x.name)), faltanR = REU_COLS.filter(c => !hayR.has(c));
    if (faltanR.length) await d.batch(faltanR.map(c => d.prepare(`ALTER TABLE cap_reuniones ADD COLUMN ${c} TEXT`)));
    try { await d.prepare('CREATE INDEX IF NOT EXISTS leads_idem ON leads(idem)').run(); } catch (e) {}
    try { await d.prepare('CREATE INDEX IF NOT EXISTS leads_email ON leads(email)').run(); } catch (e) {}
    // Contactos anteriores del cuestionario: completa la modalidad y corrige la estimación del tramo ambiguo
    const { results: viejos } = await d.prepare('SELECT id, respuestas FROM leads WHERE respuestas IS NOT NULL AND relacion IS NULL').all();
    for (const v of viejos) { let R = {}; try { R = normalizar(JSON.parse(v.respuestas) || {}); } catch (e) { continue; } await d.prepare('UPDATE leads SET relacion=?, valor_estimado=? WHERE id=?').bind(val(R, 'relacion') || 'contratacion', valorAuto(R), v.id).run(); }
    await d.prepare("INSERT OR REPLACE INTO cap_meta (k,v) VALUES ('version',?)").bind(String(CAP_VERSION)).run();
  }
  capReady = true;
  return d;
}

// ---------- Puntuación (0-100), configurable ----------
const URG_F = { 'ya': 1, '2-semanas': 0.9, 'fecha': 0.8, 'mes': 0.7, '3-meses': 0.4, 'valorando': 0.2 };
const SERV_CORE = ['foto', 'audiovisual', 'videoclip', 'contenido-redes', 'gestion-redes', 'campanas', 'edicion', 'dop', 'web-branding', 'integral', 'grabacion', 'eventos', 'viajes', 'marcas', 'youtube', 'vertical'];
// Estimación automática: punto medio del tramo declarado (en el tramo abierto, su mínimo). Es editable en la ficha.
const RANGO_VALOR = { 'menos-500': 350, '500-1000': 750, '1000-2000': 1500, '2000-3500': 2750, '3500-5000': 4250, '5000-10000': 7500, 'mas-10000': 10000 };
const PRESU_L = { 'menos-500': 'Menos de 500 €', '500-1000': 'Entre 500 y 1.000 €', '1000-2000': 'Entre 1.000 y 2.000 €', '2000-3500': 'Entre 2.000 y 3.500 €', '3500-5000': 'Entre 3.500 y 5.000 €', '5000-10000': 'Entre 5.000 y 10.000 €', 'mas-10000': 'Más de 10.000 €', asesoramiento: 'Necesito asesoramiento' };
const RELACIONES = { contratacion: 'Contratación profesional', colaboracion: 'Colaboración creativa', mixta: 'Colaboración mixta' };
const COLAB_DEF = `En Salavera también desarrollamos proyectos creativos en colaboración con artistas y creadores de contenido. Valoramos cada propuesta individualmente según su potencial creativo, afinidad con nuestro estilo, alcance, disponibilidad y beneficio para ambas partes.

La presentación de una propuesta no garantiza su aceptación. Las condiciones, entregables, publicaciones, costes y derechos de uso se acordarán previamente.

Cuando exista una campaña comercial de una marca o una necesidad recurrente de producción, se valorará mediante una propuesta económica personalizada.`;
async function getColab(d) { const r = await d.prepare("SELECT v FROM cap_config WHERE k='colab_texto'").first().catch(() => null); return (r && r.v) || COLAB_DEF; }
// Valor estimado: las colaboraciones sin remuneración no computan como facturación potencial
const valorAuto = R => val(R, 'relacion') === 'colaboracion' ? null : (RANGO_VALOR[val(R, 'presupuesto')] || null);
// Respuestas antiguas con el tramo ambiguo «mas-5000»: se corrigen según el texto que vio la persona
function normalizar(R) {
  const p = R.presupuesto; if (p && p.v === 'mas-5000') { p.v = /3\.?500/.test(String(p.l)) ? '3500-5000' : '5000-10000'; }
  if (!RELACIONES[val(R, 'relacion')]) delete R.relacion;
  if (val(R, 'relacion') === 'colaboracion') delete R.presupuesto;
  return R;
}
const telValido = t => { const n = String(t || '').replace(/\D/g, '').length; return n >= 9 && n <= 15; };

const val = (r, k) => { const a = r && r[k]; return a == null ? null : (typeof a === 'object' && !Array.isArray(a) ? a.v : a); };
const vals = (r, k) => { const a = val(r, k); return Array.isArray(a) ? a : a == null || a === '' ? [] : [a]; };
const lbl = (r, k) => { const a = r && r[k]; if (!a) return ''; if (typeof a === 'object' && !Array.isArray(a)) return Array.isArray(a.l) ? a.l.join(', ') : (a.l || a.v || ''); return Array.isArray(a) ? a.join(', ') : String(a); };

// Puntuación v2 (0-100): seis criterios con pesos configurables por sector.
const CRITERIOS = { valor: 'Valor económico', rentabilidad: 'Rentabilidad potencial', recurrencia: 'Recurrencia', urgencia: 'Urgencia', capacidad: 'Capacidad de contratación', encaje: 'Encaje con nuestros servicios' };
const PESOS_SECTOR_DEF = {
  general: { valor: 30, rentabilidad: 15, recurrencia: 15, urgencia: 15, capacidad: 15, encaje: 10 },
  restaurante: { valor: 25, rentabilidad: 15, recurrencia: 20, urgencia: 15, capacidad: 15, encaje: 10 },
  artista: { valor: 30, rentabilidad: 20, recurrencia: 5, urgencia: 15, capacidad: 20, encaje: 10 },
  empresa: { valor: 30, rentabilidad: 15, recurrencia: 15, urgencia: 15, capacidad: 15, encaje: 10 },
  'marca-personal': { valor: 25, rentabilidad: 15, recurrencia: 15, urgencia: 15, capacidad: 20, encaje: 10 },
  creador: { valor: 25, rentabilidad: 20, recurrencia: 15, urgencia: 10, capacidad: 20, encaje: 10 },
  evento: { valor: 35, rentabilidad: 15, recurrencia: 5, urgencia: 25, capacidad: 10, encaje: 10 },
  boda: { valor: 35, rentabilidad: 15, recurrencia: 0, urgencia: 30, capacidad: 10, encaje: 10 }
};
const SECTOR_PESOS = s => ({ agencia: 'empresa', otro: 'general' }[s] || (PESOS_SECTOR_DEF[s] ? s : 'general'));
const PESOS_DEF = PESOS_SECTOR_DEF.general;
const TIER = { 'menos-500': 0, '500-1000': 1, '1000-2000': 2, '2000-3500': 3, '3500-5000': 4, '5000-10000': 5, 'mas-10000': 5 };
const budgetTier = r => TIER[val(r, 'presupuesto')] ?? -1;
const HIGH_MARGIN = ['videoclip', 'audiovisual', 'dop', 'integral', 'campanas', 'marcas', 'grabacion', 'youtube'];
const esRecurrente = r => ['mensual', 'campana'].includes(val(r, 'colaboracion')) || ['semanal', 'mensual-varias'].includes(val(r, 'frecuencia_c'));
const clamp01 = x => Math.max(0, Math.min(1, x));

function puntuar(r, c, pesosAll) {
  const sector = val(r, 'sector') || 'otro';
  const key = SECTOR_PESOS(sector);
  const P = { ...PESOS_SECTOR_DEF[key], ...((pesosAll || {})[key] || {}) };
  const serv = vals(r, 'servicios').filter(s => !['asesoramiento', 'nada'].includes(s));
  const tier = budgetTier(r), rec = esRecurrente(r), rel = val(r, 'relacion');
  const pres = lbl(r, 'presupuesto');
  const m = [];
  const add = (k, f, t) => { const p = Math.round(P[k] * clamp01(f)); m.push({ k: CRITERIOS[k], p, max: P[k], t }); return p; };
  // Valor económico: valor estimado del encargo (si es recurrente, cuatro meses)
  let v = RANGO_VALOR[val(r, 'presupuesto')] || 0; if (rec) v *= 4; if (rel === 'colaboracion') v = 0; else if (rel === 'mixta') v *= 0.6;
  const sv = add('valor', v ? Math.sqrt(v / 10000) : rel === 'colaboracion' ? 0 : 0.15, rel === 'colaboracion' ? 'Colaboración sin remuneración: no computa' : pres ? pres + (rec ? ' · recurrente' : '') + (rel === 'mixta' ? ' · solo la parte contratada' : '') : 'Sin presupuesto indicado');
  // Rentabilidad potencial: presupuesto frente al alcance pedido
  let scope = serv.length + ({ '13-30': 2, '30+': 3 }[val(r, 'volumen')] || 0);
  let fr = ([0.2, 0.4, 0.6, 0.8, 0.9, 1][tier] ?? 0.4) - Math.max(0, scope - 2) * 0.1 + (serv.some(s => HIGH_MARGIN.includes(s)) ? 0.1 : 0);
  if (rel === 'colaboracion') fr = 0.1;
  const sr = add('rentabilidad', fr, rel === 'colaboracion' ? 'Colaboración sin remuneración' : scope > 2 && tier <= 1 ? 'Mucho alcance para el presupuesto' : tier >= 3 ? 'Presupuesto holgado para lo que pide' : 'Ajustada al alcance');
  // Recurrencia
  const colab = val(r, 'colaboracion'), fc = val(r, 'frecuencia_c');
  let fq = rec ? (fc === 'mensual-varias' ? 0.85 : 1) : { puntual: 0.3, proyecto: 0.5, integral: 0.6, 'no-claro': 0.4 }[colab || fc] ?? 0.35;
  if (sector === 'boda') fq = 0.1;
  const loc = val(r, 'locales'); if (loc && loc !== '1' && loc !== 'apertura') fq += 0.1;
  const sq = add('recurrencia', fq, lbl(r, 'colaboracion') || lbl(r, 'frecuencia_c') || (sector === 'boda' ? 'Encargo único' : sector === 'evento' ? 'Encargo puntual' : 'Sin definir'));
  // Urgencia
  const su = add('urgencia', URG_F[val(r, 'inicio')] ?? 0.4, lbl(r, 'inicio') || 'Sin fecha');
  // Capacidad de contratación
  let fcap = [0.25, 0.45, 0.65, 0.8, 0.9, 1][tier] ?? 0.45;
  if (rel === 'colaboracion') fcap = 0.1; else if (rel === 'mixta') fcap *= 0.7;
  fcap += { sello: 0.15, consolidado: 0.1, empezando: -0.1 }[val(r, 'trayectoria')] || 0;
  fcap += { '500k+': 0.15, '100-500k': 0.1 }[val(r, 'audiencia')] || 0;
  if (loc && loc !== '1' && loc !== 'apertura') fcap += 0.1;
  if (c.email && c.telefono) fcap += 0.05;
  const sc = add('capacidad', fcap, [rel === 'colaboracion' ? 'Propuesta de colaboración' : pres ? 'Presupuesto ' + pres.toLowerCase() : 'Sin presupuesto', lbl(r, 'trayectoria'), lbl(r, 'audiencia') ? 'audiencia ' + lbl(r, 'audiencia') : ''].filter(Boolean).join(' · '));
  // Encaje con nuestros servicios
  const core = serv.filter(s => SERV_CORE.includes(s)).length;
  const se = add('encaje', serv.length ? (core ? 1 : 0.6) : (sector === 'artista' ? 1 : 0.4), serv.length ? `${serv.length} servicio${serv.length > 1 ? 's' : ''} de nuestro catálogo` : 'Sin servicio concreto');
  const total = Math.max(0, Math.min(100, sv + sr + sq + su + sc + se));
  const prioridad = total >= 80 ? 'maxima' : total >= 60 ? 'alta' : total >= 40 ? 'seguimiento' : 'baja';
  return { total, prioridad, motivos: m, sector: key };
}

// ---------- Diagnóstico por reglas (sin APIs de pago) ----------
const SECTOR_TXT = { restaurante: 'restaurante o negocio gastronómico', empresa: 'empresa o negocio', artista: 'proyecto musical', 'marca-personal': 'marca personal', creador: 'proyecto de creador de contenido', agencia: 'agencia o productora', evento: 'evento', boda: 'boda', otro: 'proyecto' };
const SERV_TXT = { foto: 'Fotografía profesional', audiovisual: 'Producción audiovisual', videoclip: 'Videoclip musical', 'contenido-redes': 'Contenido para redes sociales', 'gestion-redes': 'Gestión mensual de redes sociales', campanas: 'Campaña publicitaria', edicion: 'Edición y postproducción', dop: 'Dirección de fotografía', 'web-branding': 'Diseño web y branding', integral: 'Producción integral', asesoramiento: 'Sesión de asesoramiento', grabacion: 'Grabación de vídeo', youtube: 'Vídeos para YouTube', vertical: 'Contenido vertical', eventos: 'Acompañamiento a eventos', viajes: 'Viajes y trabajos fuera', marcas: 'Campañas con marcas' };
const VIDEOCLIP_TIPO = { cinematografico: 'Videoclip cinematográfico', narrativo: 'Videoclip narrativo', performance: 'Performance', visualizer: 'Visualizer', live: 'Live session', vertical: 'Videoclip vertical', teaser: 'Teaser', campana: 'Campaña de lanzamiento completa' };

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mes = s => { const m = /^(\d{4})-(\d{2})/.exec(s || ''); return m ? MESES[+m[2] - 1] + ' de ' + m[1] : (s || ''); };
const PROD_TXT = { localizacion: 'localización', actores: 'actores o figuración', estilismo: 'estilismo', maquillaje: 'maquillaje', atrezzo: 'coches o atrezo', drone: 'planos con dron', making: 'making of', fotos: 'fotos para la portada' };
function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

// diagnosticar() vive en diag.src.js (v2, con contenido editable)

async function ipHash(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'local';
  const h = await crypto.subtle.digest('SHA-256', enc.encode(ip + '|' + (env.PANEL_PASSWORD || 'slvr')));
  return [...new Uint8Array(h)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}
const okEmail = s => /^[^\s@]{1,80}@[^\s@]{1,120}\.[a-z]{2,}$/i.test(s);
function cleanAnswers(a) {
  // Solo claves y valores sencillos, con límite de tamaño (los enlaces privados se guardan solo aquí)
  const out = {};
  if (!a || typeof a !== 'object') return out;
  for (const [k, v] of Object.entries(a).slice(0, 60)) {
    if (!/^[a-z0-9_]{1,40}$/.test(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const vv = Array.isArray(v.v) ? v.v.slice(0, 15).map(x => clip(x, 60)) : clip(v.v, 600);
      const ll = Array.isArray(v.l) ? v.l.slice(0, 15).map(x => clip(x, 120)) : clip(v.l, 600);
      out[k] = { v: vv, l: ll, q: clip(v.q, 160) };
    } else out[k] = { v: clip(v, 600), l: clip(v, 600), q: '' };
  }
  return out;
}
async function logAct(d, lead_id, tipo, texto, meta) {
  await d.prepare('INSERT INTO cap_actividad (lead_id,creado,tipo,texto,meta) VALUES (?,?,?,?,?)').bind(lead_id, new Date().toISOString(), tipo, clip(texto, 2000), meta ? JSON.stringify(meta).slice(0, 4000) : null).run();
}
async function getPesos(d) {
  const row = await d.prepare("SELECT v FROM cap_config WHERE k='pesos_sector'").first();
  try { return JSON.parse(row?.v || '{}'); } catch { return {}; }
}
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'referrer', 'landing_url'];

// Rutas públicas de captación. Devuelve Response o null.
async function capPublic(req, env, p) {
  if (!p.startsWith('/api/captacion/') || p.startsWith('/api/captacion/admin')) return null;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  if (req.method === 'GET') return capPublicGet(req, env, p);
  if (req.method !== 'POST') return json({ ok: false }, 405, cors(req));
  let d; try { d = await req.json(); } catch { return json({ ok: false, error: 'Datos no válidos' }, 400, cors(req)); }
  const D = await capdb(env);
  const now = new Date().toISOString();

  if (p === '/api/captacion/evento') {
    if (!EVENTOS.includes(d.evento)) return json({ ok: false }, 400, cors(req));
    const ses = clip(d.sesion, 40);
    if (!/^[a-z0-9-]{8,40}$/i.test(ses)) return json({ ok: false }, 400, cors(req));
    const n = await D.prepare('SELECT COUNT(*) n FROM cap_eventos WHERE sesion=?').bind(ses).first();
    if ((n?.n || 0) > 300) return json({ ok: true }, 200, cors(req)); // límite por sesión
    if (d.evento === 'QuizProgress' || d.evento === 'QuizStart' || d.evento === 'PageView') {
      const dup = await D.prepare("SELECT id FROM cap_eventos WHERE sesion=? AND evento=? AND IFNULL(paso,'')=? LIMIT 1").bind(ses, d.evento, clip(d.paso, 40)).first();
      if (dup) return json({ ok: true, dup: true }, 200, cors(req));
    }
    const u = d.utm || {};
    await D.prepare('INSERT INTO cap_eventos (creado,sesion,landing,evento,paso,utm_source,utm_medium,utm_campaign,utm_content,canal) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(now, ses, clip(d.landing, 40), d.evento, clip(d.paso, 40), clip(u.utm_source, 80), clip(u.utm_medium, 80), clip(u.utm_campaign, 120), clip(u.utm_content, 120), clip(d.canal, 40)).run();
    return json({ ok: true }, 200, cors(req));
  }

  if (p === '/api/captacion/lead') {
    if (d.web_hp) return json({ ok: true, diagnostico: null }, 200, cors(req)); // trampa para bots
    if (+d.t_ms && +d.t_ms < 4000) return json({ ok: false, error: 'Envío demasiado rápido. Inténtalo de nuevo.' }, 429, cors(req));
    const c = d.contacto || {};
    const C = { nombre: clip(c.nombre, 120), empresa: clip(c.empresa, 160), email: clip(c.email, 160).toLowerCase(), telefono: clip(c.telefono, 40), instagram: clip(c.instagram, 120), web_url: clip(c.web_url, 200), pref_contacto: clip(c.pref_contacto, 40), mensaje: clip(c.mensaje, 4000) };
    if (!C.nombre) return json({ ok: false, error: 'Falta tu nombre' }, 400, cors(req));
    if (!C.email && !C.telefono) return json({ ok: false, error: 'Necesitamos un email o un teléfono para enviarte el diagnóstico' }, 400, cors(req));
    if (C.email && !okEmail(C.email)) return json({ ok: false, error: 'Revisa el email' }, 400, cors(req));
    const digitos = C.telefono.replace(/\D/g, '').length;
    if (C.telefono && (digitos < 9 || digitos > 15)) return json({ ok: false, error: 'Revisa el teléfono' }, 400, cors(req));
    // Método de contacto coherente con los datos: WhatsApp y llamada necesitan teléfono; email necesita correo
    const pref = String(C.pref_contacto || '').toLowerCase();
    if (['whatsapp', 'llamada'].includes(pref) && !C.telefono) return json({ ok: false, error: 'Para contactarte por ' + (pref === 'whatsapp' ? 'WhatsApp' : 'llamada') + ' necesitamos un teléfono válido' }, 400, cors(req));
    if (pref === 'email' && !C.email) return json({ ok: false, error: 'Para contactarte por email necesitamos un correo válido' }, 400, cors(req));
    C.pref_contacto = ['whatsapp', 'llamada', 'email'].includes(pref) ? pref : (C.telefono ? 'whatsapp' : 'email');
    if (!d.consent_privacidad) return json({ ok: false, error: 'Falta aceptar la política de privacidad' }, 400, cors(req));
    const idem = clip(d.idem, 60);
    if (!/^[a-z0-9-]{16,60}$/i.test(idem)) return json({ ok: false, error: 'Solicitud no válida' }, 400, cors(req));
    // Doble envío accidental: misma clave → misma respuesta
    const prev = await D.prepare("SELECT id,diagnostico,respuestas,empresa,priv_estado FROM leads WHERE idem=? OR (','||IFNULL(idem_prev,'')||',') LIKE ?").bind(idem, '%,' + idem + ',%').first();
    if (prev && prev.priv_estado) return json({ ok: false, error: 'Esta solicitud ya no está disponible. Escríbenos si necesitas ayuda.' }, 410, cors(req));
    if (prev) { let dg = null, rp = {}; try { dg = JSON.parse(prev.diagnostico || 'null'); rp = JSON.parse(prev.respuestas || '{}'); } catch {} return json({ ok: true, ref: prev.id, diagnostico: diagPublico(dg, rp, prev), repetido: true }, 200, cors(req)); }
    // Límite: 5 envíos por IP y hora
    const ih = await ipHash(req, env);
    const since = new Date(Date.now() - 3600e3).toISOString();
    const n = await D.prepare('SELECT COUNT(*) n FROM leads WHERE ip_hash=? AND creado>?').bind(ih, since).first();
    if ((n?.n || 0) >= 5) return json({ ok: false, error: 'Has enviado varias solicitudes seguidas. Escríbenos por WhatsApp y te atendemos.' }, 429, cors(req));

    const R = normalizar(cleanAnswers(d.respuestas));
    const sector = clip(val(R, 'sector') || d.sector, 40);
    const sc = puntuar(R, C, await getPesos(D));
    const dg = diagnosticar(R, C, { ...await getDiagCfg(D), colab_texto: await getColab(D) });
    const utm = {}; for (const k of UTM_KEYS) if (d.utm && d.utm[k]) utm[k] = clip(d.utm[k], 300);
    const valor = valorAuto(R), relacion = val(R, 'relacion') || 'contratacion';
    const tipo = SECTOR_TXT[sector] ? SECTOR_TXT[sector].charAt(0).toUpperCase() + SECTOR_TXT[sector].slice(1) : 'Cuestionario';
    const msg = C.mensaje || `Ha completado el cuestionario de /descubre${d.landing && d.landing !== 'principal' ? '/' + clip(d.landing, 40) : ''}.`;
    const fields = {
      nombre: C.nombre, email: C.email, telefono: C.telefono, tipo, fecha: ['boda', 'evento'].includes(sector) ? fechaActo(R) || 'Sin fecha todavía' : lbl(R, 'inicio'), lugar: lbl(R, 'ubicacion'), presupuesto: lbl(R, 'presupuesto'),
      mensaje: msg, canal: C.pref_contacto, origen: 'descubre' + (d.landing ? ':' + clip(d.landing, 40) : ''), modalidad: lbl(R, 'colaboracion'),
      empresa: C.empresa, instagram: C.instagram, web_url: C.web_url, pref_contacto: C.pref_contacto, sector, landing: clip(d.landing, 40), formulario: clip(d.formulario, 40),
      respuestas: JSON.stringify(R), diagnostico: JSON.stringify(dg), puntuacion: sc.total, puntos_motivos: JSON.stringify(sc.motivos), prioridad: sc.prioridad,
      utm: JSON.stringify(utm), consent_privacidad: 1, consent_comercial: d.consent_comercial ? 1 : 0, consent_ts: now, consent_texto: clip(d.consent_texto, 600),
      ip_hash: ih, idem, relacion, valor_estimado: valor, diag_token: [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')
    };
    // Duplicados: mismo email o teléfono en un contacto abierto → se actualiza ese contacto
    let dupId = null;
    if (C.email || C.telefono) {
      const q = await D.prepare(`SELECT id, valor_manual FROM leads WHERE IFNULL(archivado,0)=0 AND priv_estado IS NULL AND estado NOT IN ('cerrado','descartado') AND ((?<>'' AND email=?) OR (?<>'' AND telefono=?)) ORDER BY creado DESC LIMIT 1`).bind(C.email, C.email, C.telefono, C.telefono).first();
      if (q) { dupId = q.id; if (q.valor_manual) delete fields.valor_estimado; }
    }
    let id;
    if (dupId) {
      const keep = ['nombre', 'email', 'telefono', 'creado', 'estado', 'notas', 'etapa'];
      const upd = Object.entries(fields).filter(([k, v]) => !keep.includes(k) && (['valor_estimado', 'presupuesto'].includes(k) || (v !== '' && v != null)));
      await D.prepare(`UPDATE leads SET ${upd.map(([k]) => k + '=?').join(',')}, idem_prev=TRIM(IFNULL(idem_prev,'')||','||IFNULL(idem,''),','), actualizado=? WHERE id=?`).bind(...upd.map(([, v]) => v), now, dupId).run();
      id = dupId;
      await logAct(D, id, 'cuestionario', 'Ha vuelto a completar el cuestionario (' + (d.landing || 'principal') + '). Se han actualizado sus respuestas y el diagnóstico.', { puntuacion: sc.total });
    } else {
      const all = { creado: now, actualizado: now, estado: 'nuevo', etapa: 'nuevo', notas: '', ...fields };
      const ks = Object.keys(all);
      const r = await D.prepare(`INSERT INTO leads (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).bind(...ks.map(k => all[k])).run();
      id = r.meta.last_row_id;
      await logAct(D, id, 'alta', 'Lead recibido desde /descubre' + (d.landing && d.landing !== 'principal' ? '/' + d.landing : '') + ` · puntuación ${sc.total}/100.`, { utm });
    }
    return json({ ok: true, ref: id, diagnostico: dg, token: fields.diag_token, cualificado: sc.total >= 60 && relacion !== 'colaboracion' }, 200, cors(req));
  }

  if (p === '/api/captacion/reunion') {
    // Solicitud de reunión desde la pantalla de resultados (requiere la clave del envío)
    const idem = clip(d.idem, 60), tk = clip(d.t, 40);
    let lead = /^[a-f0-9]{32}$/.test(tk) ? await D.prepare('SELECT id FROM leads WHERE diag_token=?').bind(tk).first()
      : /^[a-z0-9-]{16,60}$/i.test(idem) ? await D.prepare("SELECT id FROM leads WHERE idem=? OR (','||IFNULL(idem_prev,'')||',') LIKE ?").bind(idem, '%,' + idem + ',%').first() : null;
    if (lead && await privGuard(D, lead.id)) lead = null;
    if (!lead) return json({ ok: false, error: 'No encontramos tu solicitud' }, 404, cors(req));
    const n = await D.prepare("SELECT COUNT(*) n FROM cap_reuniones WHERE lead_id=? AND estado='solicitada'").bind(lead.id).first();
    if ((n?.n || 0) >= 3) return json({ ok: true }, 200, cors(req));
    if (/^llamada$/i.test(clip(d.formato, 40)) && !telValido((await D.prepare('SELECT telefono FROM leads WHERE id=?').bind(lead.id).first())?.telefono)) return json({ ok: false, error: 'Para una llamada necesitamos tu teléfono' }, 400, cors(req));
    const pref = { dia: clip(d.dia, 20), franja: clip(d.franja, 40), formato: clip(d.formato, 40) };
    await D.prepare('INSERT INTO cap_reuniones (lead_id,creado,actualizado,formato,estado,preferencia) VALUES (?,?,?,?,?,?)').bind(lead.id, now, now, pref.formato, 'solicitada', JSON.stringify(pref)).run();
    await logAct(D, lead.id, 'reunion', `Ha solicitado una reunión: ${[pref.dia, pref.franja, pref.formato].filter(Boolean).join(' · ')}.`);
    return json({ ok: true }, 200, cors(req));
  }
  return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
}

// GET públicos: diagnóstico por enlace privado y contenido publicado (sin datos comerciales)
async function capPublicGet(req, env, p) {
  const D = await capdb(env);
  const u = new URL(req.url);
  if (p === '/api/captacion/diagnostico') {
    const t = u.searchParams.get('t') || '';
    if (!/^[a-f0-9]{32}$/.test(t)) return json({ ok: false, error: 'Enlace no válido' }, 400, cors(req));
    const r = await D.prepare('SELECT id, nombre, empresa, telefono, creado, diagnostico, respuestas FROM leads WHERE diag_token=? AND IFNULL(archivado,0)=0 AND priv_estado IS NULL').bind(t).first();
    if (!r) return json({ ok: false, error: 'Este diagnóstico ya no está disponible' }, 404, cors(req));
    let dg = null, rs = {}; try { dg = JSON.parse(r.diagnostico || 'null'); rs = JSON.parse(r.respuestas || '{}'); } catch {}
    const nom = String(r.nombre || '').trim().split(/\s+/)[0]; dg = diagPublico(dg, rs, r);
    return json({ ok: true, ref: r.id, nombre: nom, cliente: r.empresa || lbl(rs, 'nombre_artistico') || nom, creado: r.creado, llamada: telValido(r.telefono), diagnostico: dg }, 200, { ...cors(req), 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });
  }
  if (p === '/api/captacion/publico' && u.searchParams.get('tipo') === 'colaboraciones') return json({ ok: true, texto: await getColab(D) }, 200, { ...cors(req), 'cache-control': 'public, max-age=60' });
  if (typeof capPublicGet2 === 'function') { const x = await capPublicGet2(req, env, p, D, u); if (x) return x; }
  return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
}

// Rutas privadas (ya autenticadas). Devuelve Response o null.
async function capPrivate(req, env, p, url) {
  { const pr = await privRutas(req, env, p, url) || await gestionRutas(req, env, p) || await agendaRutas(req, env, p); if (pr) return pr; }
  if (typeof capPrivate2 === 'function') { const x = await capPrivate2(req, env, p, url); if (x) return x; }
  const isCap = p.startsWith('/api/captacion/admin') || p.startsWith('/api/reuniones') || /^\/api\/leads\/\d+(\/actividad)?$/.test(p) && req.method !== 'PATCH';
  if (!isCap) return null;
  const D = await capdb(env);
  const now = new Date().toISOString();
  let m;

  if ((m = p.match(/^\/api\/leads\/(\d+)$/)) && req.method === 'GET') {
    const row = await D.prepare('SELECT * FROM leads WHERE id=?').bind(+m[1]).first();
    if (!row) return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
    if (PRIV_ESTADOS[row.priv_estado]) return json({ ok: false, error: await privGuard(D, row.id) }, 423, cors(req));
    for (const k of ['respuestas', 'diagnostico', 'puntos_motivos', 'utm']) { try { row[k] = JSON.parse(row[k] || 'null'); } catch { row[k] = null; } }
    const act = (await D.prepare('SELECT * FROM cap_actividad WHERE lead_id=? ORDER BY creado DESC LIMIT 200').bind(+m[1]).all()).results;
    const reu = (await D.prepare('SELECT * FROM cap_reuniones WHERE lead_id=? ORDER BY IFNULL(inicio,creado) DESC').bind(+m[1]).all()).results;
    const pre = (await D.prepare('SELECT id,num,titulo,estado,total,creado FROM presupuestos WHERE lead_id=? ORDER BY creado DESC').bind(+m[1]).all()).results;
    const fac = (await D.prepare('SELECT id,num,titulo,estado,total,creado FROM facturas WHERE lead_id=? ORDER BY creado DESC').bind(+m[1]).all()).results;
    let campana = null, tareas = [];
    try { if (row.utm && row.utm.utm_campaign) { await cap2db(env); campana = await D.prepare('SELECT id,nombre,plataforma FROM cap_campanas WHERE utm_campaign=?').bind(row.utm.utm_campaign).first(); } } catch (e) {}
    try { await cap2db(env); tareas = (await D.prepare("SELECT * FROM cap_tareas WHERE lead_id=? ORDER BY estado='hecha', vence").bind(+m[1]).all()).results; } catch (e) {}
    // Presupuesto comercial realmente enviado (módulo de Presupuestos): el último enviado o respondido
    const env1 = pre.find(x => ['enviado', 'aceptado', 'rechazado'].includes(x.estado));
    row.presupuesto_enviado = env1 ? { id: env1.id, num: env1.num, total: env1.total, estado: env1.estado } : null;
    row.valor_auto = valorAuto(normalizar(row.respuestas || {}));
    let preparacion = null; try { preparacion = prepararVenta(row); } catch (e) {}
    return json({ ok: true, lead: row, actividad: act, reuniones: reu, presupuestos: pre, facturas: fac, campana, tareas, preparacion }, 200, cors(req));
  }
  if ((m = p.match(/^\/api\/leads\/(\d+)\/actividad$/)) && req.method === 'POST') {
    let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
    { const g = await privGuard(D, +m[1]); if (g) return json({ ok: false, error: g }, 423, cors(req)); }
    const tipo = ['nota', 'llamada', 'email', 'whatsapp', 'recordatorio'].includes(d.tipo) ? d.tipo : 'nota';
    if (!clip(d.texto, 2000)) return json({ ok: false, error: 'Escribe algo' }, 400, cors(req));
    await logAct(D, +m[1], tipo, d.texto);
    return json({ ok: true }, 200, cors(req));
  }

  // Reuniones
  if (p === '/api/reuniones' && req.method === 'GET') {
    const { results } = await D.prepare('SELECT r.*, l.nombre, l.empresa, l.telefono, l.email FROM cap_reuniones r LEFT JOIN leads l ON l.id=r.lead_id WHERE l.priv_estado IS NULL AND l.papelera IS NULL ORDER BY IFNULL(r.inicio, r.creado) ASC LIMIT 1000').all();
    return json({ ok: true, reuniones: results }, 200, cors(req));
  }
  if (p === '/api/reuniones' && req.method === 'POST') {
    let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
    if (!d.lead_id || !d.inicio || isNaN(Date.parse(d.inicio))) return json({ ok: false, error: 'Indica la fecha y la hora' }, 400, cors(req));
    { const g = await privGuard(D, d.lead_id); if (g) return json({ ok: false, error: g }, 423, cors(req)); }
    if (d.invitar) { // la crea también en Google Calendar y Google envía la invitación
      const l = await D.prepare('SELECT * FROM leads WHERE id=?').bind(+d.lead_id).first(); if (!l) return json({ ok: false, error: 'Ese contacto ya no existe' }, 404, cors(req));
      if (l.email && !okEmail(l.email)) return json({ ok: false, error: 'Revisa el correo del contacto antes de invitarle' }, 400, cors(req));
      const inicio = new Date(d.inicio).toISOString(), formato = clip(d.formato, 40) || 'Videollamada';
      try { const c = await agendar(D, env, await cfgJson(D, 'gcal'), await getAgenda(D), l, { inicio, duracion: Math.min(480, Math.max(10, +d.duracion || 30)), formato, email: l.email, lugar: clip(d.lugar, 200), notas: clip(d.notas, 2000) }); await trasAgendar(D, l, inicio, formato, `Cita creada en Google Calendar${l.email ? ', con invitación a ' + l.email : ''}:`); return json({ ok: true, id: c.id, meet: c.meet, google: true }, 200, cors(req)); }
      catch (e) { if (e instanceof ErrorGoogle) return json({ ok: false, error: e.message }, 502, cors(req)); throw e; }
    }
    const r = await D.prepare('INSERT INTO cap_reuniones (lead_id,creado,actualizado,inicio,duracion,formato,lugar,notas,estado) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(+d.lead_id, now, now, new Date(d.inicio).toISOString(), Math.min(480, Math.max(10, +d.duracion || 30)), clip(d.formato, 40), clip(d.lugar, 200), clip(d.notas, 2000), 'agendada').run();
    await D.prepare("UPDATE cap_reuniones SET estado='atendida', actualizado=? WHERE lead_id=? AND estado='solicitada'").bind(now, +d.lead_id).run();
    const lead = await D.prepare('SELECT etapa FROM leads WHERE id=?').bind(+d.lead_id).first();
    if (lead && ['nuevo', 'pendiente', 'contactado', 'seguimiento', null, ''].includes(lead.etapa)) await D.prepare("UPDATE leads SET etapa='reunion_agendada', estado='contactado', actualizado=? WHERE id=?").bind(now, +d.lead_id).run();
    await logAct(D, +d.lead_id, 'reunion', `Reunión agendada para el ${new Date(d.inicio).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'full', timeStyle: 'short' })}${d.formato ? ' (' + clip(d.formato, 40) + ')' : ''}.`);
    return json({ ok: true, id: r.meta.last_row_id }, 200, cors(req));
  }
  if ((m = p.match(/^\/api\/reuniones\/(\d+)$/)) && req.method === 'DELETE') {
    const r = await D.prepare('SELECT * FROM cap_reuniones WHERE id=?').bind(+m[1]).first(); if (!r) return json({ ok: false, error: 'Ya no existe' }, 404, cors(req));
    { const g = await privGuard(D, r.lead_id); if (g) return json({ ok: false, error: g }, 423, cors(req)); }
    if (r.gcal_id && r.estado === 'agendada') try { await gcal(env, await cfgJson(D, 'gcal'), { accion: 'cancelar', id: r.gcal_id, avisar: Date.parse(r.inicio) > Date.now() }); } catch (e) { if (e instanceof ErrorGoogle) return json({ ok: false, error: e.message }, 502, cors(req)); throw e; }
    await D.prepare('DELETE FROM cap_reuniones WHERE id=?').bind(+m[1]).run(); await logAct(D, r.lead_id, 'reunion', 'Reunión eliminada del calendario.');
    return json({ ok: true }, 200, cors(req));
  }
  if ((m = p.match(/^\/api\/reuniones\/(\d+)$/)) && req.method === 'PATCH') {
    let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
    if (d.inicio !== undefined) { // cambiar fecha, formato o duración
      const r = await D.prepare('SELECT * FROM cap_reuniones WHERE id=?').bind(+m[1]).first(); if (!r) return json({ ok: false, error: 'Ya no existe' }, 404, cors(req));
      { const g = await privGuard(D, r.lead_id); if (g) return json({ ok: false, error: g }, 423, cors(req)); }
      if (!d.inicio || isNaN(Date.parse(d.inicio))) return json({ ok: false, error: 'Indica la fecha y la hora' }, 400, cors(req));
      const ini = new Date(d.inicio).toISOString(), dur = Math.min(480, Math.max(10, +d.duracion || r.duracion || 30)), fmt = clip(d.formato, 40) || r.formato; let meet = r.meet;
      if (r.gcal_id) try { const l = await D.prepare('SELECT * FROM leads WHERE id=?').bind(r.lead_id).first(); meet = (await gcal(env, await cfgJson(D, 'gcal'), { accion: 'mover', id: r.gcal_id, inicio: ini, fin: new Date(Date.parse(ini) + dur * 6e4).toISOString(), email: r.invitado, nombre: l.nombre, ...evento(l, fmt, { ...await getAgenda(D), ...(r.lugar ? { lugar: r.lugar } : {}) }) })).meet || null; } catch (e) { if (e instanceof ErrorGoogle) return json({ ok: false, error: e.message }, 502, cors(req)); throw e; }
      await D.prepare("UPDATE cap_reuniones SET inicio=?, formato=?, duracion=?, meet=?, estado='agendada', actualizado=? WHERE id=?").bind(ini, fmt, dur, meet, now, r.id).run();
      await logAct(D, r.lead_id, 'reunion', `Reunión cambiada al ${new Date(d.inicio).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'full', timeStyle: 'short' })}.`);
      return json({ ok: true }, 200, cors(req));
    }
    const est = ['solicitada', 'agendada', 'realizada', 'cancelada', 'atendida'];
    if (!est.includes(d.estado)) return json({ ok: false }, 400, cors(req));
    const reu = await D.prepare('SELECT * FROM cap_reuniones WHERE id=?').bind(+m[1]).first();
    if (reu && reu.gcal_id && reu.estado === 'agendada' && d.estado === 'cancelada') try { await gcal(env, await cfgJson(D, 'gcal'), { accion: 'cancelar', id: reu.gcal_id, avisar: Date.parse(reu.inicio) > Date.now() }); } catch (e) { if (e instanceof ErrorGoogle) return json({ ok: false, error: e.message }, 502, cors(req)); throw e; }
    await D.prepare('UPDATE cap_reuniones SET estado=?, actualizado=? WHERE id=?').bind(d.estado, now, +m[1]).run();
    if (reu && d.estado === 'realizada') { await D.prepare("UPDATE leads SET etapa='reunion_realizada', actualizado=? WHERE id=? AND etapa IN ('reunion_agendada','contactado','nuevo','pendiente')").bind(now, reu.lead_id).run(); }
    if (reu) await logAct(D, reu.lead_id, 'reunion', 'Reunión marcada como ' + d.estado + '.');
    return json({ ok: true }, 200, cors(req));
  }

  // Estadísticas (sin datos inventados: todo sale de la base de datos)
  if (p === '/api/captacion/admin/stats' && req.method === 'GET') {
    const desde = url.searchParams.get('desde') || '1970-01-01';
    const hasta = url.searchParams.get('hasta') || '2999-12-31';
    const landing = url.searchParams.get('landing') || '';
    const fl = landing ? ' AND landing=?' : '';
    const bindL = (q, ...a) => landing ? q.bind(...a, landing) : q.bind(...a);
    const ev = (await bindL(D.prepare(`SELECT evento, COUNT(DISTINCT sesion) n FROM cap_eventos WHERE creado>=? AND creado<?${fl} GROUP BY evento`), desde, hasta).all()).results;
    const pasos = (await bindL(D.prepare(`SELECT paso, COUNT(DISTINCT sesion) n FROM cap_eventos WHERE evento='QuizProgress' AND creado>=? AND creado<?${fl} GROUP BY paso`), desde, hasta).all()).results;
    const porLanding = (await D.prepare(`SELECT landing, evento, COUNT(DISTINCT sesion) n FROM cap_eventos WHERE creado>=? AND creado<? AND evento IN ('PageView','QuizStart','Lead') GROUP BY landing, evento`).bind(desde, hasta).all()).results;
    const porFuente = (await bindL(D.prepare(`SELECT IFNULL(NULLIF(utm_source,''),'directo') fuente, IFNULL(utm_campaign,'') campana, COUNT(DISTINCT sesion) n, SUM(evento='Lead') leads FROM cap_eventos WHERE creado>=? AND creado<?${fl} AND evento IN ('PageView','Lead') GROUP BY fuente, campana ORDER BY n DESC LIMIT 30`), desde, hasta).all()).results;
    const leads = (await bindL(D.prepare(`SELECT id, creado, etapa, estado, puntuacion, prioridad, sector, landing, valor_estimado, es_cliente, relacion FROM leads WHERE priv_estado IS NULL AND papelera IS NULL AND clase IS NULL AND origen LIKE 'descubre%' AND creado>=? AND creado<?${fl}`), desde, hasta).all()).results;
    const ids = leads.map(l => l.id);
    let pres = [], facs = [], reus = [];
    if (ids.length) {
      const js = JSON.stringify(ids); // D1 admite 100 parámetros por consulta: la lista va en uno solo
      pres = (await D.prepare(`SELECT lead_id, estado, total FROM presupuestos WHERE lead_id IN (SELECT value FROM json_each(?))`).bind(js).all()).results;
      facs = (await D.prepare(`SELECT lead_id, estado, total FROM facturas WHERE lead_id IN (SELECT value FROM json_each(?))`).bind(js).all()).results;
      reus = (await D.prepare(`SELECT lead_id, estado FROM cap_reuniones WHERE lead_id IN (SELECT value FROM json_each(?))`).bind(js).all()).results;
    }
    return json({ ok: true, eventos: ev, pasos, porLanding, porFuente, leads, presupuestos: pres, facturas: facs, reuniones: reus }, 200, cors(req));
  }
  if (p === '/api/captacion/admin/config' && req.method === 'GET') {
    const cur = await getPesos(D); const pesos = {};
    for (const k of Object.keys(PESOS_SECTOR_DEF)) pesos[k] = { ...PESOS_SECTOR_DEF[k], ...(cur[k] || {}) };
    return json({ ok: true, pesos, defecto: PESOS_SECTOR_DEF, criterios: CRITERIOS, colab_texto: await getColab(D), colab_defecto: COLAB_DEF }, 200, cors(req));
  }
  if (p === '/api/captacion/admin/config' && req.method === 'PUT') {
    let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
    if (d.colab_texto !== undefined) {
      const t = clip(d.colab_texto, 4000); if (t.length < 40) return json({ ok: false, error: 'Escribe el texto de colaboraciones (o restaura el original)' }, 400, cors(req));
      await D.prepare("INSERT OR REPLACE INTO cap_config (k,v) VALUES ('colab_texto',?)").bind(t).run();
      if (!d.pesos) return json({ ok: true, colab_texto: t }, 200, cors(req));
    }
    const out = {};
    for (const sec of Object.keys(PESOS_SECTOR_DEF)) {
      const src = (d.pesos || {})[sec]; if (!src) continue;
      const w = {};
      for (const k of Object.keys(CRITERIOS)) { const n = Math.round(+src[k]); if (!(n >= 0 && n <= 100)) return json({ ok: false, error: 'Valores entre 0 y 100' }, 400, cors(req)); w[k] = n; }
      const sum = Object.values(w).reduce((a, b) => a + b, 0);
      if (sum !== 100) return json({ ok: false, error: `Los pesos de «${sec}» deben sumar 100 (ahora suman ${sum})` }, 400, cors(req));
      out[sec] = w;
    }
    const cur = await getPesos(D);
    await D.prepare("INSERT OR REPLACE INTO cap_config (k,v) VALUES ('pesos_sector',?)").bind(JSON.stringify({ ...cur, ...out })).run();
    return json({ ok: true, pesos: { ...cur, ...out } }, 200, cors(req));
  }
  if (p === '/api/captacion/admin/recalcular' && req.method === 'POST') {
    const pesos = await getPesos(D);
    const { results } = await D.prepare("SELECT id, respuestas, email, telefono, instagram, web_url, relacion FROM leads WHERE respuestas IS NOT NULL AND priv_estado IS NULL").all();
    const ups = [];
    for (const l of results) {
      let R = {}; try { R = normalizar(JSON.parse(l.respuestas || '{}')); } catch {}
      if (l.relacion && l.relacion !== val(R, 'relacion') && (l.relacion !== 'contratacion' || R.relacion)) R.relacion = { v: l.relacion, l: RELACIONES[l.relacion] };
      const sc = puntuar(R, l, pesos);
      ups.push(D.prepare('UPDATE leads SET puntuacion=?, prioridad=?, puntos_motivos=? WHERE id=?').bind(sc.total, sc.prioridad, JSON.stringify(sc.motivos), l.id));
    }
    for (let i = 0; i < ups.length; i += 100) await D.batch(ups.slice(i, i + 100));
    return json({ ok: true, n: results.length }, 200, cors(req));
  }
  return null;
}

// PATCH ampliado de un contacto (etapa, seguimiento, cliente, archivado…) con historial
async function capPatchLead(req, env, id) {
  const D = await capdb(env);
  let d; try { d = await req.json(); } catch { return json({ ok: false }, 400, cors(req)); }
  const cur = await D.prepare('SELECT * FROM leads WHERE id=?').bind(id).first();
  if (!cur) return json({ ok: false, error: 'No encontrado' }, 404, cors(req));
  if (PRIV_ESTADOS[cur.priv_estado]) return json({ ok: false, error: await privGuard(D, id) }, 423, cors(req));
  const now = new Date().toISOString();
  const sets = {}; const hist = [];
  if (d.estado !== undefined) { if (!ESTADOS.includes(d.estado)) return json({ ok: false }, 400, cors(req)); sets.estado = d.estado; const et = cur.etapa && ETAPA_A_ESTADO[cur.etapa] === d.estado ? cur.etapa : ESTADO_A_ETAPA[d.estado]; sets.etapa = et; }
  if (d.etapa !== undefined) { if (!ETAPAS.includes(d.etapa)) return json({ ok: false }, 400, cors(req)); sets.etapa = d.etapa; sets.estado = ETAPA_A_ESTADO[d.etapa]; }
  if (d.notas !== undefined) sets.notas = clip(d.notas, 4000);
  if (d.proximo_seguimiento !== undefined) sets.proximo_seguimiento = d.proximo_seguimiento ? clip(d.proximo_seguimiento, 30) : null;
  if (d.motivo_perdida !== undefined) sets.motivo_perdida = clip(d.motivo_perdida, 300);
  let resp = {}; try { resp = JSON.parse(cur.respuestas || '{}') || {}; } catch {}
  if (d.relacion !== undefined) {
    if (!RELACIONES[d.relacion]) return json({ ok: false, error: 'Modalidad no válida' }, 400, cors(req));
    sets.relacion = d.relacion;
    if (d.relacion === 'colaboracion') { sets.valor_estimado = null; sets.valor_manual = 0; }
    else if (!cur.valor_manual) sets.valor_estimado = RANGO_VALOR[val(resp, 'presupuesto')] || null;
    if (cur.respuestas) { const sc = puntuar({ ...resp, relacion: { v: d.relacion, l: RELACIONES[d.relacion] } }, cur, await getPesos(D)); sets.puntuacion = sc.total; sets.prioridad = sc.prioridad; sets.puntos_motivos = JSON.stringify(sc.motivos); }
  }
  if (d.valor_estimado !== undefined) {
    if ((sets.relacion || cur.relacion) === 'colaboracion') return json({ ok: false, error: 'Las colaboraciones sin remuneración no computan como facturación potencial. Cambia antes la modalidad.' }, 400, cors(req));
    if (d.valor_estimado === null || d.valor_estimado === '') { sets.valor_estimado = RANGO_VALOR[val(resp, 'presupuesto')] || null; sets.valor_manual = 0; }
    else { const n = Math.round(+d.valor_estimado * 100) / 100; if (!(n >= 0 && n <= 1e7)) return json({ ok: false, error: 'Escribe un importe válido' }, 400, cors(req)); sets.valor_estimado = n; sets.valor_manual = 1; }
  }
  if (cur.papelera) return json({ ok: false, error: 'Está en la papelera: recupéralo antes de cambiarlo.' }, 409, cors(req));
  if (d.archivado !== undefined) sets.archivado = d.archivado ? 1 : 0;
  for (const k of ['nombre', 'empresa', 'email', 'telefono', 'instagram', 'web_url', 'tipo', 'fecha', 'lugar', 'presupuesto']) if (d[k] !== undefined) sets[k] = clip(d[k], k === 'web_url' ? 200 : 160);
  if (sets.email && sets.email !== cur.email && !okEmail(sets.email)) return json({ ok: false, error: 'Revisa el email' }, 400, cors(req));
  if (sets.web_url && !/^https?:\/\//.test(sets.web_url)) sets.web_url = 'https://' + sets.web_url;
  if (sets.email !== undefined && esPrueba(sets) && !esPrueba(cur)) return json({ ok: false, error: 'Ese correo es de un dominio reservado para pruebas. Un contacto real no se puede convertir en uno de prueba.' }, 400, cors(req));
  if (d.es_cliente !== undefined) {
    sets.es_cliente = d.es_cliente ? 1 : 0;
    if (d.es_cliente) { sets.cliente_desde = cur.cliente_desde || now; sets.etapa = 'ganado'; sets.estado = 'cerrado'; }
  }
  if (sets.nombre === '') return json({ ok: false, error: 'El nombre no puede quedar vacío' }, 400, cors(req));
  const keys = Object.keys(sets);
  if (!keys.length) return json({ ok: false }, 400, cors(req));
  for (const k of keys) if (String(cur[k] ?? '') !== String(sets[k] ?? '') && k !== 'notas') hist.push([k, cur[k], sets[k]]);
  await D.prepare(`UPDATE leads SET ${keys.map(k => k + '=?').join(',')}, actualizado=? WHERE id=?`).bind(...keys.map(k => sets[k]), now, id).run();
  const NAME = { relacion: 'Modalidad', valor_estimado: 'Valor estimado (€)', etapa: 'Etapa', estado: 'Estado', proximo_seguimiento: 'Próximo seguimiento', motivo_perdida: 'Motivo de pérdida', archivado: 'Archivado', es_cliente: 'Cliente', nombre: 'Nombre', empresa: 'Empresa', email: 'Email', telefono: 'Teléfono', instagram: 'Instagram', web_url: 'Web', tipo: 'Tipo de proyecto', fecha: 'Fecha del proyecto', lugar: 'Lugar', presupuesto: 'Presupuesto que indica', cliente_desde: 'Cliente desde' };
  const shown = hist.filter(([k]) => !(k === 'estado' && sets.etapa !== undefined) && k !== 'cliente_desde' && !['valor_manual', 'puntuacion', 'prioridad', 'puntos_motivos'].includes(k));
  if (shown.length) await logAct(D, id, 'cambio', shown.map(([k, a, b]) => `${NAME[k] || k}: ${k === 'relacion' ? RELACIONES[a] || '—' : a ?? '—'} → ${k === 'relacion' ? RELACIONES[b] : b ?? '—'}`).join(' · '));
  return json({ ok: true, valor_estimado: sets.valor_estimado !== undefined ? sets.valor_estimado : cur.valor_estimado, valor_manual: sets.valor_manual ?? cur.valor_manual ?? 0, etapa: sets.etapa ?? cur.etapa, estado: sets.estado ?? cur.estado }, 200, cors(req));
}

// ================== DIAGNÓSTICO v2 ==================
// Genera el diagnóstico a partir de las respuestas. Solo usa lo que la persona ha contestado:
// nunca afirma haber analizado sus redes ni su negocio. Todos los textos viven en DIAG_DEF y se
// pueden sustituir desde el panel (Captación › Diagnósticos › Contenido), que guarda la versión
// publicada en cap_config con la clave 'diag'.

const DIAG_DEF = {
  servicios: SERV_TXT,
  aviso: 'Diagnóstico orientativo elaborado a partir de tus respuestas. No hemos analizado tus redes ni tu negocio: es un punto de partida para hablarlo. No es un presupuesto ni una promesa de resultados.',
  restaurante: {
    objetivo: {
      'mesas-vacias': ['Llenar mesas de lunes a jueves', 'Que el contenido dé a la gente un motivo concreto para venir esta semana, no solo “algún día”, y que cada pieza diga cómo reservar.'],
      'redes-sin-clientes': ['Convertir seguidores en clientes', 'Pasar de publicar “para estar” a publicar con intención: enseñar lo que se pide, cuánto cuesta y cómo llegar o reservar.'],
      'imagen': ['Que la imagen esté a la altura de la cocina', 'Una estética coherente de luz, encuadre y color para que la gente reconozca vuestro local antes de leer el nombre.'],
      'tiempo': ['Redes activas sin quitar tiempo al servicio', 'Concentrar la producción en sesiones planificadas para que el equipo no tenga que producir ni pensar contenido durante el servicio.'],
      'apertura': ['Generar expectación antes de abrir o cambiar la carta', 'Contar el proceso antes del día clave para llegar a la apertura o a la nueva carta con gente esperando.'],
      'otro': ['Dar a conocer el local y atraer clientes nuevos', 'Mostrar con claridad qué se come, cómo es la experiencia y por qué merece la visita.']
    },
    estrategia: {
      base: {
        'mesas-vacias': 'La prioridad es el contenido que empuja reservas en los días flojos: platos y planes concretos publicados entre el domingo y el miércoles, con el horario y la forma de reservar siempre visibles.',
        'redes-sin-clientes': 'La prioridad es que cada publicación responda a tres preguntas del cliente: qué voy a comer, cómo es el sitio y cómo reservo o llego. Menos publicaciones genéricas, más platos estrella y experiencia real.',
        'imagen': 'La prioridad es fijar una línea visual: misma luz, mismos fondos y un estilo propio. A partir de ahí, todo lo que se publique suma a la misma imagen.',
        'tiempo': 'La prioridad es producir por bloques: una o varias sesiones planificadas de las que salen piezas para varias semanas, con un calendario cerrado para no improvisar.',
        'apertura': 'La prioridad es una campaña por fases: antes (obra, equipo, primeras pruebas), el día clave (apertura o presentación de carta) y después (los platos que más gustan y las primeras reacciones).',
        'otro': 'La prioridad es presentar bien el local: platos estrella, ambiente y equipo, con una línea visual reconocible.'
      },
      frecuencia: { nunca: 'Como ahora casi no publicáis, lo primero es la constancia: un ritmo sostenible vale más que un mes intenso y luego silencio.', poco: 'Como ahora publicáis de vez en cuando, el salto está en la constancia: un calendario fijo semanal.', semanal: 'Ya tenéis un hábito semanal; el siguiente paso es subir el número de reels y cuidar más los primeros segundos.', 'semanal-varias': 'Ya publicáis varias veces por semana: el margen de mejora está en la calidad visual y en orientar cada pieza a reservas.', diario: 'Ya publicáis casi a diario: conviene revisar qué tipo de pieza trae más reservas y producir más de esa.' },
      tiktok: 'Como usáis TikTok, los reels se montan en vertical con ritmo más rápido y sonido real de cocina, válidos para las dos redes.',
      google: 'La ficha de Google pesa mucho en la decisión: conviene renovar sus fotos con la misma calidad que las de Instagram.',
      google_base: 'La ficha de Google pesa mucho en la decisión: conviene tenerla completa y al día.',
      foto_poco: 'Como ahora publicáis poco, un banco de fotos propio os da material para mantener la constancia sin producir cada semana.',
      foto_regular: 'Ya publicáis con regularidad: el margen de mejora está en la calidad y la coherencia de las imágenes.',
      ninguna: 'Como todavía no tenéis redes activas, empezaríamos por Instagram y la ficha de Google, que es donde se decide la mayoría de visitas a restaurantes.',
      multi: 'Con varios locales, conviene un contenido común de marca y piezas propias de cada local (equipo, barrio, platos que solo están allí).'
    },
    pilares: {
      _base: [['Producto', 35], ['Proceso', 25], ['Personas', 20], ['Motivo para venir', 20]],
      tradicional: ['El plato de siempre, bien hecho: guisos, brasas y producto de temporada.', 'La cocina por dentro: fuegos, ollas y tiempos reales.', 'Quien cocina y quien atiende: oficio y trato de casa.', 'El menú del día, la temporada o la receta que solo está esta semana.'],
      internacional: ['Platos con identidad: qué los hace distintos y de dónde vienen.', 'Técnica y mezcla de culturas en cocina.', 'El equipo y su historia con esa cocina.', 'Platos nuevos, cartas de temporada y noches especiales.'],
      asiatico: ['Precisión: corte, arroz, emplatado y producto fresco.', 'La barra en directo: el gesto del chef pieza a pieza.', 'El equipo y su forma de entender la cocina.', 'Menús degustación, piezas fuera de carta y producto del día.'],
      burger: ['La hamburguesa en primer plano: capas, punto y textura.', 'Plancha, humo y montaje en tiempo real.', 'El equipo y el ambiente del local.', 'Lanzamientos, ediciones limitadas y combos.'],
      brunch: ['Platos y bebidas que entran por los ojos: color y luz natural.', 'Café, horneado y montaje de platos.', 'El equipo y la gente que repite.', 'Novedades de carta y planes de fin de semana.'],
      bar: ['Cócteles y producto con luz de ambiente.', 'La barra en acción: técnica, hielo y servicio.', 'Quien está detrás de la barra.', 'Noches, música, eventos y planes de fin de semana.'],
      obrador: ['Producto en detalle: textura, corte y relleno.', 'El obrador: masa, horno y paciencia.', 'Quien hornea y su oficio.', 'Novedades, temporada y encargos.'],
      otro: ['Los platos o productos estrella.', 'Cómo se prepara lo que servís.', 'Las personas del local.', 'Novedades y motivos para venir esta semana.']
    },
    reels: {
      tradicional: [['El guiso de 4 horas en 20 segundos', 'Arranca con la cuchara saliendo del plato y retrocede hasta el producto crudo de la mañana.'], ['La pregunta de la mesa 5', 'Un cliente pregunta “¿qué me recomiendas?” y el camarero responde con el plato en la mano.'], ['De la plaza a la mesa', 'Compra del producto del día y el plato terminado, con el precio del menú al final.'], ['El último servicio del día', 'Ambiente real del local lleno, para que se vea el tipo de experiencia.']],
      internacional: [['Un viaje en un bocado', 'Plano cerrado del primer bocado y, después, de dónde viene esa receta.'], ['Tres ingredientes, un plato', 'Los ingredientes clave sobre la mesa y el plato montado en cámara rápida.'], ['¿Lo habías probado?', 'Reacción real de un cliente ante un plato que no conocía.'], ['Noche temática', 'Avance de una cena especial con fecha y forma de reservar.']],
      asiatico: [['El corte perfecto', 'Plano macro del cuchillo en el pescado; sonido real, sin música al principio.'], ['De la barra a tu mesa', 'Una pieza de principio a fin en una sola toma.'], ['Fuera de carta', 'El producto del día y cómo pedirlo, publicado el mismo día.'], ['Omakase en 30 segundos', 'Secuencia rápida de las piezas de un menú degustación.']],
      burger: [['Smash en directo', 'Primeros 2 segundos: la carne golpeando la plancha. Luego, montaje capa a capa.'], ['El corte por la mitad', 'Corte de la hamburguesa a cámara lenta para enseñar el interior.'], ['Edición limitada', 'Lanzamiento de una hamburguesa con fecha de fin bien visible.'], ['¿Cuál pido?', 'Comparativa rápida de tres hamburguesas para ayudar a decidir.']],
      brunch: [['El plato del domingo', 'Montaje del plato estrella con luz de mañana y la mesa ya servida.'], ['Latte art y primera mordida', 'Café, tostada y reacción, en menos de 15 segundos.'], ['Brunch para dos', 'Plan de fin de semana con precio y cómo reservar.'], ['Recién salido del horno', 'Bollería o pan saliendo del horno a primera hora.']],
      bar: [['El cóctel de la casa', 'Preparación completa con sonido de hielo y coctelera.'], ['Detrás de la barra', 'Un día del equipo antes de abrir.'], ['Esta noche', 'Avance del plan de la noche: música, evento o cóctel especial.'], ['Primer sorbo', 'Reacción real del cliente al probar.']],
      obrador: [['El corte que todo el mundo espera', 'Corte de una tarta o pieza para enseñar el interior.'], ['A las 6 de la mañana', 'El obrador antes de abrir, masa y horno.'], ['Temporada', 'El producto de temporada y hasta cuándo estará.'], ['Encargos', 'Una pieza por encargo y cómo pedirla.']],
      otro: [['El plato estrella', 'De la cocina a la mesa en una sola toma.'], ['El equipo', 'Quién está detrás y qué recomienda.'], ['Una noche en el local', 'Ambiente real con el local en servicio.'], ['Novedad de la semana', 'Lo nuevo y cómo pedirlo.']],
      extra: {
        'mesas-vacias': ['El plan del martes', 'Un plato o menú pensado para un día flojo, publicado el domingo o el lunes con la reserva en la primera línea.'],
        'redes-sin-clientes': ['Cómo reservar en 10 segundos', 'Pieza corta que enseña el plato y termina con la forma de reservar o llegar.'],
        'imagen': ['Antes y después de la carta', 'Comparativa de una foto de carta antigua con la nueva línea visual.'],
        'tiempo': ['Una sesión, un mes de contenido', 'Lo que sale de una mañana de producción: platos, equipo y ambiente.'],
        'apertura': ['Cuenta atrás', 'Serie corta los días previos a la apertura o la nueva carta.'],
        'otro': ['Por qué venir', 'Tres motivos para visitar el local en menos de 20 segundos.']
      }
    },
    foto: {
      base: ['Carta completa con la misma luz y fondo, lista para redes, web y plataformas de reparto.', 'Ambiente y sala en horario de servicio real.', 'Retratos del equipo en cocina y sala.', 'Detalles de producto (texturas, cortes, salsas) para usar como recurso.'],
      google: 'Una selección pensada para la ficha de Google: fachada, sala, platos estrella y equipo.',
      multi: 'Una sesión por local o una jornada compartida con la misma dirección visual.',
      apertura: 'Fotos del proceso de apertura o del cambio de carta para la campaña previa.',
      bar: 'Cócteles con luz de ambiente y planos de barra.',
      obrador: 'Producto en detalle con luz lateral para resaltar texturas.',
      brunch: 'Mesas completas desde arriba con luz natural de mañana.'
    },
    frecuencia: {
      alta: 'De 3 a 4 reels por semana, 2 o 3 publicaciones fijas o carruseles y stories casi a diario.',
      media: 'De 2 a 3 reels por semana, una publicación fija o carrusel y stories 4 o 5 días por semana.',
      base: 'Dos reels por semana y stories varios días, con material de una sesión de producción al mes.',
      nota: 'Frecuencia orientativa: la ajustaríamos a vuestro ritmo real y a lo que mejor funcione.'
    },
    semana: {
      dias: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'],
      tipos: ['Reel de producto', 'Stories de proceso', 'Reel “motivo para venir”', 'Carrusel de carta', 'Reel de ambiente', 'Stories del servicio', 'Reel de equipo o avance de la semana']
    }
  },
  artista: {
    familias: {
      urbano: { claves: ['trap', 'reggaeton', 'reggaetón', 'urbano', 'drill', 'dembow', 'latin', 'dancehall', 'afro'],
        direccion: 'Imagen con actitud: el artista siempre en el centro, cámara cerca y movimiento constante. El ritmo del montaje sigue al beat.',
        estetica: 'Formato panorámico o vertical nativo según la pieza, ópticas angulares cerca del artista, cámara en mano o gimbal y textura limpia con contraste alto.',
        luz: 'Luz dura y prácticos en plano (neones, faros, tubos LED) con contraluces marcados; de noche, la ciudad como fuente de luz.',
        paleta: [['Negro asfalto', '#111111'], ['Rojo señal', '#C62828'], ['Neón magenta', '#E0218A'], ['Azul sodio', '#1E3A8A'], ['Cromo', '#C9CCD1']],
        lugares: ['Calles y parkings de noche', 'Interiores de coche', 'Azoteas con skyline', 'Naves o garajes'],
        concepto: ['Una sola noche por la ciudad, de un lugar a otro, con el artista guiando la cámara.', 'Un espacio cerrado (coche, garaje, ascensor) convertido en escenario con luz cambiante.'] },
      rap: { claves: ['rap', 'hip hop', 'hip-hop', 'boom bap'],
        direccion: 'La letra manda: planos que dejan respirar la interpretación y elementos visuales que subrayan frases clave.',
        estetica: 'Ópticas medias, encuadres simétricos o frontales, planos largos y montaje que respeta las barras.',
        luz: 'Luz motivada y sobria con una fuente principal clara; sombras con carácter.',
        paleta: [['Hormigón', '#7A7A75'], ['Ocre', '#B5832A'], ['Negro', '#151515'], ['Blanco hueso', '#EDE6D6'], ['Verde botella', '#1F4D3A']],
        lugares: ['Barrio y calles reconocibles', 'Pistas y canchas', 'Estudio o local de ensayo', 'Bares y portales'],
        concepto: ['El barrio como personaje: los lugares de los que habla la letra.', 'Una interpretación en un solo espacio con cambios de luz por estrofa.'] },
      pop: { claves: ['pop', 'dance', 'electropop', 'indie pop'],
        direccion: 'Una idea visual clara y fácil de recordar, con estilismo y color muy definidos y momentos pensados para recortar en vertical.',
        estetica: 'Encuadres limpios, composición cuidada, movimientos suaves y un etalonaje brillante.',
        luz: 'Luz suave y envolvente sobre el artista con acentos de color en fondo.',
        paleta: [['Rosa empolvado', '#F2B8C6'], ['Azul cielo', '#8EC5FF'], ['Amarillo limón', '#F7E35E'], ['Blanco', '#FAFAFA'], ['Lavanda', '#B9A7E8']],
        lugares: ['Estudio con decorado de color', 'Exteriores luminosos', 'Interiores con diseño', 'Piscinas o terrazas'],
        concepto: ['Un color por estribillo: el decorado cambia con la canción.', 'Una coreografía o gesto repetible que funcione como recorte para redes.'] },
      rnb: { claves: ['r&b', 'rnb', 'soul', 'neo soul', 'neosoul'],
        direccion: 'Intimidad y textura: cercanía, piel y gesto. Pocos elementos, mucho cuidado.',
        estetica: 'Ópticas largas y poca profundidad de campo, cámara lenta puntual y grano fino.',
        luz: 'Luz cálida y baja, de ventana o lámparas, con sombras suaves.',
        paleta: [['Ámbar', '#C77D2E'], ['Burdeos', '#5E1A24'], ['Cacao', '#4A2C21'], ['Crema', '#F1E3C6'], ['Azul noche', '#14213D']],
        lugares: ['Interiores de casa con carácter', 'Habitaciones de hotel', 'Estudio con cortinas y lámparas', 'Ciudad de noche'],
        concepto: ['Una conversación sin palabras entre dos personas en un mismo espacio.', 'Una noche en un interior, de la luz del atardecer a la de las lámparas.'] },
      flamenco: { claves: ['flamenco', 'rumba', 'copla', 'sevillanas', 'bulería'],
        direccion: 'Raíz y presente: tradición filmada con mirada actual, poniendo el cuerpo, las manos y la voz en el centro.',
        estetica: 'Planos fijos con mucha intención, encuadres frontales y tiempos largos que dejan ver el compás.',
        luz: 'Claroscuro: una fuente lateral y dura, fondos que se pierden en sombra.',
        paleta: [['Albero', '#C8923B'], ['Rojo sangre', '#8E1B1B'], ['Cal', '#F4F1EA'], ['Negro', '#121212'], ['Verde oliva', '#5B6230']],
        lugares: ['Patios y corrales', 'Tablaos y bares antiguos', 'Campo abierto al atardecer', 'Iglesias o espacios de piedra (con permiso)'],
        concepto: ['Un patio y una noche: del cante sin público a la fiesta.', 'Manos, pies y voz: la canción contada en detalles.'] },
      rock: { claves: ['rock', 'indie', 'punk', 'metal', 'alternativo', 'grunge', 'shoegaze'],
        direccion: 'Energía de directo y estética con textura: la banda tocando de verdad, con algo de caos controlado.',
        estetica: 'Cámara en mano, ópticas angulares, grano y algo de imperfección buscada.',
        luz: 'Luz de escenario y contraluces duros, humo y destellos.',
        paleta: [['Negro', '#101010'], ['Rojo óxido', '#9C3B22'], ['Amarillo sodio', '#E3A72F'], ['Blanco sucio', '#E8E2D6'], ['Azul acero', '#3E5466']],
        lugares: ['Locales de ensayo', 'Salas de conciertos vacías', 'Naves industriales', 'Carreteras y descampados'],
        concepto: ['Un directo en un espacio inesperado.', 'La banda contra el reloj: una toma, una canción.'] },
      electronica: { claves: ['electrónica', 'electronica', 'techno', 'house', 'edm', 'trance', 'ambient'],
        direccion: 'Ritmo visual y atmósfera: imagen hipnótica que acompaña el crecimiento del tema.',
        estetica: 'Planos geométricos, repetición, cámara lenta o timelapse, transiciones a ritmo.',
        luz: 'Luz estroboscópica y fuentes de color en movimiento; láseres o LED si el espacio lo permite.',
        paleta: [['Negro', '#0B0B0F'], ['Cian', '#00C2D1'], ['Violeta', '#6C2BD9'], ['Blanco frío', '#E9F1FA'], ['Ácido', '#C6F432']],
        lugares: ['Clubes vacíos', 'Arquitectura brutalista', 'Túneles y pasos subterráneos', 'Paisajes abiertos al amanecer'],
        concepto: ['Un espacio arquitectónico que se transforma con la luz al ritmo del tema.', 'De la calle al club: la noche en una secuencia continua.'] },
      cantautor: { claves: ['acústico', 'acustico', 'folk', 'cantautor', 'balada', 'canción de autor'],
        direccion: 'Verdad y sencillez: la canción tal cual, con una idea visual pequeña pero honesta.',
        estetica: 'Planos largos, poca edición, ópticas naturales y textura cálida.',
        luz: 'Luz natural o de ventana; hora dorada en exteriores.',
        paleta: [['Arena', '#D8C3A0'], ['Verde musgo', '#5F6B45'], ['Marrón madera', '#6B4A2F'], ['Azul gris', '#7D8FA0'], ['Blanco roto', '#F3EFE7']],
        lugares: ['Casas con historia', 'Naturaleza cercana', 'Pequeños bares o teatros', 'Estudio de grabación'],
        concepto: ['Una toma única de principio a fin.', 'La canción grabada donde se escribió.'] },
      otro: { claves: [],
        direccion: 'Una idea visual central que conecte el videoclip, la portada y los teasers, para que la canción tenga una imagen propia.',
        estetica: 'Composición cuidada, movimientos de cámara con intención y un etalonaje que refuerce el tono del tema.',
        luz: 'Iluminación motivada que acompañe el tono de la canción, con una fuente principal clara.',
        paleta: [['Carbón', '#1C1A18'], ['Óxido', '#AA4A36'], ['Marfil', '#EFE9DF'], ['Arena', '#C9B79C'], ['Azul profundo', '#1F2F4A']],
        lugares: ['Un interior con carácter', 'Un exterior reconocible de tu ciudad', 'Un estudio con decorado sencillo'],
        concepto: ['Un lugar, un color y un objeto que se repitan en todas las piezas.', 'Una interpretación con un cambio visual en el momento clave de la canción.'] }
    },
    narrativa: {
      narrativo: 'Historia en tres actos sincronizada con la canción: planteamiento en la primera estrofa, conflicto en el estribillo y giro o resolución en el puente.',
      cinematografico: 'Pieza de atmósfera: más sensación que trama, con escenas que evolucionan en intensidad junto a la canción.',
      performance: 'Interpretación que crece: empieza contenida y gana movimiento, luz y espacio hasta el último estribillo.',
      visualizer: 'Bucle visual con una idea gráfica o de imagen que se transforma con el tema, ideal para lanzar rápido.',
      live: 'Sesión en directo con varias cámaras, sonido grabado en el momento y planos que enseñan a los músicos.',
      vertical: 'Pieza pensada para el móvil: encuadres verticales, primeros planos y gancho en el primer segundo.',
      teaser: 'Avance corto con el momento más potente de la canción, sin desvelar el videoclip completo.',
      campana: 'Relato por fases: teasers que plantean la idea, videoclip que la desarrolla y piezas posteriores que la amplían.'
    },
    promo: [['Teaser vertical de 10-15 s', -7], ['Fragmento del estribillo con la letra', -3], ['Estreno del videoclip', 0], ['Making of o detrás de cámaras', 3], ['Versión vertical del videoclip para Reels y TikTok', 7], ['Recortes de los mejores momentos', 14]],
    tiers: {
      'menos-500': 'Priorizar: una localización, performance con luz cuidada y una jornada corta. El teaser vertical sale del mismo rodaje. Lo que no conviene: dispersar el presupuesto en muchas localizaciones.',
      '500-1000': 'Priorizar: una jornada con una o dos localizaciones cercanas, iluminación de apoyo y un etalonaje cuidado. Del rodaje salen 2 o 3 piezas verticales.',
      '1000-2000': 'Priorizar: una jornada completa, dirección de arte sencilla, iluminación más trabajada y kit de promoción (teaser, fragmento y versión vertical).',
      '2000-3500': 'Priorizar: narrativa sencilla con uno o dos personajes, preproducción de localizaciones, estilismo y, si la idea lo pide, planos con dron. Kit de promoción completo.',
      '3500-5000': 'Priorizar: equipo ampliado, casting, dirección de arte y estilismo, varias localizaciones y campaña de lanzamiento por fases.',
      '5000-10000': 'Margen para una producción ambiciosa: varias jornadas o localizaciones, equipo completo de arte, maquillaje y estilismo, y campaña completa.',
      'mas-10000': 'Producción de gran formato: equipo completo, casting, arte, posibles permisos y localizaciones especiales, y campaña con varias piezas.',
      'asesoramiento': 'Te ayudamos a decidir el alcance: con la idea y la fecha, proponemos qué tiene sentido priorizar para tu caso.'
    }
  },
  empresa: {
    objetivo: {
      ventas: ['Vender más con el contenido', 'Que cada pieza acerque al cliente a la compra: producto en uso, dudas resueltas y una llamada a la acción clara.'],
      clientes: ['Conseguir clientes nuevos', 'Contenido que explique bien qué hacéis y para quién, y que funcione en redes, web y propuestas comerciales.'],
      imagen: ['Mejorar la imagen de marca', 'Una línea visual coherente en todos los canales para transmitir el nivel real de vuestro trabajo.'],
      visibilidad: ['Ganar visibilidad', 'Constancia y formatos pensados para compartir, con una identidad visual reconocible.'],
      profesionalizar: ['Profesionalizar el contenido', 'Subir el nivel técnico y ordenar el trabajo con un plan.'],
      lanzamiento: ['Lanzar un producto', 'Una campaña por fases: expectación, lanzamiento y piezas de apoyo después.'],
      otros: ['Contar bien lo que hacéis', 'Piezas claras que expliquen vuestro proyecto y su valor.']
    },
    pilares: [['Lo que hacéis', 'Producto o servicio en uso real.'], ['Cómo lo hacéis', 'Proceso, oficio y detalle.'], ['Quién lo hace', 'Equipo y cultura.'], ['Para quién', 'Dudas de clientes, casos propios y resultados reales que podáis contar.']],
    produccion: 'Una jornada de rodaje bien planificada suele dar para una pieza principal, varios cortes verticales {y_fotos}. El alcance exacto se define en la propuesta.',
    frecuencia: { mensual: 'Orientativo: 2 o 3 piezas de vídeo y 2 publicaciones fijas por semana, con una jornada de producción al mes.', puntual: 'Orientativo: un proyecto con una pieza principal y sus versiones cortas para distribuir durante las semanas siguientes.' }
  },
  creador: {
    plataforma: {
      youtube: ['Vídeos largos con imagen y sonido de calidad', 'En YouTube la retención manda: buena luz, buen audio, ritmo de edición y miniaturas que funcionen. Del mismo rodaje pueden salir recortes verticales.'],
      vertical: ['Ritmo, primeros segundos y volumen', 'En Instagram y TikTok gana la constancia: grabar por bloques para tener piezas toda la semana, con un gancho claro en el primer segundo.'],
      streaming: ['Tu contenido fuera del directo', 'Clips del directo y piezas que lleven a nueva gente a tu canal.'],
      podcast: ['Cada episodio, varias piezas', 'Grabación con varias cámaras y sonido cuidado, y cortes verticales de los mejores momentos de cada episodio.'],
      varias: ['Grabar una vez y adaptar a cada plataforma', 'Una misma jornada puede dar un vídeo largo y varios recortes verticales, cada uno en su formato.']
    },
    plataforma_foto: {
      youtube: ['Imágenes que hagan reconocible tu canal', 'En YouTube la miniatura y la imagen del canal deciden muchos clics: fotos propias, con la misma luz y el mismo estilo.'],
      vertical: ['Un perfil que se reconoce de un vistazo', 'En Instagram y TikTok tu perfil es la primera impresión: fotos propias para portadas, carruseles y colaboraciones.'],
      streaming: ['Una imagen propia para tu canal', 'Fotos para tu perfil, los paneles del canal y tus colaboraciones.'],
      podcast: ['Una portada a la altura', 'Retratos tuyos y de tus invitados para la portada y la promoción de cada episodio.'],
      varias: ['Una misma imagen en todas tus plataformas', 'Un banco de fotos propio para perfiles, portadas y prensa, con un estilo que se mantenga.']
    },
    plataforma_edicion: ['Una edición con tu sello', 'El material lo pones tú; el trabajo está en el ritmo, el sonido, los subtítulos y un estilo reconocible en todas tus plataformas.'],
    plataforma_cobertura: ['Contenido allí donde estés', 'Cobertura en foto, en vídeo o en ambas: concretamos contigo qué necesitas de cada evento, viaje o campaña.'],
    mas_foto: 'En la misma jornada puede hacerse también la sesión de fotos.',
    servicio: {
      foto: 'Sesiones de fotos para perfil, portadas y colaboraciones.', grabacion: 'Grabación de tus vídeos con equipo profesional de cámara, luz y sonido.',
      edicion: 'Edición de tus vídeos con tu estilo y tus tiempos de publicación.', youtube: 'Vídeos para YouTube: grabación y montaje pensados para la retención.',
      vertical: 'Contenido vertical para Reels, TikTok y Shorts.', eventos: 'Acompañamiento a eventos y presentaciones para que vuelvas con el contenido hecho.',
      viajes: 'Viajes y trabajos fuera de tu ciudad, con equipo ligero.', marcas: 'Producción de tus campañas con marcas, con la calidad que esperan.'
    },
    formato_foto: { habitual: 'Sesiones de fotos periódicas con fecha fija y entrega de una selección retocada.', mensual: 'Una sesión de fotos al mes aprovechada al máximo: varios escenarios y cambios de vestuario el mismo día.', proyecto: 'Por proyecto: preparación, sesión y entrega, con plazos cerrados.' },
    formato_edicion: { habitual: 'Edición continua, con un calendario de entregas compartido.', mensual: 'Un lote de vídeos al mes: envías el material y recibes las piezas en fechas acordadas.', proyecto: 'Por proyecto: envío del material, primera versión, revisión y entrega.' },
    formato: {
      habitual: 'Equipo habitual: jornadas de grabación fijas cada semana o cada quince días y edición continua, con un calendario compartido.',
      mensual: 'Una jornada de grabación al mes aprovechada al máximo: varias piezas el mismo día para cubrir las semanas siguientes.',
      proyecto: 'Por proyecto: preparación, rodaje y entrega para cada encargo (evento, viaje o campaña), con plazos cerrados.',
      colaboracion: 'Empezar con un proyecto concreto y acotado para comprobar que la colaboración funciona para las dos partes.'
    },
    capacidad: {
      ajustada: 'Con el presupuesto indicado, ese volumen solo es realista grabando por bloques y simplificando la edición; te propondremos qué priorizar.',
      alta: 'Para ese volumen conviene trabajar con plantillas de edición y un calendario de grabación cerrado.',
      edicion: 'Para ese volumen conviene trabajar con plantillas de edición y un calendario de entregas cerrado.',
      foto: 'Como lo que necesitas es fotografía, una sesión bien planificada te da material para varias semanas de publicaciones.'
    },
    ideas: {
      youtube: [['Un formato fijo', 'Una sección que se repita en cada vídeo y te haga reconocible.', ['grabacion', 'youtube', 'edicion']], ['Miniatura desde el rodaje', 'Hacer la foto de la miniatura en el mismo set, con la luz del vídeo.', ['foto']], ['Miniaturas con estilo propio', 'Una serie de fotos pensada para miniaturas: mismo fondo, misma luz y espacio para el texto.', ['foto']], ['Recortes verticales', 'Tres o cuatro momentos de cada vídeo largo convertidos en Shorts.', ['edicion', 'vertical', 'youtube']], ['Episodio fuera de casa', 'Un vídeo especial en un lugar distinto para romper la rutina visual.', ['viajes', 'grabacion', 'youtube']]],
      vertical: [['Grabación por bloques', 'Una mañana para grabar las piezas de dos semanas, con varios cambios de ropa y escenario.', ['grabacion', 'vertical']], ['Serie recurrente', 'Un formato corto con nombre propio que tu comunidad espere cada semana.', ['vertical', 'edicion']], ['Detrás de cámaras', 'Lo que pasa antes y después de un contenido, contado en vertical.', ['eventos', 'viajes', 'vertical']], ['Fotos para carrusel', 'Una sesión pensada para carruseles y portadas.', ['foto']]],
      streaming: [['Clips del directo', 'Los mejores momentos editados para redes al día siguiente.', ['edicion', 'vertical']], ['Sesión de perfil', 'Fotos para tus perfiles, overlays y colaboraciones.', ['foto']], ['Evento presencial', 'Cobertura de un encuentro con tu comunidad.', ['eventos']]],
      podcast: [['Set reconocible', 'Una puesta en escena fija para que cada episodio se identifique de un vistazo.', ['grabacion']], ['Cortes por episodio', 'Tres o cuatro momentos de cada episodio en vertical.', ['edicion', 'vertical']], ['Retratos de invitados', 'Foto de cada invitado para la portada del episodio.', ['foto']]],
      varias: [['Una jornada, varios formatos', 'Vídeo largo y recortes verticales del mismo rodaje.', ['grabacion', 'youtube', 'vertical']], ['Campaña con marca', 'Producción de una colaboración con marca que puedas enseñar después a otras marcas.', ['marcas']], ['Contenido de viaje', 'Un viaje convertido en una serie de piezas para varias semanas.', ['viajes']], ['Sesión de fotos', 'Banco de fotos para perfiles, portadas y prensa.', ['foto']]]
    },
    flujo: {
      material: 'Envío del material que ya tienes y referencias de estilo.', cobertura: 'Producción de las piezas acordadas en cada evento, viaje o campaña.',
      briefing: 'Briefing: objetivos, referencias y calendario de publicación.', grabacion: 'Grabación con cámara, luz y sonido profesional.',
      foto: 'Sesión de fotos y selección de las mejores imágenes.', edicion: 'Edición y revisión con tu feedback antes de publicar.',
      desplazamiento: 'Desplazamientos y equipo ligero para eventos y viajes.', entrega: 'Entrega en los formatos de cada plataforma y en la fecha acordada.'
    }
  },
  'marca-personal': {
    objetivo: {
      clientes: ['Atraer clientes con tu marca personal', 'Que tu contenido explique a quién ayudas y cómo, para que la gente adecuada te escriba.'],
      imagen: ['Una imagen a la altura de tu trabajo', 'Una línea visual coherente con tu mensaje y tu sector.'],
      visibilidad: ['Ganar visibilidad en tu sector', 'Formatos recurrentes que te hagan reconocible.'],
      profesionalizar: ['Profesionalizar tu contenido', 'Más calidad y un sistema de trabajo para producir sin perder tiempo.'],
      ventas: ['Vender tus servicios o productos', 'Contenido que resuelve dudas y acerca a la contratación.'],
      otros: ['Contar quién eres y qué haces', 'Piezas que presenten tu trabajo con claridad.']
    },
    pilares: [['Autoridad', 'Lo que sabes: consejos, errores comunes y opiniones de tu sector.'], ['Método', 'Cómo trabajas, paso a paso.'], ['Personal', 'Tu día a día y por qué haces lo que haces.'], ['Prueba', 'Trabajos y casos propios que puedas enseñar.']],
    reels: [['El error que más veo', 'Hook en la primera frase y solución en menos de 30 segundos.'], ['Así lo hago yo', 'Tu proceso en tres pasos, con planos de recurso.'], ['Mito o verdad', 'Respuesta corta a una creencia común de tu sector.'], ['Un día conmigo', 'Detrás de cámara de tu trabajo real.']],
    retrato: 'Sesión de retrato con dos o tres estilos (profesional, de trabajo y más personal), pensada para web, LinkedIn y prensa.'
  },
  // Modalidades (artistas y creadores). El texto público de colaboraciones se edita en Captación › Configuración
  modalidades: {
    contratacion: 'Trabajamos con presupuesto, entregables y plazos cerrados por escrito.',
    colaboracion: 'Nos propones un proyecto creativo en colaboración, sin remuneración.',
    mixta: 'Una parte se contrata y otra se desarrolla en colaboración. Antes de empezar dejamos por escrito qué entra en cada una.',
    pasos_colaboracion: ['Valoramos tu propuesta: potencial creativo, afinidad con nuestro estilo, alcance y disponibilidad.', 'Si encaja para las dos partes, acordamos por escrito condiciones, entregables, publicaciones, costes y derechos de uso.', 'Cerramos concepto y fechas.'],
    pasos_mixta: ['Una propuesta que separa la parte contratada, con su presupuesto, de la parte en colaboración.', 'Acordamos por escrito entregables, publicaciones y derechos de uso de cada parte.'],
    aviso_colaboracion: 'Diagnóstico orientativo elaborado a partir de tus respuestas. No hemos analizado tus redes ni tu trabajo: es un punto de partida para hablarlo. La presentación de una propuesta no garantiza su aceptación.',
    alcance_artista: ['Una producción acotada y viable para las dos partes', 'Una idea clara, una localización y una jornada corta suelen ser el mejor punto de partida para una colaboración.'],
    alcance_creador: 'Empezar con un proyecto concreto y acotado para comprobar que la colaboración funciona para las dos partes.'
  },
  // Qué se propone según el servicio pedido. Nunca se mezclan: quien pide solo fotografía no ve textos de vídeo
  modulos: {
    necesidades: {
      tiempo: 'Delegar el trabajo para que no dependa de tu agenda.', ideas: 'Una dirección creativa clara y referencias acordadas antes de empezar.', conocimientos: 'Acompañamiento para decidir qué hacer, cómo y con qué objetivo.',
      equipo: 'Un equipo profesional sin tener que montarlo tú.', resultados: 'Orientar cada pieza a un objetivo concreto y comprobar si lo cumple.', delegar: 'Una persona que se encargue de todo de principio a fin.', imagen: 'Una imagen coherente con tu marca en todos los soportes.'
    },
    necesidades_redes: { tiempo: 'Delegar la producción y la publicación para que el contenido no dependa de tu agenda.', ideas: 'Un calendario de ideas y guiones pensado para tu proyecto, para no improvisar cada semana.', conocimientos: 'Acompañamiento en estrategia y formatos: qué publicar, cómo y con qué objetivo.', resultados: 'Revisar qué contenido funciona y reorientar las redes hacia tu objetivo, con datos.' },
    necesidades_video: { equipo: 'Un equipo técnico profesional (cámara, luz, sonido y edición) sin tener que montarlo tú.', imagen: 'Subir el nivel visual: iluminación, encuadre y edición coherentes con tu marca.' },
    necesidades_foto: { equipo: 'Un equipo fotográfico profesional sin tener que montarlo tú.', imagen: 'Subir el nivel visual: iluminación, encuadre y estilo coherentes con tu marca.' },
    estrategia: {
      video_mensual: 'Con un servicio continuado, lo eficaz es planificar por meses: una jornada de producción, un calendario cerrado y revisión de resultados cada mes.',
      video_puntual: 'Para un proyecto puntual, lo eficaz es grabar una vez y sacar todas las versiones: pieza principal y cortes para cada canal.',
      foto_mensual: 'Con un servicio continuado, lo eficaz es fijar una sesión de fotos periódica y mantener un banco de imágenes ordenado y siempre al día.',
      foto_puntual: 'Para un proyecto puntual, lo eficaz es concentrar en una sola sesión todas las imágenes que vas a necesitar y entregarlas listas para cada uso.',
      edicion: 'Lo eficaz es ordenar el material que ya existe, fijar un estilo con una primera pieza y editar el resto por lotes.',
      web: 'Lo eficaz es ordenar primero la información y la identidad, y diseñar después: así la web y la marca cuentan lo mismo.'
    },
    video: {
      restaurante: [['La persona detrás del pase', 'Mini-piezas con el equipo: quién cocina, quién recomienda y por qué.']],
      empresa: [['Así trabajamos', 'Un vídeo que enseña el proceso real del servicio o producto, con el equipo y los espacios, para la web y las propuestas comerciales.'], ['El problema que resolvéis', 'Vídeos cortos que plantean una duda frecuente del cliente y la resuelven en menos de 30 segundos.'], ['Producto en uso', 'Vídeo del producto en una situación real, para campañas y redes.'], ['Caras de la empresa', 'Vídeos breves del equipo para LinkedIn, la web y la página de contacto.']],
      evento: [['Un vídeo para la próxima convocatoria', 'Un aftermovie emocional de 60 a 90 segundos pensado para vender el siguiente evento.'], ['Contenido el mismo día', 'Clips verticales editados durante el evento para publicarlos mientras la gente sigue hablando de él.'], ['Voces del evento', 'Microentrevistas a asistentes y organizadores para dar contexto y prueba social.']],
      boda: [['La película de vuestro día', 'Un montaje que cuente la historia con los sonidos reales: votos, discursos y risas.'], ['Tráiler para compartir', 'Una versión de un minuto para enviar a familia y amigos.'], ['Momentos con sonido real', 'Grabar bien los votos y los discursos para que la película tenga vuestra voz.']]
    },
    foto: {
      restaurante: { ideas: [['Carrusel de carta', 'Los platos de la nueva sesión en un carrusel, con precios y cómo reservar.'], ['Ficha de Google renovada', 'Sustituir las fotos antiguas de la ficha por las nuevas, empezando por platos estrella y sala.'], ['Plato de la semana', 'Una foto destacada cada semana en stories con el plato que más queréis vender.']], ritmo: ['Renovar la fotografía con cada cambio de carta o de temporada.', 'Con un buen banco de fotos podéis publicar de forma constante sin producir cada semana.'] },
      empresa: { items: ['Producto o servicio en uso real, con una luz coherente en toda la serie.', 'Equipo y espacios de trabajo para la web, LinkedIn y propuestas comerciales.', 'Detalles y texturas para usar como recurso en presentaciones y redes.', 'Versiones horizontales y verticales de las imágenes principales.'], ideas: [['Producto en contexto', 'Fotografía del producto en uso real, no solo sobre fondo blanco, para campañas y catálogo.'], ['Caras de la empresa', 'Retratos del equipo para LinkedIn, la web y la página de contacto.'], ['El proceso en imágenes', 'Una serie que recorre cómo se hace el producto o servicio, para la web y las propuestas comerciales.']], ritmo: ['Una sesión cuando cambien producto, equipo o espacios.', 'Con un banco de imágenes ordenado hay material para la web, las propuestas y las publicaciones durante meses.'] },
      'marca-personal': { ideas: [['Retrato con intención', 'Una sesión pensada para tu web, LinkedIn y prensa, coherente con tu mensaje.'], ['Tu trabajo en imágenes', 'Fotos de tu día a día real: el espacio, las herramientas y los detalles.'], ['Tu método en un carrusel', 'Fotos propias para acompañar una explicación paso a paso de cómo trabajas.']], ritmo: ['Una sesión de retrato y otra cuando cambie tu imagen o tu oferta.', 'Con un banco de fotos variado tienes material para web, redes y prensa durante meses.'] },
      creador: { ideas: [['Sesión de perfil y portadas', 'Fotos para tus perfiles, portadas y colaboraciones, con un estilo que se mantenga en todas partes.'], ['Banco de fotos por temática', 'Varios escenarios y cambios de vestuario en una sesión, para publicar durante semanas.'], ['Fotos para marcas', 'Una selección para tu dossier: así una marca ve en un minuto cómo trabajas.']] },
      evento: { ideas: [['Galería del mismo día', 'Una selección de fotos lista para publicar mientras la gente sigue hablando del evento.'], ['Personas y detalles', 'Asistentes, ponentes, escenario y montaje: las imágenes que cuentan cómo fue.'], ['Imágenes para la próxima convocatoria', 'Fotos pensadas para anunciar el siguiente evento.']] },
      boda: { ideas: [['Retratos sin posado', 'Fotografía natural durante el día, con un rato reservado para retratos de pareja.'], ['Los detalles del día', 'Flores, mesa, manos y gestos: lo que pasa rápido y luego se agradece tener.'], ['Un reportaje con historia', 'Fotos ordenadas como un relato, de los preparativos a la fiesta.']] },
      artista: { items: ['Retratos para portada, prensa y plataformas.', 'Una serie con la misma dirección visual para anunciar el lanzamiento.', 'Fotos de directo o de estudio para completar el banco de imágenes.'], ideas: [['Portada con concepto', 'Una foto que resuma la canción y se reconozca en miniatura.'], ['Fotos de prensa', 'Una selección lista para medios, salas y festivales.'], ['Serie para el lanzamiento', 'Varias imágenes de la misma sesión para acompañar el anuncio y el estreno.']], ritmo: ['Una sesión por lanzamiento.', 'Así cada canción o proyecto tiene su propia imagen.'] }
    },
    foto_mensual: ['Una sesión de fotos al mes, con fecha fija.', 'Cada sesión se prepara con una lista cerrada de imágenes para cubrir las semanas siguientes.'],
    edicion: {
      items: ['Revisión del material que ya tienes y selección de lo que funciona.', 'Montaje con el ritmo que pide la plataforma donde lo vas a publicar.', 'Corrección de color, limpieza de sonido y subtítulos.', 'Exportación en los formatos que necesites: horizontal, vertical o cuadrado.'],
      ideas: [['Una pieza de prueba', 'Editar primero un vídeo corto para fijar ritmo, tipografía y color antes del resto.'], ['Plantilla propia', 'Cabecera, subtítulos y rótulos con tu estilo para que todo se reconozca.'], ['Nueva vida a lo que ya tienes', 'Recuperar material ya grabado y convertirlo en piezas cortas.']],
      ritmo: ['Entregas por lotes, con un calendario acordado.', 'Así puedes planificar tus publicaciones con antelación.']
    },
    web: {
      restaurante: { items: ['Carta, horarios, ubicación y reservas a un toque desde el móvil.', 'La misma identidad visual en la web, la carta y las redes.', 'Textos breves que expliquen vuestra cocina y lo que os hace distintos.', 'Una estructura fácil de actualizar cuando cambie la carta.'], ideas: [['Carta digital clara', 'Una carta que se lea bien en el móvil, sin descargar ningún archivo.'], ['Reserva en un toque', 'El botón de reservar siempre a la vista, en todas las páginas.'], ['Guía rápida de marca', 'Una página con colores, tipografías y usos del logotipo.']] },
      otro: { items: ['Una estructura clara: qué ofreces, para quién y cómo contactar.', 'Identidad visual coherente: logotipo, colores y tipografías aplicados en todos los soportes.', 'Diseño pensado primero para el móvil.', 'Textos breves y llamadas a la acción visibles.'], ideas: [['Una portada que se entiende en cinco segundos', 'Qué ofreces y cómo contactar, visible sin bajar.'], ['Una página por servicio', 'Cada servicio explicado por separado, con sus preguntas frecuentes.'], ['Guía rápida de marca', 'Una página con colores, tipografías y usos del logotipo para que todo sea coherente.']] }
    },
    pasos: { redes: 'Plan de contenidos y calendario de producción.', video: 'Plan de rodaje y calendario de entregas.', foto: 'Lista de fotos, localización y fecha de la sesión.', edicion: 'Revisión del material que ya tienes y una primera pieza de prueba.', web: 'Estructura de la web y referencias visuales antes de diseñar.', evento: 'Guion del día con los momentos que no pueden faltar.', artista: 'Revisión de referencias y concepto antes de cerrar la fecha de rodaje.' }
  },
  evento: { piezas: ['Aftermovie de 60 a 90 segundos', 'Clips verticales para publicar durante o justo después', 'Cobertura fotográfica completa', 'Microentrevistas a asistentes o ponentes'], plazo: 'Los plazos de entrega se fijan por escrito; si se planifica, una primera selección puede estar lista el mismo día.' },
  boda: { piezas: ['Película de boda', 'Tráiler de un minuto para compartir', 'Reportaje fotográfico', 'Clips verticales para redes'], plazo: 'Los plazos de entrega se fijan por escrito.' }
};

let diagCfg = null, diagCfgT = 0;
async function getDiagCfg(d) {
  if (diagCfg && Date.now() - diagCfgT < 60000) return diagCfg;
  const row = await d.prepare("SELECT v FROM cap_config WHERE k='diag'").first().catch(() => null);
  let o = {}; try { o = JSON.parse(row?.v || '{}'); } catch {}
  diagCfg = deepMerge(DIAG_DEF, o); diagCfgT = Date.now();
  return diagCfg;
}
function deepMerge(a, b) {
  if (Array.isArray(a) || Array.isArray(b) || typeof a !== 'object' || typeof b !== 'object' || !a || !b) return b === undefined ? a : b;
  const o = { ...a }; for (const k of Object.keys(b)) o[k] = deepMerge(a[k], b[k]); return o;
}

const FAM_DE = (C, genero) => { const g = String(genero || '').toLowerCase(); for (const [k, f] of Object.entries(C.artista.familias)) if (k !== 'otro' && f.claves.some(x => g.includes(x))) return k; return 'otro'; };
const addMonths = (ym, n) => { const m = /^(\d{4})-(\d{2})/.exec(ym || ''); if (!m) return null; const d = new Date(Date.UTC(+m[1], +m[2] - 1 + n, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };

// ---------- Coherencia con lo pedido ----------
const SERV_VIDEO = ['audiovisual', 'videoclip', 'contenido-redes', 'gestion-redes', 'campanas', 'grabacion', 'youtube', 'vertical', 'integral', 'dop'];
const SERV_REDES = ['contenido-redes', 'gestion-redes', 'vertical', 'youtube', 'integral'];
const SERV_ABIERTO = ['eventos', 'viajes', 'marcas']; // pueden ser foto, vídeo o ambas
const RE_VIDEO = /v[ií]deo|\breels?\b|rodaj|\brodar|\bgrab(a|ar|aci[oó]n|aciones|ado|amos)\b|audiovisual|aftermovie|pel[ií]cula|tr[aá]iler|\bclips?\b|teaser|visualizer|postproducci|microentrevista|\bediciones? (de|con|y|continua|que)\b|\beditar|\beditad|detr[aá]s de c[aá]mara|\bmontaje (que|con)\b|\bhook\b/i;
const RE_RODAJE = /rodaj|\brodar|\bgrabar\b|\bgrabaci[oó]n|jornada de (grabaci|producci|rodaj)|sesi[oó]n de producci/i;
const RE_FOTO = /\bfotos?\b|fotogr[aá]f|\bretrato/i;
const sinDop = t => String(t).replace(/direcci[oó]n de fotograf[ií]a|director(a)? de fotograf[ií]a/gi, '');
function alcance(rec) {
  const h = l => l.some(x => rec.has(x));
  const foto0 = h(['foto', 'integral']), rodaje0 = h(SERV_VIDEO), ed0 = rec.has('edicion');
  const abierto = h(SERV_ABIERTO) && !foto0 && !rodaje0 && !ed0;
  const a = { foto: foto0 || abierto, rodaje: rodaje0 || abierto, redes: h(SERV_REDES), web: h(['web-branding', 'integral']), edicion: ed0, abierto };
  a.video = a.rodaje || ed0;
  // ¿Puede aparecer este texto en el diagnóstico de esta persona?
  a.vale = t => (a.video || !RE_VIDEO.test(t)) && (a.rodaje || !RE_RODAJE.test(t)) && (a.foto || !RE_FOTO.test(sinDop(t)));
  return a;
}
const OBJ_SERV = { ventas: ['contenido-redes', 'campanas'], clientes: ['contenido-redes', 'web-branding'], imagen: ['foto', 'web-branding'], visibilidad: ['contenido-redes', 'gestion-redes'], profesionalizar: ['foto', 'audiovisual'], lanzamiento: ['audiovisual', 'campanas'], musica: ['videoclip'], evento: ['audiovisual', 'foto'] };
const DIF_ECO = { tiempo: 'falta de tiempo', ideas: 'falta de ideas', conocimientos: 'falta de conocimientos', equipo: 'falta de equipo profesional', resultados: 'tus redes no dan resultados', delegar: 'necesitas delegar', imagen: 'tu imagen no está al nivel que quieres' };
const intercalar = (...ls) => { const o = []; for (let i = 0; i < 6; i++) for (const l of ls) if (l[i]) o.push(l[i]); return o; };

// Nombre que se lee en el diagnóstico (se comparte por enlace y en PDF): empresa, nombre artístico o, si no hay, solo el de pila
const nombrePublico = (r, c) => c.empresa || lbl(r, 'nombre_artistico') || String(c.nombre || '').trim().split(/\s+/)[0] || '';
// Los diagnósticos guardados antes de este cambio empiezan el resumen con el nombre completo: se recorta al mostrarlos.
// Solo toca ese encabezado; lo que la persona escribió en su proyecto se respeta.
const RE_CAB = /^(.{1,160}?): (?=(?:restaurante|empresa o negocio|proyecto|marca personal|creador de contenido|agencia o productora|evento|boda)\b)/;
function diagPublico(dg, r, c) {
  if (!dg || typeof dg.resumen !== 'string') return dg;
  const m = RE_CAB.exec(dg.resumen); if (!m) return dg;
  const igual = (a, b) => !!b && a.trim().toLowerCase() === String(b).trim().toLowerCase();
  if (igual(m[1], c.empresa) || igual(m[1], lbl(r, 'nombre_artistico'))) return dg;
  return { ...dg, resumen: m[1].trim().split(/\s+/)[0] + dg.resumen.slice(m[1].length) };
}
// Fecha del acto (no la de contratación)
const fechaActo = r => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val(r, 'fecha_concreta') || ''); return m && MESES[+m[2] - 1] ? `${+m[3]} de ${MESES[+m[2] - 1]} de ${m[1]}` : ''; };
const sitio = r => { const u = lbl(r, 'ubicacion'); return /no lo s|en remoto/i.test(u) ? '' : u; };
const MOMENTOS = {
  preparativos: ['Preparativos', 'nervios, detalles y las personas que os acompañan antes de salir.'], ceremonia: ['Ceremonia', 'entrada, gestos y reacciones, sin interrumpir.'],
  retratos: ['Retratos de pareja', 'un rato corto a solas, con la mejor luz del día.'], coctel: ['Cóctel', 'familia y amigos con naturalidad, y los grupos que nos pidáis.'],
  banquete: ['Banquete y discursos', 'la mesa, las sorpresas y las palabras que queréis recordar.'], fiesta: ['Fiesta', 'el baile y el ambiente, sin cortar el ritmo.'], fuera: ['Preboda o postboda', 'una sesión aparte, sin prisas y en otro lugar.']
};
const COBERTURA_EV = {
  corporativo: 'Ponentes, asistentes, marca y espacio, con planos útiles para prensa, LinkedIn y la próxima edición.', marca: 'Producto, público e invitados, con la marca visible sin forzarla.',
  concierto: 'Escenario, público y ambiente, trabajando con la luz real de la sala.', deportivo: 'Acción, público y llegada, con las posiciones decididas de antemano.',
  privado: 'Las personas y los momentos importantes, con discreción.', otro: 'Lo que pasa, quién está y cómo es el ambiente.'
};
const ENTREGA_EV = {
  acto: ['Primera selección al acabar el acto.', 'Para llegar a ese plazo hay que prepararlo antes: qué imágenes son prioritarias, en qué formato y a quién se envían. El resto se entrega después, con fecha por escrito.'],
  dia: ['Primera entrega al día siguiente.', 'Conviene cerrar antes qué piezas van primero y en qué formato. El resto se entrega después, con fecha por escrito.'],
  semana: ['Entrega durante la semana siguiente.', 'Los plazos de cada pieza se fijan por escrito en la propuesta.'], calma: ['Entrega con calma.', 'Los plazos de cada pieza se fijan por escrito en la propuesta.']
};

function diagnosticar(r, c, C = DIAG_DEF) {
  const sector = val(r, 'sector') || 'otro';
  const obj = vals(r, 'objetivo'), dif = vals(r, 'dificultad'), colab = val(r, 'colaboracion'), pres = val(r, 'presupuesto'), rel = val(r, 'relacion');
  const esColab = rel === 'colaboracion', recurrente = esRecurrente(r);
  const nombre = nombrePublico(r, c);
  const S = [], partes = [];
  const T = C.servicios || SERV_TXT, M = C.modulos, MO = C.modalidades;
  const tier = budgetTier(r);
  // Servicios: los que la persona ha pedido. Solo si no ha elegido ninguno se sugieren uno o dos acordes con su
  // objetivo y presupuesto. Lo demás va a la preparación comercial privada.
  const pidioAses = vals(r, 'servicios').includes('asesoramiento');
  const rec = new Set(vals(r, 'servicios').filter(s => !['asesoramiento', 'nada'].includes(s)));
  if (sector === 'artista') { const pr = vals(r, 'produccion'), tv = vals(r, 'tipo_videoclip'); if (tv.length || !rec.size) rec.add('videoclip'); if (pr.includes('fotos')) rec.add('foto'); if (tv.includes('campana')) rec.add('campanas'); }
  if (!rec.size) {
    const sug = (OBJ_SERV[obj[0]] || []).concat({ restaurante: ['contenido-redes', 'foto'], creador: ['grabacion'], 'marca-personal': ['foto'], boda: ['foto', 'audiovisual'], evento: ['audiovisual', 'foto'] }[sector] || ['audiovisual']);
    [...new Set(sug)].slice(0, tier === 0 ? 1 : 2).forEach(x => rec.add(x));
    if (pidioAses) rec.add('asesoramiento');
  }
  const A = alcance(rec), ok = A.vale;
  const okI = l => (l || []).filter(([t, d]) => ok(t + ' ' + d)).map(([t, d]) => ({ t, d }));
  const secF = ['agencia', 'otro'].includes(sector) ? 'empresa' : sector;
  const MF = (M.foto[secF] || M.foto.empresa), MW = M.web[sector] || M.web.otro, MV = M.video[secF] || M.video.empresa;
  const mensual = ['mensual', 'campana'].includes(colab) || recurrente;
  const ritmoFoto = () => { const x = mensual ? M.foto_mensual : (MF.ritmo || M.foto.empresa.ritmo); S.push({ id: 'ritmo', t: 'Ritmo orientativo', k: 'destacado', h: x[0], p: x[1] }); };
  const VID_TIER = ['Uno o dos vídeos al mes', 'Un vídeo por semana', 'Dos vídeos por semana', 'De tres a cuatro vídeos por semana', 'De tres a cuatro vídeos por semana', 'Cuatro o más vídeos por semana'];
  // Apartados comunes de edición y de web: solo si se han pedido
  const modEdicion = () => { if (A.edicion && !A.rodaje) { S.push({ id: 'edicion', t: 'Propuesta de edición', k: 'lista', items: M.edicion.items }); if (sector !== 'creador') S.push({ id: 'ritmo-edicion', t: 'Entregas', k: 'destacado', h: M.edicion.ritmo[0], p: M.edicion.ritmo[1] }); } };
  const modWeb = () => { if (A.web) S.push({ id: 'web', t: 'Propuesta de web y marca', k: 'lista', items: MW.items }); };
  const ideasDe = video => intercalar(...[A.rodaje ? okI(video) : [], A.foto ? okI(MF.ideas) : [], A.edicion && !A.rodaje ? okI(M.edicion.ideas) : [], A.web ? okI(MW.ideas) : []].filter(l => l.length)).slice(0, 4);
  const estrategias = () => [
    A.rodaje ? M.estrategia[mensual ? 'video_mensual' : 'video_puntual'] : '', A.foto && !A.rodaje ? M.estrategia[mensual ? 'foto_mensual' : 'foto_puntual'] : '',
    A.edicion && !A.rodaje ? M.estrategia.edicion : '', A.web ? M.estrategia.web : ''].filter(Boolean);
  const nec = d => (A.redes && M.necesidades_redes[d]) || (A.video && ok(M.necesidades_video[d] || '') && M.necesidades_video[d]) || (A.foto && M.necesidades_foto[d]) || M.necesidades[d];
  let necesidades = dif.map(nec).filter(Boolean), formatos = [], ideas = [], paso3 = '';
  const seed = hashStr(JSON.stringify([obj, dif, vals(r, 'servicios'), colab, r.tipo_restaurante, r.genero, r.problema]));
  const ubic = sitio(r);
  const cab = t => `${nombre ? nombre + ': ' : ''}${t}`;

  if (sector === 'restaurante') {
    const R = C.restaurante, tipo = val(r, 'tipo_restaurante') || 'otro', prob = val(r, 'problema') || 'otro', redes = vals(r, 'redes_actuales'), fr = val(r, 'frecuencia'), loc = val(r, 'locales');
    const tipoR = lbl(r, 'tipo_restaurante'), contenido = A.rodaje || A.foto || A.edicion;
    partes.push(`${cab(tipoR && tipo !== 'otro' ? 'restaurante (' + tipoR.toLowerCase() + ')' : 'restaurante o negocio gastronómico')}${ubic ? ' en ' + ubic : ''}${loc === '2' ? ', con dos o tres locales' : loc === '4' ? ', con cuatro o más locales' : loc === 'apertura' ? ', a punto de abrir' : ''}.`);
    if (lbl(r, 'problema')) partes.push(`Reto principal: ${lbl(r, 'problema').toLowerCase()}.`);
    if (lbl(r, 'colaboracion')) partes.push(`Modalidad: ${lbl(r, 'colaboracion').toLowerCase()}.`);
    const ob = R.objetivo[prob] || R.objetivo.otro;
    S.push({ id: 'objetivo', t: 'Objetivo comercial', k: 'destacado', h: ob[0], p: contenido ? ob[1] : 'Que la web y la marca lo pongan fácil: qué se come, cómo es el sitio y cómo reservar.' });
    const est = contenido ? [R.estrategia.base[prob] || R.estrategia.base.otro] : [];
    if (contenido) {
      if (redes.includes('ninguna')) est.push(R.estrategia.ninguna);
      else if (fr && A.rodaje && R.estrategia.frecuencia[fr]) est.push(R.estrategia.frecuencia[fr]);
      else if (fr && A.foto) est.push(['nunca', 'poco'].includes(fr) ? R.estrategia.foto_poco : R.estrategia.foto_regular);
      if (redes.includes('tiktok') && A.rodaje) est.push(R.estrategia.tiktok);
      if (redes.includes('google') || redes.includes('ninguna')) est.push(A.foto ? R.estrategia.google : R.estrategia.google_base);
      if (loc === '2' || loc === '4') est.push(R.estrategia.multi);
    }
    if (A.web) est.push(M.estrategia.web);
    S.push({ id: 'estrategia', t: contenido ? 'Estrategia de contenido recomendada' : 'Estrategia recomendada', k: 'parrafos', items: est.filter(ok) });
    if (contenido) {
      const pd = R.pilares[tipo] || R.pilares.otro;
      S.push({ id: 'pilares', t: 'Pilares de contenido', k: 'pilares', items: R.pilares._base.map(([n, p], i) => ({ t: n, p: prob === 'mesas-vacias' || prob === 'redes-sin-clientes' ? [30, 20, 15, 35][i] : prob === 'imagen' ? [40, 25, 20, 15][i] : p, d: pd[i] })) });
    }
    const reels = (R.reels[tipo] || R.reels.otro).slice(); const ex = R.reels.extra[prob]; if (ex && A.redes) reels.splice(1, 0, ex);
    const reelsOk = okI(reels);
    if (A.rodaje) S.push({ id: 'reels', t: A.redes ? 'Ideas concretas de reels' : 'Ideas para vuestro vídeo', k: 'ideas', items: reelsOk.slice(0, A.redes ? 5 : 3) });
    if (A.foto) {
      const ft = R.foto.base.slice(); if (R.foto[tipo]) ft.splice(1, 0, R.foto[tipo]);
      if (redes.includes('google')) ft.push(R.foto.google); if (loc === '2' || loc === '4') ft.push(R.foto.multi); if (prob === 'apertura' || loc === 'apertura') ft.push(R.foto.apertura);
      S.push({ id: 'foto', t: 'Propuesta de fotografía', k: 'lista', items: ft.filter(ok) });
    }
    if (A.redes) {
      const rc = colab === 'mensual', nivel = rc && tier >= 2 ? 'alta' : rc && tier === 1 ? 'media' : rc && tier === 0 ? 'baja' : rc ? 'media' : 'puntual';
      const FREQ = { alta: R.frecuencia.alta, media: R.frecuencia.media, baja: 'Dos o tres reels al mes y stories varios días por semana, con una sesión de producción mensual.', puntual: 'Una sesión de producción y publicación escalonada durante las semanas siguientes.' };
      S.push({ id: 'frecuencia', t: 'Frecuencia orientativa de publicación', k: 'destacado', h: FREQ[nivel], p: R.frecuencia.nota + (tier >= 0 ? ' Calculada para el presupuesto que nos has indicado.' : '') });
      if (nivel === 'alta' || nivel === 'media') {
        const tiposDia = R.semana.tipos.slice();
        if (prob === 'mesas-vacias') { tiposDia[0] = 'Reel “plan para esta semana” con reserva'; tiposDia[1] = 'Stories con el plato o menú del día'; }
        if (tipo === 'brunch') { tiposDia[5] = 'Reel del brunch del sábado'; tiposDia[6] = 'Stories en directo del brunch'; }
        if (tipo === 'bar') { tiposDia[3] = 'Reel “esta noche”'; tiposDia[4] = 'Stories de la barra'; }
        const keep = nivel === 'alta' ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 4, 6];
        S.push({ id: 'semana', t: 'Ejemplo de planificación semanal', k: 'semana', items: R.semana.dias.map((d, i) => ({ d, c: keep.includes(i) ? tiposDia[i] : 'Descanso o stories espontáneas' })), nota: `Ejemplo con ${keep.length} días de publicación. Lo cerraríamos con vosotros.` });
      }
    } else if (A.foto && !A.rodaje) { ritmoFoto(); S.push({ id: 'ideas', t: 'Ideas para aprovechar las fotos', k: 'ideas', items: okI(MF.ideas) }); }
    modEdicion(); modWeb(); if (A.web && !A.rodaje && !A.foto) S.push({ id: 'ideas', t: 'Ideas concretas', k: 'ideas', items: okI(MW.ideas) });
    necesidades = contenido ? [ob[1]] : []; ideas = A.rodaje ? reelsOk : ideasDe([]);
    formatos = ['Reels verticales de platos en proceso (15-30 s)', 'Carruseles de carta con fotografía de producto', 'Stories del día a día en cocina y sala', 'Fotografía de carta y del local para Google y la web'].filter(ok);
  } else if (sector === 'artista' && A.rodaje) {
    const K = C.artista, fam = FAM_DE(C, lbl(r, 'genero')), F = K.familias[fam] || K.familias.otro, tv = vals(r, 'tipo_videoclip'), concepto = lbl(r, 'concepto'), prod = vals(r, 'produccion'), lanz = val(r, 'fecha_lanzamiento'), rod = val(r, 'fecha_rodaje');
    // Nombre de la pieza que ha pedido (no todo el mundo pide un videoclip)
    const clasico = !tv.length || tv.some(t => ['cinematografico', 'narrativo', 'performance', 'vertical', 'campana'].includes(t));
    const pieza = clasico ? 'videoclip' : tv.includes('visualizer') ? 'visualizer' : tv.includes('live') ? 'live session' : 'teaser';
    const px = t => pieza === 'videoclip' ? t : t.replace(/\b(del|el|un) videoclip\b/gi, (m, a) => pieza === 'live session' ? { del: 'de la', el: 'la', un: 'una' }[a.toLowerCase()] + ' live session' : a + ' ' + pieza);
    const a = [lbl(r, 'nombre_artistico'), lbl(r, 'genero')].filter(Boolean).join(' · ');
    if (a) partes.push(a + '.');
    partes.push(`Proyecto musical${ubic ? (/no lo s|remoto/i.test(ubic) ? '' : ' con rodaje en ' + ubic) : ''}.`);
    if (lbl(r, 'tipo_videoclip')) partes.push(`Formato: ${lbl(r, 'tipo_videoclip').toLowerCase()}.`);
    if (rod) partes.push(`Rodaje previsto: ${mes(rod)}.`);
    if (lanz) partes.push(`Lanzamiento previsto: ${mes(lanz)}.`);
    S.push({ id: 'direccion', t: 'Dirección creativa sugerida', k: 'destacado', h: F.direccion, p: fam !== 'otro' ? `Por el género que indicas (${lbl(r, 'genero')}).` : '' });
    const otra = F.concepto[seed % F.concepto.length];
    S.push({ id: 'concepto', t: 'Concepto visual', k: 'parrafos', items: (concepto ? [`Partiendo de tu idea: «${concepto.slice(0, 220)}». La desarrollaríamos con un elemento visual que se repita en el videoclip, la portada y los avances, para que la canción tenga una imagen propia.`, 'Otra forma de llevarla: ' + otra.charAt(0).toLowerCase() + otra.slice(1)] : F.concepto.map((x, i) => `Opción ${i + 1}: ${x}`)).map(px) });
    S.push({ id: 'estetica', t: 'Estética cinematográfica', k: 'texto', p: F.estetica });
    S.push({ id: 'luz', t: 'Propuesta de iluminación', k: 'texto', p: F.luz });
    S.push({ id: 'paleta', t: 'Paleta de colores orientativa', k: 'paleta', items: F.paleta.map(([n, hex]) => ({ n, hex })) });
    const lug = F.lugares.slice();
    if (ubic && !/no lo s|remoto/i.test(ubic)) lug.push(`Opciones reales en ${ubic} según la idea final${prod.includes('localizacion') ? ' (incluimos la búsqueda de localización)' : ''}.`);
    S.push({ id: 'lugares', t: 'Tipología de localizaciones', k: 'lista', items: lug });
    S.push({ id: 'narrativa', t: 'Propuesta de narrativa', k: 'parrafos', items: [...new Set((tv.length ? tv : ['cinematografico']).map(t => K.narrativa[t]).filter(Boolean))].slice(0, 2) });
    const cuando = d => d === 0 ? (lanz ? mes(lanz) : 'Día del estreno') : (d < 0 ? Math.abs(d) + ' días antes' : d + ' días después');
    let promo = (pieza === 'teaser' ? [['Teaser vertical de 10-15 s', -7], ['Segundo avance con otro momento de la canción', -3], ['Estreno de la canción', 0]] : K.promo)
      .filter(([t]) => !(/making/i.test(t) && !prod.includes('making')) && !(/versión vertical/i.test(t) && tv.length === 1 && tv[0] === 'vertical')).map(([t, d]) => ({ t: px(t), w: cuando(d) }));
    if (prod.includes('fotos')) promo.splice(2, 0, { t: 'Fotos de portada y prensa', w: 'Antes del lanzamiento' });
    S.push({ id: 'promo', t: 'Piezas promocionales para redes', k: 'timeline', items: promo.filter(x => ok(x.t)), nota: rod && lanz ? (rod < lanz ? `Con rodaje en ${mes(rod)} y estreno en ${mes(lanz)}, hay margen para edición, color y todas las piezas.` : 'Las fechas de rodaje y estreno están muy juntas: conviene revisarlas para dejar margen a la edición.') : lanz ? 'Conviene rodar con al menos tres o cuatro semanas de margen antes del estreno.' : '' });
    if (esColab) S.push({ id: 'alcance', t: 'Alcance recomendado', k: 'destacado', h: MO.alcance_artista[0], p: MO.alcance_artista[1] });
    else S.push({ id: 'presupuesto', t: rel === 'mixta' ? 'Recomendaciones para la parte contratada' : 'Recomendaciones según tu presupuesto', k: 'destacado', h: pres && pres !== 'asesoramiento' ? lbl(r, 'presupuesto') : 'Presupuesto por definir', p: K.tiers[pres] || K.tiers.asesoramiento });
    formatos = tv.map(t => VIDEOCLIP_TIPO[t]).filter(Boolean); if (!formatos.length) formatos = ['Videoclip principal'];
    necesidades = [F.direccion].concat(lanz ? ['Planificar el rodaje con margen para edición, color y piezas promocionales antes del lanzamiento.'] : []);
    ideas = F.concepto.map((x, i) => ({ t: 'Concepto ' + (i + 1), d: px(x) })); paso3 = M.pasos.artista;
  } else if (sector === 'creador') {
    const K = C.creador, pl = val(r, 'plataforma') || 'varias', fc = val(r, 'frecuencia_c'), vol = val(r, 'volumen');
    partes.push(`${cab('creador de contenido')}${lbl(r, 'plataforma') ? ' en ' + lbl(r, 'plataforma').replace(/\s*\(.*\)/, '') : ''}${lbl(r, 'audiencia') ? ', con una comunidad de ' + lbl(r, 'audiencia').toLowerCase().replace(/^de /, '') : ''}${ubic ? ', en ' + ubic : ''}.`);
    if (lbl(r, 'servicios')) partes.push(`${esColab ? 'Propones' : 'Necesitas'}: ${lbl(r, 'servicios').toLowerCase()}.`);
    if (lbl(r, 'frecuencia_c')) partes.push(`Frecuencia: ${lbl(r, 'frecuencia_c').toLowerCase()}.`);
    const pf = A.abierto ? K.plataforma_cobertura : A.rodaje ? (K.plataforma[pl] || K.plataforma.varias) : A.foto ? (K.plataforma_foto[pl] || K.plataforma_foto.varias) : K.plataforma_edicion;
    S.push({ id: 'perfil', t: 'Tu perfil como creador', k: 'destacado', h: pf[0], p: pf[1] + (A.rodaje && A.foto && !A.abierto ? ' ' + K.mas_foto : '') });
    const pedidos = [...rec].map(x => K.servicio[x]).filter(Boolean);
    if (pedidos.length) S.push({ id: 'pedido', t: esColab ? 'Lo que propones' : 'Lo que nos pides', k: 'lista', items: pedidos });
    const nivel = ['semanal', 'mensual-varias'].includes(fc) ? (tier >= 2 ? 'habitual' : 'mensual') : 'proyecto';
    const notas = esColab ? [MO.alcance_creador] : [];
    if (!esColab) { if (A.rodaje) notas.push(A.abierto && nivel !== 'proyecto' ? 'Cobertura planificada mes a mes: cerramos por adelantado las fechas de eventos, viajes o campañas.' : K.formato[nivel]); else { if (A.foto) notas.push(K.formato_foto[nivel]); if (A.edicion) notas.push(K.formato_edicion[nivel]); } }
    if (['13-30', '30+'].includes(vol)) { if (A.rodaje && !A.abierto) notas.push(tier >= 0 && tier <= 1 ? K.capacidad.ajustada : K.capacidad.alta); else if (A.edicion) notas.push(K.capacidad.edicion); }
    if (A.foto && !A.video) notas.push(K.capacidad.foto);
    S.push({ id: 'formato', t: 'Formato de trabajo recomendado', k: 'parrafos', items: notas });
    const propias = okI((K.ideas[pl] || K.ideas.varias).filter(([, , req]) => !req || A.abierto || req.some(x => rec.has(x))));
    const resto = intercalar(A.rodaje ? okI(K.ideas.varias.filter(([, , req]) => !req || req.some(x => rec.has(x)))) : [], A.foto ? okI(MF.ideas) : [], A.edicion ? okI(M.edicion.ideas) : []);
    ideas = propias.slice(0, 4); for (const x of resto) if (ideas.length < 3 && !ideas.some(y => y.t === x.t)) ideas.push(x);
    S.push({ id: 'ideas', t: 'Ideas para tu contenido', k: 'ideas', items: ideas });
    const flujo = [K.flujo.briefing];
    if (A.edicion && !A.rodaje) flujo.push(K.flujo.material);
    if (A.abierto) flujo.push(K.flujo.cobertura); else if (A.rodaje) flujo.push(K.flujo.grabacion);
    if (rec.has('foto')) flujo.push(K.flujo.foto);
    if (A.video && !A.abierto) flujo.push(K.flujo.edicion);
    if (rec.has('eventos') || rec.has('viajes')) flujo.push(K.flujo.desplazamiento);
    flujo.push(K.flujo.entrega); S.push({ id: 'flujo', t: 'Flujo de producción', k: 'lista', items: flujo });
    formatos = pedidos;
  } else if (sector === 'marca-personal') {
    const P = C['marca-personal'];
    partes.push(`${cab('marca personal')}${ubic ? ' en ' + ubic : ''}.`);
    if (obj.length) partes.push(`Objetivo: ${lbl(r, 'objetivo').toLowerCase()}.`);
    const ob = P.objetivo[obj[0]] || P.objetivo.otros, contenido = A.rodaje || A.foto || A.edicion;
    S.push({ id: 'posicionamiento', t: 'Posicionamiento', k: 'destacado', h: ob[0], p: ok(ob[1]) ? ob[1] : '' });
    if (contenido) S.push({ id: 'pilares', t: 'Pilares de contenido', k: 'pilares', items: P.pilares.map(([t, d], i) => ({ t, d, p: [30, 25, 20, 25][i] })) });
    if (A.foto) S.push({ id: 'retrato', t: 'Propuesta de fotografía', k: 'texto', p: P.retrato });
    modEdicion(); modWeb();
    ideas = ideasDe(P.reels); S.push({ id: 'ideas', t: A.redes && !A.foto && !A.web ? 'Ideas de reels' : 'Ideas concretas', k: 'ideas', items: ideas });
    if (A.rodaje) S.push({ id: 'frecuencia', t: 'Frecuencia orientativa', k: 'destacado', h: A.redes || mensual ? (VID_TIER[tier] || 'Uno o dos vídeos por semana') + (mensual ? ', con una jornada de grabación al mes.' : ', a partir de una sesión de grabación planificada.') : 'Una pieza principal y sus versiones cortas, a partir de una sesión de grabación planificada.', p: tier >= 0 ? 'Orientativo y calculado para el presupuesto que nos has indicado. Lo ajustaríamos a tu disponibilidad.' : 'Orientativo: lo ajustaríamos a tu disponibilidad.' });
    else if (A.foto) ritmoFoto();
    formatos = ['Sesión de retrato profesional', 'Reels hablando a cámara con subtítulos', 'Carruseles de contenido de valor', 'Vídeo de presentación para la web'].filter(ok);
  } else if (sector === 'evento' || sector === 'boda') {
    const E = C[sector];
    partes.push(`${cab(SECTOR_TXT[sector])}${ubic ? ' en ' + ubic : ''}.`);
    const boda = sector === 'boda', fecha = fechaActo(r), tEv = val(r, 'tipo_evento'), ent = ENTREGA_EV[val(r, 'entrega')], privado = tEv === 'privado';
    if (lbl(r, 'tipo_evento') && tEv !== 'otro') partes.push(lbl(r, 'tipo_evento') + '.');
    partes.push(fecha ? `Fecha ${boda ? 'de la boda' : 'del evento'}: ${fecha}.` : `Fecha ${boda ? 'de la boda' : 'del evento'}: por decidir.`);
    if (lbl(r, 'duracion') && val(r, 'duracion') !== 'no-claro') partes.push(`Duración: ${lbl(r, 'duracion').toLowerCase()}.`);
    S.push({ id: 'fecha', t: 'La fecha', k: 'destacado', h: fecha ? fecha.charAt(0).toUpperCase() + fecha.slice(1) + (ubic ? ' · ' + ubic : '') : 'Todavía por decidir', p: fecha ? 'Es lo primero que comprobamos. La fecha queda reservada cuando lo confirmamos por escrito.' : `Podemos orientaros ya. Avisadnos en cuanto tengáis ${boda ? 'una fecha o un par de opciones' : 'fecha'} para comprobar la disponibilidad.`.replace('orientaros', boda ? 'orientaros' : 'orientarte').replace('Avisadnos', boda ? 'Avisadnos' : 'Avísanos').replace('tengáis', boda ? 'tengáis' : 'tengas') });
    const mom = vals(r, 'momentos').map(x => MOMENTOS[x]).filter(Boolean);
    if (mom.length) S.push({ id: 'momentos', t: 'Los momentos que queréis cubrir', k: 'lista', items: mom.map(([t, d]) => `${t}: ${d}`) });
    if (!boda && COBERTURA_EV[tEv] && (A.foto || A.rodaje)) S.push({ id: 'cobertura', t: 'Cómo lo cubriríamos', k: 'texto', p: COBERTURA_EV[tEv] + ({ dia: ' Para un día completo conviene cerrar un horario con los momentos clave.', varios: ' Al durar varios días, preparamos un plan de cobertura para cada jornada.' }[val(r, 'duracion')] || '') });
    // En el cuestionario de eventos «vídeo resumen» y «clips» se eligen por separado: solo se propone lo pedido
    const pide = vals(r, 'servicios'), sinResumen = !!tEv && pide.includes('contenido-redes') && !pide.includes('audiovisual'), sinClips = !!tEv && pide.includes('audiovisual') && !pide.includes('contenido-redes');
    const cuadra = t => !(privado && /ponentes|entrevistas/i.test(t)) && !(sinResumen && /aftermovie|entrevistas/i.test(t)) && !(sinClips && /clips verticales/i.test(t));
    const pz = E.piezas.filter(cuadra).filter(x => ok(x) && (A.rodaje || A.foto) && (RE_FOTO.test(x) ? A.foto : A.rodaje));
    if (pz.length) S.push({ id: 'piezas', t: 'Cobertura y piezas propuestas', k: 'lista', items: pz });
    if (!pz.length) S.push({ id: 'estrategia', t: 'Estrategia recomendada', k: 'parrafos', items: estrategias() });
    modEdicion(); modWeb();
    ideas = ideasDe(MV).filter(x => !(privado && /convocatoria|siguiente evento|pr[oó]ximo evento|prueba social/i.test(x.t + ' ' + x.d)) && cuadra(x.t + ' ' + x.d.replace(/ponentes, /i, ''))).map(x => privado ? { ...x, d: x.d.replace('Asistentes, ponentes, escenario y montaje', 'Invitados, espacio y montaje') } : x); S.push({ id: 'ideas', t: 'Ideas para ' + (sector === 'boda' ? 'vuestra boda' : 'tu evento'), k: 'ideas', items: ideas });
    if (ent) S.push({ id: 'plazos', t: 'Entregas', k: 'destacado', h: ent[0], p: ent[1] }); else if (pz.length) S.push({ id: 'plazos', t: 'Entregas', k: 'texto', p: E.plazo });
    formatos = pz; if (pz.length) paso3 = M.pasos.evento;
  } else {
    const E = C.empresa, contenido = A.rodaje || A.foto || A.edicion;
    partes.push(`${cab(SECTOR_TXT[sector] || 'proyecto')}${ubic ? ' en ' + ubic : ''}.`);
    if (obj.length) partes.push(`Objetivo: ${lbl(r, 'objetivo').toLowerCase()}.`);
    if (lbl(r, 'colaboracion')) partes.push(`Modalidad: ${lbl(r, 'colaboracion').toLowerCase()}.`);
    const ob = E.objetivo[obj[0]] || E.objetivo.otros;
    S.push({ id: 'objetivo', t: 'Objetivo comercial', k: 'destacado', h: ob[0], p: (ok(ob[1]) ? ob[1] : '') + (obj[1] && E.objetivo[obj[1]] ? ' Además: ' + E.objetivo[obj[1]][0].toLowerCase() + '.' : '') });
    const est = [];
    if (dif.length) est.push('Lo que más te frena ahora: ' + dif.map(d => DIF_ECO[d]).filter(Boolean).join(' y ') + '. ' + dif.map(nec).filter(Boolean).join(' '));
    S.push({ id: 'estrategia', t: 'Estrategia recomendada', k: 'parrafos', items: est.concat(estrategias()) });
    if (contenido) S.push({ id: 'pilares', t: 'Pilares de contenido', k: 'pilares', items: E.pilares.map(([t, d], i) => ({ t, d, p: obj.includes('ventas') ? [35, 20, 15, 30][i] : [30, 25, 20, 25][i] })) });
    if (A.foto) S.push({ id: 'foto', t: 'Propuesta de fotografía', k: 'lista', items: (MF.items || M.foto.empresa.items).filter(ok) });
    modEdicion(); modWeb();
    ideas = ideasDe(MV); S.push({ id: 'ideas', t: 'Ideas concretas', k: 'ideas', items: ideas });
    if (A.rodaje) {
      S.push({ id: 'produccion', t: 'Producción', k: 'texto', p: E.produccion.replace('{y_fotos}', A.foto ? 'y una selección de fotografías' : '').replace(/,? varios cortes verticales \./, ' y varios cortes verticales.') });
      S.push({ id: 'frecuencia', t: 'Frecuencia orientativa', k: 'texto', p: mensual ? 'Orientativo: ' + (VID_TIER[tier] || 'dos o tres piezas por semana').toLowerCase() + ', con una jornada de producción al mes.' + (tier >= 0 ? ' Calculado para el presupuesto indicado.' : '') : E.frecuencia.puntual });
    } else if (A.foto) ritmoFoto();
    formatos = ['Vídeo corporativo corto para la web y LinkedIn', 'Reels de producto o servicio', 'Fotografía de equipo y espacios', 'Piezas para campañas en formato vertical y cuadrado'].filter(t => ok(t) && (A.rodaje || RE_FOTO.test(t)));
  }

  // Modalidad (artistas y creadores): en colaboración se informa de cómo se valora, sin hablar de presupuestos
  if (rel && MO[rel] && ['artista', 'creador'].includes(sector)) {
    const pol = String(C.colab_texto || COLAB_DEF).split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
    const economica = rec.has('marcas') || recurrente; // campaña de marca o necesidad recurrente
    const eco = x => /presupuest|econ[oó]mic|tarifa|€/i.test(x);
    const items = [MO[rel]].concat(rel === 'colaboracion' ? pol.filter((x, i) => i > 0 && (!eco(x) || economica)) : rel === 'mixta' ? pol.slice(1) : []);
    S.splice(1, 0, { id: 'relacion', t: 'Modalidad: ' + RELACIONES[rel].toLowerCase(), k: 'parrafos', items });
  }
  let servicios = [...rec].slice(0, 5).map(s => T[s] || s);
  if (sector === 'artista' && A.rodaje) { const tv = vals(r, 'tipo_videoclip').map(t => VIDEOCLIP_TIPO[t]).filter(Boolean); if (tv.length) servicios = tv.concat([...rec].filter(s => !['videoclip', 'campanas'].includes(s)).map(s => T[s] || s)).slice(0, 5); }
  const t_servicios = esColab ? 'Áreas de la propuesta' : 'Servicios recomendados';
  S.push({ id: 'servicios', t: t_servicios, k: 'chips', items: servicios });
  if (!necesidades.length) necesidades.push('Concretar objetivos y formatos para que cada pieza tenga una función clara.');
  // Próximos pasos: según el canal disponible, la modalidad y lo que ha pedido
  const urg = val(r, 'inicio'), hablar = telValido(c.telefono) ? 'Una llamada' : 'Una videollamada';
  if (!paso3) paso3 = M.pasos[A.redes ? 'redes' : A.rodaje ? 'video' : A.foto ? 'foto' : A.edicion ? 'edicion' : 'web'];
  const pasos = esColab ? MO.pasos_colaboracion.slice() : [
    urg === 'ya' || urg === '2-semanas' ? hablar + ' de 20 minutos esta misma semana para revisar tu proyecto y las fechas.' : hablar + ' de 20 minutos para revisar tu proyecto y aclarar dudas.',
    ...(rel === 'mixta' ? MO.pasos_mixta : [pres === 'asesoramiento' || !pres ? 'Te orientamos sobre qué presupuesto tiene sentido según lo que quieres conseguir.' : 'Una propuesta adaptada a tu presupuesto, con el alcance y los entregables por escrito.']),
    paso3];
  return {
    v: 2, sector, modalidad: rel || '', titulo: SECTOR_TXT[sector] ? 'Diagnóstico para tu ' + SECTOR_TXT[sector] : 'Tu diagnóstico',
    resumen: partes.join(' '), secciones: S.filter(x => !Array.isArray(x.items) || x.items.length), necesidades: necesidades.filter(ok).slice(0, 4), servicios, t_servicios, formatos: formatos.slice(0, 5), ideas: ideas.slice(0, 3), pasos,
    aviso: esColab ? MO.aviso_colaboracion : C.aviso
  };
}

// ================== CAPTACIÓN · MÓDULOS 2 ==================
// Editor de cuestionarios, landings y diagnósticos (borradores, versiones, publicación),
// campañas, creatividades, seguimiento comercial (tareas) y plantillas de mensajes.
// Nada de esto envía mensajes ni toca plataformas publicitarias: todo es manual.

const CAP2_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS cap_docs (id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL, slug TEXT NOT NULL, nombre TEXT, borrador TEXT, publicado TEXT, version INTEGER DEFAULT 0, creado TEXT, actualizado TEXT, publicado_en TEXT, UNIQUE(tipo, slug))`,
  `CREATE TABLE IF NOT EXISTS cap_docs_ver (id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL, version INTEGER NOT NULL, contenido TEXT, nota TEXT, creado TEXT)`,
  `CREATE TABLE IF NOT EXISTS cap_campanas (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, plataforma TEXT, sector TEXT, objetivo TEXT, presupuesto_diario REAL, presupuesto_total REAL, inicio TEXT, fin TEXT, landing TEXT, utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, estado TEXT DEFAULT 'borrador', gasto REAL, notas TEXT, creado TEXT, actualizado TEXT)`,
  `CREATE TABLE IF NOT EXISTS cap_creatividades (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, tipo TEXT, formato TEXT, duracion INTEGER, sector TEXT, campana_id INTEGER, hook TEXT, guion TEXT, copy TEXT, cta TEXT, url_media TEXT, url_miniatura TEXT, utm_content TEXT, estado TEXT DEFAULT 'idea', gasto REAL, impresiones INTEGER, clics INTEGER, notas TEXT, creado TEXT, actualizado TEXT)`,
  `CREATE TABLE IF NOT EXISTS cap_tareas (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER, titulo TEXT NOT NULL, tipo TEXT DEFAULT 'tarea', vence TEXT, estado TEXT DEFAULT 'pendiente', prioridad TEXT DEFAULT 'normal', notas TEXT, creado TEXT, hecha_en TEXT)`,
  `CREATE TABLE IF NOT EXISTS cap_plantillas (id INTEGER PRIMARY KEY AUTOINCREMENT, canal TEXT NOT NULL, nombre TEXT NOT NULL, asunto TEXT, cuerpo TEXT, creado TEXT, actualizado TEXT)`
];
const PLANTILLAS_DEF = [
  ['whatsapp', 'Primer contacto tras el diagnóstico', '', 'Hola {nombre}, soy Daniel Salavera. He visto el diagnóstico que has hecho en la web{empresa_para} y me gustaría comentarlo contigo. ¿Te viene bien hablar 20 minutos esta semana?'],
  ['whatsapp', 'Seguimiento sin respuesta', '', 'Hola {nombre}, te escribo de nuevo por tu diagnóstico (ref. {ref}). Si te encaja, te propongo dos huecos para hablarlo. ¡Sin compromiso!'],
  ['whatsapp', 'Seguimiento de presupuesto', '', 'Hola {nombre}, ¿has podido revisar la propuesta que te envié? Si quieres ajustamos algo del alcance o las fechas.'],
  ['email', 'Diagnóstico y siguiente paso', 'Tu diagnóstico · SALAVERA', 'Hola {nombre},\n\nGracias por completar el diagnóstico en danielsalavera.com. Puedes volver a verlo aquí: {diagnostico_url}\n\nMe gustaría comentarlo contigo y proponerte los siguientes pasos. ¿Qué día te viene bien para hablar 20 minutos?\n\nDaniel Salavera\nhello@danielsalavera.com · 608 408 012']
];
const SEG_DEF = { sin_respuesta_dias: 3, presupuesto_dias: 5, estancada_dias: 10 };
const ABIERTAS = ['nuevo', 'pendiente', 'contactado', 'reunion_agendada', 'reunion_realizada', 'presupuesto_enviado', 'negociacion', 'seguimiento'];

let cap2Ready = false;
async function cap2db(env) {
  const d = await capdb(env);
  if (cap2Ready) return d;
  await d.batch(CAP2_SCHEMA.map(s => d.prepare(s)));
  const n = await d.prepare('SELECT COUNT(*) n FROM cap_plantillas').first();
  if (!n || !n.n) { const now = new Date().toISOString(); for (const [c, nm, a, b] of PLANTILLAS_DEF) await d.prepare('INSERT INTO cap_plantillas (canal,nombre,asunto,cuerpo,creado,actualizado) VALUES (?,?,?,?,?,?)').bind(c, nm, a, b, now, now).run(); }
  cap2Ready = true;
  return d;
}
const num = v => v === '' || v == null || isNaN(+v) ? null : +v;
const slugOk = s => /^[a-z0-9][a-z0-9-]{1,40}$/.test(s || '');
const bodyJson = async req => { try { return await req.json(); } catch { return null; } };

// ---------- Validación del contenido editable ----------
const TIPOS_PASO = ['single', 'multi', 'fields', 'location'];
function validarDoc(tipo, c) {
  if (!c || typeof c !== 'object') return 'Contenido vacío';
  const size = JSON.stringify(c).length;
  if (size > 200000) return 'El contenido es demasiado grande';
  if (tipo === 'form') {
    if (!Array.isArray(c.steps) || !c.steps.length) return 'El cuestionario necesita al menos una pregunta';
    const ids = new Set();
    for (const [i, s] of c.steps.entries()) {
      if (!slugOk(String(s.id || '').replace(/_/g, '-'))) return `Pregunta ${i + 1}: identificador no válido (minúsculas, números, guiones)`;
      if (ids.has(s.id)) return `Pregunta ${i + 1}: identificador repetido (${s.id})`; ids.add(s.id);
      if (!TIPOS_PASO.includes(s.type)) return `Pregunta ${i + 1}: tipo no válido`;
      if (!String(s.q || '').trim()) return `Pregunta ${i + 1}: falta el texto de la pregunta`;
      if ((s.type === 'single' || s.type === 'multi') && (!Array.isArray(s.options) || s.options.length < 2)) return `Pregunta ${i + 1}: necesita al menos dos respuestas`;
      if (s.options) for (const o of s.options) if (!String(o.v || '').trim() || !String(o.l || '').trim()) return `Pregunta ${i + 1}: hay una respuesta sin texto o sin valor`;
      if (s.type === 'fields' && (!Array.isArray(s.fields) || !s.fields.length)) return `Pregunta ${i + 1}: añade al menos un campo`;
      if (s.when && (!s.when.id || !(Array.isArray(s.when.in) || Array.isArray(s.when.notIn)))) return `Pregunta ${i + 1}: condición incompleta`;
    }
    for (const [i, s] of c.steps.entries()) if (s.when && !ids.has(s.when.id) && !(c.preset || {})[s.when.id]) return `Pregunta ${i + 1}: la condición depende de una pregunta que no existe (${s.when.id})`;
  }
  if (tipo === 'landing') {
    const urlOk = u => !u || /^(https:\/\/|\/)[^\s"'<>]*$/.test(u);
    for (const k of ['imagen', 'video', 'cta_url']) if (!urlOk(c[k])) return `El enlace de «${k}» debe empezar por https:// o /`;
    if (c.form && !slugOk(c.form)) return 'Cuestionario no válido';
  }
  return null;
}

// ---------- Métricas por campaña / creatividad ----------
async function metricas(D, where, args) {
  const leads = (await D.prepare(`SELECT id, puntuacion, etapa, es_cliente, relacion FROM leads WHERE IFNULL(archivado,0)=0 AND clase IS NULL AND priv_estado IS NULL AND ${where}`).bind(...args).all()).results;
  const ids = leads.map(l => l.id);
  let reuniones = 0, fact = 0;
  if (ids.length) {
    const js = JSON.stringify(ids);
    const r = await D.prepare(`SELECT COUNT(DISTINCT lead_id) n FROM cap_reuniones WHERE estado IN ('agendada','realizada') AND lead_id IN (SELECT value FROM json_each(?))`).bind(js).first();
    reuniones = r?.n || 0;
    const f = await D.prepare(`SELECT SUM(total) t FROM facturas WHERE estado IN ('emitida','pagada') AND lead_id IN (SELECT value FROM json_each(?))`).bind(js).first();
    fact = f?.t || 0;
  }
  const etReu = ['reunion_agendada', 'reunion_realizada', 'presupuesto_enviado', 'negociacion', 'ganado'];
  reuniones = Math.max(reuniones, leads.filter(l => etReu.includes(l.etapa)).length);
  const com = leads.filter(l => l.relacion !== 'colaboracion'); // las colaboraciones no cuentan como clientes ni como cualificados
  return { leads: leads.length, colaboraciones: leads.length - com.length, cualificados: com.filter(l => (l.puntuacion || 0) >= 60).length, reuniones, clientes: com.filter(l => l.es_cliente || l.etapa === 'ganado').length, facturacion: Math.round(fact * 100) / 100 };
}
function costes(m, gasto) {
  const g = num(gasto);
  const div = (a, b) => b ? Math.round((a / b) * 100) / 100 : null;
  return { ...m, gasto: g, cpl: g != null ? div(g, m.leads) : null, cpl_cualificado: g != null ? div(g, m.cualificados) : null, coste_reunion: g != null ? div(g, m.reuniones) : null, cac: g != null ? div(g, m.clientes) : null, cierre: m.leads ? Math.round((m.clientes / m.leads) * 1000) / 10 : null, roas: g ? div(m.facturacion, g) : null, rentabilidad: g != null && m.facturacion ? Math.round((m.facturacion - g) * 100) / 100 : null };
}

// ---------- GET públicos ----------
async function capPublicGet2(req, env, p, D0, u) {
  if (p !== '/api/captacion/publico') return null;
  const D = await cap2db(env);
  const tipo = u.searchParams.get('tipo'), slug = u.searchParams.get('slug');
  if (!['form', 'landing'].includes(tipo) || !slugOk(slug)) return json({ ok: false }, 400, cors(req));
  const r = await D.prepare('SELECT publicado, version FROM cap_docs WHERE tipo=? AND slug=? AND publicado IS NOT NULL').bind(tipo, slug).first();
  if (!r) return json({ ok: true, contenido: null }, 200, { ...cors(req), 'cache-control': 'public, max-age=60' });
  let c = null; try { c = JSON.parse(r.publicado); } catch {}
  return json({ ok: true, version: r.version, contenido: c }, 200, { ...cors(req), 'cache-control': 'public, max-age=60' });
}

// ---------- Rutas privadas ----------
async function capPrivate2(req, env, p, url) {
  if (!/^\/api\/captacion\/admin\/(docs|campanas|creatividades|tareas|plantillas|seguimiento|backup)/.test(p)) return null;
  const D = await cap2db(env);
  const now = new Date().toISOString();
  const ok = (o, s = 200) => json({ ok: true, ...o }, s, cors(req));
  const bad = (e, s = 400) => json({ ok: false, error: e }, s, cors(req));
  let m;

  // ===== Documentos editables (cuestionarios, landings, diagnóstico) =====
  if (p === '/api/captacion/admin/docs' && req.method === 'GET') {
    const tipo = url.searchParams.get('tipo');
    const { results } = await D.prepare(`SELECT id,tipo,slug,nombre,version,creado,actualizado,publicado_en, (publicado IS NOT NULL) publicado_ok, (borrador IS NOT publicado) cambios FROM cap_docs ${tipo ? 'WHERE tipo=?' : ''} ORDER BY tipo, nombre`).bind(...(tipo ? [tipo] : [])).all();
    return ok({ docs: results });
  }
  if (p === '/api/captacion/admin/docs' && req.method === 'POST') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    if (!['form', 'landing', 'diag'].includes(d.tipo)) return bad('Tipo no válido');
    if (!slugOk(d.slug)) return bad('El identificador solo admite minúsculas, números y guiones');
    const err = validarDoc(d.tipo, d.contenido); if (err) return bad(err);
    const ex = await D.prepare('SELECT id FROM cap_docs WHERE tipo=? AND slug=?').bind(d.tipo, d.slug).first();
    if (ex) return bad('Ya existe uno con ese identificador');
    const r = await D.prepare('INSERT INTO cap_docs (tipo,slug,nombre,borrador,version,creado,actualizado) VALUES (?,?,?,?,0,?,?)').bind(d.tipo, d.slug, clip(d.nombre, 120) || d.slug, JSON.stringify(d.contenido), now, now).run();
    return ok({ id: r.meta.last_row_id });
  }
  if ((m = p.match(/^\/api\/captacion\/admin\/docs\/(\d+)$/))) {
    const id = +m[1];
    const doc = await D.prepare('SELECT * FROM cap_docs WHERE id=?').bind(id).first();
    if (!doc) return bad('No encontrado', 404);
    if (req.method === 'GET') {
      const vers = (await D.prepare('SELECT id,version,nota,creado FROM cap_docs_ver WHERE doc_id=? ORDER BY version DESC LIMIT 50').bind(id).all()).results;
      for (const k of ['borrador', 'publicado']) { try { doc[k] = JSON.parse(doc[k] || 'null'); } catch { doc[k] = null; } }
      return ok({ doc, versiones: vers });
    }
    if (req.method === 'PUT') {
      const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
      const err = validarDoc(doc.tipo, d.contenido); if (err) return bad(err);
      await D.prepare('UPDATE cap_docs SET borrador=?, nombre=?, actualizado=? WHERE id=?').bind(JSON.stringify(d.contenido), clip(d.nombre, 120) || doc.nombre, now, id).run();
      return ok({});
    }
    if (req.method === 'DELETE') {
      if (doc.publicado) return bad('Está publicado: despublícalo antes de borrarlo');
      await D.prepare('DELETE FROM cap_docs WHERE id=?').bind(id).run();
      await D.prepare('DELETE FROM cap_docs_ver WHERE doc_id=?').bind(id).run();
      return ok({});
    }
  }
  if ((m = p.match(/^\/api\/captacion\/admin\/docs\/(\d+)\/(publicar|despublicar|duplicar|restaurar)$/)) && req.method === 'POST') {
    const id = +m[1], act = m[2];
    const doc = await D.prepare('SELECT * FROM cap_docs WHERE id=?').bind(id).first();
    if (!doc) return bad('No encontrado', 404);
    const d = (await bodyJson(req)) || {};
    if (act === 'publicar') {
      let c; try { c = JSON.parse(doc.borrador); } catch { return bad('Borrador dañado'); }
      const err = validarDoc(doc.tipo, c); if (err) return bad(err);
      const v = (doc.version || 0) + 1;
      await D.prepare('UPDATE cap_docs SET publicado=borrador, version=?, publicado_en=?, actualizado=? WHERE id=?').bind(v, now, now, id).run();
      await D.prepare('INSERT INTO cap_docs_ver (doc_id,version,contenido,nota,creado) VALUES (?,?,?,?,?)').bind(id, v, doc.borrador, clip(d.nota, 300), now).run();
      if (doc.tipo === 'diag') { await D.prepare("INSERT OR REPLACE INTO cap_config (k,v) VALUES ('diag',?)").bind(doc.borrador).run(); diagCfg = null; }
      return ok({ version: v });
    }
    if (act === 'despublicar') {
      await D.prepare('UPDATE cap_docs SET publicado=NULL, actualizado=? WHERE id=?').bind(now, id).run();
      if (doc.tipo === 'diag') { await D.prepare("DELETE FROM cap_config WHERE k='diag'").run(); diagCfg = null; }
      return ok({});
    }
    if (act === 'duplicar') {
      if (!slugOk(d.slug)) return bad('El identificador solo admite minúsculas, números y guiones');
      const ex = await D.prepare('SELECT id FROM cap_docs WHERE tipo=? AND slug=?').bind(doc.tipo, d.slug).first();
      if (ex) return bad('Ya existe uno con ese identificador');
      let c = {}; try { c = JSON.parse(doc.borrador || '{}'); } catch {}
      if (doc.tipo === 'form') c.id = d.slug;
      const r = await D.prepare('INSERT INTO cap_docs (tipo,slug,nombre,borrador,version,creado,actualizado) VALUES (?,?,?,?,0,?,?)').bind(doc.tipo, d.slug, clip(d.nombre, 120) || (doc.nombre + ' (copia)'), JSON.stringify(c), now, now).run();
      return ok({ id: r.meta.last_row_id });
    }
    if (act === 'restaurar') {
      const v = await D.prepare('SELECT contenido FROM cap_docs_ver WHERE doc_id=? AND version=?').bind(id, +d.version).first();
      if (!v) return bad('Versión no encontrada');
      await D.prepare('UPDATE cap_docs SET borrador=?, actualizado=? WHERE id=?').bind(v.contenido, now, id).run();
      return ok({});
    }
  }
  if ((m = p.match(/^\/api\/captacion\/admin\/docs\/(\d+)\/version\/(\d+)$/)) && req.method === 'GET') {
    const v = await D.prepare('SELECT contenido, version, nota, creado FROM cap_docs_ver WHERE doc_id=? AND version=?').bind(+m[1], +m[2]).first();
    if (!v) return bad('No encontrada', 404);
    let c = null; try { c = JSON.parse(v.contenido); } catch {}
    return ok({ version: v.version, nota: v.nota, creado: v.creado, contenido: c });
  }
  if (p === '/api/captacion/admin/docs/diag-defecto' && req.method === 'GET') return ok({ contenido: DIAG_DEF });
  if (p === '/api/captacion/admin/docs/diag-prueba' && req.method === 'POST') {
    // Vista previa del diagnóstico con un borrador de contenido, sin guardar nada
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    return ok({ diagnostico: diagnosticar(normalizar(cleanAnswers(d.respuestas || {})), { nombre: '', telefono: '600000000' }, { ...deepMerge(d.contenido ? DIAG_DEF : await getDiagCfg(D), d.contenido || {}), colab_texto: await getColab(D) }) });
  }

  // ===== Campañas =====
  const CAMP = ['nombre', 'plataforma', 'sector', 'objetivo', 'presupuesto_diario', 'presupuesto_total', 'inicio', 'fin', 'landing', 'utm_source', 'utm_medium', 'utm_campaign', 'estado', 'gasto', 'notas'];
  const campVals = d => CAMP.map(k => ['presupuesto_diario', 'presupuesto_total', 'gasto'].includes(k) ? num(d[k]) : clip(d[k], k === 'notas' ? 2000 : 160));
  const campErr = d => {
    if (!clip(d.nombre, 160)) return 'Ponle un nombre a la campaña';
    if (d.utm_campaign && !/^[a-z0-9][a-z0-9_.-]{1,80}$/.test(d.utm_campaign)) return 'El utm_campaign solo admite minúsculas, números, guiones, puntos y guiones bajos';
    if (d.estado && !['borrador', 'activa', 'pausada', 'finalizada'].includes(d.estado)) return 'Estado no válido';
    if (d.inicio && d.fin && d.fin < d.inicio) return 'La fecha de fin es anterior a la de inicio';
    for (const k of ['presupuesto_diario', 'presupuesto_total', 'gasto']) if (d[k] !== '' && d[k] != null && (isNaN(+d[k]) || +d[k] < 0)) return 'Los importes deben ser números positivos';
    return null;
  };
  if (p === '/api/captacion/admin/campanas' && req.method === 'GET') {
    const { results } = await D.prepare('SELECT * FROM cap_campanas ORDER BY COALESCE(inicio, creado) DESC').all();
    for (const c of results) {
      const mt = c.utm_campaign ? await metricas(D, "json_extract(utm,'$.utm_campaign')=?", [c.utm_campaign]) : { leads: 0, cualificados: 0, reuniones: 0, clientes: 0, facturacion: 0 };
      const vis = c.utm_campaign ? await D.prepare("SELECT COUNT(DISTINCT sesion) n FROM cap_eventos WHERE evento='PageView' AND utm_campaign=?").bind(c.utm_campaign).first() : null;
      c.m = { ...costes(mt, c.gasto), visitas: vis?.n || 0 };
      c.creatividades = (await D.prepare('SELECT COUNT(*) n FROM cap_creatividades WHERE campana_id=?').bind(c.id).first())?.n || 0;
    }
    return ok({ campanas: results });
  }
  if (p === '/api/captacion/admin/campanas' && req.method === 'POST') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    const e = campErr(d); if (e) return bad(e);
    if (d.utm_campaign && await D.prepare('SELECT id FROM cap_campanas WHERE utm_campaign=?').bind(d.utm_campaign).first()) return bad('Ya hay una campaña con ese utm_campaign');
    const r = await D.prepare(`INSERT INTO cap_campanas (${CAMP.join(',')},creado,actualizado) VALUES (${CAMP.map(() => '?').join(',')},?,?)`).bind(...campVals({ estado: 'borrador', ...d }), now, now).run();
    return ok({ id: r.meta.last_row_id });
  }
  if ((m = p.match(/^\/api\/captacion\/admin\/campanas\/(\d+)$/))) {
    const id = +m[1];
    if (req.method === 'PUT') {
      const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
      const e = campErr(d); if (e) return bad(e);
      if (d.utm_campaign && await D.prepare('SELECT id FROM cap_campanas WHERE utm_campaign=? AND id<>?').bind(d.utm_campaign, id).first()) return bad('Ya hay una campaña con ese utm_campaign');
      await D.prepare(`UPDATE cap_campanas SET ${CAMP.map(k => k + '=?').join(',')}, actualizado=? WHERE id=?`).bind(...campVals(d), now, id).run();
      return ok({});
    }
    if (req.method === 'DELETE') { await D.prepare('UPDATE cap_creatividades SET campana_id=NULL WHERE campana_id=?').bind(id).run(); await D.prepare('DELETE FROM cap_campanas WHERE id=?').bind(id).run(); return ok({}); }
  }

  // ===== Creatividades =====
  const CRE = ['nombre', 'tipo', 'formato', 'duracion', 'sector', 'campana_id', 'hook', 'guion', 'copy', 'cta', 'url_media', 'url_miniatura', 'utm_content', 'estado', 'gasto', 'impresiones', 'clics', 'notas'];
  const creVals = d => CRE.map(k => ['duracion', 'campana_id', 'impresiones', 'clics'].includes(k) ? (num(d[k]) == null ? null : Math.round(num(d[k]))) : k === 'gasto' ? num(d[k]) : clip(d[k], ['guion', 'copy', 'notas'].includes(k) ? 4000 : 300));
  const creErr = d => {
    if (!clip(d.nombre, 160)) return 'Ponle un nombre a la creatividad';
    if (d.utm_content && !/^[a-z0-9][a-z0-9_.-]{1,80}$/.test(d.utm_content)) return 'El utm_content solo admite minúsculas, números, guiones, puntos y guiones bajos';
    for (const k of ['url_media', 'url_miniatura']) if (d[k] && !/^https:\/\/[^\s"'<>]+$/.test(d[k])) return 'Los enlaces deben empezar por https://';
    return null;
  };
  if (p === '/api/captacion/admin/creatividades' && req.method === 'GET') {
    const { results } = await D.prepare('SELECT c.*, k.nombre campana, k.utm_campaign FROM cap_creatividades c LEFT JOIN cap_campanas k ON k.id=c.campana_id ORDER BY c.actualizado DESC').all();
    for (const c of results) {
      const mt = c.utm_content ? await metricas(D, "json_extract(utm,'$.utm_content')=?" + (c.utm_campaign ? " AND json_extract(utm,'$.utm_campaign')=?" : ''), c.utm_campaign ? [c.utm_content, c.utm_campaign] : [c.utm_content]) : { leads: 0, cualificados: 0, reuniones: 0, clientes: 0, facturacion: 0 };
      c.m = { ...costes(mt, c.gasto), ctr: c.impresiones && c.clics != null ? Math.round((c.clics / c.impresiones) * 10000) / 100 : null };
    }
    return ok({ creatividades: results });
  }
  if (p === '/api/captacion/admin/creatividades' && req.method === 'POST') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    const e = creErr(d); if (e) return bad(e);
    const r = await D.prepare(`INSERT INTO cap_creatividades (${CRE.join(',')},creado,actualizado) VALUES (${CRE.map(() => '?').join(',')},?,?)`).bind(...creVals({ estado: 'idea', ...d }), now, now).run();
    return ok({ id: r.meta.last_row_id });
  }
  if ((m = p.match(/^\/api\/captacion\/admin\/creatividades\/(\d+)$/))) {
    const id = +m[1];
    if (req.method === 'PUT') { const d = await bodyJson(req); if (!d) return bad('Datos no válidos'); const e = creErr(d); if (e) return bad(e); await D.prepare(`UPDATE cap_creatividades SET ${CRE.map(k => k + '=?').join(',')}, actualizado=? WHERE id=?`).bind(...creVals(d), now, id).run(); return ok({}); }
    if (req.method === 'DELETE') { await D.prepare('DELETE FROM cap_creatividades WHERE id=?').bind(id).run(); return ok({}); }
  }

  // ===== Tareas =====
  if (p === '/api/captacion/admin/tareas' && req.method === 'POST') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    if (!clip(d.titulo, 300)) return bad('Escribe la tarea');
    { const g = await privGuard(D, d.lead_id); if (g) return bad(g, 423); }
    if (d.vence && isNaN(Date.parse(d.vence))) return bad('Fecha no válida');
    const r = await D.prepare('INSERT INTO cap_tareas (lead_id,titulo,tipo,vence,estado,prioridad,notas,creado) VALUES (?,?,?,?,?,?,?,?)').bind(num(d.lead_id), clip(d.titulo, 300), clip(d.tipo, 30) || 'tarea', clip(d.vence, 30), 'pendiente', ['alta', 'normal', 'baja'].includes(d.prioridad) ? d.prioridad : 'normal', clip(d.notas, 2000), now).run();
    if (d.lead_id) await logAct(D, +d.lead_id, 'recordatorio', 'Tarea creada: ' + clip(d.titulo, 300) + (d.vence ? ' (' + clip(d.vence, 30).replace('T', ' ') + ')' : ''));
    return ok({ id: r.meta.last_row_id });
  }
  if ((m = p.match(/^\/api\/captacion\/admin\/tareas\/(\d+)$/))) {
    const id = +m[1];
    if (req.method === 'PATCH') {
      const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
      const t = await D.prepare('SELECT * FROM cap_tareas WHERE id=?').bind(id).first(); if (!t) return bad('No encontrada', 404);
      const estado = ['pendiente', 'hecha'].includes(d.estado) ? d.estado : t.estado;
      await D.prepare('UPDATE cap_tareas SET titulo=?, vence=?, estado=?, prioridad=?, notas=?, hecha_en=? WHERE id=?').bind(clip(d.titulo ?? t.titulo, 300), d.vence !== undefined ? clip(d.vence, 30) : t.vence, estado, d.prioridad || t.prioridad, d.notas !== undefined ? clip(d.notas, 2000) : t.notas, estado === 'hecha' ? (t.hecha_en || now) : null, id).run();
      if (estado === 'hecha' && t.estado !== 'hecha' && t.lead_id) await logAct(D, t.lead_id, 'recordatorio', 'Tarea completada: ' + t.titulo);
      return ok({});
    }
    if (req.method === 'DELETE') { await D.prepare('DELETE FROM cap_tareas WHERE id=?').bind(id).run(); return ok({}); }
  }

  // ===== Seguimiento comercial =====
  if (p === '/api/captacion/admin/seguimiento' && req.method === 'GET') {
    let cfg = { ...SEG_DEF }; try { Object.assign(cfg, JSON.parse((await D.prepare("SELECT v FROM cap_config WHERE k='seguimiento'").first())?.v || '{}')); } catch {}
    const tz = 'Europe/Madrid';
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: tz });
    const hace = n => new Date(Date.now() - n * 864e5).toISOString();
    const L = 'l.id, l.nombre, l.empresa, l.telefono, l.email, l.etapa, l.puntuacion, l.prioridad, l.creado, l.actualizado, l.proximo_seguimiento, l.relacion';
    const NC = "IFNULL(l.relacion,'')<>'colaboracion'";
    const ph = ABIERTAS.map(() => '?').join(',');
    const pend = (await D.prepare(`SELECT ${L} FROM leads l WHERE IFNULL(archivado,0)=0 AND priv_estado IS NULL AND ${NC} AND IFNULL(etapa,'nuevo') IN ('nuevo','pendiente') ORDER BY puntuacion DESC, creado ASC LIMIT 100`).all()).results;
    const sinResp = (await D.prepare(`SELECT ${L}, (SELECT MAX(creado) FROM cap_actividad a WHERE a.lead_id=l.id) ult FROM leads l WHERE IFNULL(archivado,0)=0 AND priv_estado IS NULL AND ${NC} AND etapa IN ('contactado','seguimiento') AND COALESCE((SELECT MAX(creado) FROM cap_actividad a WHERE a.lead_id=l.id), l.actualizado, l.creado) < ? ORDER BY ult ASC LIMIT 100`).bind(hace(cfg.sin_respuesta_dias)).all()).results;
    const pres = (await D.prepare(`SELECT p.id, p.num, p.titulo, p.total, p.actualizado, p.creado, p.lead_id, l.nombre, l.empresa, l.telefono FROM presupuestos p LEFT JOIN leads l ON l.id=p.lead_id WHERE l.priv_estado IS NULL AND l.papelera IS NULL AND p.estado='enviado' AND COALESCE(p.actualizado,p.creado) < ? ORDER BY COALESCE(p.actualizado,p.creado) ASC LIMIT 100`).bind(hace(cfg.presupuesto_dias)).all()).results;
    const reu = (await D.prepare(`SELECT r.id, r.inicio, r.formato, r.lead_id, l.nombre, l.empresa FROM cap_reuniones r LEFT JOIN leads l ON l.id=r.lead_id WHERE l.priv_estado IS NULL AND l.papelera IS NULL AND r.estado='agendada' AND r.inicio >= ? AND r.inicio < ? ORDER BY r.inicio ASC`).bind(new Date(Date.now() - 2 * 3600e3).toISOString(), new Date(Date.now() + 7 * 864e5).toISOString()).all()).results;
    const est = (await D.prepare(`SELECT ${L} FROM leads l WHERE IFNULL(archivado,0)=0 AND priv_estado IS NULL AND IFNULL(etapa,'nuevo') IN (${ph}) AND IFNULL(etapa,'nuevo') NOT IN ('nuevo','pendiente') AND ${NC} AND COALESCE(l.actualizado,l.creado) < ? ORDER BY COALESCE(l.actualizado,l.creado) ASC LIMIT 100`).bind(...ABIERTAS, hace(cfg.estancada_dias)).all()).results;
    const colabs = (await D.prepare(`SELECT ${L} FROM leads l WHERE IFNULL(archivado,0)=0 AND priv_estado IS NULL AND l.relacion='colaboracion' AND IFNULL(etapa,'nuevo') IN (${ph}) ORDER BY creado ASC LIMIT 100`).bind(...ABIERTAS).all()).results;
    const tareas = (await D.prepare(`SELECT t.*, l.nombre, l.empresa, l.telefono FROM cap_tareas t LEFT JOIN leads l ON l.id=t.lead_id WHERE l.priv_estado IS NULL AND l.papelera IS NULL AND t.estado='pendiente' ORDER BY (t.vence IS NULL), t.vence ASC LIMIT 300`).all()).results;
    const segs = (await D.prepare(`SELECT ${L} FROM leads l WHERE IFNULL(archivado,0)=0 AND priv_estado IS NULL AND proximo_seguimiento IS NOT NULL AND proximo_seguimiento<>'' AND substr(proximo_seguimiento,1,10) <= ? AND IFNULL(etapa,'nuevo') IN (${ph}) ORDER BY proximo_seguimiento ASC`).bind(hoy, ...ABIERTAS).all()).results;
    const dia = t => (t.vence || '').slice(0, 10);
    return ok({ hoy, cfg, pendientes: pend, sin_respuesta: sinResp, presupuestos: pres, reuniones: reu, estancadas: est, colaboraciones: colabs,
      tareas_hoy: tareas.filter(t => dia(t) === hoy), tareas_vencidas: tareas.filter(t => dia(t) && dia(t) < hoy), tareas_proximas: tareas.filter(t => !dia(t) || dia(t) > hoy),
      seguimientos_hoy: segs.filter(l => l.proximo_seguimiento.slice(0, 10) === hoy), seguimientos_vencidos: segs.filter(l => l.proximo_seguimiento.slice(0, 10) < hoy) });
  }
  if (p === '/api/captacion/admin/seguimiento' && req.method === 'PUT') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    const c = {}; for (const k of Object.keys(SEG_DEF)) { const v = Math.round(+d[k]); if (!(v >= 1 && v <= 90)) return bad('Los días deben estar entre 1 y 90'); c[k] = v; }
    await D.prepare("INSERT OR REPLACE INTO cap_config (k,v) VALUES ('seguimiento',?)").bind(JSON.stringify(c)).run();
    return ok({ cfg: c });
  }

  // ===== Plantillas =====
  if (p === '/api/captacion/admin/plantillas' && req.method === 'GET') return ok({ plantillas: (await D.prepare('SELECT * FROM cap_plantillas ORDER BY canal, nombre').all()).results });
  if (p === '/api/captacion/admin/plantillas' && req.method === 'POST') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    if (!['whatsapp', 'email'].includes(d.canal) || !clip(d.nombre, 120) || !clip(d.cuerpo, 4000)) return bad('Completa canal, nombre y texto');
    const r = await D.prepare('INSERT INTO cap_plantillas (canal,nombre,asunto,cuerpo,creado,actualizado) VALUES (?,?,?,?,?,?)').bind(d.canal, clip(d.nombre, 120), clip(d.asunto, 200), clip(d.cuerpo, 4000), now, now).run();
    return ok({ id: r.meta.last_row_id });
  }
  if ((m = p.match(/^\/api\/captacion\/admin\/plantillas\/(\d+)$/))) {
    if (req.method === 'PUT') { const d = await bodyJson(req); if (!d || !clip(d.nombre, 120) || !clip(d.cuerpo, 4000)) return bad('Completa nombre y texto'); await D.prepare('UPDATE cap_plantillas SET canal=?, nombre=?, asunto=?, cuerpo=?, actualizado=? WHERE id=?').bind(['whatsapp', 'email'].includes(d.canal) ? d.canal : 'whatsapp', clip(d.nombre, 120), clip(d.asunto, 200), clip(d.cuerpo, 4000), now, +m[1]).run(); return ok({}); }
    if (req.method === 'DELETE') { await D.prepare('DELETE FROM cap_plantillas WHERE id=?').bind(+m[1]).run(); return ok({}); }
  }

  // ===== Copia de seguridad (descarga JSON, solo lectura) =====
  if (p === '/api/captacion/admin/backup' && req.method === 'GET') {
    const out = { exportado: now, version: CAP_VERSION, tablas: {} };
    for (const t of ['leads', 'presupuestos', 'facturas', 'cap_actividad', 'cap_reuniones', 'cap_config', 'cap_docs', 'cap_docs_ver', 'cap_campanas', 'cap_creatividades', 'cap_tareas', 'cap_plantillas', 'cap_priv_solicitudes', 'cap_priv_registro']) {
      try { out.tablas[t] = (await D.prepare(`SELECT * FROM ${t}${t === 'cap_config' ? " WHERE k<>'gcal'" : ''}`).all()).results; /* sin la clave de Google */ } catch (e) { out.tablas[t] = []; }
    }
    return new Response(JSON.stringify(out), { status: 200, headers: { ...cors(req), 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="salavera-copia-${now.slice(0, 10)}.json"`, 'cache-control': 'no-store' } });
  }
  return null;
}

// ---------- Límite de intentos de acceso al panel (10 fallos por IP cada 15 minutos) ----------
async function loginBloqueado(req, env) {
  try { const D = await capdb(env); await D.prepare('CREATE TABLE IF NOT EXISTS cap_login (id INTEGER PRIMARY KEY AUTOINCREMENT, ip_hash TEXT, creado TEXT)').run();
    const n = await D.prepare('SELECT COUNT(*) n FROM cap_login WHERE ip_hash=? AND creado>?').bind(await ipHash(req, env), new Date(Date.now() - 15 * 60e3).toISOString()).first();
    return (n?.n || 0) >= 10; } catch (e) { return false; }
}
async function loginFallo(req, env) {
  try { const D = await capdb(env); await D.prepare('INSERT INTO cap_login (ip_hash, creado) VALUES (?,?)').bind(await ipHash(req, env), new Date().toISOString()).run();
    await D.prepare('DELETE FROM cap_login WHERE creado<?').bind(new Date(Date.now() - 864e5).toISOString()).run(); } catch (e) {}
}

// ================== PREPARACIÓN COMERCIAL (privado) ==================
// Genera, con las respuestas reales del contacto, un guion para preparar el primer contacto y la reunión.
// Solo se sirve desde rutas autenticadas del panel. Los argumentos usan datos reales de la web.

const CASOS_SECTOR = {
  restaurante: ['Piri Piri', 'Casa García', 'Casa Marius', 'Taberna Pedraza', 'Shambala Lounge', 'Juana la Loca'],
  artista: ['Rels B', '1K, Omar Montes', 'Kaydy Cain'],
  empresa: ['Hawkers', 'Tilta', 'Norvine', 'Jeep', 'Monster Energy × TGB × MotoGP'],
  agencia: ['Hawkers', 'Tilta', 'Jeep', 'Monster Energy × TGB × MotoGP'],
  'marca-personal': ['Matías Prats', 'David Wedge Tattoo', 'Sofía Martín', 'Juseph'],
  creador: ['Leyendas de Internet', 'La Mesa de TGB (Jay P, Nil Ojeda, Georgina)', 'Juseph', 'Gory'],
  evento: ['Capital Bra', 'Feria de Sevilla', 'San Silvestre Vallecana', 'TGB · Día de la Burger'],
  boda: ['Boda Mariana & George'],
  otro: ['Rels B', 'Hawkers', 'Piri Piri']
};
const UPSELL = {
  foto: 'Sesión de fotografía (carta, producto, retrato o equipo) aprovechando la misma jornada.',
  'contenido-redes': 'Piezas verticales para redes, producidas en la misma jornada.',
  'gestion-redes': 'Gestión mensual de redes para dar continuidad al contenido.',
  audiovisual: 'Vídeo de presentación para la web y la ficha de Google.',
  'web-branding': 'Web o revisión de identidad visual para que todo el material tenga dónde lucir.',
  campanas: 'Versiones de las piezas adaptadas a anuncios (9:16, 4:5 y 1:1).',
  edicion: 'Edición y color de material que ya tenga grabado.',
  videoclip: 'Videoclip o visualizer para el siguiente lanzamiento.'
};
const UPSELL_CREADOR = { foto: 'Sesión de fotos para perfil, portadas y colaboraciones en la misma jornada.', grabacion: 'Grabación con equipo profesional además de lo que ya hace por su cuenta.', edicion: 'Edición de sus vídeos para que solo tenga que grabar y publicar.', vertical: 'Recortes verticales de cada pieza larga.', youtube: 'Vídeo largo para YouTube a partir del mismo rodaje.', eventos: 'Acompañamiento a eventos y presentaciones.', marcas: 'Producción de sus campañas con marcas.' };
const UPSELL_ARTISTA = ['Fotos de portada y prensa en el mismo rodaje.', 'Teasers y recortes verticales para la promoción del lanzamiento.', 'Making of para alimentar las redes después del estreno.', 'Visualizer para otro tema del mismo proyecto.'];

// Cómo se nombra el encargo en los mensajes, según el servicio principal
const SERV_MSG = { foto: 'la sesión de fotos', audiovisual: 'la producción audiovisual', videoclip: 'el videoclip', 'contenido-redes': 'el contenido para redes', 'gestion-redes': 'la gestión de las redes', campanas: 'la campaña', edicion: 'la edición de vídeo', dop: 'la dirección de fotografía', 'web-branding': 'la web y la marca', integral: 'la producción completa', grabacion: 'la grabación de vídeos', youtube: 'los vídeos para YouTube', vertical: 'el contenido vertical', eventos: 'la cobertura de eventos', viajes: 'los trabajos fuera de tu ciudad', marcas: 'las campañas con marcas' };
// Canal real de contacto: sin teléfono válido nunca se propone llamada ni WhatsApp
function canalDe(l) {
  const tel = telValido(l.telefono), mail = !!l.email && okEmail(String(l.email)), p = String(l.pref_contacto || l.canal || '').toLowerCase();
  if (tel && mail) return /llama|tel/.test(p) ? 'llamada' : /mail|correo/.test(p) ? 'email' : 'whatsapp';
  return tel ? (/llama|tel/.test(p) ? 'llamada' : 'whatsapp') : mail ? 'email' : 'ninguno';
}

function prepararVenta(l) {
  const r = l.respuestas || {}, dg = l.diagnostico || {}, u = l.utm || {};
  const sector = l.sector || val(r, 'sector') || 'otro';
  const first = String(l.nombre || '').split(' ')[0] || 'hola';
  const cliente = l.empresa || lbl(r, 'nombre_artistico') || l.nombre || 'el contacto';
  const pres = val(r, 'presupuesto'), colab = val(r, 'colaboracion'), urg = val(r, 'inicio');
  const serv = vals(r, 'servicios');
  const recurrente = esRecurrente(r);
  const acto = ['boda', 'evento'].includes(sector), fActo = acto ? fechaActo(r) : '', dias = fActo ? Math.ceil((Date.parse(val(r, 'fecha_concreta')) - Date.now()) / 864e5) : null;
  const rel = l.relacion && RELACIONES[l.relacion] ? l.relacion : val(r, 'relacion') || 'contratacion', esColab = rel === 'colaboracion', mixta = rel === 'mixta';
  const canal = canalDe(l), conTel = telValido(l.telefono), CAN = { whatsapp: 'WhatsApp', llamada: 'llamada', email: 'correo electrónico', ninguno: 'ningún canal válido' }[canal];
  const economica = serv.includes('marcas') || recurrente;
  const fecha = l.creado ? new Date(l.creado).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' }) : '';
  const origen = [l.landing ? '/descubre' + (l.landing === 'principal' ? '' : '/' + l.landing) : l.origen, u.utm_source, u.utm_campaign].filter(Boolean).join(' · ');

  // Resumen
  const resumen = `${cliente}${l.empresa && l.nombre ? ' (' + l.nombre + ')' : ''} · ${SECTOR_TXT[sector] || 'proyecto'}${lbl(r, 'ubicacion') ? ' en ' + lbl(r, 'ubicacion') : ''}. Entró el ${fecha}${origen ? ' desde ' + origen : ''}. Puntuación ${l.puntuacion ?? '—'}/100${l.prioridad ? ' (' + ({ maxima: 'prioridad máxima', alta: 'alta prioridad', seguimiento: 'seguimiento', baja: 'baja prioridad' }[l.prioridad] || l.prioridad) + ')' : ''}. ${rel !== 'contratacion' ? 'Modalidad: ' + RELACIONES[rel].toLowerCase() + '. ' : ''}${canal === 'ninguno' ? 'No hay teléfono ni correo válidos.' : 'Canal de contacto: ' + CAN + (!conTel ? ' (no ha dejado un teléfono válido)' : !l.email ? ' (no ha dejado correo)' : '') + '.'}`;

  // Necesidad principal
  let necesidad;
  if (sector === 'restaurante') necesidad = (lbl(r, 'problema') ? 'Su reto: ' + lbl(r, 'problema').toLowerCase() + '. ' : '') + (dg.secciones && dg.secciones[0] ? dg.secciones[0].h + '.' : '');
  else if (sector === 'artista') necesidad = `${lbl(r, 'tipo_videoclip') || 'Videoclip'} para ${lbl(r, 'nombre_artistico') || 'su proyecto'}${val(r, 'fecha_lanzamiento') ? ', con lanzamiento previsto en ' + mes(val(r, 'fecha_lanzamiento')) : ''}${lbl(r, 'concepto') ? '. Idea: «' + lbl(r, 'concepto').slice(0, 160) + '»' : '. Todavía sin concepto definido'}.`;
  else if (sector === 'creador') necesidad = `${esColab ? 'Propone' : 'Necesita'}: ${(lbl(r, 'servicios') || 'sin detallar').toLowerCase()}${lbl(r, 'frecuencia_c') ? ', ' + lbl(r, 'frecuencia_c').toLowerCase() : ''}${lbl(r, 'plataforma') ? '. Publica sobre todo en ' + lbl(r, 'plataforma').replace(/\s*\(.*\)/, '') : ''}${lbl(r, 'audiencia') ? ' (' + lbl(r, 'audiencia').toLowerCase() + ' seguidores)' : ''}.`;
  else if (acto && !lbl(r, 'objetivo')) necesidad = `${sector === 'boda' ? 'Boda' : lbl(r, 'tipo_evento') && val(r, 'tipo_evento') !== 'otro' ? 'Evento (' + lbl(r, 'tipo_evento').toLowerCase() + ')' : 'Evento'}${fActo ? ' el ' + fActo : ', todavía sin fecha'}${sitio(r) ? ' en ' + sitio(r) : ''}. ${serv.filter(x => x !== 'asesoramiento').length ? 'Pide: ' + lbl(r, 'servicios').toLowerCase() : 'No tiene claro si foto, vídeo o ambos'}${lbl(r, 'momentos') ? '. Momentos: ' + lbl(r, 'momentos').toLowerCase() : ''}${lbl(r, 'duracion') ? '. Duración: ' + lbl(r, 'duracion').toLowerCase() : ''}${lbl(r, 'entrega') ? '. Primera entrega: ' + lbl(r, 'entrega').toLowerCase() : ''}. Contratación: ${lbl(r, 'inicio').toLowerCase() || 'sin indicar'}.`;
  else necesidad = [lbl(r, 'objetivo') ? 'Quiere ' + lbl(r, 'objetivo').toLowerCase() : '', lbl(r, 'dificultad') ? 'le frena: ' + lbl(r, 'dificultad').toLowerCase() : ''].filter(Boolean).join('; ') + '.';
  if (!necesidad || necesidad === '.') necesidad = dg.resumen || 'Sin detalle: conviene preguntarlo en el primer contacto.';

  // Presupuesto declarado
  const enviado = l.presupuesto_enviado || null;
  const presupuesto = esColab ? { declarado: 'No aplica: colaboración creativa sin remuneración', tipo: 'No computa como facturación potencial', estimado: null, manual: false, enviado, nota: economica ? 'Menciona ' + (serv.includes('marcas') ? 'campañas con marcas' : 'una necesidad recurrente') + ': según tu política, esa parte se valora con una propuesta económica personalizada. Si la aceptáis así, cambia la modalidad a mixta o contratación.' : '' }
    : { declarado: PRESU_L[pres] || lbl(r, 'presupuesto') || l.presupuesto || 'Sin indicar', tipo: (mixta ? 'Solo la parte contratada · ' : '') + (recurrente ? 'recurrente (importe mensual)' : colab === 'puntual' || val(r, 'frecuencia_c') === 'puntual' || (acto && !colab) ? 'proyecto puntual' : lbl(r, 'colaboracion').toLowerCase() || lbl(r, 'frecuencia_c').toLowerCase() || 'sin definir'), estimado: l.valor_estimado ?? null, manual: !!l.valor_manual, enviado, nota: pres === 'asesoramiento' ? 'Pide orientación sobre cuánto invertir: llévale dos opciones cerradas.' : ['menos-500', '500-1000'].includes(pres) ? 'Presupuesto ajustado: prioriza una pieza principal bien hecha antes que muchas piezas.' : '' };

  // Estrategia de venta
  const est = [], pt = l.puntuacion || 0;
  const VERBO = { whatsapp: 'escríbele por WhatsApp', llamada: 'llámale', email: 'escríbele por correo', ninguno: 'busca antes un canal de contacto válido' }[canal];
  const May = t => t.charAt(0).toUpperCase() + t.slice(1);
  if (esColab) {
    est.push('Valora la propuesta con tus criterios: potencial creativo, afinidad con tu estilo, alcance, disponibilidad y beneficio para las dos partes.');
    est.push(`Responde siempre, también si no encaja: ${VERBO} con una respuesta clara y sin prometer nada.`);
    est.push('Si te interesa, acota un primer proyecto pequeño y deja por escrito entregables, publicaciones, costes y derechos de uso.');
    if (economica) est.push('La parte de ' + (serv.includes('marcas') ? 'campañas con marcas' : 'producción recurrente') + ' no entra en una colaboración: propón contratarla aparte.');
  } else {
    if (pt >= 80) est.push(`Lead caliente: ${VERBO} hoy y propón fecha de reunión en ese mismo ${canal === 'llamada' ? 'contacto' : 'mensaje'}.`);
    else if (pt >= 60) est.push(`Buen encaje: ${VERBO} en las próximas 24 horas y ofrece una videollamada corta.`);
    else est.push(`Encaje por confirmar: ${VERBO} con un primer mensaje breve para entender el proyecto antes de proponer nada.`);
    if (mixta) est.push('Separa desde el principio qué se contrata y qué es colaboración, con un documento para cada parte.');
    if (recurrente) est.push('Vende un plan mensual con entregas fijas, calendario cerrado y una revisión cada mes.');
    else if (colab === 'puntual' || val(r, 'frecuencia_c') === 'puntual' || ['artista', 'boda', 'evento'].includes(sector)) est.push('Plantea un proyecto cerrado con entregables claros y fecha de entrega por escrito.');
    else est.push('Todavía no sabe qué tipo de servicio quiere: enséñale la diferencia entre un proyecto puntual y un servicio mensual.');
    if (fActo) est.push(`Antes de escribirle, comprueba si tienes libre el ${fActo}${dias != null && dias >= 0 && dias <= 45 ? ` (quedan ${dias} días)` : ''}.`);
    if (acto && (urg === 'ya' || urg === '2-semanas')) est.push('Quiere cerrar pronto la contratación: lleva la propuesta preparada al primer contacto.');
    else if (urg === 'ya' || urg === '2-semanas') est.push('Tiene prisa: lleva fechas disponibles concretas al primer contacto.');
    if (urg === 'valorando' || urg === '3-meses') est.push('No tiene prisa: céntrate en que recuerde tu propuesta (diagnóstico, casos reales) y agenda un seguimiento.');
    est.push('Presenta la propuesta en dos opciones (A y B) con tu plantilla de presupuestos, y la recomendada marcada.');
  }
  if (!conTel && canal === 'email') est.push('Solo tienes su correo: haz todo el seguimiento por correo y, si acepta reuniros, propón videollamada.');

  // Objeciones probables
  const obj = [];
  if (!esColab && ['menos-500', '500-1000'].includes(pres)) obj.push(['«Es más de lo que tenía pensado»', 'Ajusta el alcance, no el precio: menos piezas, misma calidad. Ofrece empezar con una pieza principal y ampliar después.']);
  if (esColab) obj.push(['«¿Por qué no podéis aceptarla tal cual?»', 'Explica con naturalidad cómo valoras cada propuesta y qué tendría que cambiar para que encaje.'], ['«¿Y si luego quiero más piezas?»', 'Deja cerrado el alcance desde el principio; lo que se añada se acuerda aparte.']);
  if (mixta) obj.push(['«¿Qué parte pago y qué parte no?»', 'Enséñale las dos listas por separado: entregables contratados y entregables en colaboración.']);
  if (pres === 'asesoramiento') obj.push(['«No sé cuánto debería gastar»', 'Explica qué incluye cada opción y qué resultado práctico tiene cada una (piezas, usos, plazos).']);
  if (!esColab && urg === 'valorando') obj.push(['«Estoy comparando con otros»', 'Diferénciate con la dirección de fotografía y los casos reales; deja claro qué incluye tu propuesta y qué no.']);
  if (val(r, 'problema') === 'tiempo' || vals(r, 'dificultad').includes('tiempo')) obj.push(['«No tenemos tiempo para esto»', 'Producción concentrada en una sola jornada planificada; el equipo apenas tiene que intervenir.']);
  if (esColab) obj.push(['«¿Lo hacemos a cambio de visibilidad?»', 'La visibilidad por sí sola no basta: pide que concrete qué aporta cada parte. Si no hay equilibrio, ofrece una opción contratada y acotada.']);
  if (!esColab && sector === 'creador' && ['13-30', '30+'].includes(val(r, 'volumen')) && budgetTier(r) <= 1) obj.push(['«Necesito mucho volumen por poco dinero»', 'Prioriza: grabación por bloques y plantillas de edición, o menos piezas con más calidad.']);
  if (!esColab && sector === 'artista' && val(r, 'trayectoria') === 'empezando') obj.push(['«No sé si me compensa invertir ahora»', 'Propón una producción ajustada que le sirva para varios lanzamientos (imagen, portada y piezas verticales del mismo rodaje).']);
  const ub = lbl(r, 'ubicacion');
  if (ub && !/madrid|remoto|no lo s/i.test(ub)) obj.push(['«Estáis lejos»', `Aclara desde el principio si hay desplazamiento a ${ub} y ${esColab ? 'quién asume ese coste' : 'cómo se incluye en la propuesta'}.`]);
  obj.push(['«Me lo tengo que pensar»', 'Acuerda una fecha concreta para volver a hablar y envía el resumen por escrito el mismo día.']);

  // Argumentos comerciales (datos reales de la web)
  const casos = CASOS_SECTOR[sector] || CASOS_SECTOR.otro;
  const arg = [
    `Trabajos reales del sector en tu web: ${casos.slice(0, 4).join(', ')}.`,
    sector === 'artista' ? '105 videoclips rodados y 332 millones de visualizaciones en YouTube.' : 'Más de 8 años en foto y vídeo y más de 3 como director de fotografía en cine y publicidad.',
    'Un solo interlocutor de principio a fin: idea, producción y entrega.',
    dg.secciones && dg.secciones.length ? 'Ya tiene un diagnóstico hecho con sus respuestas: úsalo como guion de la conversación.' : 'Ofrece preparar una propuesta a medida después de hablar.'
  ];

  // Preguntas para la reunión
  const pq = [];
  if (sector === 'restaurante') pq.push('¿Qué platos o días queréis potenciar primero?', '¿Quién se encarga hoy de las redes y cuánto tiempo le dedica?', '¿Cómo reserva la gente ahora (teléfono, web, plataformas)?');
  else if (sector === 'artista') pq.push('¿Cuál es la fecha de lanzamiento cerrada y qué plataformas usaréis?', '¿Tienes referencias visuales de videoclips que te gusten?', '¿Quién decide: tú, tu equipo o el sello?', ...(esColab ? ['¿Qué aporta cada parte en la colaboración (localización, equipo, difusión, costes)?'] : []));
  else if (sector === 'creador') pq.push('¿Qué tipo de pieza te da mejores resultados ahora mismo?', serv.length && serv.every(x => x === 'foto') ? '¿Para qué vas a usar las fotos (perfil, portadas, marcas, prensa)?' : '¿Cuántas horas a la semana dedicas hoy a crear contenido?', esColab ? '¿Qué aportarías en la colaboración (visibilidad, contenido para nuestro portfolio, condiciones)?' : '¿Tienes campañas con marcas cerradas en los próximos meses?');
  else if (sector === 'boda' || sector === 'evento') pq.push(fActo && sitio(r) ? '¿Horario aproximado y lugares exactos?' : fActo ? '¿Lugar y horario aproximado?' : '¿Qué fechas estáis barajando?', lbl(r, 'momentos') ? '¿Hay algún momento o sorpresa que debamos saber?' : '¿Qué momentos no pueden faltar?', ['acto', 'dia'].includes(val(r, 'entrega')) ? '¿Quién recibe la primera entrega y en qué formato?' : '¿Para cuándo necesitáis las primeras piezas?');
  else pq.push('¿Qué ha funcionado y qué no en vuestro contenido hasta ahora?', '¿Dónde se va a usar el material (web, redes, anuncios, ventas)?', '¿Quién aprueba la propuesta y en qué plazo?');
  if (!val(r, 'inicio') && !val(r, 'fecha_rodaje')) pq.push('¿Para cuándo lo necesitas?');
  if (esColab) pq.push('¿Dónde y cómo se publicaría el resultado, y quién podría usarlo?');
  if (!esColab && (pres === 'asesoramiento' || !pres)) pq.push('¿Qué inversión te parecería razonable para este proyecto?');
  pq.push('¿Qué tendría que pasar para que este proyecto sea un éxito para ti?');

  // Mensajes
  // Se personalizan con el servicio, el sector y la modalidad, y se cierran según el canal que tenemos
  const pedidos = serv.filter(x => SERV_MSG[x]), art = lbl(r, 'nombre_artistico');
  const tv = vals(r, 'tipo_videoclip').map(t => VIDEOCLIP_TIPO[t]).filter(Boolean);
  let encargo = sector === 'artista' && tv.length ? 'el proyecto musical (' + tv.slice(0, 2).join(' y ').toLowerCase() + ')' : pedidos.length ? pedidos.slice(0, 2).map(x => (acto && { foto: 'las fotos', audiovisual: 'el vídeo', 'contenido-redes': 'los clips para redes' }[x]) || SERV_MSG[x]).join(' y ') : 'tu proyecto';
  const para = l.empresa ? ' para ' + l.empresa : art ? ' para ' + art : { restaurante: ' para vuestro restaurante', boda: ' de vuestra boda', evento: ' de tu evento', creador: ' para tu canal', 'marca-personal': ' para tu marca personal' }[sector] || '';
  if (encargo === 'tu proyecto' && !l.empresa && !art) encargo = { restaurante: 'vuestro restaurante', boda: 'vuestra boda', evento: 'tu evento' }[sector] || encargo;
  const asunto0 = encargo.startsWith('tu ') || encargo.startsWith('vuestr') ? encargo : encargo + para;
  const contexto = fActo ? (sector === 'boda' ? ` He visto que la boda es el ${fActo}.` : ` He visto que el evento es el ${fActo}.`) : sector === 'restaurante' && lbl(r, 'problema') ? ` He visto que vuestro reto es ${lbl(r, 'problema').toLowerCase()}.` : sector === 'artista' && val(r, 'fecha_lanzamiento') ? ` He visto que el lanzamiento está previsto para ${mes(val(r, 'fecha_lanzamiento'))}.` : lbl(r, 'objetivo') ? ` He visto que buscas ${lbl(r, 'objetivo').toLowerCase()}.` : '';
  const mod = mixta ? ' Como planteas una modalidad mixta, me gustaría separar contigo qué parte sería contratada y cuál en colaboración.' : recurrente ? ' Como lo planteas de forma continuada, me gustaría enseñarte cómo organizaría cada mes.' : colab === 'puntual' || val(r, 'frecuencia_c') === 'puntual' ? ' Al ser un proyecto puntual, podemos cerrarlo con fechas y entregables claros.' : '';
  const pronto = urg === 'ya' || urg === '2-semanas' ? 'esta semana' : 'en los próximos días';
  const cierre = { whatsapp: `¿Te viene bien que hablemos 20 minutos ${pronto}?`, llamada: `¿A qué hora te viene bien que te llame ${pronto}? Son 20 minutos.`, email: `Si te parece, respóndeme a este correo con un par de huecos ${pronto} y te envío el enlace para una videollamada de 20 minutos.`, ninguno: '' }[canal];
  const firma = canal === 'email' ? '\n\nDaniel Salavera\nhello@danielsalavera.com' : '';
  const sep = canal === 'email' ? '\n\n' : ' ';
  const m1 = esColab
    ? `Hola ${first}, soy Daniel Salavera. Gracias por proponerme una colaboración${sector === 'artista' ? ' para tu proyecto musical' : sector === 'creador' ? ' para tu contenido' : ''}.${sep}He leído lo que cuentas sobre ${asunto0}. Valoro cada propuesta una a una, y para hacerlo bien me ayudaría saber qué idea tienes en mente, dónde se publicaría y qué aportaría cada parte.${sep}${canal === 'email' ? 'Puedes contármelo respondiendo a este correo.' : canal === 'llamada' ? '¿Te viene bien que te llame ' + pronto + ' y me lo cuentas?' : '¿Me lo cuentas por aquí?'}${firma}`
    : `Hola ${first}, soy Daniel Salavera. He visto el diagnóstico que hiciste en la web sobre ${asunto0}.${sep}${(contexto + mod).trim() ? (contexto + mod).trim() + ' ' : ''}Tengo un par de ideas concretas que me gustaría comentarte.${sep}${cierre}${firma}`;
  const m2 = esColab
    ? `Hola ${first}, te escribo de nuevo por tu propuesta de colaboración${l.id ? ' (ref. ' + l.id + ')' : ''}.${sep}Cuando puedas, cuéntame la idea y qué aportaría cada parte, y te digo con claridad si puedo sumarme.${firma}`
    : `Hola ${first}, te escribo de nuevo por ${asunto0}${l.id ? ' (ref. ' + l.id + ')' : ''}.${sep}${canal === 'email' ? 'Si te encaja, te propongo dos huecos para una videollamada; y si lo prefieres, te envío antes un resumen por escrito.' : 'Si te encaja, te propongo dos huecos para hablarlo y, si lo prefieres, te envío antes un resumen por escrito.'} ¡Sin compromiso!${firma}`;
  const asunto = esColab ? 'Tu propuesta de colaboración · SALAVERA' : `Tu diagnóstico: ${asunto0} · SALAVERA`;

  // Venta adicional
  const up = [];
  if (esColab) up.push('Si surge una campaña con marca o una necesidad recurrente, ofrécele una propuesta económica aparte.', 'Una producción contratada y acotada si la colaboración no encaja.');
  else if (sector === 'creador') { Object.entries(UPSELL_CREADOR).forEach(([k, t]) => { if (!serv.includes(k)) up.push(t); }); }
  else if (sector === 'artista') { const pr = vals(r, 'produccion'), tv = vals(r, 'tipo_videoclip'); UPSELL_ARTISTA.forEach((x, i) => { if ((i === 0 && pr.includes('fotos')) || (i === 1 && tv.some(t => ['teaser', 'vertical'].includes(t))) || (i === 2 && pr.includes('making')) || (i === 3 && tv.includes('visualizer'))) return; up.push(x); }); }
  else Object.entries(UPSELL).forEach(([k, t]) => { if (!serv.includes(k) && (dg.servicios || []).every(s => s !== SERV_TXT[k])) up.push(t); });

  // Próxima acción
  const et = l.etapa || 'nuevo';
  const insiste = { whatsapp: 'si no responde en 24 horas, llámale', llamada: 'si no contesta, deja un WhatsApp con el mensaje inicial', email: 'si no responde en 48 horas, envía el correo de seguimiento', ninguno: '' }[canal];
  const accion = (canal === 'ninguno' && ['nuevo', 'pendiente'].includes(et)) ? 'No hay un canal de contacto válido: revisa los datos de la ficha antes de seguir.' : (esColab ? {
    nuevo: `Valorar la propuesta y responder por ${canal === 'llamada' ? 'teléfono' : CAN} con el mensaje inicial.`, pendiente: `Valorar la propuesta y responder hoy por ${canal === 'llamada' ? 'teléfono' : CAN}.`,
    contactado: 'Cerrar la idea y qué aporta cada parte.', reunion_agendada: 'Preparar la reunión con las preguntas de esta ficha.', reunion_realizada: 'Decidir si encaja y, si es así, enviar las condiciones por escrito.',
    presupuesto_enviado: 'Confirmar que acepta las condiciones por escrito.', negociacion: 'Ajustar el alcance y los derechos de uso.', ganado: 'Colaboración aceptada: planificar la producción.', perdido: 'Responder con amabilidad y dejar la puerta abierta.', seguimiento: 'Retomar el contacto en la fecha de seguimiento.'
  } : {
    nuevo: `Primer contacto por ${canal === 'llamada' ? 'teléfono' : CAN}: ${canal === 'llamada' ? 'llámale' : 'envía el mensaje inicial'}; ${insiste}.`,
    pendiente: `Revisar el diagnóstico y hacer hoy el primer contacto por ${canal === 'llamada' ? 'teléfono' : CAN}.`,
    contactado: `Proponer fecha de reunión con dos opciones concretas${canal === 'email' ? ', por correo' : ''}.`,
    reunion_agendada: 'Preparar la reunión con las preguntas de esta ficha y confirmarla el día antes.',
    reunion_realizada: 'Enviar el presupuesto en dos opciones (A y B) en las próximas 48 horas.',
    presupuesto_enviado: 'Seguimiento del presupuesto a los 3-5 días con el mensaje de seguimiento.',
    negociacion: 'Resolver la objeción principal y fijar fecha de inicio.',
    ganado: 'Cliente ganado: planificar producción y proponer la venta adicional.',
    perdido: 'Registrar el motivo y programar un contacto dentro de unos meses.',
    seguimiento: 'Retomar el contacto en la fecha de seguimiento.'
  })[et] || 'Hacer el primer contacto.';

  return { canal, canal_txt: CAN, modalidad: rel, asunto, resumen, necesidad, presupuesto, servicios: dg.servicios || [], estrategia: est, objeciones: obj.map(([o, a]) => ({ o, a })), argumentos: arg, preguntas: pq, mensaje_inicial: m1, mensaje_seguimiento: m2, venta_adicional: up.slice(0, 4), proxima_accion: (l.proximo_seguimiento ? `Seguimiento marcado para el ${new Date(l.proximo_seguimiento).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}. ` : '') + accion };
}

// ================== GESTIÓN DE PRIVACIDAD (privado) ==================
// Archivar  = ordenar: sale de las listas, los datos siguen disponibles y se puede deshacer.
// Restringir = se conservan sin usarlos mientras se resuelve algo (limitación del tratamiento). Se puede levantar.
// Bloquear  = se apartan de todo uso; solo se conservan por si hay que atender responsabilidades legales.
// Eliminar  = se borran de la base de datos. No se puede deshacer. Nunca es automático.
// Orden general ante una supresión (art. 32 LOPDGDD): primero bloquear y, al acabar el plazo, eliminar.
// Las facturas emitidas no se eliminan nunca desde aquí.

const PRIV_TIPOS = { supresion: 'Supresión', acceso: 'Acceso', rectificacion: 'Rectificación', oposicion: 'Oposición', limitacion: 'Limitación', portabilidad: 'Portabilidad', retirada: 'Retirada del consentimiento' };
const PRIV_EST_SOL = ['recibida', 'en_curso', 'resuelta', 'denegada'];
const PRIV_ESTADOS = { restringido: 'Tratamiento restringido', bloqueado: 'Datos bloqueados' };
const enmascarar = s => String(s || '').split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase() + '···').join(' ') || '—';
const masMail = s => { const [a, b] = String(s || '').split('@'); return b ? a.slice(0, 1) + '···@' + b.slice(0, 1) + '···' : ''; };
const nuevoToken = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
async function privReg(D, lead_id, accion, detalle, solicitud_id) {
  await D.prepare('INSERT INTO cap_priv_registro (creado,lead_id,solicitud_id,accion,detalle) VALUES (?,?,?,?,?)').bind(new Date().toISOString(), lead_id ?? null, solicitud_id ?? null, accion, clip(detalle, 500)).run();
}
// Un contacto restringido o bloqueado no se puede usar ni modificar desde el resto del panel
async function privGuard(D, id) {
  if (!id) return null;
  const r = await D.prepare('SELECT priv_estado FROM leads WHERE id=?').bind(+id).first();
  return r && PRIV_ESTADOS[r.priv_estado] ? PRIV_ESTADOS[r.priv_estado] + ': este contacto solo se gestiona desde Captación › Privacidad.' : null;
}
// Documentos relacionados y qué obliga a conservar
async function privDocs(D, l) {
  const sinDatos = x => { const { datos, ...r } = x; return { ...r, aceptado: !!presAceptado(x) }; };
  const pre = (await D.prepare('SELECT id,num,cliente,titulo,estado,total,creado,datos FROM presupuestos WHERE lead_id=?').bind(l.id).all()).results.map(sinDatos);
  const fac = (await D.prepare('SELECT id,num,cliente,titulo,estado,total,creado FROM facturas WHERE lead_id=?').bind(l.id).all()).results;
  // Coincidencias sin enlazar: documentos hechos a mano que nombran a la persona
  const claves = [l.email, l.empresa, l.nombre].map(x => String(x || '').trim()).filter(x => x.length >= 5);
  const cand = { presupuestos: new Map(), facturas: new Map() };
  for (const t of ['presupuestos', 'facturas']) for (const k of claves) {
    const q = (await D.prepare(`SELECT id,num,cliente,estado,total,creado,datos FROM ${t} WHERE IFNULL(lead_id,0)<>? AND (instr(lower(IFNULL(cliente,'')),lower(?))>0 OR instr(lower(IFNULL(datos,'')),lower(?))>0) LIMIT 20`).bind(l.id, k, k).all()).results;
    q.map(sinDatos).forEach(x => cand[t].set(x.id, x));
  }
  const fiscales = fac.filter(f => f.estado !== 'borrador'), aceptados = pre.filter(p => p.aceptado);
  const posFis = [...cand.facturas.values()].filter(f => f.estado !== 'borrador');
  const motivos = [];
  if (fiscales.length) motivos.push(`${fiscales.length} factura${fiscales.length > 1 ? 's' : ''} emitida${fiscales.length > 1 ? 's' : ''}`);
  if (aceptados.length) motivos.push(`${aceptados.length} presupuesto${aceptados.length > 1 ? 's' : ''} aceptado${aceptados.length > 1 ? 's' : ''}`);
  if (l.es_cliente) motivos.push('figura como cliente');
  return { presupuestos: pre, facturas: fac, posibles: { presupuestos: [...cand.presupuestos.values()], facturas: [...cand.facturas.values()] }, conservar: motivos, revisar: posFis.length + [...cand.presupuestos.values()].filter(p => p.aceptado).length };
}
// Contacto de prueba: correo en un dominio reservado para ejemplos y pruebas (RFC 2606). Nunca puede ser de una persona real
const esPrueba = l => /@([a-z0-9-]+\.)*(example\.(com|net|org)|[a-z0-9-]+\.(test|example|invalid))$/i.test(String((l && l.email) || '').trim());
// Desde cuándo está aceptado un presupuesto (o null si nunca lo ha estado)
function presAceptado(p) { let f = null; try { f = (JSON.parse(p.datos || '{}') || {}).aceptado_en || null; } catch {} return f || (p.estado === 'aceptado' ? p.actualizado || p.creado || 'sí' : null); }
const hoyMadrid = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
function eliminable(l, docs) {
  if (l.priv_estado === 'bloqueado' && l.bloqueo_revision && l.bloqueo_revision > hoyMadrid()) return { ok: false, error: `Está bloqueado hasta su revisión (${l.bloqueo_revision.split('-').reverse().join('/')}). Hasta entonces no se puede eliminar.` };
  if (!docs.conservar.length) return l.priv_estado === 'bloqueado' ? { ok: true } : esPrueba(l) ? { ok: true, directo: 'contacto de prueba' } : l.papelera && CLASE_BORRABLE.includes(l.clase) ? { ok: true, directo: { prueba: 'contacto de prueba', spam: 'spam', duplicado: 'duplicado' }[l.clase] } : { ok: false, error: 'Primero hay que bloquearlo con una fecha de revisión. Sin bloqueo previo solo se eliminan las pruebas, el spam y los duplicados que estén en la papelera.' };
  if (l.priv_estado === 'bloqueado' && l.bloqueo_revision && l.bloqueo_revision <= hoyMadrid()) return { ok: true, vencido: true };
  return { ok: false, error: `No se puede eliminar: hay documentación que puede ser obligatorio conservar (${docs.conservar.join(', ')}). Bloquea el contacto con una fecha de revisión.` };
}

async function privRutas(req, env, p, url) {
  if (!p.startsWith('/api/captacion/admin/privacidad')) return null;
  const D = await cap2db(env);
  const now = new Date().toISOString();
  const ok = (o, s = 200) => json({ ok: true, ...o }, s, { ...cors(req), 'cache-control': 'no-store' });
  const bad = (e, s = 400) => json({ ok: false, error: e }, s, cors(req));
  const q = p.slice('/api/captacion/admin/privacidad'.length);
  let m;

  // Buscar en todos los contactos, también archivados y bloqueados. Va por POST para no dejar datos personales en la dirección
  if (q === '/buscar' && req.method === 'POST') {
    const d = await bodyJson(req); const t = clip(d && d.q, 120).toLowerCase(); if (t.length < 2) return bad('Escribe al menos dos caracteres');
    const dig = t.replace(/\D/g, ''); const tel = dig.length >= 5 && /^[\d\s+().-]+$/.test(t) ? dig.slice(-9) : '';
    const { results } = await D.prepare(`SELECT id,nombre,empresa,email,telefono,creado,origen,archivado,priv_estado,bloqueo_revision,es_cliente,diag_token,consent_comercial FROM leads
      WHERE instr(lower(IFNULL(nombre,'')||' '||IFNULL(empresa,'')||' '||IFNULL(email,'')||' '||IFNULL(instagram,'')),?)>0 OR CAST(id AS TEXT)=? OR (?<>'' AND instr(replace(replace(replace(replace(IFNULL(telefono,''),' ',''),'-',''),'(',''),')',''),?)>0) ORDER BY creado DESC LIMIT 50`).bind(t, t, tel, tel).all();
    return ok({ contactos: results.map(l => { const b = l.priv_estado === 'bloqueado'; return { id: l.id, nombre: b ? enmascarar(l.nombre) : l.nombre, empresa: b ? '' : l.empresa, email: b ? masMail(l.email) : l.email, telefono: b ? (l.telefono ? '··· ' + String(l.telefono).slice(-2) : '') : l.telefono, creado: l.creado, archivado: !!l.archivado, estado: l.priv_estado || '', revision: l.bloqueo_revision, cliente: !!l.es_cliente, enlace: !!l.diag_token, comercial: !!l.consent_comercial }; }) });
  }
  if (q === '/solicitudes' && req.method === 'GET') return ok({ solicitudes: (await D.prepare("SELECT s.*, CASE WHEN l.priv_estado='bloqueado' THEN NULL ELSE l.nombre END nombre, l.priv_estado FROM cap_priv_solicitudes s LEFT JOIN leads l ON l.id=s.lead_id ORDER BY s.estado IN ('resuelta','denegada'), s.vence ASC, s.id DESC LIMIT 500").all()).results, tipos: PRIV_TIPOS });
  if (q === '/registro' && req.method === 'GET') return ok({ registro: (await D.prepare('SELECT * FROM cap_priv_registro ORDER BY id DESC LIMIT 1000').all()).results });
  if (q === '/solicitudes' && req.method === 'POST') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    if (!PRIV_TIPOS[d.tipo]) return bad('Elige el tipo de solicitud');
    const rec = /^\d{4}-\d{2}-\d{2}$/.test(d.recibida || '') ? d.recibida : hoyMadrid(); if (rec > hoyMadrid()) return bad('La fecha de recepción no puede ser futura');
    if (d.lead_id && !await D.prepare('SELECT id FROM leads WHERE id=?').bind(+d.lead_id).first()) return bad('Contacto no encontrado', 404);
    // Plazo general de respuesta: un mes desde la recepción (art. 12.3 RGPD)
    const f = new Date(rec + 'T12:00:00Z'), dia = f.getUTCDate(); f.setUTCDate(1); f.setUTCMonth(f.getUTCMonth() + 1); f.setUTCDate(Math.min(dia, new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate()));
    const r = await D.prepare("INSERT INTO cap_priv_solicitudes (lead_id,tipo,canal,recibida,vence,estado,detalle,creado) VALUES (?,?,?,?,?,'recibida',?,?)").bind(d.lead_id ? +d.lead_id : null, d.tipo, clip(d.canal, 40), rec, f.toISOString().slice(0, 10), clip(d.detalle, 1000), now).run();
    await privReg(D, d.lead_id ? +d.lead_id : null, 'solicitud', `Solicitud de ${PRIV_TIPOS[d.tipo].toLowerCase()} registrada (recibida el ${rec}).`, r.meta.last_row_id);
    return ok({ id: r.meta.last_row_id, vence: f.toISOString().slice(0, 10) });
  }
  if ((m = q.match(/^\/solicitudes\/(\d+)$/)) && req.method === 'PATCH') {
    const d = await bodyJson(req); if (!d || !PRIV_EST_SOL.includes(d.estado)) return bad('Estado no válido');
    const s = await D.prepare('SELECT * FROM cap_priv_solicitudes WHERE id=?').bind(+m[1]).first(); if (!s) return bad('No encontrada', 404);
    const fin = ['resuelta', 'denegada'].includes(d.estado); const res = clip(d.resolucion, 1000);
    if (fin && res.length < 5) return bad('Explica brevemente cómo se ha resuelto');
    await D.prepare('UPDATE cap_priv_solicitudes SET estado=?, resolucion=?, resuelta_en=? WHERE id=?').bind(d.estado, res || s.resolucion, fin ? now : null, s.id).run();
    await privReg(D, s.lead_id, 'solicitud', `Solicitud ${s.id} (${PRIV_TIPOS[s.tipo].toLowerCase()}): ${{ recibida: 'recibida', en_curso: 'en curso', resuelta: 'resuelta', denegada: 'denegada' }[d.estado]}.`, s.id);
    return ok({});
  }

  if (!(m = q.match(/^\/contacto\/(\d+)(?:\/([a-z-]+))?$/))) return bad('No encontrado', 404);
  const id = +m[1], act = m[2] || '';
  const l = await D.prepare('SELECT * FROM leads WHERE id=?').bind(id).first();
  if (!l) return bad('No encontrado: puede que ya se haya eliminado', 404);
  const docs = await privDocs(D, l), bloq = l.priv_estado === 'bloqueado';

  if (!act && req.method === 'GET') {
    const n = async t => (await D.prepare(`SELECT COUNT(*) n FROM ${t} WHERE lead_id=?`).bind(id).first())?.n || 0;
    const iguales = (l.email || l.telefono) ? (await D.prepare("SELECT id,creado,archivado,priv_estado FROM leads WHERE id<>? AND ((?<>'' AND lower(email)=lower(?)) OR (?<>'' AND telefono=?)) LIMIT 20").bind(id, l.email || '', l.email || '', l.telefono || '', l.telefono || '').all()).results : [];
    return ok({
      contacto: { id, nombre: bloq ? enmascarar(l.nombre) : l.nombre, empresa: bloq ? '' : l.empresa, email: bloq ? masMail(l.email) : l.email, telefono: bloq ? '' : l.telefono, creado: l.creado, origen: l.origen, archivado: !!l.archivado, estado: l.priv_estado || '', motivo: l.priv_motivo, desde: l.priv_desde, revision: l.bloqueo_revision, cliente: !!l.es_cliente, enlace: !!l.diag_token, comercial: l.consent_comercial == null ? null : !!l.consent_comercial, comercial_baja: l.consent_com_baja, consent_ts: l.consent_ts, cuestionario: !!l.respuestas, puntuacion: l.puntuacion },
      docs: bloq ? { ...docs, posibles: { presupuestos: [], facturas: [] } } : docs, eliminar: eliminable(l, docs), iguales,
      cuentas: { actividad: await n('cap_actividad'), reuniones: await n('cap_reuniones'), tareas: await n('cap_tareas') },
      solicitudes: (await D.prepare('SELECT * FROM cap_priv_solicitudes WHERE lead_id=? ORDER BY id DESC').bind(id).all()).results,
      registro: (await D.prepare('SELECT * FROM cap_priv_registro WHERE lead_id=? ORDER BY id DESC LIMIT 100').bind(id).all()).results
    });
  }
  if (req.method !== 'POST') return bad('Método no válido', 405);
  const d = (await bodyJson(req)) || {}; const motivo = clip(d.motivo, 300);
  const pideMotivo = () => motivo.length < 5 ? bad('Indica el motivo (queda en el registro)') : null;

  if (act === 'exportar') {
    if (bloq) { const e = pideMotivo(); if (e) return e; }
    const J = k => { try { return JSON.parse(l[k] || 'null'); } catch { return null; } };
    const R = J('respuestas') || {}, resp = Object.entries(R).map(([k, a]) => ({ pregunta: (a && a.q) || k, respuesta: a && typeof a === 'object' ? a.l : a }));
    const al = async t => (await D.prepare(`SELECT * FROM ${t} WHERE lead_id=? ORDER BY creado`).bind(id).all()).results;
    const datosDoc = async t => (await D.prepare(`SELECT id,num,cliente,titulo,estado,total,creado,datos FROM ${t} WHERE lead_id=? ORDER BY creado`).bind(id).all()).results.map(x => { let k = null; try { k = (JSON.parse(x.datos || '{}') || {}).cliente ?? null; } catch {} const { datos, ...r } = x; return { ...r, datos_cliente: k }; });
    const out = {
      exportado: now, referencia: id, responsable: 'Daniel Salavera Villa · hello@danielsalavera.com',
      identificacion: { nombre: l.nombre, empresa: l.empresa, email: l.email, telefono: l.telefono, instagram: l.instagram, web: l.web_url, canal_preferido: l.pref_contacto || l.canal },
      solicitud: { recibida: l.creado, tipo: l.tipo, fecha: l.fecha, lugar: l.lugar, presupuesto_declarado: l.presupuesto, modalidad: l.relacion || l.modalidad, mensaje: l.mensaje, origen: l.origen },
      respuestas: resp, diagnostico: J('diagnostico'), enlace_privado: l.diag_token ? 'activo' : 'desactivado',
      clasificacion: l.puntuacion == null ? null : { puntuacion: l.puntuacion, prioridad: l.prioridad, criterios: (J('puntos_motivos') || []).map(x => ({ criterio: x.k, puntos: x.p, maximo: x.max, explicacion: x.t })), valor_estimado: l.valor_estimado, nota: 'Puntuación interna para ordenar solicitudes. La revisa siempre una persona.' },
      atribucion: J('utm'), seguridad: { codigo_derivado_de_la_ip: l.ip_hash || null },
      consentimientos: { privacidad: l.consent_privacidad == null ? 'Formulario de contacto' : !!l.consent_privacidad, comunicaciones_comerciales: !!l.consent_comercial, retirado_el: l.consent_com_baja || null, fecha: l.consent_ts, texto_aceptado: l.consent_texto },
      seguimiento: { etapa: l.etapa || l.estado, cliente: !!l.es_cliente, archivado: !!l.archivado, privacidad: l.priv_estado || 'normal' },
      reuniones: (await al('cap_reuniones')).map(x => ({ creada: x.creado, inicio: x.inicio, formato: x.formato, estado: x.estado, preferencia: x.preferencia })),
      presupuestos: await datosDoc('presupuestos'), facturas: await datosDoc('facturas'),
      solicitudes_de_privacidad: (await al('cap_priv_solicitudes')).map(x => ({ tipo: PRIV_TIPOS[x.tipo], recibida: x.recibida, estado: x.estado, resuelta: x.resuelta_en }))
    };
    if (d.notas) { out.notas_internas = { notas: l.notas || '', historial: (await al('cap_actividad')).map(x => ({ fecha: x.creado, tipo: x.tipo, texto: x.texto })), tareas: (await al('cap_tareas')).map(x => ({ creada: x.creado, titulo: x.titulo, vence: x.vence, estado: x.estado, notas: x.notas })) }; }
    await privReg(D, id, 'exportacion', 'Exportación de datos personales' + (d.notas ? ' (con notas internas)' : '') + (motivo ? '. Motivo: ' + motivo : '.'));
    return ok({ datos: out });
  }
  if (act === 'enlace') {
    if (d.activo) {
      if (l.priv_estado) return bad('Con el tratamiento restringido o bloqueado no se puede activar el enlace', 409);
      if (!l.diagnostico) return bad('Este contacto no tiene diagnóstico');
      await D.prepare('UPDATE leads SET diag_token=?, actualizado=? WHERE id=?').bind(nuevoToken(), now, id).run();
      await privReg(D, id, 'enlace', 'Enlace privado nuevo. El anterior sigue sin funcionar.'); return ok({});
    }
    if (!l.diag_token) return bad('El enlace ya estaba desactivado');
    await D.prepare('UPDATE leads SET diag_token=NULL, actualizado=? WHERE id=?').bind(now, id).run();
    await privReg(D, id, 'enlace', 'Enlace privado del diagnóstico desactivado.'); return ok({});
  }
  if (act === 'consentimiento') {
    if (!l.consent_comercial) return bad('No tiene consentimiento comercial activo');
    await D.prepare('UPDATE leads SET consent_comercial=0, consent_com_baja=?, actualizado=? WHERE id=?').bind(now, now, id).run();
    await privReg(D, id, 'consentimiento', 'Consentimiento comercial retirado.'); return ok({});
  }
  if (act === 'archivar') {
    if (l.priv_estado) return bad('El contacto está ' + l.priv_estado + ': levanta antes esa medida', 409);
    await D.prepare('UPDATE leads SET archivado=?, papelera=CASE WHEN ?=1 THEN papelera ELSE NULL END, clase=CASE WHEN ?=1 OR papelera IS NULL THEN clase ELSE NULL END, actualizado=? WHERE id=?').bind(d.activo ? 1 : 0, d.activo ? 1 : 0, d.activo ? 1 : 0, now, id).run();
    await privReg(D, id, 'archivo', d.activo ? 'Contacto archivado.' : 'Contacto recuperado del archivo.'); return ok({});
  }
  if (act === 'restringir') {
    if (l.priv_estado) return bad('El contacto ya está ' + l.priv_estado, 409);
    const e = pideMotivo(); if (e) return e;
    await D.prepare("UPDATE leads SET priv_estado='restringido', priv_motivo=?, priv_desde=?, proximo_seguimiento=NULL, actualizado=? WHERE id=?").bind(motivo, now, now, id).run();
    await privReg(D, id, 'restriccion', 'Tratamiento restringido. Motivo: ' + motivo); return ok({});
  }
  if (act === 'bloquear') {
    if (bloq) return bad('El contacto ya está bloqueado', 409);
    const e = pideMotivo(); if (e) return e;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.revision || '') || d.revision <= hoyMadrid()) return bad('Indica cuándo hay que revisar el bloqueo (una fecha futura)');
    await D.prepare("UPDATE leads SET priv_estado='bloqueado', priv_motivo=?, priv_desde=?, bloqueo_revision=?, diag_token=NULL, consent_com_baja=CASE WHEN consent_comercial=1 THEN ? ELSE consent_com_baja END, consent_comercial=CASE WHEN consent_comercial IS NULL THEN NULL ELSE 0 END, proximo_seguimiento=NULL, actualizado=? WHERE id=?").bind(motivo, now, d.revision, now, now, id).run();
    await D.prepare("UPDATE cap_tareas SET estado='hecha', hecha_en=? WHERE lead_id=? AND estado='pendiente'").bind(now, id).run();
    await D.prepare("UPDATE cap_reuniones SET estado='cancelada', actualizado=? WHERE lead_id=? AND estado IN ('solicitada','agendada')").bind(now, id).run();
    await privReg(D, id, 'bloqueo', `Datos bloqueados hasta la revisión del ${d.revision}. Motivo: ${motivo}`); return ok({});
  }
  if (act === 'levantar') {
    if (!l.priv_estado) return bad('El contacto no tiene ninguna medida activa');
    const e = pideMotivo(); if (e) return e;
    await D.prepare('UPDATE leads SET priv_estado=NULL, priv_motivo=NULL, priv_desde=NULL, bloqueo_revision=NULL, actualizado=? WHERE id=?').bind(now, id).run();
    await privReg(D, id, bloq ? 'bloqueo' : 'restriccion', (bloq ? 'Bloqueo levantado' : 'Restricción levantada') + '. Motivo: ' + motivo); return ok({});
  }
  if (act === 'eliminar') {
    const el = eliminable(l, docs); if (!el.ok) return bad(el.error, 409);
    if (d.confirmar !== 'ELIMINAR') return bad('Escribe ELIMINAR para confirmar');
    const e = pideMotivo(); if (e) return e;
    if (el.directo && !d.sin_bloqueo) return bad('Confirma que es una prueba, spam o un duplicado para eliminarlo sin bloqueo previo.', 409);
    if (docs.revisar && !d.revisado) return bad('Hay documentos que pueden ser de esta persona y no están enlazados. Revísalos y confírmalo antes de eliminar.', 409);
    const quedan = await borrarContacto(D, env, l, docs, el, motivo);
    return ok({ eliminado: id, facturas_conservadas: quedan });
  }
  return bad('No encontrado', 404);
}

// ================== GESTIÓN DE CONTACTOS (privado) ==================
// Papelera: todo se puede recuperar. Nada se borra solo.
// Pruebas, spam y duplicados se pueden eliminar para siempre desde aquí.
// Una persona real que ya no interesa se archiva; si pide que se borren sus datos, sigue el circuito de Privacidad.
const CLASES = { prueba: 'Prueba', spam: 'Spam', duplicado: 'Duplicado', otro: 'Otro motivo' };
const CLASE_BORRABLE = ['prueba', 'spam', 'duplicado'];

// Borra un contacto con su historial. Todo o nada. Lo usan la papelera y Privacidad
async function borrarContacto(D, env, l, docs, el, motivo) {
  motivo += await quitarCitas(D, env, l.id);
  const now = new Date().toISOString(), id = l.id;
  const preDel = docs.presupuestos.filter(x => el.vencido || !x.aceptado).map(x => x.id), facDel = docs.facturas.filter(x => x.estado === 'borrador').map(x => x.id), quedan = docs.facturas.length - facDel.length;
  await D.batch([
    D.prepare('DELETE FROM cap_actividad WHERE lead_id=?').bind(id), D.prepare('DELETE FROM cap_reuniones WHERE lead_id=?').bind(id), D.prepare('DELETE FROM cap_tareas WHERE lead_id=?').bind(id),
    ...preDel.map(x => D.prepare('DELETE FROM presupuestos WHERE id=?').bind(x)), ...facDel.map(x => D.prepare("DELETE FROM facturas WHERE id=? AND estado='borrador'").bind(x)),
    D.prepare('UPDATE cap_priv_solicitudes SET detalle=NULL, resolucion=NULL WHERE lead_id=?').bind(id),
    D.prepare('DELETE FROM leads WHERE id=?').bind(id),
    D.prepare('INSERT INTO cap_priv_registro (creado,lead_id,accion,detalle) VALUES (?,?,?,?)').bind(now, id, 'eliminacion', clip(`Contacto ${id} eliminado con su historial, reuniones y tareas${preDel.length ? ', y ' + preDel.length + ' presupuesto(s)' : ''}.${quedan ? ' Se conservan ' + quedan + ' factura(s) emitida(s).' : ''}${el.directo ? ` Sin bloqueo previo: ${el.directo}.` : ''} Motivo: ${motivo}`, 500))
  ]);
  return quedan;
}

async function gestionRutas(req, env, p) {
  if (!p.startsWith('/api/captacion/admin/contactos')) return null;
  const D = await cap2db(env), now = new Date().toISOString();
  const ok = o => json({ ok: true, ...o }, 200, { ...cors(req), 'cache-control': 'no-store' });
  const bad = (e, s = 400) => json({ ok: false, error: e }, s, cors(req));
  if (req.method !== 'POST') return bad('Método no válido', 405);
  const d = await bodyJson(req); if (!d) return bad('Datos no válidos');

  // Alta a mano: alguien que ha escrito por WhatsApp, Instagram o en persona
  if (p === '/api/captacion/admin/contactos') {
    const c = {}; for (const [k, n] of [['nombre', 120], ['empresa', 160], ['email', 160], ['telefono', 40], ['instagram', 120], ['web_url', 200], ['tipo', 80], ['fecha', 60], ['lugar', 120], ['presupuesto', 60], ['mensaje', 4000], ['canal', 40]]) c[k] = clip(d[k], n);
    if (!c.nombre) return bad('Escribe al menos el nombre');
    if (c.email && !okEmail(c.email)) return bad('Revisa el email');
    if (c.web_url && !/^https?:\/\//.test(c.web_url)) c.web_url = 'https://' + c.web_url;
    const a = { creado: now, actualizado: now, ...c, origen: 'manual', estado: 'nuevo', etapa: 'nuevo', notas: '' }, ks = Object.keys(a);
    const r = await D.prepare(`INSERT INTO leads (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).bind(...ks.map(k => a[k])).run();
    await logAct(D, r.meta.last_row_id, 'alta', 'Contacto añadido a mano' + (c.canal ? ' (' + c.canal + ')' : '') + '.');
    return ok({ id: r.meta.last_row_id });
  }

  if (p !== '/api/captacion/admin/contactos/lote') return bad('No encontrado', 404);
  const ids = [...new Set((Array.isArray(d.ids) ? d.ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!ids.length) return bad('Elige al menos un contacto');
  if (ids.length > 50) return bad('Como máximo, 50 contactos a la vez');
  const v = d.valor;
  if (d.accion === 'eliminar' && d.confirmar !== 'ELIMINAR') return bad('Falta confirmar la eliminación');
  if (d.accion === 'etapa' && !ETAPAS.includes(v)) return bad('Etapa no válida');
  if (d.accion === 'papelera' && !CLASES[v]) return bad('Indica por qué lo quitas');
  if (d.accion === 'clase' && v !== null && v !== 'prueba') return bad('Marca no válida');
  if (d.accion === 'seguimiento' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return bad('Fecha no válida');
  const hechos = [], fallidos = [];
  const upd = async (l, sets, txt) => { const k = Object.keys(sets); await D.batch([D.prepare(`UPDATE leads SET ${k.map(x => x + '=?').join(',')}, actualizado=? WHERE id=?`).bind(...k.map(x => sets[x]), now, l.id), D.prepare('INSERT INTO cap_actividad (lead_id,creado,tipo,texto) VALUES (?,?,?,?)').bind(l.id, now, 'cambio', txt)]); };
  const A = {
    descartar: l => upd(l, { etapa: 'perdido', estado: 'descartado', motivo_perdida: clip(v, 300) || null }, 'Descartado' + (v ? ': ' + clip(v, 300) : '') + '.'),
    reabrir: l => upd(l, { etapa: 'nuevo', estado: 'nuevo', motivo_perdida: null }, 'Reabierto: vuelve a «Nuevo».'),
    etapa: l => upd(l, { etapa: v, estado: ETAPA_A_ESTADO[v], ...(v === 'perdido' ? {} : { motivo_perdida: null }) }, `Etapa: ${l.etapa || l.estado} → ${v}`),
    archivar: l => upd(l, { archivado: 1 }, 'Archivado.'),
    desarchivar: l => upd(l, { archivado: 0 }, 'Recuperado del archivo.'),
    papelera: l => upd(l, { papelera: now, clase: v, archivado: 1 }, `Movido a la papelera (${CLASES[v].toLowerCase()}).`),
    restaurar: l => upd(l, { papelera: null, clase: null, archivado: 0 }, 'Recuperado de la papelera.'),
    clase: l => upd(l, { clase: v }, v ? 'Marcado como prueba: no cuenta en las estadísticas.' : 'Ya no está marcado como prueba.'),
    cliente: l => upd(l, v ? { es_cliente: 1, cliente_desde: l.cliente_desde || now, etapa: 'ganado', estado: 'cerrado' } : { es_cliente: 0, cliente_desde: null }, v ? 'Convertido en cliente.' : 'Ya no figura como cliente.'),
    seguimiento: l => upd(l, { proximo_seguimiento: v || null }, v ? 'Próximo seguimiento: ' + v : 'Seguimiento quitado.'),
    eliminar: async l => {
      if (!l.papelera) throw new Error('Muévelo antes a la papelera');
      const docs = await privDocs(D, l), el = eliminable(l, docs); if (!el.ok) throw new Error(el.error);
      if (await D.prepare("SELECT id FROM cap_priv_solicitudes WHERE lead_id=? AND estado IN ('recibida','en_curso') LIMIT 1").bind(l.id).first()) throw new Error('Tiene una solicitud de privacidad abierta: resuélvela desde Captación › Privacidad');
      await borrarContacto(D, env, l, docs, el, 'papelera, ' + (CLASES[l.clase] || 'prueba').toLowerCase());
    }
  };
  if (!Object.hasOwn(A, d.accion)) return bad('Acción no válida');
  for (const id of ids) {
    const l = await D.prepare('SELECT * FROM leads WHERE id=?').bind(id).first();
    try {
      if (!l) throw new Error('Ya no existe');
      if (PRIV_ESTADOS[l.priv_estado]) throw new Error(await privGuard(D, id));
      if (l.papelera && !['restaurar', 'eliminar', 'papelera'].includes(d.accion)) throw new Error('Está en la papelera: recupéralo antes');
      await A[d.accion](l); hechos.push(id);
    } catch (e) { fallidos.push({ id, nombre: l && !PRIV_ESTADOS[l.priv_estado] ? l.empresa || l.nombre : 'Ref. ' + id, error: e.message }); }
  }
  return ok({ hechos, fallidos });
}

// ================== CITAS CON GOOGLE CALENDAR ==================
// El Worker no guarda ninguna contraseña de Google. Habla con un script privado que Daniel crea en su cuenta
// (panel/google-calendar.gs) mediante una clave propia, y solo a direcciones de script.google.com.
// Sin conexión, la web sigue mostrando el formulario de siempre («te confirmamos el día y la hora»).
const AGENDA_DEF = { dias: { 1: [['10:00', '14:00'], ['16:00', '20:00']], 2: [['10:00', '14:00'], ['16:00', '20:00']], 3: [['10:00', '14:00'], ['16:00', '20:00']], 4: [['10:00', '14:00'], ['16:00', '20:00']], 5: [['10:00', '14:00']], 6: [], 7: [] }, duracion: 30, margen: 15, antelacion: 12, horizonte: 21, max_dia: 4, formatos: ['Videollamada', 'Llamada', 'En persona (Madrid)'], lugar: '', pausa: false };
const FORMATOS_CITA = AGENDA_DEF.formatos;
const RE_GAS = /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,200}\/exec$/;
const cfgJson = async (D, k) => { try { return JSON.parse((await D.prepare('SELECT v FROM cap_config WHERE k=?').bind(k).first())?.v || 'null'); } catch { return null; } };
const cfgPut = (D, k, v) => D.prepare('INSERT OR REPLACE INTO cap_config (k,v) VALUES (?,?)').bind(k, JSON.stringify(v)).run();
const getAgenda = async D => ({ ...AGENDA_DEF, ...(await cfgJson(D, 'agenda') || {}) });
const fechaLarga = f => new Date(f).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'full', timeStyle: 'short' });
class ErrorGoogle extends Error {}

async function gcal(env, g, body) {
  if (env.GCAL) return env.GCAL(body); // solo en pruebas y en la copia local
  if (!g || !RE_GAS.test(g.url || '')) throw new ErrorGoogle('Google Calendar no está conectado');
  let t; try { t = await (await fetch(g.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, clave: g.clave }), signal: AbortSignal.timeout(20000) })).text(); } catch (e) { throw new ErrorGoogle('Google Calendar no responde. Inténtalo en unos minutos.'); }
  let j; try { j = JSON.parse(t); } catch { throw new ErrorGoogle('El script de Google no está bien publicado. En «Quién tiene acceso» elige «Cualquier usuario».'); }
  if (!j.ok) { const e = new ErrorGoogle(j.error || 'Google Calendar ha dado un error'); e.ocupado = !!j.ocupado; throw e; }
  return j;
}

// Hora de Madrid → instante real, también con los cambios de hora
const fmtMad = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const enMadrid = ms => { const o = {}; for (const x of fmtMad.formatToParts(new Date(ms))) o[x.type] = x.value; return { d: `${o.year}-${o.month}-${o.day}`, h: `${o.hour}:${o.minute}` }; };
function deMadrid(d, h) { const base = Date.parse(`${d}T${h}:00Z`); for (const off of [1, 2]) { const ms = base - off * 36e5, m = enMadrid(ms); if (m.d === d && m.h === h) return ms; } return null; }
const masDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// Huecos libres: horario de Daniel menos lo que ya tiene en Google y en el panel
async function huecos(D, env, g, ag, menos = {}) {
  const ahora = Date.now(), desde = ahora + ag.antelacion * 36e5, hoy = enMadrid(ahora).d, fin = Date.parse(masDias(hoy, ag.horizonte + 1) + 'T00:00:00Z');
  const oc = (await gcal(env, g, { accion: 'ocupado', desde: new Date(ahora).toISOString(), hasta: new Date(fin).toISOString(), menos: menos.gcal_id || null })).ocupado.map(([a, b]) => [Date.parse(a), Date.parse(b)]);
  const { results } = await D.prepare("SELECT r.id, r.inicio, r.duracion FROM cap_reuniones r JOIN leads l ON l.id=r.lead_id WHERE r.estado='agendada' AND r.inicio>? AND l.papelera IS NULL").bind(new Date(ahora - 864e5).toISOString()).all();
  const porDia = {};
  for (const r of results) { if (r.id === menos.id) continue; const a = Date.parse(r.inicio); oc.push([a, a + (r.duracion || 30) * 6e4]); const k = enMadrid(a).d; porDia[k] = (porDia[k] || 0) + 1; }
  const out = [], dur = ag.duracion * 6e4, mar = ag.margen * 6e4;
  for (let i = 0; i <= ag.horizonte; i++) {
    const d = masDias(hoy, i), sem = new Date(d + 'T12:00:00Z').getUTCDay() || 7, h = [];
    if ((porDia[d] || 0) >= ag.max_dia) continue;
    for (const [a, b] of ag.dias[sem] || []) {
      const A = deMadrid(d, a), Z = deMadrid(d, b); if (A == null || Z == null) continue;
      for (let s = A; s + dur <= Z; s += dur) if (s >= desde && !oc.some(([x, y]) => s < y + mar && s + dur > x - mar)) h.push(new Date(s).toISOString());
    }
    if (h.length) out.push({ d, h });
  }
  return out;
}

const pilaDe = l => l.empresa || String(l.nombre || '').trim().split(/\s+/)[0] || 'Cliente';
const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
function evento(l, formato, ag) {
  const tel = String(l.telefono || '').replace(/\D/g, ''), llamada = /^llamada$/i.test(formato), persona = /persona/i.test(formato);
  return { titulo: `${llamada ? 'Llamada' : persona ? 'Reunión' : 'Videollamada'} · ${pilaDe(l)} y Daniel Salavera`, meet: !llamada && !persona, lugar: persona ? ag.lugar || 'Madrid' : '',
    descripcion: [`Cita para hablar de tu proyecto (ref. ${l.id}).`, llamada ? `Daniel te llamará al teléfono que indicaste${tel ? ', terminado en ' + tel.slice(-2) : ''}.` : persona ? (ag.lugar ? '' : 'Daniel te confirmará el sitio exacto.') : 'El enlace de la videollamada está en esta invitación.', 'Si no puedes venir o quieres cambiarla: hello@danielsalavera.com o WhatsApp 608 408 012.', 'danielsalavera.com'].filter(Boolean).join('\n') };
}

// Crea la cita en Google (invitación a la persona) y la guarda en el panel
async function agendar(D, env, g, ag, l, { inicio, duracion, formato, email, lugar, notas, ih, publico }) {
  const now = new Date().toISOString(), fin = new Date(Date.parse(inicio) + duracion * 6e4).toISOString();
  const n = (await D.prepare('SELECT IFNULL(MAX(id),0) n FROM cap_reuniones').first()).n;
  const ev = evento(l, formato, lugar ? { ...ag, lugar } : ag), id = 'slvr' + (await hex(`${l.id}|${inicio}|${n}|${l.creado}`)).slice(0, 40);
  const e = await gcal(env, g, { accion: 'crear', id, inicio, fin, email: email || null, nombre: l.nombre, comprobar: !!publico, ...ev });
  const r = await D.prepare('INSERT INTO cap_reuniones (lead_id,creado,actualizado,inicio,duracion,formato,lugar,notas,estado,gcal_id,gcal_link,meet,invitado,ip_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(l.id, now, now, inicio, duracion, formato, lugar || ev.lugar || null, notas || null, 'agendada', e.id || id, e.link || null, e.meet || null, email || null, ih || null).run();
  return { id: r.meta.last_row_id, meet: e.meet || null };
}
async function trasAgendar(D, l, inicio, formato, txt) {
  const now = new Date().toISOString();
  await D.prepare("UPDATE cap_reuniones SET estado='atendida', actualizado=? WHERE lead_id=? AND estado='solicitada'").bind(now, l.id).run();
  await D.prepare("UPDATE leads SET etapa='reunion_agendada', estado='contactado', actualizado=? WHERE id=? AND IFNULL(etapa,'') IN ('','nuevo','pendiente','contactado','seguimiento')").bind(now, l.id).run();
  await logAct(D, l.id, 'reunion', `${txt} el ${fechaLarga(inicio)} (${formato}).`);
}
// Quita de Google las citas de un contacto que se elimina. Si Google falla, no bloquea la eliminación
async function quitarCitas(D, env, id) {
  const { results } = await D.prepare('SELECT gcal_id, inicio FROM cap_reuniones WHERE lead_id=? AND gcal_id IS NOT NULL').bind(id).all(); if (!results.length) return '';
  const g = await cfgJson(D, 'gcal'); let mal = 0;
  for (const r of results) try { await gcal(env, g, { accion: 'cancelar', id: r.gcal_id, avisar: Date.parse(r.inicio) > Date.now() }); } catch { mal++; }
  return mal ? ` ${mal} cita(s) no se han podido quitar de Google Calendar: bórralas a mano.` : '';
}

// ---------- Público ----------
async function agendaPublica(req, env, p) {
  if (p !== '/api/captacion/huecos' && p !== '/api/captacion/reserva') return null;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  const out = (o, s = 200) => json(o, s, { ...cors(req), 'cache-control': 'no-store' }), bad = (e, s = 400, x = {}) => out({ ok: false, error: e, ...x }, s);
  if (req.method !== 'POST') return bad('Método no válido', 405);
  const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
  const D = await cap2db(env), g = await cfgJson(D, 'gcal'), ag = await getAgenda(D);
  const activo = !!(env.GCAL || (g && g.url && g.cuenta)) && !ag.pausa;

  // Quién reserva: por su enlace privado, por el envío que acaba de hacer o desde /reservar
  const tk = clip(d.t, 40), idem = clip(d.idem, 60), conocido = !!(tk || idem); let l = null;
  if (/^[a-f0-9]{32}$/.test(tk)) l = await D.prepare('SELECT * FROM leads WHERE diag_token=?').bind(tk).first();
  else if (/^[a-z0-9-]{16,60}$/i.test(idem)) l = await D.prepare("SELECT * FROM leads WHERE idem=? OR (','||IFNULL(idem_prev,'')||',') LIKE ?").bind(idem, '%,' + idem + ',%').first();
  if (l && (l.priv_estado || l.papelera)) l = null;
  if (conocido && !l) return bad('No encontramos tu solicitud', 404);
  const cita = l && await D.prepare("SELECT * FROM cap_reuniones WHERE lead_id=? AND estado='agendada' AND inicio>? ORDER BY inicio LIMIT 1").bind(l.id, new Date().toISOString()).first();
  const vista = c => c && { inicio: c.inicio, duracion: c.duracion, formato: c.formato, meet: c.meet || null, lugar: c.lugar || null };
  const formatos = ag.formatos.filter(f => !/^llamada$/i.test(f) || !conocido || telValido(l.telefono));

  if (p === '/api/captacion/huecos') {
    if (!activo) return out({ ok: true, activo: false });
    if (d.solo_estado) return out({ ok: true, activo: true });
    try {
      const [u, dom] = String(l?.email || '').split('@');
      return out({ ok: true, activo: true, duracion: ag.duracion, formatos, dias: await huecos(D, env, g, ag, cita || {}), cita: vista(cita), email: dom ? u.slice(0, 1) + '•••@' + dom : null });
    } catch (e) { return out({ ok: true, activo: false, motivo: 'google' }); }
  }

  // Reservar, cambiar o cancelar
  if (d.web_hp) return out({ ok: true });
  if (!activo) return bad('Ahora mismo no se puede reservar aquí. Escríbenos por WhatsApp.', 409);
  const ih = await ipHash(req, env), hora = new Date(Date.now() - 36e5).toISOString();
  if (((await D.prepare('SELECT COUNT(*) n FROM cap_reuniones WHERE ip_hash=? AND actualizado>?').bind(ih, hora).first())?.n || 0) >= 5) return bad('Has hecho varias reservas seguidas. Escríbenos por WhatsApp y lo vemos.', 429);
  try {
    if (d.cancelar) {
      if (!cita) return bad('No hay ninguna cita que cancelar', 404);
      if (cita.gcal_id) await gcal(env, g, { accion: 'cancelar', id: cita.gcal_id, avisar: true });
      await D.prepare("UPDATE cap_reuniones SET estado='cancelada', ip_hash=?, actualizado=? WHERE id=?").bind(ih, new Date().toISOString(), cita.id).run();
      await logAct(D, l.id, 'reunion', `Ha cancelado desde la web la cita del ${fechaLarga(cita.inicio)}.`);
      return out({ ok: true, cancelada: true });
    }
    const formato = clip(d.formato, 40), email = clip(d.email, 160).toLowerCase() || (l && l.email) || '';
    if (!ag.formatos.includes(formato)) return bad('Elige cómo quieres que hablemos');
    if (!okEmail(email)) return bad('Escribe tu correo para enviarte la invitación');
    const ini = Date.parse(d.inicio); if (isNaN(ini)) return bad('Elige un hueco');
    const inicio = new Date(ini).toISOString();
    if (!conocido) {
      const c = { nombre: clip(d.nombre, 120), telefono: clip(d.telefono, 40), mensaje: clip(d.mensaje, 4000) };
      if (!c.nombre) return bad('Escribe tu nombre');
      if (c.telefono && !telValido(c.telefono)) return bad('Revisa el teléfono');
      if (/^llamada$/i.test(formato) && !c.telefono) return bad('Para una llamada necesitamos tu teléfono');
      if (!d.consent_privacidad) return bad('Falta aceptar la política de privacidad');
      if (+d.t_ms && +d.t_ms < 3000) return bad('Envío demasiado rápido. Inténtalo de nuevo.', 429);
      l = { nueva: true, email, ...c };
    } else if (/^llamada$/i.test(formato) && !telValido(l.telefono)) return bad('Para una llamada necesitamos tu teléfono');
    const libres = (await huecos(D, env, g, ag, cita || {})).flatMap(x => x.h);
    if (!libres.includes(inicio)) return bad('Ese hueco se acaba de ocupar. Elige otro.', 409, { ocupado: true });
    const now = new Date().toISOString();
    if (cita && cita.gcal_id) { // cambiar la que ya tiene
      const e = await gcal(env, g, { accion: 'mover', id: cita.gcal_id, inicio, fin: new Date(ini + ag.duracion * 6e4).toISOString(), email, comprobar: true, ...evento(l, formato, ag) });
      await D.prepare('UPDATE cap_reuniones SET inicio=?, duracion=?, formato=?, lugar=?, meet=?, invitado=?, respuesta=NULL, ip_hash=?, actualizado=? WHERE id=?').bind(inicio, ag.duracion, formato, evento(l, formato, ag).lugar || null, e.meet || null, email, ih, now, cita.id).run();
      await trasAgendar(D, l, inicio, formato, 'Ha cambiado su cita desde la web:');
      return out({ ok: true, cita: { inicio, duracion: ag.duracion, formato, meet: e.meet || null }, email });
    }
    if (l.nueva) {
      // Si ya escribió antes con ese correo, la cita va a su ficha. No se le devuelve ningún dato de ella
      const ya = await D.prepare('SELECT * FROM leads WHERE lower(email)=? AND priv_estado IS NULL AND papelera IS NULL AND IFNULL(archivado,0)=0 ORDER BY id DESC LIMIT 1').bind(email).first();
      if (ya && await D.prepare("SELECT id FROM cap_reuniones WHERE lead_id=? AND estado='agendada' AND inicio>?").bind(ya.id, now).first()) return bad('Con ese correo ya hay una cita pendiente. Mira la invitación en tu correo o escríbenos por WhatsApp.', 409);
      if (ya) { if (l.telefono && !ya.telefono) { await D.prepare('UPDATE leads SET telefono=? WHERE id=?').bind(l.telefono, ya.id).run(); } if (l.mensaje) await logAct(D, ya.id, 'nota', 'Al reservar ha escrito: ' + l.mensaje); l = { ...ya, telefono: ya.telefono || l.telefono }; }
      else {
        const a = { creado: now, actualizado: now, nombre: l.nombre, email, telefono: l.telefono, tipo: 'Cita', mensaje: l.mensaje || 'Ha reservado una cita desde la web.', canal: 'reserva', origen: 'reservar', estado: 'nuevo', etapa: 'nuevo', notas: '', ip_hash: ih, consent_privacidad: 1 }, ks = Object.keys(a);
        const r = await D.prepare(`INSERT INTO leads (${ks.join(',')}) VALUES (${ks.map(() => '?').join(',')})`).bind(...ks.map(k => a[k])).run();
        l = { ...a, id: r.meta.last_row_id, creada: true };
        await logAct(D, l.id, 'alta', 'Contacto creado al reservar una cita desde la web.');
      }
    } else if (!l.email) await D.prepare('UPDATE leads SET email=? WHERE id=?').bind(email, l.id).run();
    let c; try { c = await agendar(D, env, g, ag, l, { inicio, duracion: ag.duracion, formato, email, ih, publico: true }); }
    catch (e) { if (l.creada) { await logAct(D, l.id, 'reunion', `Quería una cita el ${fechaLarga(inicio)} (${formato}), pero no se ha podido crear en Google Calendar.`); } throw e; }
    await trasAgendar(D, l, inicio, formato, 'Ha reservado una cita desde la web para');
    return out({ ok: true, cita: { inicio, duracion: ag.duracion, formato, meet: c.meet }, email });
  } catch (e) {
    if (!(e instanceof ErrorGoogle)) throw e;
    return e.ocupado ? bad('Ese hueco se acaba de ocupar. Elige otro.', 409, { ocupado: true }) : bad('No se ha podido reservar ahora mismo. Escríbenos por WhatsApp y lo cerramos ahí.', 502);
  }
}

// ---------- Panel ----------
async function agendaRutas(req, env, p) {
  if (!p.startsWith('/api/captacion/admin/calendario')) return null;
  const D = await cap2db(env), ok = o => json({ ok: true, ...o }, 200, { ...cors(req), 'cache-control': 'no-store' }), bad = (e, s = 400) => json({ ok: false, error: e }, s, cors(req));
  let g = await cfgJson(D, 'gcal') || {}; if (env.GCAL) g = { clave: 'simulada', cuenta: 'Calendario simulado (copia de prueba)' };
  if (p.endsWith('/calendario') && req.method === 'GET') {
    if (!g.clave) { g = { clave: [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('') }; await cfgPut(D, 'gcal', g); }
    return ok({ conectado: !!g.cuenta, cuenta: g.cuenta || null, clave: g.cuenta ? null : g.clave, agenda: await getAgenda(D) });
  }
  if (p.endsWith('/calendario') && req.method === 'DELETE') { await D.prepare("DELETE FROM cap_config WHERE k='gcal'").run(); return ok({}); }
  if (p.endsWith('/calendario/conectar') && req.method === 'POST') {
    const d = await bodyJson(req), url = clip(d && d.url, 400); if (!RE_GAS.test(url)) return bad('Pega la dirección que te da Google. Empieza por https://script.google.com/macros/s/ y acaba en /exec');
    try { const j = await gcal(env, { ...g, url }, { accion: 'probar' }); await cfgPut(D, 'gcal', { ...g, url, cuenta: clip(j.cuenta, 160), desde: new Date().toISOString() }); return ok({ cuenta: j.cuenta }); } catch (e) { if (e instanceof ErrorGoogle) return bad(e.message, 502); throw e; }
  }
  if (p.endsWith('/calendario/agenda') && req.method === 'PUT') {
    const d = await bodyJson(req); if (!d) return bad('Datos no válidos');
    const H = /^([01]\d|2[0-3]):[0-5]\d$/, N = (v, a, b, x) => { v = Math.round(+v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : x; }, dias = {};
    for (let i = 1; i <= 7; i++) {
      const t = Array.isArray(d.dias?.[i]) ? d.dias[i].slice(0, 3) : [];
      for (const x of t) if (!Array.isArray(x) || !H.test(x[0]) || !H.test(x[1]) || x[0] >= x[1]) return bad('Revisa los horarios: la hora de fin tiene que ser posterior a la de inicio');
      dias[i] = t.map(x => [x[0], x[1]]).sort((a, b) => a[0] < b[0] ? -1 : 1); if (dias[i].some((x, k) => k && x[0] < dias[i][k - 1][1])) return bad('Hay dos tramos del mismo día que se pisan');
    }
    const formatos = FORMATOS_CITA.filter(f => (d.formatos || []).includes(f)); if (!formatos.length) return bad('Deja al menos un tipo de cita');
    const a = { dias, duracion: N(d.duracion, 15, 120, 30), margen: N(d.margen, 0, 120, 15), antelacion: N(d.antelacion, 0, 168, 12), horizonte: N(d.horizonte, 3, 60, 21), max_dia: N(d.max_dia, 1, 20, 4), formatos, lugar: clip(d.lugar, 200), pausa: !!d.pausa };
    await cfgPut(D, 'agenda', a); return ok({ agenda: a });
  }
  // Trae los cambios hechos en Google: citas movidas, canceladas o respondidas
  if (p.endsWith('/calendario/sincronizar') && req.method === 'POST') {
    if (!g.cuenta) return ok({ cambios: 0 });
    const { results } = await D.prepare("SELECT * FROM cap_reuniones WHERE gcal_id IS NOT NULL AND estado='agendada' AND inicio>? ORDER BY inicio LIMIT 40").bind(new Date(Date.now() - 864e5).toISOString()).all();
    if (!results.length) return ok({ cambios: 0 });
    let j; try { j = await gcal(env, g, { accion: 'estado', ids: results.map(r => r.gcal_id) }); } catch (e) { if (e instanceof ErrorGoogle) return bad(e.message, 502); throw e; }
    let cambios = 0; const now = new Date().toISOString();
    for (const r of results) {
      const e = j.citas[r.gcal_id]; if (!e) continue;
      if (e.cancelada) { await D.prepare("UPDATE cap_reuniones SET estado='cancelada', actualizado=? WHERE id=?").bind(now, r.id).run(); await logAct(D, r.lead_id, 'reunion', 'Cita cancelada en Google Calendar.'); cambios++; continue; }
      const ini = new Date(e.inicio).toISOString(), dur = Math.round((Date.parse(e.fin) - Date.parse(e.inicio)) / 6e4), resp = e.respuesta || null;
      if (ini === r.inicio && dur === r.duracion && resp === (r.respuesta || null)) continue;
      await D.prepare('UPDATE cap_reuniones SET inicio=?, duracion=?, respuesta=?, actualizado=? WHERE id=?').bind(ini, dur, resp, now, r.id).run(); cambios++;
      if (ini !== r.inicio) await logAct(D, r.lead_id, 'reunion', `Cita movida en Google Calendar al ${fechaLarga(ini)}.`);
      else if (resp !== (r.respuesta || null) && resp && resp !== 'needsAction') await logAct(D, r.lead_id, 'reunion', { accepted: 'Ha aceptado la invitación.', declined: 'Ha rechazado la invitación.', tentative: 'Ha respondido «quizás» a la invitación.' }[resp] || 'Ha respondido a la invitación.');
    }
    return ok({ cambios });
  }
  return bad('No encontrado', 404);
}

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

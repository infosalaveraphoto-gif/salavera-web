/* SALAVERA · Reservar una llamada o reunión en un hueco libre.
   SLVR_AGENDA.montar(caja, { quien: {t} | {idem} | null, alternativa, base, onOk }) → true si hay agenda; si no, se queda el formulario de siempre. */
(() => {
  'use strict';
  const API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:8787' : 'https://salavera-panel.info-salaveraphoto.workers.dev';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TZ = 'Europe/Madrid', f = (i, o, tz = TZ) => new Date(i).toLocaleString('es-ES', { timeZone: tz, ...o });
  const hora = (i, tz) => f(i, { hour: '2-digit', minute: '2-digit' }, tz), dia = i => f(i, { weekday: 'long', day: 'numeric', month: 'long' });
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const post = async (p, b) => { const r = await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return { status: r.status, ...j }; };
  const TXT = { 'Videollamada': 'Por Google Meet', 'Llamada': 'Te llamo yo', 'En persona (Madrid)': 'Nos vemos en Madrid' };
  const utc = i => new Date(i).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const enlaceG = c => 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(c.formato.replace(' (Madrid)', '') + ' con Daniel Salavera') + '&dates=' + utc(c.inicio) + '/' + utc(Date.parse(c.inicio) + c.duracion * 6e4) + '&details=' + encodeURIComponent((c.meet ? 'Enlace: ' + c.meet + '\n' : '') + 'hello@danielsalavera.com · 608 408 012');
  const suHora = i => { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; return tz && hora(i, tz) !== hora(i) ? ` · ${hora(i, tz)} en tu zona horaria` : ''; };

  async function montar(caja, opt) {
    const quien = opt.quien || {}, nuevo = !opt.quien, alt = opt.alternativa, ini = Date.now();
    caja.classList.add('ag'); caja.setAttribute('aria-live', 'polite'); caja.innerHTML = '<p class="ag-load">Mirando los huecos libres…</p>'; caja.hidden = false; if (alt) alt.hidden = true;
    const volver = () => { caja.hidden = true; caja.innerHTML = ''; if (alt) alt.hidden = false; return false; };
    let H; try { H = await post('/api/captacion/huecos', quien); } catch (e) { return volver(); }
    if (!H.ok || !H.activo || (!H.dias.length && !H.cita)) return volver();
    const S = { formato: H.cita && H.formatos.includes(H.cita.formato) ? H.cita.formato : H.formatos[0], d: (H.dias[0] || {}).d, h: null, otro: false }, datos = {};

    const ficha = (c, pre, email) => `<div class="ag-ok"><span class="ag-tic" aria-hidden="true">✓</span><h3 tabindex="-1">${pre}</h3><p class="ag-when"><b>${esc(cap(dia(c.inicio)))}</b><span>${hora(c.inicio)}–${hora(Date.parse(c.inicio) + c.duracion * 6e4)}, hora de Madrid${esc(suHora(c.inicio))}</span><span>${esc(c.formato)}${c.lugar && /persona/i.test(c.formato) && c.lugar !== 'Madrid' ? ' · ' + esc(c.lugar) : ''}</span></p>${email ? `<p class="qz-sub">Google te envía la invitación a <b>${esc(email)}</b>. Acéptala y quedará en tu calendario.</p>` : ''}
      <div class="qz-acts">${c.meet ? `<a class="btn solid" href="${esc(c.meet)}" target="_blank" rel="noopener">Enlace de la videollamada</a>` : ''}${nuevo ? '' : '<button type="button" class="btn" data-cambiar>Cambiar</button><button type="button" class="btn" data-cancelar>Cancelar la cita</button>'}</div>${email ? `<p class="ag-peq">¿No te ha llegado? Mira en spam o <a href="${esc(enlaceG(c))}" target="_blank" rel="noopener">añádela tú a Google Calendar</a>.</p>` : ''}<p class="qz-err" role="alert"></p></div>`;
    const verCita = (c, pre, email) => {
      caja.innerHTML = ficha(c, pre, email); const er = caja.querySelector('.qz-err');
      const ca = caja.querySelector('[data-cambiar]'), co = caja.querySelector('[data-cancelar]');
      if (ca) ca.onclick = async () => { H = await post('/api/captacion/huecos', quien); if (!H.activo) { er.textContent = 'Ahora no se puede cambiar aquí. Escríbenos por WhatsApp.'; return; } S.d = (H.dias[0] || {}).d; S.h = null; pinta(); };
      if (co) co.onclick = async () => { if (!co.dataset.ok) { co.dataset.ok = 1; co.textContent = 'Pulsa otra vez para cancelarla'; setTimeout(() => { delete co.dataset.ok; co.textContent = 'Cancelar la cita'; }, 4000); return; } co.disabled = true; const r = await post('/api/captacion/reserva', { ...quien, cancelar: true }).catch(() => ({})); if (!r.ok) { co.disabled = false; er.textContent = r.error || 'No se ha podido cancelar. Escríbenos por WhatsApp.'; return; } H = await post('/api/captacion/huecos', quien); S.h = null; pinta('Cita cancelada. Si quieres, elige otro momento.'); };
    };

    function pinta(aviso = '') {
      const D = H.dias.find(x => x.d === S.d) || H.dias[0], pideCorreo = nuevo || !H.email || S.otro;
      if (!D) { caja.innerHTML = '<p>No quedan huecos libres estos días. Escríbenos por WhatsApp y buscamos uno.</p>'; return; }
      S.d = D.d; const val = k => esc(datos[k] || '');
      caja.innerHTML = `<form novalidate><h3>${H.cita ? 'Elige otro momento' : 'Elige cuándo hablamos'}</h3><p class="qz-sub">${H.duracion} minutos, sin compromiso. Queda confirmada al momento.</p>${aviso ? `<p class="ag-aviso" role="status">${esc(aviso)}</p>` : ''}
        <fieldset class="ag-fs"><legend>Cómo</legend><div class="ag-fmt">${H.formatos.map(x => `<label><input type="radio" name="fmt" value="${esc(x)}"${x === S.formato ? ' checked' : ''}><span><b>${esc(x.replace(' (Madrid)', ''))}</b><small>${esc(TXT[x] || '')}</small></span></label>`).join('')}</div></fieldset>
        <fieldset class="ag-fs"><legend>Día</legend><div class="ag-dias">${H.dias.map(x => `<button type="button" data-d="${x.d}" aria-pressed="${x.d === S.d}" aria-label="${esc(dia(x.h[0]))}"><small>${esc(f(x.h[0], { weekday: 'short' }))}</small><b>${esc(f(x.h[0], { day: 'numeric' }))}</b><small>${esc(f(x.h[0], { month: 'short' }))}</small></button>`).join('')}</div></fieldset>
        <fieldset class="ag-fs"><legend>Hora <span>de Madrid</span></legend><div class="ag-horas">${D.h.map(h => `<button type="button" data-h="${h}" aria-pressed="${h === S.h}">${hora(h)}</button>`).join('')}</div></fieldset>
        ${nuevo ? `<div class="qz-grid"><label class="qz-field"><span>Nombre <b>*</b></span><input name="nombre" autocomplete="name" value="${val('nombre')}"></label><label class="qz-field"><span>Correo <b>*</b></span><input name="email" type="email" autocomplete="email" value="${val('email')}"></label><label class="qz-field"><span>Teléfono${/^llamada$/i.test(S.formato) ? ' <b>*</b>' : ''}</span><input name="telefono" type="tel" autocomplete="tel" value="${val('telefono')}"></label></div><label class="qz-field" style="margin-top:14px"><span>¿De qué quieres hablar?</span><textarea name="mensaje">${val('mensaje')}</textarea></label><input class="qz-hp" name="web_hp" tabindex="-1" autocomplete="off" aria-hidden="true"><label class="qz-check"><input type="checkbox" name="consent"${datos.consent ? ' checked' : ''}><span>He leído y acepto la <a href="${esc(opt.base || '/')}privacidad/" target="_blank" rel="noopener">política de privacidad</a>. Usaré tus datos para gestionar la cita.</span></label>`
        : pideCorreo ? `<label class="qz-field"><span>Correo para la invitación</span><input name="email" type="email" autocomplete="email" value="${val('email')}" placeholder="El de tu Google Calendar"></label>` : `<p class="ag-peq">La invitación llegará a <b>${esc(H.email)}</b>. <button type="button" class="link" data-otro>Usar otro correo</button></p>`}
        <p class="qz-err" role="alert"></p><div class="qz-nav"><button type="submit" class="btn solid">${S.h ? `Confirmar: ${esc(f(S.h, { weekday: 'short', day: 'numeric', month: 'short' }))}, ${hora(S.h)}` : 'Elige una hora'} <span class="arr">→</span></button>${H.cita ? '<button type="button" class="btn" data-atras>Dejar la que tengo</button>' : ''}</div>${S.h && suHora(S.h) ? `<p class="ag-peq">${esc(suHora(S.h).slice(3))}</p>` : ''}</form>`;
      const fm = caja.querySelector('form'), er = fm.querySelector('.qz-err');
      const guarda = () => { for (const k of ['nombre', 'email', 'telefono', 'mensaje']) if (fm[k]) datos[k] = fm[k].value; if (fm.consent) datos.consent = fm.consent.checked; };
      const re = foco => { guarda(); const x = (caja.querySelector('.ag-dias') || {}).scrollLeft; pinta(); caja.querySelector('.ag-dias').scrollLeft = x; const b = caja.querySelector(foco); if (b) b.focus({ preventScroll: true }); };
      fm.querySelectorAll('[name=fmt]').forEach(i => i.onchange = () => { S.formato = i.value; re('[name=fmt]:checked'); });
      fm.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { S.d = b.dataset.d; S.h = null; re(`[data-d="${S.d}"]`); });
      fm.querySelectorAll('[data-h]').forEach(b => b.onclick = () => { S.h = b.dataset.h; re(`[data-h="${S.h}"]`); });
      const ot = fm.querySelector('[data-otro]'); if (ot) ot.onclick = () => { S.otro = true; re('[name=email]'); };
      const at = fm.querySelector('[data-atras]'); if (at) at.onclick = () => verCita(H.cita, 'Ya tienes una cita');
      fm.onsubmit = async e => {
        e.preventDefault(); guarda(); er.textContent = '';
        const fallo = (t, n) => { er.textContent = t; if (n && fm[n]) fm[n].focus(); };
        if (!S.h) return fallo('Elige una hora.');
        if (nuevo && !datos.nombre.trim()) return fallo('Escribe tu nombre.', 'nombre');
        if (pideCorreo && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test((datos.email || '').trim())) return fallo('Escribe un correo válido para enviarte la invitación.', 'email');
        if (nuevo && /^llamada$/i.test(S.formato) && (datos.telefono || '').replace(/\D/g, '').length < 9) return fallo('Para llamarte necesito tu teléfono.', 'telefono');
        if (nuevo && !datos.consent) return fallo('Marca la casilla de privacidad para continuar.', 'consent');
        const b = fm.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Reservando…';
        const r = await post('/api/captacion/reserva', { ...quien, inicio: S.h, formato: S.formato, ...(pideCorreo ? { email: datos.email.trim() } : {}), ...(nuevo ? { nombre: datos.nombre, telefono: datos.telefono, mensaje: datos.mensaje, consent_privacidad: true, web_hp: fm.web_hp.value, t_ms: Date.now() - ini } : {}) }).catch(() => ({}));
        if (r.ok && r.cita) { const cambio = !!H.cita; verCita(r.cita, cambio ? 'Cita cambiada' : 'Cita confirmada', pideCorreo ? r.email : H.email || r.email); H.cita = r.cita; const h = caja.querySelector('h3'); h.focus({ preventScroll: true }); caja.scrollIntoView({ block: 'nearest' }); if (opt.onOk) opt.onOk(r.cita, cambio); return; }
        if (r.ocupado) { try { const n = await post('/api/captacion/huecos', quien); if (n.activo) { H = n; S.h = null; pinta(r.error); return; } } catch (x) {} }
        b.disabled = false; b.textContent = 'Reintentar'; er.textContent = r.error || 'No se ha podido reservar. Escríbenos por WhatsApp y lo cerramos ahí.';
      };
    }
    if (H.cita) verCita(H.cita, 'Ya tienes una cita'); else pinta();
    return true;
  }
  // Enlaces que solo se enseñan si la agenda está activa
  document.addEventListener('DOMContentLoaded', () => { const l = document.querySelectorAll('[data-agenda]'); if (l.length) post('/api/captacion/huecos', { solo_estado: true }).then(j => { if (j.activo) l.forEach(x => x.hidden = false); }).catch(() => {}); });
  window.SLVR_AGENDA = { montar };
})();

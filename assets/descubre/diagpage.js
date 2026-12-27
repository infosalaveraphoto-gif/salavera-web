// SALAVERA · Página del diagnóstico por enlace privado (/descubre/diagnostico/?t=…)
(() => {
  'use strict';
  const API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:8787' : 'https://salavera-panel.info-salaveraphoto.workers.dev';
  const el = document.getElementById('dgp'); if (!el) return;
  const t = new URLSearchParams(location.search).get('t') || '';
  const inapp = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|TikTok/i.test(navigator.userAgent || '');
  const E = s => window.SLVR_DIAG.esc(s);
  const B = document.body.dataset.base || '/';
  const wa = txt => 'https://wa.me/34608408012?text=' + encodeURIComponent(txt);
  fetch(API + '/api/captacion/diagnostico?t=' + encodeURIComponent(t)).then(r => r.json()).then(j => {
    if (!j.ok) { el.innerHTML = `<h1>Este enlace no está disponible</h1><p class="lead">Puede que esté incompleto o que ya no exista. Puedes hacer el diagnóstico de nuevo o escribirnos.</p><div class="qz-acts"><a class="btn solid" href="${B}descubre/">Hacer el diagnóstico</a><a class="btn" href="https://wa.me/34608408012" target="_blank" rel="noopener">WhatsApp</a></div>`; return; }
    const irReu = location.hash === '#reunion' || !!new URLSearchParams(location.search).get('reunion');
    const d = j.diagnostico || {}, f = new Date(j.creado);
    const hoy = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    el.innerHTML = `<span class="qz-num">Ref. ${E(j.ref)} · ${f.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
      <h1 class="dgp-h">${E(d.titulo || 'Tu diagnóstico')}</h1>${j.cliente ? `<p class="qz-sub">Preparado para ${E(j.cliente)}</p>` : ''}
      <p class="qz-sum">${E(d.resumen || '')}</p>${window.SLVR_DIAG.sections(d)}
      <section class="qz-steps"><h3>Próximos pasos</h3><ol>${(d.pasos || []).map(x => `<li>${E(x)}</li>`).join('')}</ol></section>
      <p class="qz-aviso">${E(d.aviso || '')}</p>
      <div class="qz-acts"><a class="btn solid" href="${wa('Hola Daniel, he vuelto a ver mi diagnóstico (ref. ' + j.ref + ') y me gustaría comentarlo.')}" target="_blank" rel="noopener">Comentarlo por WhatsApp</a><a class="btn" href="#reunion">Reservar una reunión</a>${inapp ? '' : '<button type="button" class="btn" id="pdf">Descargar en PDF</button>'}</div>
      ${inapp ? '<p class="qz-sub">Para descargar el PDF, abre este enlace en Safari o Chrome.</p>' : ''}
      <div id="reunion"><div id="dgAg" hidden></div><form class="qz-meet" id="dgMeet" hidden><h3>¿Cuándo te viene bien?</h3><p class="qz-sub">Te confirmamos el día y la hora.</p>
        <div class="qz-grid"><label class="qz-field"><span>Día preferido</span><input type="date" name="dia" min="${hoy}" required></label>
        <label class="qz-field"><span>Franja</span><select name="franja"><option>Mañana (10:00-14:00)</option><option>Tarde (16:00-20:00)</option><option>Me adapto</option></select></label>
        <label class="qz-field"><span>Formato</span><select name="formato"><option>Videollamada</option>${j.llamada === false ? '' : '<option>Llamada</option>'}<option>En persona (Madrid)</option></select></label></div>
        <p class="qz-err" role="alert"></p><div class="qz-nav"><button type="submit" class="btn solid">Solicitar reunión <span class="arr">→</span></button></div></form></div>`;
    const b = document.getElementById('pdf');
    if (b) b.onclick = () => window.SLVR_DOSSIER && SLVR_DOSSIER.print(d, { cliente: j.cliente, nombre: j.nombre, ref: j.ref, fecha: j.creado, url: location.href.split('#')[0] }, b);
    window.SLVR_DIAG_PAGE = { d, meta: { cliente: j.cliente, nombre: j.nombre, ref: j.ref, fecha: j.creado, url: location.href.split('#')[0] } };
    const mf = document.getElementById('dgMeet'), caja = document.getElementById('reunion');
    (window.SLVR_AGENDA ? SLVR_AGENDA.montar(document.getElementById('dgAg'), { quien: { t }, alternativa: mf, base: B }) : Promise.resolve(false)).then(si => { if (!si) mf.hidden = false; if (irReu) caja.scrollIntoView({ block: 'start' }); });
    mf.onsubmit = async e => {
      e.preventDefault(); const er = mf.querySelector('.qz-err'), bt = mf.querySelector('button');
      if (!mf.dia.value) { er.textContent = 'Elige un día.'; return; }
      bt.disabled = true; bt.textContent = 'Enviando…';
      try { const r = await fetch(API + '/api/captacion/reunion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ t, dia: mf.dia.value, franja: mf.franja.value, formato: mf.formato.value }) }); const k = await r.json(); if (!k.ok) throw 0; location.href = B + 'descubre/gracias/?r=reunion&ref=' + encodeURIComponent(j.ref); }
      catch (x) { er.textContent = 'No se ha podido enviar. Escríbenos por WhatsApp y lo cerramos ahí.'; bt.disabled = false; bt.textContent = 'Solicitar reunión →'; }
    };
  }).catch(() => { el.innerHTML = '<p>No se ha podido cargar. Inténtalo de nuevo en unos minutos.</p>'; });
})();

/* Google Calendar en el panel: conexión guiada y horario de citas. Se pinta dentro de «Calendario de reuniones». */
(() => {
  const D = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'], F = ['Videollamada', 'Llamada', 'En persona (Madrid)'];
  const S = () => window.SLVRC_, esc = s => S().esc(s);
  let abierto = '';
  function html(c, err) {
    if (!c) return '';
    if (!c.conectado) return `<section class="cp-card cal"><h3>Conecta tu Google Calendar</h3><p>Tus clientes eligen un hueco libre en la web, la cita se crea en tu calendario y Google les envía la invitación. Es gratis y se hace una vez, en unos 5 minutos.</p><button class="btn solid sm" id="calGo">${abierto === 'con' ? 'Ocultar pasos' : 'Conectar'}</button><div id="calPasos"${abierto === 'con' ? '' : ' hidden'}>
      <ol class="cal-ol"><li><b>Copia el código y abre Google.</b> Entra con tu cuenta info.salaveraphoto.<div class="cp-acts"><button class="btn sm" id="calCopy">Copiar código</button><a class="btn sm" href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">Abrir Google Apps Script</a></div></li>
      <li><b>Pega el código.</b> Borra lo que haya en el editor, pega y guarda con Ctrl + S.</li>
      <li><b>Añade el calendario.</b> En la columna izquierda, junto a «Servicios», pulsa <b>+</b>, elige <b>Google Calendar API</b> y pulsa <b>Añadir</b>.</li>
      <li><b>Da permiso.</b> Arriba, elige la función <b>autorizar</b> y pulsa <b>Ejecutar</b>. Google avisará de que no ha verificado la aplicación, porque la has creado tú: pulsa «Configuración avanzada», continúa y acepta.</li>
      <li><b>Publica.</b> «Implementar» › «Nueva implementación» › tipo <b>Aplicación web</b>. Ejecutar como: <b>Yo</b>. Quién tiene acceso: <b>Cualquier usuario</b>. Pulsa «Implementar» y copia la dirección que acaba en /exec.</li>
      <li><b>Pégala aquí.</b><div class="cp-acts"><input id="calUrl" placeholder="https://script.google.com/macros/s/…/exec" aria-label="Dirección del script" style="flex:1;min-width:220px"><button class="btn solid sm" id="calOk">Conectar</button></div><p class="gs-err" id="calErr" role="alert"></p></li></ol></div></section>`;
    const a = c.agenda, num = (k, t, u, min, max) => `<label>${t}<span class="cal-n"><input type="number" name="${k}" value="${a[k]}" min="${min}" max="${max}"> ${u}</span></label>`;
    return `<section class="cp-card cal"><h3>Google Calendar ${a.pausa ? '<span class="cp-chip">En pausa</span>' : '<span class="cp-chip">Conectado</span>'}</h3>${err ? `<p class="gs-err">${esc(err)}</p>` : ''}<p>Citas en <b>${esc(c.cuenta)}</b>. Página para reservar: <a href="${esc(S().SITE)}/reservar/" target="_blank" rel="noopener">danielsalavera.com/reservar</a></p><div class="cp-acts"><button class="btn solid sm" id="calCfg">Mi horario</button><button class="btn sm" id="calLink">Copiar enlace para reservar</button><button class="btn sm" id="calPau">${a.pausa ? 'Volver a aceptar reservas' : 'Pausar reservas'}</button><button class="btn sm gs-rojo" id="calOff">Desconectar</button></div>
      <form id="calF"${abierto === 'cfg' ? '' : ' hidden'}><p class="cp-muted">Lo que tengas ocupado en Google Calendar nunca se ofrece. Para un festivo o unas vacaciones, crea allí un evento marcado como «Ocupado».</p><div class="cal-d">${[1, 2, 3, 4, 5, 6, 7].map(i => { const t = a.dias[i] || []; return `<div><b>${D[i]}</b>${[0, 1].map(k => `<span><input type="time" data-i="${i}" data-k="${k}" data-e="0" value="${(t[k] || [])[0] || ''}" aria-label="${D[i]}, tramo ${k + 1}, desde"> – <input type="time" data-i="${i}" data-k="${k}" data-e="1" value="${(t[k] || [])[1] || ''}" aria-label="${D[i]}, tramo ${k + 1}, hasta"></span>`).join('')}</div>`; }).join('')}</div><p class="cp-muted">Deja un día vacío para no aceptar citas.</p>
      <div class="cal-g">${num('duracion', 'Duración', 'min', 15, 120)}${num('margen', 'Descanso entre citas', 'min', 0, 120)}${num('antelacion', 'Antelación mínima', 'horas', 0, 168)}${num('horizonte', 'Se puede reservar hasta', 'días', 3, 60)}${num('max_dia', 'Máximo al día', 'citas', 1, 20)}</div>
      <fieldset class="cal-f"><legend>Tipos de cita</legend>${F.map(f => `<label><input type="checkbox" name="fmt" value="${f}"${a.formatos.includes(f) ? ' checked' : ''}> ${f}</label>`).join('')}</fieldset><label>Dirección para vernos en persona<input name="lugar" value="${esc(a.lugar)}" placeholder="Si la dejas vacía, la invitación dice que confirmarás el sitio"></label><p class="gs-err" role="alert"></p><button class="btn solid sm">Guardar horario</button></form></section>`;
  }
  function bind(c) {
    const { $, req, toast, R } = S(), go = $('#calGo'); if (!c) return;
    const manda = async a => { await req('/api/captacion/admin/calendario/agenda', { method: 'PUT', body: JSON.stringify(a) }); };
    if (go) {
      go.onclick = () => { const p = $('#calPasos'); p.hidden = !p.hidden; abierto = p.hidden ? '' : 'con'; go.textContent = p.hidden ? 'Conectar' : 'Ocultar pasos'; };
      $('#calCopy').onclick = async () => { try { await navigator.clipboard.writeText(window.SLVR_GAS.replace('PEGAR_CLAVE', c.clave)); toast('Código copiado'); } catch (e) { toast('No se ha podido copiar. Prueba desde el ordenador.'); } };
      $('#calOk').onclick = async e => { const b = e.target, er = $('#calErr'); er.textContent = ''; b.disabled = true; b.textContent = 'Comprobando…'; try { const r = await req('/api/captacion/admin/calendario/conectar', { method: 'POST', body: JSON.stringify({ url: $('#calUrl').value.trim() }) }); abierto = 'cfg'; toast('Conectado a ' + r.cuenta); R.reuniones(); } catch (x) { er.textContent = x.message; b.disabled = false; b.textContent = 'Conectar'; } };
      return;
    }
    if (!$('#calCfg')) return; const f = $('#calF');
    $('#calCfg').onclick = () => { f.hidden = !f.hidden; abierto = f.hidden ? '' : 'cfg'; };
    $('#calLink').onclick = async () => { try { await navigator.clipboard.writeText(S().SITE + '/reservar/'); toast('Enlace copiado'); } catch (e) { toast(S().SITE + '/reservar/'); } };
    $('#calPau').onclick = async () => { try { await manda({ ...c.agenda, pausa: !c.agenda.pausa }); R.reuniones(); } catch (e) { toast(e.message); } };
    $('#calOff').onclick = async () => { if (!await SLVRG.confirmar('¿Desconectar Google Calendar?', 'Las citas que ya existen se quedan en tu calendario. La web vuelve al formulario en el que tú confirmas la hora.', 'Desconectar')) return; try { await req('/api/captacion/admin/calendario', { method: 'DELETE' }); abierto = ''; R.reuniones(); } catch (e) { toast(e.message); } };
    f.onsubmit = async e => {
      e.preventDefault(); const er = f.querySelector('.gs-err'), dias = {}; er.textContent = '';
      for (let i = 1; i <= 7; i++) { dias[i] = []; for (const k of [0, 1]) { const [a, b] = [0, 1].map(x => f.querySelector(`[data-i="${i}"][data-k="${k}"][data-e="${x}"]`).value); if (!a && !b) continue; if (!a || !b) { er.textContent = `Completa el horario del ${D[i].toLowerCase()} o déjalo vacío.`; return; } dias[i].push([a, b]); } }
      const n = k => +f[k].value;
      try { await manda({ dias, duracion: n('duracion'), margen: n('margen'), antelacion: n('antelacion'), horizonte: n('horizonte'), max_dia: n('max_dia'), formatos: [...f.querySelectorAll('[name=fmt]:checked')].map(x => x.value), lugar: f.lugar.value, pausa: c.agenda.pausa }); abierto = ''; toast('Horario guardado'); R.reuniones(); } catch (x) { er.textContent = x.message; }
    };
  }
  window.SLVRCAL = { html, bind };
})();

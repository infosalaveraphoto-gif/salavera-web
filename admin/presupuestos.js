/* SALAVERA · Presupuestos dentro del panel (danielsalavera.com/admin)
   Usa API, H() y logout() definidos en index.html. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ST = { borrador: 'Borrador', enviado: 'Enviado', aceptado: 'Aceptado', rechazado: 'Rechazado' };
  const IVA = 0.21;

  // 1.300 €  ·  199,50 €
  const eur = n => {
    n = Math.round((Number(n) || 0) * 100) / 100;
    const neg = n < 0; n = Math.abs(n);
    const [i, d] = n.toFixed(2).split('.');
    const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '−' : '') + int + (d !== '00' ? ',' + d : '') + ' €';
  };
  const hoy = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const fecha = (iso, sep) => { const [y, m, d] = String(iso || hoy()).split('-'); return [d, m, y].join(sep); };
  const clone = o => JSON.parse(JSON.stringify(o));

  // ---------- Plantilla por defecto (diseño «Presupuesto LAEL») ----------
  const MIS = ['validez', 'pie', 'c5', 'pasos', 'pago1', 'pago1t', 'pago2', 'pago2t', 'metodo', 'metodot', 'whatsapp', 'email', 'web', 'instagram'];
  const DEF = {
    tema: 'salavera', fecha: '', num: '', validez: 15,
    cliente: '', marca: '', logo: '', logoBlanco: true,
    servicio: 'Producción audiovisual', ciudad: 'Madrid',
    titulo1: 'Contenido de', titulo2: 'marca',
    subtitulo: 'Vídeo, fotografía y recursos visuales para la nueva etapa de {cliente}.',
    localizacion: 'Madrid', duracion: 'Hasta 5 horas (1 día)',
    modTitulo: 'Dos opciones para un mismo proyecto',
    dosOpciones: true,
    optA: { nombre: 'Producción individual', desc: 'Grabación, fotografía y edición a cargo de un solo profesional.', total: '1 PROFESIONAL' },
    optB: { nombre: 'Equipo de 2 profesionales', desc: 'Cobertura simultánea de vídeo y fotografía con mayor variedad de planos.', total: '2 PROFESIONALES', etiqueta: 'RECOMENDADA', extraConcepto: 'Segundo profesional · fotografía y apoyo audiovisual', extra: 350 },
    stats: [{ v: '02-03', l: 'Vídeos editados' }, { v: '10-15', l: 'Fotos retocadas' }, { v: '4K', l: 'Archivos originales' }, { v: '15 días', l: 'Plazo de entrega' }],
    notaPortada: 'Propuesta sujeta a confirmación de fecha y modalidad legal de contratación.',
    servTitulo: 'Servicios y valoración',
    servSub: 'Sesión de medio día en Madrid, con preproducción, grabación y postproducción.',
    lineas: [
      { c: 'Preproducción: localizaciones, guion y coordinación', i: 75 },
      { c: 'Grabación y fotografía profesional · hasta 5 horas (flexibles)', i: 325 },
      { c: 'Edición y etalonaje de 2 vídeos verticales', i: 250 },
      { c: 'Selección y retoque de 10-15 retratos', i: 150 },
      { c: 'Organización y entrega del material original', i: 50 },
      { c: 'Derechos de explotación comercial y publicitaria', i: 100 }
    ],
    entA: { t: 'Contenido audiovisual', items: '1 reel de presentación de 30-45 s, vertical.\n1 reel corto de 15-20 s, vertical.\nRecursos de las localizaciones acordadas; clips de 3-8 s.' },
    entB: { t: 'Fotografía y edición', items: '10-15 fotografías de marca retocadas, verticales y horizontales.\nCorrección de color, tratamiento de audio, subtítulos y grafismos sencillos.\nUna ronda de ajustes para cada vídeo entregado.' },
    notaFinal: 'Guion, lista de tomas y vestuario facilitados por {cliente}.',
    iva: 'no',
    condSub: 'Condiciones aplicables a todas las modalidades de esta propuesta.',
    c1a: 'Tras el pago íntegro del proyecto, {cliente} dispondrá de derechos de explotación comercial y publicitaria sobre los materiales producidos (vídeos editados, fotografías y grabaciones sin editar), con ámbito mundial y por el máximo plazo legalmente permitido.',
    c1b: 'Se autoriza su publicación, reproducción, edición y adaptación para redes sociales, web, campañas de pago y publicidad digital, sin pagos adicionales por reutilizar el material del proyecto.',
    c1c: 'Los derechos morales del autor y los de terceros no transmisibles permanecen protegidos. Música, tipografías, espacios o materiales ajenos deberán contar con sus licencias.',
    c2: 'Se entregan los archivos originales de vídeo y fotografía, los vídeos finales y las 10-15 fotografías retocadas mediante enlace privado de descarga. No se incluyen archivos de proyecto de edición ni licencias transferibles de terceros.',
    c3a: 'Fechas posibles: [PENDIENTE], sujetas a confirmación.',
    c3b: 'Entrega estimada: 7-15 días laborables tras la sesión. Entrega urgente, a acordar aparte.',
    c4a: 'Jornada incluida: hasta 5 horas en Madrid. Horas extra y desplazamientos, bajo presupuesto.',
    c4b: 'No incluidos: alquiler de espacios, permisos, producción extraordinaria y revisiones adicionales.',
    destT: 'A tener en cuenta',
    destX: '',
    c5: 'Importes de referencia pendientes de formalizar. Actualmente, Daniel Salavera no está dado de alta como autónomo y no puede emitir factura propia; si se requiere factura, el servicio se contratará mediante un profesional o empresa que lo facture legalmente, confirmando importe final e impuestos. Validez de la propuesta: 15 días.',
    pie: 'DANIEL SALAVERA · DIRECTOR DE FOTOGRAFÍA & FILMMAKER',
    aceptacion: true, sello: '',
    pasos: [{ t: 'Elige opción y fecha', x: 'Confírmalo por WhatsApp o email.' }, { t: 'Firma la propuesta', x: 'En esta página, a mano o digital.' }, { t: 'Abona la reserva', x: 'La fecha queda bloqueada al recibirla.' }],
    pago1: '50 %', pago1t: 'A la aceptación, como reserva de fecha.', pago2: '50 %', pago2t: 'A la entrega del material final.',
    metodo: 'Transferencia / Bizum', metodot: 'Datos de pago enviados al confirmar.',
    whatsapp: '608 408 012', email: '', web: 'danielsalavera.com', instagram: '@salaveraphoto'
  };
  const fill = d => { const o = clone(DEF); for (const k in d) { if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) Object.assign(o[k], d[k]); else o[k] = d[k]; } return o; };

  // ---------- Cálculos ----------
  const calc = d => {
    const base = (d.lineas || []).reduce((s, l) => s + (Number(l.i) || 0), 0);
    const baseB = base + (Number(d.optB.extra) || 0);
    const k = d.iva === 'suma' ? 1 + IVA : 1;
    return { base, baseB, A: base * k, B: baseB * k, ivaA: base * IVA, ivaB: baseB * IVA, final: (d.dosOpciones ? baseB : base) * k };
  };

  // ---------- Hoja ----------
  function sheet(d) {
    const cli = d.cliente || 'el cliente';
    const T = s => esc(s).replace(/\{cliente\}/g, esc(cli)).replace(/\n/g, '<br>');
    const c = calc(d), dos = d.dosOpciones, ivaInc = d.iva === 'suma';
    const brand = (big) => d.logo ? `<img src="${esc(d.logo)}" alt="${esc(d.marca || d.cliente)}"${big && d.logoBlanco ? ' class="wh"' : ''}>` : esc(d.marca || d.cliente || 'CLIENTE');
    const foot = n => `<div class="foot"><b>${esc(d.pie)}</b><span>0${n}  /  03</span></div>`;
    const hd = s => `<div class="hd"><div class="qb">${brand(false)}</div><div class="bar"></div><div class="sn">${s}</div><div class="dt">${fecha(d.fecha, ' / ')}</div></div>`;
    const ivaTag = ivaInc ? '<small>IVA incl.</small>' : '';
    const card = (o, letra, total, rec) => `<div class="card${rec ? ' rec' : ''}${!dos ? ' solo' : ''}">${rec && o.etiqueta ? `<div class="tag">${esc(o.etiqueta)}</div>` : ''}<div class="sec">${dos ? 'OPCIÓN ' + letra : 'PROPUESTA'}</div><div class="nm">${esc(o.nombre)}</div><div class="pr">${eur(total)}${ivaTag}</div><div class="hr"></div><div class="ds">${T(o.desc)}</div></div>`;
    const stats = (d.stats || []).filter(s => String(s.v || '').trim());
    const ents = l => String(l || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => `<li>${T(x)}</li>`).join('');
    const ivl = (b, iv) => ivaInc ? `<div class="ivl">Base ${eur(b)}  +  IVA 21 % ${eur(iv)}</div>` : '';

    const p1 = `<section class="qp cover"><div class="body">
<div class="hero"><div class="r1"><div class="qb">${brand(true)}</div><div class="pe">PROPUESTA ECONÓMICA${d.num ? '  Nº ' + esc(d.num) : ''}  /  ${fecha(d.fecha, '.')}</div></div>
<div class="rule"></div><div class="ante">${esc([d.servicio, d.ciudad].filter(Boolean).join(' · '))}</div>
<div class="t1">${esc(d.titulo1)}</div><div class="t2">${esc(d.titulo2)}</div><div class="sub">${T(d.subtitulo)}</div></div>
<div class="ficha"><div><div class="lab">CLIENTE</div><div class="val">${esc(d.cliente || '—')}</div></div><div><div class="lab">LOCALIZACIÓN</div><div class="val">${esc(d.localizacion || '—')}</div></div><div><div class="lab">DURACIÓN</div><div class="val">${esc(d.duracion || '—')}</div></div></div>
<div class="pad"><div class="sec" style="margin-top:29.9px">${dos ? 'MODALIDADES DE PRODUCCIÓN' : 'PROPUESTA DE PRODUCCIÓN'}</div><div class="modh">${esc(!dos && d.modTitulo === DEF.modTitulo ? 'Una propuesta a medida' : d.modTitulo)}</div>
<div class="cards">${card(d.optA, 'A', c.A, false)}${dos ? card(d.optB, 'B', c.B, true) : ''}</div>
${stats.length ? `<div class="sec" style="margin-top:29.9px">${dos ? 'INCLUIDO EN AMBAS OPCIONES' : 'INCLUIDO EN LA PROPUESTA'}</div><div class="stats" style="grid-template-columns:repeat(${stats.length},minmax(0,1fr))">${stats.map(s => `<div><b>${esc(s.v)}</b><span>${esc(s.l)}</span></div>`).join('')}</div>` : ''}
<div class="nota">${T(d.notaPortada)}</div></div></div>${foot(1)}</section>`;

    const p2 = `<section class="qp in"><div class="body">${hd('DESGLOSE Y ALCANCE')}
<div class="pad"><div class="h1">${esc(d.servTitulo)}</div><div class="lead">${T(d.servSub)}</div>
<div class="sec" style="margin-top:37.67px">DESGLOSE ECONÓMICO</div>
<div class="th"><div>CONCEPTO</div><div>IMPORTE</div></div>
<div class="rows">${(d.lineas || []).map(l => `<div class="rw"><div>${T(l.c)}</div><div>${eur(l.i)}</div></div>`).join('')}</div>
<div class="tA"><div>${dos ? 'TOTAL OPCIÓN A  ·  ' + esc(d.optA.total) : 'TOTAL'}</div><div>${eur(c.A)}</div></div>${ivl(c.base, c.ivaA)}
${dos ? `<div class="ex"><div>${T(d.optB.extraConcepto)}</div><div>+${eur(d.optB.extra)}</div></div><div class="tB"><div>TOTAL OPCIÓN B  ·  ${esc(d.optB.total)}</div><div>${eur(c.B)}</div></div>${ivl(c.baseB, c.ivaB)}` : ''}
<div class="sec" style="margin-top:35.28px">ENTREGABLES</div>
<div class="ent"><div><h4>${esc(d.entA.t)}</h4><ul>${ents(d.entA.items)}</ul></div><div><h4>${esc(d.entB.t)}</h4><ul>${ents(d.entB.items)}</ul></div></div>
<div class="fin">${T(d.notaFinal)}${d.notaFinal ? '<br>' : ''}${ivaInc ? '(IVA del 21 % incluido en los totales)' : '(El IVA no está incluido)'}</div>
</div></div>${foot(2)}</section>`;

    const p3 = `<section class="qp in"><div class="body">${hd('DERECHOS Y CONDICIONES')}
<div class="pad"><div class="h1 c">Entrega, derechos y condiciones</div><div class="lead" style="margin-top:16.92px">${T(!dos && d.condSub === DEF.condSub ? 'Condiciones previstas para la producción.' : d.condSub)}</div>
<div class="sec" style="margin-top:35px">01  ·  EXPLOTACIÓN COMERCIAL Y PUBLICITARIA</div>
<div class="p">${T(d.c1a)}</div>${d.c1b ? `<div class="p">${T(d.c1b)}</div>` : ''}${d.c1c ? `<div class="ps">${T(d.c1c)}</div>` : ''}
<div class="sep"></div><div class="sec">02  ·  ENTREGA DEL MATERIAL GRABADO</div><div class="p">${T(d.c2)}</div>
<div class="sep"></div><div class="cols"><div><div class="sec">03  ·  CALENDARIO</div><div class="p">${T(d.c3a)}</div>${d.c3b ? `<div class="p">${T(d.c3b)}</div>` : ''}</div>
<div><div class="sec">04  ·  COBERTURA Y REVISIONES</div><div class="p">${T(d.c4a)}</div>${d.c4b ? `<div class="p">${T(d.c4b)}</div>` : ''}</div></div>
${d.destX ? `<div class="dest"><b>${esc(String(d.destT || '').toUpperCase())}</b><div>${T(d.destX)}</div></div>` : ''}
<div class="sec" style="margin-top:25.94px">05  ·  CONTRATACIÓN Y VIGENCIA</div><div class="c5">${T(d.c5)}</div>
</div></div>${foot(3)}</section>`;
    return p1 + p2 + p3;
  }

  // ---------- Hoja · diseño SALAVERA (4 páginas) ----------
  function sheetS(d) {
    const cli = d.cliente || 'el cliente';
    const T = s => esc(s).replace(/\{cliente\}/g, esc(cli)).replace(/\n/g, '<br>');
    const c = calc(d), dos = d.dosOpciones, ivaInc = d.iva === 'suma', p4 = d.aceptacion !== false, N = p4 ? 4 : 3;
    const dt = fecha(d.fecha, '.');
    const foot = n => `<div class="s-foot"><span>${esc(d.pie)}${n === 4 ? ' · MADRID' : ''}</span><span>0${n} / 0${N}</span></div>`;
    const hd = s => `<div class="s-hd"><div class="s-logo">SALAVERA</div><i></i><b>${s}</b><span>${esc(String(d.cliente || 'Cliente'))} · ${dt}</span></div>`;
    const ivaTag = ivaInc ? '<small>IVA INCL.</small>' : '';
    const card = (o, l, tot, rec) => `<div class="s-card${rec ? ' rec' : ''}${dos ? '' : ' solo'}">${rec && o.etiqueta ? `<div class="tag">${esc(String(o.etiqueta).toUpperCase())}</div>` : ''}<div class="op">${dos ? 'Opción ' + l : 'Propuesta'}</div><div class="nm">${esc(o.nombre)}</div><div class="pr" data-fit>${eur(tot)}${ivaTag}</div><div class="hr"></div><div class="ds">${T(o.desc)}</div></div>`;
    const stats = (d.stats || []).filter(x => String(x.v || '').trim());
    const ents = l => String(l || '').split('\n').map(x => x.trim()).filter(Boolean).map(x => `<li>${T(x)}</li>`).join('');
    const ivl = (b, iv) => ivaInc ? `<div class="s-ivl">BASE ${eur(b)}  +  IVA 21 % ${eur(iv)}</div>` : '';
    const sub = !dos && d.condSub === DEF.condSub ? 'Condiciones aplicables a esta propuesta.' : d.condSub;

    const p1 = `<section class="qp qs s1"><div class="body">
<div class="s-top"><div class="s-logo">SALAVERA</div><div class="s-meta">Propuesta económica${d.num ? ' · Nº ' + esc(d.num) : ''}<br>${dt}${d.validez ? ' · Válida ' + esc(d.validez) + ' días' : ''}</div></div>
<div class="s-rule"></div><div class="s-ante">${esc([d.servicio, d.ciudad].filter(Boolean).join(' · '))}</div>
<div class="s-tw"><h1 class="s-title" data-title>${esc(d.titulo1)}${d.titulo1 && d.titulo2 ? ' ' : ''}${esc(d.titulo2)}</h1>${d.cliente ? `<div class="s-para">para ${esc(d.cliente)} ↓</div>` : ''}</div>
<div class="s-sub">${T(d.subtitulo)}</div>
<div class="s-band"><div><b>CLIENTE</b><span>${esc(d.cliente || '—')}</span></div><div><b>LOCALIZACIÓN</b><span>${esc(d.localizacion || '—')}</span></div><div><b>DURACIÓN</b><span>${esc(d.duracion || '—')}</span></div></div>
<div class="s-pad"><div class="s-lab" style="margin-top:44px">${dos ? 'Modalidades de producción' : 'Propuesta de producción'}</div>
<div class="s-cards" style="margin-top:${dos ? 24 : 16}px">${card(d.optA, 'A', c.A, false)}${dos ? card(d.optB, 'B', c.B, true) : ''}</div>
${stats.length ? `<div class="s-lab" style="margin-top:40px">Incluido en la propuesta</div><div class="s-stats" style="grid-template-columns:repeat(${stats.length},minmax(0,1fr))">${stats.map(x => `<div><b data-fit>${esc(x.v)}</b><span>${esc(x.l)}</span></div>`).join('')}</div>` : ''}
</div></div>${foot(1)}</section>`;

    const p2 = `<section class="qp qs in"><div class="body">${hd('Desglose y alcance')}
<div class="s-pad"><h2 class="s-h1" data-fit>${esc(d.servTitulo)}</h2><div class="s-lead">${T(d.servSub)}</div>
<div class="s-lab" style="margin-top:28px">Desglose económico</div>
<div class="s-th"><div>CONCEPTO</div><div>IMPORTE</div></div>
<div>${(d.lineas || []).map(l => `<div class="s-rw"><div>${T(l.c)}</div><div>${eur(l.i)}</div></div>`).join('')}</div>
<div class="s-tA"><div>${dos ? 'Total opción A · ' + esc(d.optA.total) : 'Total'}</div><div>${eur(c.A)}</div></div>${ivl(c.base, c.ivaA)}
${dos ? `<div class="s-ex"><div>${T(d.optB.extraConcepto)}</div><div>+${eur(d.optB.extra)}</div></div><div class="s-tB"><div>Total opción B · ${esc(d.optB.total)}</div><div>${eur(c.B)}</div></div>${ivl(c.baseB, c.ivaB)}` : ''}
<div class="s-lab" style="margin-top:36px">Entregables</div>
<div class="s-ent"><div><h4>${esc(d.entA.t)}</h4><ul>${ents(d.entA.items)}</ul></div><div><h4>${esc(d.entB.t)}</h4><ul>${ents(d.entB.items)}</ul></div></div>
<div class="s-fin"><span>${T(d.notaFinal)}</span><span>${ivaInc ? 'IVA 21 % incluido' : 'IVA no incluido'}</span></div>
</div></div>${foot(2)}</section>`;

    const p3 = `<section class="qp qs in"><div class="body">${hd('Derechos y condiciones')}
<div class="s-pad"><h2 class="s-h1" data-fit>Entrega, derechos y condiciones</h2><div class="s-lead">${T(sub)}</div>
<div class="s-lab" style="margin-top:30px">01 · Explotación comercial y publicitaria</div>
<div class="s-p">${T(d.c1a)}</div>${d.c1b ? `<div class="s-p">${T(d.c1b)}</div>` : ''}${d.c1c ? `<div class="s-ps">${T(d.c1c)}</div>` : ''}
<div class="s-sep"></div><div class="s-lab">02 · Entrega del material</div><div class="s-p">${T(d.c2)}</div>
<div class="s-sep"></div><div class="s-cols"><div><div class="s-lab">03 · Calendario</div><div class="s-p">${T(d.c3a)}</div>${d.c3b ? `<div class="s-p">${T(d.c3b)}</div>` : ''}</div>
<div><div class="s-lab">04 · Cobertura y revisiones</div><div class="s-p">${T(d.c4a)}</div>${d.c4b ? `<div class="s-p">${T(d.c4b)}</div>` : ''}</div></div>
${d.destX ? `<div class="s-dest"><b>${esc(d.destT)}</b><div>${T(d.destX)}</div></div>` : ''}
<div class="s-lab" style="margin-top:28px">05 · Contratación y vigencia</div><div class="s-c5">${T(d.c5)}</div>
</div></div>${foot(3)}</section>`;

    const pasos = (d.pasos || []).slice(0, 3);
    const contactos = [['WhatsApp', d.whatsapp], ['Email', d.email], ['Web', d.web], ['Instagram', d.instagram]].filter(x => String(x[1] || '').trim());
    const p4h = !p4 ? '' : `<section class="qp qs in s4"><div class="body">${hd('Aceptación')}
<div class="s-stamp"><small>SALAVERA</small><b>RESERVADO</b><small>${esc(d.sello || '')}</small></div>
<div class="s-pad"><h2 class="s-h1" style="max-width:520px" data-fit>Aceptación y reserva</h2><div class="s-lead">Tres pasos para bloquear la fecha y empezar a producir.</div>
<div class="s-steps">${pasos.map((x, i) => `<div><b>0${i + 1}</b><h5>${esc(x.t)}</h5><p>${T(x.x)}</p></div>`).join('')}</div>
<div class="s-lab" style="margin-top:36px">Forma de pago</div>
<div class="s-pay"><div><b>${esc(d.pago1)}</b><p>${T(d.pago1t)}</p></div><div><b>${esc(d.pago2)}</b><p>${T(d.pago2t)}</p></div><div><b class="t">${esc(d.metodo)}</b><p>${T(d.metodot)}</p></div></div>
<div class="s-lab" style="margin-top:34px">Conformidad</div>
<div class="s-conf"><div><small>El cliente</small><div class="ln" style="margin-top:20px">Nombre:<i></i></div><div class="ln">DNI / CIF:<i></i></div><div class="ln">Opción elegida: ${dos ? 'A / B' : 'única'}&nbsp;&nbsp;Fecha:<i></i></div><div class="fm">FIRMA</div></div>
<div><small>SALAVERA</small><h5>Daniel Salavera</h5><p>Director de fotografía &amp; filmmaker</p><div class="sig">salavera</div><div class="fm">FIRMA</div></div></div>
<div class="s-hab"><div class="r"><h3>¿HABLAMOS?</h3><div class="mk">gracias por confiar</div></div>
<div class="ct" style="grid-template-columns:repeat(${Math.max(1, contactos.length)},minmax(0,1fr))">${contactos.map(x => `<div><small>${x[0]}</small><span>${esc(x[1])}</span></div>`).join('')}</div></div>
</div></div>${foot(4)}</section>`;
    return p1 + p2 + p3 + p4h;
  }
  const render = d => d.tema === 'clasico' ? sheet(d) : sheetS(d);
  // Ajusta títulos y cifras para que quepan
  function fit(root) {
    root.querySelectorAll('[data-title]').forEach(el => {
      let fs = 100; el.style.fontSize = fs + 'px';
      while (fs > 36 && (el.scrollHeight > 182 || el.scrollWidth > el.clientWidth + 1)) { fs -= 3; el.style.fontSize = fs + 'px'; }
    });
    root.querySelectorAll('[data-fit]').forEach(el => {
      el.style.fontSize = ''; let fs = parseFloat(getComputedStyle(el).fontSize);
      while (fs > 14 && el.scrollWidth > el.clientWidth + 1) { fs -= 2; el.style.fontSize = fs + 'px'; }
    });
  }

  // ---------- Estado ----------
  let LIST = [], cur = null, saveT = null, dirty = false, prevT = null;
  const view = () => $('#vPres');
  const req = async (path, opt = {}) => {
    const r = await fetch(API + path, { ...opt, headers: { ...H(), ...(opt.body ? { 'content-type': 'application/json' } : {}) } });
    if (r.status === 401) { logout(); throw new Error('401'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
    return j;
  };
  const nextNum = () => {
    const y = new Date().getFullYear();
    const n = LIST.map(p => String(p.num || '')).filter(s => s.startsWith(y + '-')).map(s => +s.split('-')[1] || 0);
    return y + '-' + String((n.length ? Math.max(...n) : 0) + 1).padStart(3, '0');
  };

  // ---------- Lista ----------
  async function loadList() {
    try { LIST = (await req('/api/presupuestos')).presupuestos || []; } catch (e) { if (e.message !== '401') view().innerHTML = '<p class="empty">No se han podido cargar los presupuestos. ' + esc(e.message) + '</p>'; return; }
    if (!cur) renderList();
  }
  function renderList() {
    const v = view(); cur = null;
    const n = k => LIST.filter(p => p.estado === k).length;
    const acept = LIST.filter(p => p.estado === 'aceptado').reduce((s, p) => s + (+p.total || 0), 0);
    v.innerHTML = `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:14px"><div><span class="kicker">Panel privado</span><h1 style="font-size:clamp(32px,4vw,48px);margin-top:8px">Presupuestos</h1></div><button class="btn solid" id="qnew">+ Nuevo presupuesto</button></div>
<div class="kpis"><div><b>${n('borrador')}</b><span>Borradores</span></div><div><b>${n('enviado')}</b><span>Enviados</span></div><div><b>${n('aceptado')}</b><span>Aceptados</span></div><div><b style="font-size:30px">${eur(acept)}</b><span>Importe aceptado</span></div></div>
<div class="list">${LIST.length ? LIST.map(p => SLVRG.fila(`<button class="qrow" data-id="${p.id}"><span class="num">${esc(p.num || '—')}</span><span><b>${esc(p.cliente || 'Sin cliente')}</b><small>${esc(p.titulo || '')}</small></span><span class="c3"><small>${new Date(p.actualizado || p.creado).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}</small></span><span class="imp">${eur(p.total)}</span><span><span class="pill pst-${esc(p.estado)}">${esc(ST[p.estado] || p.estado)}</span></span></button>`, p.id, p.estado !== 'aceptado', 'el presupuesto ' + (p.num || ''))).join('') : '<p class="empty">Todavía no hay presupuestos. Crea el primero o ábrelo desde un contacto con «Crear presupuesto».</p>'}</div>`;
    $('#qnew').onclick = () => openNew({});
    v.querySelectorAll('.qrow').forEach(b => b.onclick = () => openId(+b.dataset.id));
    v.querySelectorAll('[data-qx]').forEach(b => b.onclick = async () => { const p = LIST.find(x => x.id === +b.dataset.qx); if (await SLVRG.borrarDoc('/api/presupuestos/', p.id, 'el presupuesto ' + (p.num || '') + (p.cliente ? ' de ' + p.cliente : ''))) loadList(); });
  }

  // ---------- Abrir / crear ----------
  async function openId(id) {
    view().innerHTML = '<p class="empty">Abriendo presupuesto…</p>';
    try { const p = (await req('/api/presupuestos/' + id)).presupuesto; cur = { id: p.id, estado: p.estado, lead_id: p.lead_id, d: fill(p.datos || {}) }; cur.d.num = cur.d.num || p.num; editor(); }
    catch (e) { if (e.message !== '401') { view().innerHTML = '<p class="empty">No se ha podido abrir: ' + esc(e.message) + '</p>'; } }
  }
  async function openNew(over, lead_id) {
    try { LIST = (await req('/api/presupuestos')).presupuestos || LIST; } catch (e) { if (e.message === '401') return; }
    let mis = {};
    if (LIST.length) { try { const last = (await req('/api/presupuestos/' + LIST[0].id)).presupuesto.datos || {}; MIS.forEach(k => { if (last[k] !== undefined) mis[k] = last[k]; }); } catch (e) { } }
    const d = fill({ ...mis, ...over }); d.num = nextNum(); d.fecha = hoy();
    cur = { id: null, estado: 'borrador', lead_id: lead_id || null, d };
    dirty = true; editor(); save();
  }
  function fromLead(x) {
    const o = { cliente: x.nombre || '', marca: x.nombre || '' };
    if (x.tipo) o.servicio = x.tipo;
    if (x.lugar) { o.localizacion = x.lugar; o.ciudad = x.lugar; }
    if (x.fecha) o.c3a = 'Fecha prevista: ' + x.fecha + ', sujeta a confirmación.';
    show('pres'); openNew(o, x.id);
  }

  // ---------- Guardar ----------
  const status = t => { const s = $('#qsv'); if (s) s.textContent = t; };
  function touch() { dirty = true; status('Cambios sin guardar'); clearTimeout(saveT); saveT = setTimeout(save, 1200); }
  async function save() {
    if (!cur) return; clearTimeout(saveT);
    const snap = cur, d = snap.d;
    const body = JSON.stringify({ num: d.num, cliente: d.cliente, titulo: [d.titulo1, d.titulo2].filter(Boolean).join(' '), estado: snap.estado, total: Math.round(calc(d).final * 100) / 100, lead_id: snap.lead_id, datos: d });
    status('Guardando…');
    try {
      if (snap.id) await req('/api/presupuestos/' + snap.id, { method: 'PUT', body });
      else snap.id = (await req('/api/presupuestos', { method: 'POST', body })).id;
      dirty = false; if (cur === snap) status('Guardado');
      LIST = (await req('/api/presupuestos')).presupuestos || LIST;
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
  const sec = (t, body, open) => `<details${open ? ' open' : ''}><summary>${t}</summary><div class="fs">${body}</div></details>`;

  function editor() {
    const d = cur.d, v = view();
    v.innerHTML = `<div class="qbar"><button class="btn sm" id="qback">← Presupuestos</button><h2 id="qtit"></h2><span class="saved" id="qsv" style="min-height:0"></span>
<select id="qst" aria-label="Estado del presupuesto">${Object.entries(ST).map(([k, l]) => `<option value="${k}"${k === cur.estado ? ' selected' : ''}>${l}</option>`).join('')}</select>
<button class="btn sm" id="qfac">Crear factura</button><button class="btn sm" id="qdup">Duplicar</button><button class="btn sm" id="qdel">Eliminar</button><button class="btn solid sm" id="qpdf">Exportar PDF</button></div>
<div class="qed"><form class="qform" id="qf" onsubmit="return false">
${sec('Cliente y datos', `${F('cliente', 'Cliente')}
<label>Diseño<select data-k="tema"><option value="salavera"${d.tema !== 'clasico' ? ' selected' : ''}>SALAVERA · plantilla oficial (4 páginas)</option><option value="clasico"${d.tema === 'clasico' ? ' selected' : ''}>Clásico · marino y dorado (3 páginas)</option></select></label>
<div data-cl ${d.tema === 'clasico' ? '' : 'hidden'} style="display:grid;gap:12px">${F('marca', 'Marca en la cabecera (si no hay logo)')}
<div class="qlogo"><label class="btn sm" style="cursor:pointer;color:var(--marfil)">Subir logo del cliente<input type="file" id="qlogo" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label>${d.logo ? `<img src="${esc(d.logo)}" alt="Logo"><button type="button" class="btn sm" id="qnologo">Quitar</button>` : ''}</div>
<label class="chk"><input type="checkbox" data-k="logoBlanco"${d.logoBlanco ? ' checked' : ''}>Logo en blanco sobre la portada oscura</label></div>
<div class="two">${F('num', 'Nº de presupuesto')}${F('fecha', 'Fecha', 'date')}</div>
${F('validez', 'Validez (días)', 'number')}`, true)}
${sec('Portada', `<div class="two">${F('servicio', 'Tipo de servicio')}${F('ciudad', 'Ciudad')}</div>
<div class="two">${F('titulo1', 'Título (línea fina)')}${F('titulo2', 'Título (línea gruesa)')}</div>
${F('subtitulo', 'Subtítulo', 'area', ' style="min-height:60px"')}
<div class="two">${F('localizacion', 'Localización')}${F('duracion', 'Duración')}</div>
${F('modTitulo', 'Titular de las opciones')}
<p class="hint">Incluido (cifra + texto). Deja la cifra vacía para ocultarla.</p>
${(d.stats || []).map((s, i) => `<div class="two">${F('stats.' + i + '.v', 'Cifra ' + (i + 1))}${F('stats.' + i + '.l', 'Texto ' + (i + 1))}</div>`).join('')}
${F('notaPortada', 'Nota al pie de la portada')}`)}
${sec('Opciones y precios', `<label class="chk"><input type="checkbox" data-k="dosOpciones"${d.dosOpciones ? ' checked' : ''}>Ofrecer dos opciones (A y B)</label>
${F('optA.nombre', 'Opción A · nombre')}${F('optA.desc', 'Opción A · descripción (2 líneas)', 'area', ' style="min-height:60px"')}${F('optA.total', 'Opción A · texto del total')}
<div data-dos ${d.dosOpciones ? '' : 'hidden'} style="display:grid;gap:12px">${F('optB.nombre', 'Opción B · nombre')}${F('optB.desc', 'Opción B · descripción (2 líneas)', 'area', ' style="min-height:60px"')}
<div class="two">${F('optB.total', 'Opción B · texto del total')}${F('optB.etiqueta', 'Etiqueta destacada')}</div>
<div class="two">${F('optB.extraConcepto', 'Extra de la opción B')}${F('optB.extra', 'Importe del extra (€)', 'number')}</div></div>
<label>Impuestos<select data-k="iva"><option value="no"${d.iva !== 'suma' ? ' selected' : ''}>IVA no incluido (se indica en la nota)</option><option value="suma"${d.iva === 'suma' ? ' selected' : ''}>Sumar IVA 21 % a los totales</option></select></label>`, true)}
${sec('Desglose económico', `${F('servTitulo', 'Título de la página')}${F('servSub', 'Subtítulo', 'area', ' style="min-height:60px"')}
<div class="qlines" id="qlines"></div><button type="button" class="btn sm" id="qadd">+ Añadir línea</button>
<div class="qsum" id="qsum"></div>`, true)}
${sec('Entregables', `${F('entA.t', 'Columna 1 · título')}${F('entA.items', 'Columna 1 · un punto por línea', 'area')}${F('entB.t', 'Columna 2 · título')}${F('entB.items', 'Columna 2 · un punto por línea', 'area')}${F('notaFinal', 'Nota final', 'area', ' style="min-height:60px"')}`)}
${sec('Condiciones', `<p class="hint">Escribe {cliente} y se cambia solo por el nombre del cliente.</p>${F('condSub', 'Subtítulo')}
${F('c1a', '01 · Explotación (párrafo 1)', 'area')}${F('c1b', '01 · Explotación (párrafo 2)', 'area')}${F('c1c', '01 · Nota de derechos', 'area')}
${F('c2', '02 · Entrega del material', 'area')}${F('c3a', '03 · Calendario (fechas)', 'area')}${F('c3b', '03 · Calendario (entrega)', 'area')}
${F('c4a', '04 · Cobertura', 'area')}${F('c4b', '04 · No incluido', 'area')}
${F('destT', 'Recuadro destacado · título')}${F('destX', 'Recuadro destacado · texto (vacío = ocultar)', 'area')}
${F('c5', '05 · Contratación y vigencia', 'area')}${F('pie', 'Pie de página')}`)}
${sec('Aceptación, pago y contacto', `<label class="chk"><input type="checkbox" data-k="aceptacion"${d.aceptacion !== false ? ' checked' : ''}>Incluir página de aceptación y reserva</label>
<p class="hint">Solo en el diseño SALAVERA. Estos datos se copian a los presupuestos nuevos.</p>
${F('sello', 'Fecha en el sello «Reservado» (p. ej. 14.06)')}
${(d.pasos || []).map((x, i) => `<div class="two">${F('pasos.' + i + '.t', 'Paso ' + (i + 1))}${F('pasos.' + i + '.x', 'Texto ' + (i + 1))}</div>`).join('')}
<div class="two">${F('pago1', 'Pago 1 (%)')}${F('pago1t', 'Pago 1 · cuándo')}</div>
<div class="two">${F('pago2', 'Pago 2 (%)')}${F('pago2t', 'Pago 2 · cuándo')}</div>
<div class="two">${F('metodo', 'Forma de pago')}${F('metodot', 'Nota del pago')}</div>
<div class="two">${F('whatsapp', 'WhatsApp')}${F('email', 'Email')}</div>
<div class="two">${F('web', 'Web')}${F('instagram', 'Instagram')}</div>`)}
</form>
<div class="qprevw"><div id="qwarn"></div><div class="qprev qt-${esc(d.tema)}" id="qprev"></div></div></div>`;

    lines(); preview(); status(dirty ? 'Cambios sin guardar' : 'Guardado');
    const f = $('#qf');
    f.addEventListener('input', e => {
      const k = e.target.dataset.k; if (!k) return;
      let val = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? (e.target.value === '' ? 0 : +e.target.value) : e.target.value;
      set(cur.d, k, val);
      if (k === 'dosOpciones') f.querySelector('[data-dos]').hidden = !val;
      if (k === 'tema') { $('#qprev').className = 'qprev qt-' + val; f.querySelector('[data-cl]').hidden = val !== 'clasico'; }
      touch(); schedulePreview();
    });
    $('#qback').onclick = async () => { if (dirty) await save(); cur = null; renderList(); };
    $('#qst').onchange = async e => {
      cur.estado = e.target.value; await save();
      const map = { enviado: 'presupuesto', aceptado: 'cerrado' };
      if (cur.lead_id && map[cur.estado]) { try { await req('/api/leads/' + cur.lead_id, { method: 'PATCH', body: JSON.stringify({ estado: map[cur.estado] }) }); window.dispatchEvent(new Event('slvr:leads')); } catch (x) { } }
    };
    $('#qdup').onclick = async () => { if (dirty) await save(); const d2 = clone(cur.d); try { LIST = (await req('/api/presupuestos')).presupuestos || LIST; } catch (e) { } d2.num = nextNum(); d2.fecha = hoy(); cur = { id: null, estado: 'borrador', lead_id: cur.lead_id, d: d2 }; dirty = true; editor(); await save(); };
    $('#qdel').onclick = async () => {
      if (!confirm('¿Eliminar el presupuesto ' + (cur.d.num || '') + ' de ' + (cur.d.cliente || 'este cliente') + '? No se puede deshacer.')) return;
      clearTimeout(saveT);
      try { if (cur.id) await req('/api/presupuestos/' + cur.id, { method: 'DELETE' }); cur = null; await loadList(); renderList(); } catch (e) { status(e.message || 'No se ha podido eliminar'); }
    };
    $('#qpdf').onclick = exportPDF;
    $('#qfac').onclick = async () => { if (dirty || !cur.id) await save(); if (window.SLVRF) window.SLVRF.fromQuote({ id: cur.id, lead_id: cur.lead_id, d: clone(cur.d) }); };
    $('#qlogo').onchange = e => { const file = e.target.files[0]; if (file) logo(file); };
    const nl = $('#qnologo'); if (nl) nl.onclick = () => { cur.d.logo = ''; touch(); editor(); };
  }

  function lines() {
    const box = $('#qlines'), L = cur.d.lineas;
    box.innerHTML = L.map((l, i) => `<div class="qline" data-i="${i}"><input data-l="c" value="${esc(l.c)}" aria-label="Concepto ${i + 1}" placeholder="Concepto"><input data-l="i" type="number" step="0.01" inputmode="decimal" value="${esc(l.i)}" aria-label="Importe ${i + 1}"><button type="button" data-a="up" title="Subir" aria-label="Subir línea">↑</button><button type="button" data-a="dn" title="Bajar" aria-label="Bajar línea">↓</button><button type="button" data-a="rm" title="Quitar" aria-label="Quitar línea">✕</button></div>`).join('');
    box.oninput = e => { const r = e.target.closest('.qline'); if (!r || !e.target.dataset.l) return; const l = L[+r.dataset.i]; l[e.target.dataset.l] = e.target.dataset.l === 'i' ? (e.target.value === '' ? 0 : +e.target.value) : e.target.value; touch(); schedulePreview(); sum(); };
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const i = +b.closest('.qline').dataset.i;
      if (b.dataset.a === 'rm') L.splice(i, 1);
      if (b.dataset.a === 'up' && i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]];
      if (b.dataset.a === 'dn' && i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]];
      lines(); touch(); preview();
    };
    $('#qadd').onclick = () => { L.push({ c: '', i: 0 }); lines(); touch(); preview(); const ins = box.querySelectorAll('input[data-l=c]'); ins[ins.length - 1].focus(); };
    sum();
  }
  function sum() {
    const c = calc(cur.d), iv = cur.d.iva === 'suma';
    $('#qsum').innerHTML = `<span>${cur.d.dosOpciones ? 'Opción A' : 'Total'}: <b>${eur(c.A)}</b></span>${cur.d.dosOpciones ? `<span>Opción B: <b>${eur(c.B)}</b></span>` : ''}${iv ? '<span>(con IVA 21 %)</span>' : '<span>(sin IVA)</span>'}`;
  }

  function schedulePreview() { clearTimeout(prevT); prevT = setTimeout(() => { preview(); sum(); }, 120); }
  function preview() {
    const box = $('#qprev'); if (!box) return;
    const w = Math.min(794, box.clientWidth - 12 || 794), s = w / 794;
    const tmp = document.createElement('div'); tmp.innerHTML = render(cur.d);
    box.innerHTML = '';
    const over = [];
    [...tmp.children].forEach((pg, i) => {
      const wr = document.createElement('div'); wr.className = 'qpw'; wr.style.width = 794 * s + 'px'; wr.style.height = 1123 * s + 'px';
      pg.style.transform = 'scale(' + s + ')'; wr.appendChild(pg); box.appendChild(wr);
    });
    fit(box);
    [...box.querySelectorAll('.qp')].forEach((pg, i) => { const b = pg.querySelector('.body'); if (b.scrollHeight > b.clientHeight + 1) { over.push(i + 1); pg.parentNode.classList.add('over'); } });
    $('#qtit').textContent = (cur.d.num ? cur.d.num + ' · ' : '') + (cur.d.cliente || 'Nuevo presupuesto');
    $('#qwarn').innerHTML = over.length ? `<div class="qwarn">La página ${over.join(', ')} no cabe en un A4: acorta algún texto o quita líneas del desglose para que no se corte en el PDF.</div>` : '';
  }

  function logo(file) {
    if (file.size > 3e6) { status('El logo pesa demasiado (máx. 3 MB)'); return; }
    const rd = new FileReader();
    rd.onload = () => {
      const url = rd.result;
      if (file.type === 'image/svg+xml') { if (url.length > 300000) { status('El SVG es demasiado grande'); return; } cur.d.logo = url; touch(); editor(); return; }
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, 640 / im.width, 240 / im.height);
        const cv = document.createElement('canvas'); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        cur.d.logo = cv.toDataURL('image/png'); touch(); editor();
      };
      im.src = url;
    };
    rd.readAsDataURL(file);
  }

  async function exportPDF() {
    if (dirty) save();
    let root = $('#qprint'); if (!root) { root = document.createElement('div'); root.id = 'qprint'; document.body.appendChild(root); }
    root.className = 'qt-' + cur.d.tema; root.innerHTML = render(cur.d);
    const old = document.title;
    document.title = ('Presupuesto ' + (cur.d.cliente || '') + ' ' + (cur.d.num || '')).replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, ' ').trim();
    document.body.classList.add('qprinting');
    try { await Promise.all(["400 22px 'Permanent Marker'", '400 40px Anton', "400 12px 'IBM Plex Mono'", '400 14px Archivo', '800 14px Archivo', '300 40px Lato', '400 14px Lato', '800 14px Lato'].map(f => document.fonts.load(f, 'ÁÑabc0123'))); await document.fonts.ready; } catch (e) { }
    root.style.cssText = 'display:block;position:absolute;left:-10000px;top:0';
    fit(root);
    root.style.cssText = '';
    await Promise.all([...root.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
    const done = () => { document.body.classList.remove('qprinting'); document.title = old; root.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 50);
  }

  // ---------- Navegación Contactos / Presupuestos ----------
  function show(which) {
    const V = { contactos: '#vContactos', pres: '#vPres', fact: '#vFact', capt: '#vCapt' };
    Object.entries(V).forEach(([k, s]) => { const el = $(s); if (el) el.hidden = k !== which; });
    document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === which));
    try { history.replaceState(null, '', which === 'pres' ? '#presupuestos' : which === 'fact' ? '#facturas' : which === 'capt' ? (location.hash.startsWith('#captacion') ? location.hash : '#captacion') : '#'); } catch (e) { }
    if (which === 'pres' && !cur) loadList();
    if (which === 'fact' && window.SLVRF) window.SLVRF.enter();
    if (which === 'capt' && window.SLVRC) window.SLVRC.enter();
    window.scrollTo(0, 0);
  }
  window.addEventListener('resize', () => { if (cur) schedulePreview(); });
  window.addEventListener('beforeunload', e => { if (dirty) { save(); e.preventDefault(); e.returnValue = ''; } });

  window.SLVRQ = {
    init() {
      document.querySelectorAll('#nav button').forEach(b => b.onclick = () => show(b.dataset.v));
      show(location.hash === '#presupuestos' ? 'pres' : location.hash === '#facturas' ? 'fact' : location.hash.startsWith('#captacion') ? 'capt' : 'contactos');
    },
    fromLead, show
  };
  window.__qsheet = render; window.__qfit = fit; window.__qfill = fill; window.__qcalc = calc; window.__qeur = eur;
})();

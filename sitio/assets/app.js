// Pantalla de carga con el reel (solo portada, una vez por visita)
(()=>{const I=document.getElementById('intro');if(!I||!document.documentElement.classList.contains('intro'))return;
 const V=document.getElementById('ivid'),N=document.getElementById('ipn'),BAR=document.getElementById('ibar'),RING=I.querySelector('.iring'),L=document.getElementById('ilbl');
 const dpr=Math.min(devicePixelRatio||1,3),need=Math.max(innerHeight*dpr,innerWidth*dpr*9/16),mob=innerWidth<760,c=navigator.connection,slow=c&&(c.saveData||/2g/.test(c.effectiveType||''));
 const q=slow?720:mob?(need>1300?1080:720):(need>1150?1440:1080);V.src=I.dataset.base+'reel-'+q+'.mp4?v=3';V.load();
 const t0=performance.now(),MIN=matchMedia("(prefers-reduced-motion: reduce)").matches?600:2600,MAX=9000;let shown=0,vid=0,page=document.readyState==='complete'?1:0,ended=false;
 addEventListener('load',()=>page=1);
 const upd=()=>{try{if(V.buffered.length&&V.duration){vid=Math.max(vid,Math.min(1,V.buffered.end(V.buffered.length-1)/Math.min(10,V.duration)))}}catch(e){}};
 ['progress','loadeddata','canplay'].forEach(ev=>V.addEventListener(ev,upd));
 V.addEventListener('canplaythrough',()=>vid=1);
 V.addEventListener('playing',()=>I.classList.add('playing'));
 V.muted=false;V.volume=.85;const p=V.play();p&&p.catch(()=>{setM(true);V.play().catch(()=>{})});
 const tick=now=>{if(ended)return;const el=now-t0;let target=(vid*.75+page*.25)*100;if(el>MAX)target=100;
  const cap=Math.min(100,el/MIN*100);const goal=Math.min(target,cap);shown+=(goal-shown)*.12;if(goal-shown<.4)shown=goal;
  const v=Math.floor(shown);N.textContent=v;BAR.style.transform=`scaleX(${shown/100})`;RING.style.strokeDashoffset=100-shown;
  if(v>=100){I.classList.add('full');L.textContent='Listo';setTimeout(()=>{I.classList.add('done');V.play().catch(()=>{})},650);return}
  requestAnimationFrame(tick)};requestAnimationFrame(tick);
 const enter=()=>{if(ended)return;ended=true;I.classList.add('out');
  setTimeout(()=>{document.documentElement.classList.remove('intro');V.pause();V.removeAttribute('src');V.load();I.remove()},900)};
 document.getElementById('ienter').onclick=enter;document.getElementById('iskip').onclick=enter;
 const MB=document.getElementById('imute'),setM=m=>{V.muted=m;MB.setAttribute('aria-pressed',m);MB.setAttribute('aria-label',m?'Activar sonido':'Silenciar');I.classList.toggle('muted',m)};
 let userMuted=false;MB.onclick=e=>{e.stopPropagation();userMuted=!V.muted;setM(!V.muted);if(!V.muted){V.volume=.85;V.play().catch(()=>{})}};
 const unlock=e=>{if(userMuted||ended||(e&&e.target&&e.target.closest&&e.target.closest('#imute')))return;if(V.muted){setM(false);V.volume=.85;V.play().catch(()=>setM(true))}if(!V.muted)['pointerdown','keydown','touchstart','wheel'].forEach(t=>removeEventListener(t,unlock,true))};
 ['pointerdown','keydown','touchstart','wheel'].forEach(t=>addEventListener(t,unlock,true));
 document.getElementById('icontact').addEventListener('click',()=>{});
 addEventListener('keydown',e=>{if(e.key==='Escape'||(e.key==='Enter'&&I.classList.contains('done')&&document.activeElement===document.body))enter()});
})();
{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const B=window.BASE||'';
const P=(typeof PROJECTS!=='undefined'?PROJECTS:[]).map(([slug,t,y,cat,cover,gal,vid,cats],i)=>({slug,t,y,cat,cover:/^(\/|https?:)/.test(cover)?cover:CDN+cover,gal:gal.map(g=>CDN+g),vid,cats:cats||[cat],i}));
const bySlug=Object.fromEntries(P.map(p=>[p.slug,p]));
const fmt=n=>n>=1e6?(n/1e6).toLocaleString('es-ES',{maximumFractionDigits:n>=1e7?0:1})+' M':n>=1e3?Math.round(n/1e3)+' mil':String(n);
const norm=s=>s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');

// Cabecera y menú
const top=$('#top'),nav=$('#nav'),burger=$('#burger');
if(top&&!top.classList.contains('always')){const f=()=>top.classList.toggle('solid',scrollY>40);addEventListener('scroll',f,{passive:true});f()}
burger&&burger.addEventListener('click',()=>{const o=nav.classList.toggle('open');burger.setAttribute('aria-expanded',o)});

// Aparición al hacer scroll
const io='IntersectionObserver' in window?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}}),{rootMargin:'0px 0px -8% 0px'}):null;
const watch=()=>$$('.reveal:not(.on)').forEach(el=>{if(!el.style.getPropertyValue('--i')){const sib=[...el.parentNode.children].filter(c=>c.classList.contains('reveal'));el.style.setProperty('--i',Math.max(0,sib.indexOf(el))%6)}io?io.observe(el):el.classList.add('on')});
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
// Entrada de la portada
requestAnimationFrame(()=>requestAnimationFrame(()=>document.body.classList.add('ready')));
// Barra de progreso y parallax del hero
{const pr=$('#prog'),sl=$('#slides');let tk=0;const f=()=>{tk=0;const h=document.documentElement.scrollHeight-innerHeight;pr&&pr.style.setProperty('--p',h>0?(scrollY/h).toFixed(4):0);if(sl&&!RM&&scrollY<innerHeight*1.2)sl.style.transform=`translate3d(0,${(scrollY*.3).toFixed(1)}px,0)`};addEventListener('scroll',()=>{if(!tk){tk=1;requestAnimationFrame(f)}},{passive:true});f()}
// Cifras que cuentan
const countUp=el=>{const m=el.textContent.trim().match(/^([^\d]*)([\d.,]+)(.*)$/);if(!m||RM)return;const raw=m[2],dec=raw.includes(',')?raw.split(',')[1].length:0,n=parseFloat(raw.replace(/\./g,'').replace(',','.'));if(!isFinite(n))return;const t0=performance.now(),D=1600;const step=t=>{const k=Math.min(1,(t-t0)/D),e=1-Math.pow(1-k,3);el.textContent=m[1]+(n*e).toLocaleString('es-ES',{minimumFractionDigits:dec,maximumFractionDigits:dec,useGrouping:n>=1e4})+m[3];if(k<1)requestAnimationFrame(step)};requestAnimationFrame(step)};
const cio='IntersectionObserver' in window?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){cio.unobserve(e.target);setTimeout(()=>countUp(e.target),250)}}),{threshold:.6}):null;
watch();
addEventListener('load',()=>{if(cio)$$('[data-count]').forEach(el=>cio.observe(el))});
// Aparición automática en toda la web
const AUTO='.reel,.shead,.chips,.tools,.achips,.count,.gal img,.vids>*,.clip,.cov,.pmeta>div,.steps li,.dlist li,.field,.consent,.cform .cta,.fgrid>div,.fbase,.about figure,.about .txt>*,.clients,.legal>*,.covgrid>*,.player,.pnav a,.ctaband .wrap>*,.contact>*,.steps li,.incs .inc';
let autoT=0;const auto=()=>{autoT=0;$$(AUTO).forEach(el=>{if(!el.classList.contains('reveal')&&!el.closest('.hero,.lb,.reveal,.reel'))el.classList.add('reveal')});watch()};
auto();
if('MutationObserver' in window)new MutationObserver(()=>{if(!autoT)autoT=requestAnimationFrame(auto)}).observe(document.querySelector('main')||document.body,{childList:true,subtree:true});
// Visores de capturas (caso Vaya Par)
$$('.viewer').forEach(v=>{const q=x=>[...v.querySelectorAll(x)],tb=q('.vtabs button'),im=q('.screen img'),cp=q('.vcap p');let i=0,t=0,vis=false,man=false;const D=6000;v.style.setProperty('--vt',D+'ms');
 const go=n=>{i=(n+tb.length)%tb.length;tb.forEach((b,k)=>b.setAttribute('aria-selected',k===i));im.forEach((x,k)=>x.hidden=k!==i);cp.forEach((x,k)=>x.hidden=k!==i);const b=tb[i];b.style.animation='none';b.offsetWidth;b.style.animation=''};
 const loop=()=>{clearTimeout(t);if(vis&&!man&&!RM)t=setTimeout(()=>{go(i+1);loop()},D)};
 tb.forEach((b,k)=>b.onclick=()=>{man=true;v.classList.add('paused');clearTimeout(t);go(k)});
 if(RM)v.classList.add('paused');
 if('IntersectionObserver' in window)new IntersectionObserver(es=>{vis=es[0].isIntersecting;loop()},{threshold:.35}).observe(v)});
$$('.phone .pscreen').forEach(ps=>{const im=[...ps.querySelectorAll('img')];let i=0;im[0]&&im[0].classList.add('on');if(!RM&&im.length>1)setInterval(()=>{im[i].classList.remove('on');i=(i+1)%im.length;im[i].classList.add('on')},4000)});
// Vídeos del panel: se reproducen solos cuando están a la vista
(()=>{const vs=[...document.querySelectorAll('.pvid video, .vpteaser video')];if(!vs.length)return;vs.forEach(v=>{v.muted=true});
 if(!('IntersectionObserver' in window)){vs.forEach(v=>v.play().catch(()=>{}));return}
 const io=new IntersectionObserver(es=>es.forEach(en=>{const v=en.target;if(en.isIntersecting){if(!v.dataset.user)v.play().catch(()=>{})}else v.pause()}),{threshold:.3});
 vs.forEach(v=>{io.observe(v);v.addEventListener('pause',()=>{if(document.visibilityState==='visible'&&v.getBoundingClientRect().bottom>0&&v.getBoundingClientRect().top<innerHeight)v.dataset.user=1});v.addEventListener('play',()=>{delete v.dataset.user})})})();
// Botón de sonido en los vídeos de las webs
document.querySelectorAll('.pvid .snd').forEach(bt=>{const v=bt.parentElement.querySelector('video');if(!v)return;
 const upd=()=>{bt.setAttribute('aria-pressed',!v.muted);bt.textContent=v.muted?'Activar sonido':'Silenciar';bt.classList.toggle('on',!v.muted)};
 bt.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const m=!v.muted;
  document.querySelectorAll('.pvid video').forEach(o=>{if(o!==v)o.muted=true});
  v.muted=m;if(!v.muted){v.volume=.9;delete v.dataset.user;v.play().catch(()=>{})}upd()});
 v.addEventListener('volumechange',upd);upd()});
// Transición suave entre páginas
if(!RM){document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.target||a.hasAttribute('download'))return;const u=new URL(a.href,location.href);if(u.origin!==location.origin||(u.pathname===location.pathname&&u.hash))return;if(/^(mailto|tel|https?:\/\/wa\.me)/.test(a.href))return;e.preventDefault();document.body.classList.add('leaving');setTimeout(()=>location.href=u.href,260)});
addEventListener('pageshow',e=>{if(e.persisted)document.body.classList.remove('leaving')})}
// Parallax suave de las cabeceras interiores
{const bg=$('.phead .bg,.pcover>img');if(bg&&!RM){let tk=0;addEventListener('scroll',()=>{if(tk)return;tk=requestAnimationFrame(()=>{tk=0;if(scrollY<innerHeight)bg.style.translate=`0 ${(scrollY*.25).toFixed(1)}px`})},{passive:true})}}

// Hero
const slides=$('#slides');
if(slides){
 const H=(typeof HERO!=='undefined'?HERO:[]).map(s=>bySlug[s]).filter(Boolean);
 slides.innerHTML=H.map((p,i)=>{const HI=typeof HERO_IMG!=='undefined'?HERO_IMG:{},HP=typeof HERO_POS!=='undefined'?HERO_POS:{};const src=esc(HI[p.slug]?CDN+HI[p.slug]:p.cover),ld=i?'loading="lazy"':'fetchpriority="high"';return `<div class="sl"><img class="bl" src="${src}" alt="" ${ld}><img class="fg" src="${src}" alt="" ${ld} style="--pos:${esc(HP[p.slug]||'50% 30%')}"></div>`}).join('');
 $('#dots').innerHTML=H.map(p=>`<button aria-label="Ver ${esc(p.t)}"></button>`).join('');
 const im=$$('#slides .sl'),dt=$$('#dots button');let cur=-1,tm;
 const show=i=>{cur=(i+H.length)%H.length;im.forEach((x,k)=>x.classList.toggle('on',k===cur));dt.forEach((x,k)=>x.classList.toggle('on',k===cur));const a=$('#nowLink');a.textContent=H[cur].t;a.href=B+'trabajo/'+H[cur].slug+'/'};
 const play=()=>{clearInterval(tm);tm=setInterval(()=>show(cur+1),6000)};
 dt.forEach((d,k)=>d.addEventListener('click',()=>{show(k);play()}));show(0);play();
}

// Cinta de nombres
const track=$('#track');
if(track){const n=['Omar Montes','Maka','Rels B','Kaydy Cain','Nyno Vargas','Duki','Cyril Kamer','Keen Levy','Abraham Mateo','Andy & Lucas','Mala Rodríguez','Maikel Delacalle','Monster Energy','Adidas','Hawkers','Tilta','Jeep'];const st='<i aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M10 0C10.9 6.2 13.8 9.1 20 10C13.8 10.9 10.9 13.8 10 20C9.1 13.8 6.2 10.9 0 10C6.2 9.1 9.1 6.2 10 0Z" fill="currentColor"/></svg></i>';const r=n.map(x=>`<span>${esc(x)}</span>${st}`).join('');track.innerHTML=r+r}

// Trabajo
const cardHTML=p=>`<a class="card reveal" href="${B}trabajo/${esc(p.slug)}/"><img src="${esc(p.cover)}" alt="${esc(p.t)}" loading="lazy"><span class="go" aria-hidden="true">→</span><div class="cap"><div><span class="tag">${esc(CATS[p.cat])}</span><h3>${esc(p.t)}</h3></div></div></a>`;
const grid=$('#grid');
if(grid){
 const pick=grid.dataset.pick?grid.dataset.pick.split(','):null;
 let filter='todo';
 const render=()=>{const l=pick?pick.map(s=>bySlug[s]).filter(Boolean):P.filter(p=>filter==='todo'||p.cats.includes(filter)).sort((a,b)=>b.y-a.y||a.i-b.i);grid.innerHTML=l.map(cardHTML).join('');const wc=$('#wcount');if(wc)wc.textContent=filter==='todo'?`${l.length} proyectos`:`${l.length} proyectos de ${CATS[filter].toLowerCase()}`;watch()};
 const chips=$('#chips');
 if(chips){
  const cnt=k=>k==='todo'?P.length:P.filter(p=>p.cats.includes(k)).length;
  chips.innerHTML=[['todo','Todo'],...Object.entries(CATS)].map(([k,l])=>`<button data-k="${k}" aria-pressed="false">${esc(l)}<span>${cnt(k)}</span></button>`).join('');
  const set=k=>{filter=CATS[k]?k:'todo';$$('#chips button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===filter));render()};
  chips.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;history.replaceState(null,'',b.dataset.k==='todo'?location.pathname:'#'+b.dataset.k);set(b.dataset.k)});
  set(location.hash.slice(1));
 } else render();
}

// Galerías largas: se muestran por tandas
const galBox=$('.gal');
if(galBox){const im=[...galBox.querySelectorAll('img')],STEP=24;if(im.length>STEP){let shown=STEP;im.forEach((x,k)=>{if(k>=STEP)x.hidden=true});const b=document.createElement('button');b.className='btn';b.style.cssText='display:flex;margin:24px auto 0';const upd=()=>{b.textContent=`Ver más fotos (${im.length-shown} restantes)`;b.hidden=shown>=im.length};upd();b.onclick=()=>{im.slice(shown,shown+STEP).forEach(x=>x.hidden=false);shown+=STEP;upd()};galBox.after(b)}}
// Visor de fotos
const gal=$$('.gal img');
if(gal.length){
 const lb=document.createElement('div');lb.className='lb';lb.setAttribute('role','dialog');lb.setAttribute('aria-modal','true');lb.setAttribute('aria-label','Visor de fotos');
 lb.innerHTML='<img alt=""><button class="x" aria-label="Cerrar">✕</button><button class="pv" aria-label="Foto anterior">‹</button><button class="nx" aria-label="Foto siguiente">›</button><div class="n"></div>';
 document.body.appendChild(lb);let i=0;
 const show=k=>{i=(k+gal.length)%gal.length;gal[i].hidden=false;lb.querySelector('img').src=gal[i].src;lb.querySelector('img').alt=gal[i].alt;lb.querySelector('.n').textContent=(i+1)+' / '+gal.length};
 const close=()=>{lb.classList.remove('open');document.body.style.overflow=''};
 gal.forEach((g,k)=>{g.style.cursor='zoom-in';g.addEventListener('click',()=>{show(k);lb.classList.add('open');document.body.style.overflow='hidden';lb.querySelector('.x').focus()})});
 lb.querySelector('.x').onclick=close;lb.querySelector('.pv').onclick=()=>show(i-1);lb.querySelector('.nx').onclick=()=>show(i+1);
 lb.addEventListener('click',e=>{if(e.target===lb)close()});
 addEventListener('keydown',e=>{if(!lb.classList.contains('open'))return;if(e.key==='Escape')close();if(e.key==='ArrowRight')show(i+1);if(e.key==='ArrowLeft')show(i-1)});
}

// Videoclips
if(typeof ALL_CLIPS!=='undefined'){
 const V=ALL_CLIPS.map(([id,a,t,v,y])=>({id,a,t,v,y}));
 const byV=[...V].sort((a,b)=>b.v-a.v);
 $$('[data-vtotal]').forEach(e=>e.textContent=fmt(V.reduce((x,c)=>x+c.v,0)));
 $$('[data-vcount]').forEach(e=>e.textContent=V.length);
 $$('[data-vdate]').forEach(e=>e.textContent='Datos de YouTube, '+VIEWS_DATE);
 const ico='<span class="play"><span><svg width="20" height="20" viewBox="0 0 22 22"><path d="M7 4l12 7-12 7z" fill="#E8DCC5"/></svg></span></span>';
 const card=(c,rank,big)=>`<div class="clip"><button class="frame" data-id="${esc(c.id)}" aria-label="Reproducir ${esc(c.t)}"><img src="https://i.ytimg.com/vi/${esc(c.id)}/${big?'hqdefault':'mqdefault'}.jpg" alt="" loading="lazy">${rank?`<span class="rank">#${rank}</span>`:''}${ico}</button><p>${esc(c.t)}</p><div class="vm"><span><b>${fmt(c.v)}</b> visualizaciones</span></div></div>`;
 const t7=$('#top7');if(t7)t7.innerHTML=byV.slice(0,7).map((c,i)=>card(c,i+1,true)).join('');
 const t3=$('#top3');if(t3){t3.innerHTML=byV.slice(0,3).map((c,i)=>card(c,i+1,true)).join('');t3.querySelectorAll('.clip').forEach(c=>c.classList.add('reveal'));watch()}
 const all=$('#all');
 if(all){
  const art={};V.forEach(c=>art[c.a]=(art[c.a]||0)+c.v);
  const topA=Object.entries(art).sort((a,b)=>b[1]-a[1]).slice(0,12).map(x=>x[0]);
  let who='',page=1;const PER=12;
  $('#achips').innerHTML='<button data-a="" aria-pressed="true">Todos</button>'+topA.map(a=>`<button data-a="${esc(a)}" aria-pressed="false">${esc(a)}<span>${V.filter(c=>c.a===a).length}</span></button>`).join('');
  const render=()=>{
   const q=norm($('#vq').value.trim()),s=$('#vsort').value;
   const l=V.filter(c=>(!who||c.a===who)&&(!q||norm(c.t).includes(q)));
   l.sort(s==='new'?(a,b)=>b.y-a.y||b.v-a.v:s==='az'?(a,b)=>a.a.localeCompare(b.a,'es')||b.v-a.v:(a,b)=>b.v-a.v);
   const pages=Math.max(1,Math.ceil(l.length/PER));if(page>pages)page=pages;const from=(page-1)*PER;
   $('#vcount').textContent=l.length===V.length?`Los ${V.length} videoclips`:`${l.length} de ${V.length} videoclips`;
   all.innerHTML=l.length?l.slice(from,from+PER).map(c=>card(c,0,false)).join(''):'<p class="empty">No hay ningún videoclip con esa búsqueda.</p>';
   let nums='';for(let i=1;i<=pages;i++)nums+=`<button data-p="${i}" ${i===page?'aria-current="page"':''} aria-label="Página ${i}">${i}</button>`;
   $('#pager').innerHTML=pages>1?`<button data-p="${page-1}" ${page===1?'disabled':''} aria-label="Página anterior">‹</button>${nums}<button data-p="${page+1}" ${page===pages?'disabled':''} aria-label="Página siguiente">›</button><span class="info">Mostrando ${from+1}–${Math.min(from+PER,l.length)} de ${l.length}</span>`:'';
  };
  $('#vq').addEventListener('input',()=>{page=1;render()});
  $('#vsort').addEventListener('change',()=>{page=1;render()});
  $('#achips').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;who=b.dataset.a;page=1;$$('#achips button').forEach(x=>x.setAttribute('aria-pressed',x===b));render()});
  $('#pager').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;page=+b.dataset.p;render();$('#vcount').scrollIntoView({behavior:'smooth',block:'start'})});
  render();
 }
 document.addEventListener('click',e=>{const f=e.target.closest('.frame[data-id]');if(!f||f.querySelector('iframe'))return;f.insertAdjacentHTML('beforeend',`<iframe src="https://www.youtube-nocookie.com/embed/${esc(f.dataset.id)}?autoplay=1" title="Videoclip" allow="autoplay; fullscreen; encrypted-media" allowfullscreen></iframe>`)});
}

// Portadas
const covHost=$('#reel')||$('#covgrid');
if(covHost&&typeof COVERS!=='undefined'){
 $$('[data-covn]').forEach(e=>e.textContent=COVERS.length);
 covHost.innerHTML=COVERS.map(([sp,t,a,img],i)=>`<button class="cov" data-i="${i}" aria-pressed="false"><div class="art"><img src="https://i.scdn.co/image/ab67616d0000b273${esc(img)}" alt="Portada de ${esc(t)}" loading="lazy"></div><b>${esc(t)}</b><span>${esc(a)}</span></button>`).join('');
 const player=$('#player');
 const playCov=i=>{player.innerHTML=`<iframe src="https://open.spotify.com/embed/${esc(COVERS[i][0])}?utm_source=generator&theme=0" loading="lazy" allow="encrypted-media; autoplay" title="Escuchar ${esc(COVERS[i][1])} en Spotify"></iframe>`;$$('.cov').forEach((c,k)=>c.setAttribute('aria-pressed',k===i))};
 covHost.addEventListener('click',e=>{const c=e.target.closest('.cov');if(c){playCov(+c.dataset.i);if(covHost.id==='covgrid')player.scrollIntoView({behavior:'smooth',block:'nearest'})}});
 const reel=$('#reel');
 if(reel){
  const step=d=>{const w=reel.querySelector('.cov').offsetWidth+16;reel.scrollBy({left:d*w*Math.max(1,Math.floor(reel.clientWidth/w)),behavior:'smooth'})};
  $('#covPrev').addEventListener('click',()=>step(-1));$('#covNext').addEventListener('click',()=>step(1));
  reel.addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();step(1)}if(e.key==='ArrowLeft'){e.preventDefault();step(-1)}});
 }
 if(player)playCov(0);
}

// Formulario de contacto: se guarda en el panel y opcionalmente abre WhatsApp
const API='https://salavera-panel.info-salaveraphoto.workers.dev/api/contacto';
const form=$('#cform');
if(form){
 {const q=new URLSearchParams(location.search),t=q.get('tipo'),m=q.get('modalidad');if(t){const o=form.querySelector(`#f3 option[data-k="${CSS.escape(t)}"]`);if(o)o.selected=true}if(m==='mensual'||(t==='redes'&&!m)){const r=form.querySelector('input[name=modalidad][value="Apoyo mensual"]');if(r)r.checked=true}}
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  const msg=$('#cmsg');msg.className='';
  const d=Object.fromEntries(new FormData(form));
  if(!d.nombre||!d.mensaje){msg.textContent='Pon al menos tu nombre y una línea sobre el proyecto.';return}
  if(!d.email&&!d.telefono){msg.textContent='Déjame un email o un teléfono para poder responderte.';return}
  if(!d.consentimiento){msg.textContent='Para enviarlo tienes que aceptar la política de privacidad.';return}
  const via=e.submitter&&e.submitter.value==='wa'?'whatsapp':'formulario';
  const txt=`Hola Daniel, soy ${d.nombre}.\nProyecto: ${d.tipo}${d.modalidad?` (${d.modalidad.toLowerCase()})`:''}${d.fecha?`\nFecha: ${d.fecha}`:''}${d.lugar?`\nLugar: ${d.lugar}`:''}${d.presupuesto?`\nPresupuesto: ${d.presupuesto}`:''}\n\n${d.mensaje}`;
  const waUrl=`https://wa.me/34608408012?text=${encodeURIComponent(txt)}`;
  const win=via==='whatsapp'?window.open('about:blank','_blank'):null;
  const btns=form.querySelectorAll('button');btns.forEach(b=>b.disabled=true);msg.textContent='Enviando…';
  let ok=false;
  try{const r=await fetch(API,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...d,consentimiento:true,canal:via})});ok=r.ok}catch(err){ok=false}
  btns.forEach(b=>b.disabled=false);
  if(win){win.location.href=waUrl}
  if(ok){msg.className='ok';msg.textContent=via==='whatsapp'?'¡Recibido! Te he abierto WhatsApp con el mensaje listo.':'¡Recibido! Te respondo lo antes posible.';form.reset()}
  else{msg.innerHTML='No se ha podido enviar. Escríbeme directamente por <a href="'+waUrl+'" target="_blank" rel="noopener">WhatsApp</a>.'}
 });
}
}

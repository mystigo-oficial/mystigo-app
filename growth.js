'use strict';

(() => {
  const config = window.MYSTIGO_GROWTH || {};
  const social = /^https:\/\/www\.tiktok\.com\/@[\w.]+\/?$/.test(config.tiktokUrl) && config.tiktokUrl;
  const baseUrl = new URL(location.href);
  baseUrl.search = '';
  baseUrl.hash = '';
  const campaign = new URLSearchParams(location.search);
  const channels = ['whatsapp', 'social', 'enlace', 'tiktok', 'x'];
  const landingUrl = new URL(baseUrl);
  const source = campaign.get('utm_source');
  if (channels.includes(source)) {
    landingUrl.searchParams.set('utm_source', source);
    landingUrl.searchParams.set('utm_medium', source === 'tiktok' ? 'social' : 'referral');
    landingUrl.searchParams.set('utm_campaign', source === 'tiktok' ? 'descubrimiento' : 'viaje_compartido');
  }
  // Eventos reales guardados solo en este navegador (sin servicios externos de analítica).
  const EVENTS_KEY = 'mystigo.events.v2';
  function loadEvents() {
    try { const v = JSON.parse(localStorage.getItem(EVENTS_KEY)); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  const dayOf = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  // Deduplicación: las vistas se cuentan una vez por día y elemento; el resto, una vez por clave y minuto.
  const DAILY = new Set(['page_view','destination_view','referral_open','catalog_search']);
  function event(name, params = {}) {
    try {
      const now = new Date();
      const uid = (typeof state !== 'undefined' && state.profile?.id) || 'visitante';
      const item = params.destination_id || params.item_id || params.method || params.content_type || params.page_title || '';
      const key = [name, uid, item, DAILY.has(name) ? dayOf(now) : now.toISOString().slice(0,16)].join('|');
      const list = loadEvents();
      if (list.some(e => e.k === key)) return false;
      list.push({k:key, t:name, u:uid, i:String(item).slice(0,60), m:params.method ? String(params.method).slice(0,20) : undefined, c:params.content_type ? String(params.content_type).slice(0,20) : undefined, at:now.toISOString()});
      localStorage.setItem(EVENTS_KEY, JSON.stringify(list.slice(-5000)));
      return true;
    } catch { return false; }
  }
  window.MystigoMetrics = { event };
  let lastRoute;
  function measureRoute() {
    if (lastRoute === location.hash) return;
    lastRoute = location.hash;
    const {page, id, params} = routeInfo();
    const screen = Object.hasOwn(SCREEN_ROUTES,page) ? page : 'inicio';
    const d = page === 'destino' && destination(id);
    const publicLocation = new URL(landingUrl);
    publicLocation.hash = d ? 'destino/' + d.id : screen;
    event('page_view', {page_title:SCREEN_ROUTES[screen].label, page_location:publicLocation.href});
    if (d) {
      event('destination_view', {destination_id:d.id});
      if (params.get('de') === 'amigo') event('referral_open', {destination_id:d.id});
    }
  }

  // Only catalogue identifiers, the selected stops and their order/times travel in a link.
  function stops(d, block) {
    if (block !== null) return d.blocks[block]?.items.map(item => item[1]);
    return ['Tiempo libre en ' + d.name, 'Almuerzo y descanso', 'Paseo por ' + d.name, 'Espacio para una experiencia local'];
  }
  function encodeDays(d, days) {
    return days.map(day => {
      const names = stops(d,day.block);
      const items = day.items.map(item => {
        const index = names?.indexOf(item.name);
        if (index == null || index < 0 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)) throw new Error('Actividad fuera del catálogo');
        return index + '-' + item.time.replace(':','');
      });
      return [day.block ?? 'x', ...items].join('.');
    }).join('~');
  }
  function decodeDays(d, code) {
    if (!code || code.length > 1600) return null;
    const days = code.split('~');
    if (days.length > 7) return null;
    const result = [];
    for (const day of days) {
      const [key,...parts] = day.split('.');
      if (!/^(x|\d{1,2})$/.test(key)) return null;
      const block = key === 'x' ? null : Number(key);
      const names = stops(d, block);
      if (!names || !parts.length || parts.length > names.length) return null;
      const items = [];
      for (const part of parts) {
        const match = /^(\d{1,2})-([01]\d|2[0-3])([0-5]\d)$/.exec(part);
        if (!match || !names[Number(match[1])]) return null;
        items.push({name:names[Number(match[1])],time:match[2]+':'+match[3]});
      }
      result.push({title:block === null ? 'Un día a tu ritmo' : d.blocks[block].title, items});
    }
    return result;
  }
  function inviteUrl(d, plan, channel) {
    const url = baseUrl.protocol === 'file:' ? new URL('https://mystigo-oficial.github.io/mystigo-app/') : new URL(baseUrl);
    url.search = new URLSearchParams({utm_source:channel,utm_medium:'referral',utm_campaign:'viaje_compartido'});
    const ref = window.MystigoReferral?.code();
    if (ref) {
      url.searchParams.set('ref',ref);
      const gift = window.MystigoReferral.gift?.();
      if (gift) url.searchParams.set('gift', gift);
    }
    const fields = new URLSearchParams({de:'amigo'});
    if (plan) fields.set('ruta',encodeDays(d,plan.days));
    url.hash = 'destino/' + d.id + '?' + fields;
    return url.href;
  }
  const shareButton = (d, plan) => `<button class="button outline no-print" data-action="open-share" data-dest="${esc(d.id)}" ${plan ? 'data-plan="'+esc(plan.id)+'"' : ''}>Compartir mi destino</button>`;
  function received(d, params) {
    const code = params.get('ruta');
    const days = decodeDays(d,code);
    const route = days ? `<details class="faq" open><summary>Ver el itinerario compartido · ${days.length} día(s)</summary>${days.map((day,i) => `<h3>Día ${i+1} · ${esc(day.title)}</h3><ol class="shared-stops">${day.items.map(item => `<li><time>${esc(item.time)}</time> ${esc(item.name)}</li>`).join('')}</ol>`).join('')}</details>` : '';
    return `<section class="panel invitation"><div class="eyebrow">UNA INVITACIÓN PARA TI</div><h2>Te compartieron ${esc(d.name)}.</h2>${route}${code && !days ? '<p>El recorrido del enlace está incompleto. Puedes explorar el destino.</p>' : ''}<p>¿Qué lugar te tocaría a ti? Cuéntanos qué te gusta y descubre tu propia sorpresa.</p><a class="button yellow" href="#preferencias?volver=itinerarios">Descubre tu próximo destino</a></section>`;
  }
  const existingDetails = details;
  details = function(d) {
    const params = routeInfo().params;
    const intro = params.get('de') === 'amigo' ? received(d,params) : '';
    return intro + existingDetails(d).replace('</h1>', '</h1>' + shareButton(d));
  };
  function bookingOptions(p) {
    const d = destination(p.dest);
    const place = d.name + ', ' + d.country;
    const hotels = new URL('https://www.booking.com/searchresults.es.html');
    hotels.searchParams.set('ss', place);
    if (p.date >= today() && p.days.length > 1) {
      hotels.searchParams.set('checkin', p.date);
      hotels.searchParams.set('checkout', datePlus(p.date,p.days.length-1));
    }
    const restaurants = new URL('https://www.google.com/maps/search/');
    restaurants.search = new URLSearchParams({api:'1',query:'Restaurantes con reserva en ' + place});
    const tours = new URL('https://www.getyourguide.com/s/');
    tours.searchParams.set('q',place);
    const options = [
      ['hotels','Hoteles','Consultar alojamiento',hotels,'Booking.com'],
      ['restaurants','Restaurantes','Buscar una mesa',restaurants,'Google Maps'],
      ['tours','Tours','Explorar excursiones',tours,'GetYourGuide']
    ];
    return `<section class="panel booking-options no-print"><h2>Organiza tu estancia en ${esc(d.name)}</h2>
      <p>Consulta disponibilidad y condiciones con cada proveedor. La reserva y el pago se completan en el servicio que elijas.</p>
      <div class="booking-grid">${options.map(([kind,name,verb,url,provider])=>`<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer" data-provider="${kind}">
      <strong>${name}</strong><span>${verb} ↗</span><small>${provider}</small></a>`).join('')}</div></section>`;
  }
  const existingPlan = planView;
  planView = p => existingPlan(p).replace('<div class="form-actions plan-actions">','<div class="form-actions plan-actions">'+shareButton(destination(p.dest),p)) + bookingOptions(p);
  function openTrailer() {
    const cities=['world-es','world-tr','world-ae'].map(destination);
    openModal(`<div class="eyebrow">VIAJES SORPRESA</div><h2>¿Qué ciudad te espera?</h2>
      <video class="travel-film" controls playsinline preload="metadata" poster="viajes-sorpresa-portada.jpg" aria-label="Madrid, Estambul y Dubái en doce segundos, con música instrumental"><source src="viajes-sorpresa.mp4?v=musica1" type="video/mp4"><a href="viajes-sorpresa.mp4?v=musica1">Abrir el video</a></video>
      <details class="faq"><summary>Escenas y fotografías</summary><p>Un recorrido por las azoteas de Madrid, las dos orillas de Estambul y el horizonte de Dubái, con música instrumental original de guitarra y marimba.</p>
      ${cities.map(d=>`<p>${esc(d.name)} · <a href="${esc(d.photoCredit.source)}" target="_blank" rel="noopener noreferrer">${esc(d.photoCredit.author)} · CC0</a></p>`).join('')}</details>
      <button class="button yellow" data-action="surprise-now">Descubre tu próximo destino</button>`);
    const video=$('#modal video');
    if(video?.play)video.play().catch(()=>{});
  }
  $('#modal').addEventListener('close',()=>$('#modal video')?.pause());
  document.addEventListener('play', e=>{
    if(e.target.matches?.('.travel-film')) event('elmr_video_play');
  },true);
  document.addEventListener('toggle',e=>{
    if(e.target.open && e.target.dataset?.elmr==='logic')event('elmr_logic_open');
  },true);
  let activeShare;
  function openShare(button) {
    const d = destination(button.dataset.dest);
    const plan = button.dataset.plan && findPlan(button.dataset.plan);
    if (!d || (button.dataset.plan && !plan)) return;
    let url;
    try { url = inviteUrl(d,plan,'enlace'); }
    catch { toast('No se pudo preparar el enlace a las paradas de este itinerario. Puedes descargarlo desde el plan.'); return; }
    activeShare = {d,plan};
    const text = plan ? `¡Mira mi itinerario por ${d.name}! ¿Qué destino sorpresa te tocará a ti?` : `¡MYSTIGO me llevó a descubrir ${d.name}! ¿Qué destino te tocará a ti?`;
    activeShare.text = text;
    const wa = new URL('https://wa.me/');
    wa.searchParams.set('text',text + ' ' + inviteUrl(d,plan,'whatsapp'));
    const post = new URL('https://twitter.com/intent/tweet');
    post.search = new URLSearchParams({text,url:inviteUrl(d,plan,'x')});
    openModal(`<div class="eyebrow">VIAJA EN COMPAÑÍA</div><h2>Compartir mi destino</h2><p>${esc(text)}</p><div class="form-actions"><a class="button" data-channel="whatsapp" href="${esc(wa.href)}" target="_blank" rel="noopener noreferrer">WhatsApp</a><a class="button outline" data-channel="x" href="${esc(post.href)}" target="_blank" rel="noopener noreferrer">Compartir en X</a>${navigator.share ? '<button class="button outline" data-action="share-native">Otras aplicaciones</button>' : ''}<button class="button outline" data-action="share-copy">Copiar enlace</button></div><label class="share-link">Enlace para tus amigos<input type="url" readonly value="${esc(url)}"></label><p class="storage-note">${plan?'El enlace incluye el destino y el recorrido por día.':'El enlace abre la ficha del destino.'}</p>`);
    event('share_click',{content_type:plan?'itinerary':'destination',item_id:d.id});
  }
  function shareEvent(channel) {
    event('share',{method:channel,content_type:activeShare.plan?'itinerary':'destination',item_id:activeShare.d.id});
    window.MystigoReferral?.shared(channel);
  }
  async function shareAction(action) {
    if (!activeShare) return;
    const {d,plan,text} = activeShare;
    try {
      if (action === 'share-native') {
        await navigator.share({title:'Mi destino MYSTIGO',text,url:inviteUrl(d,plan,'social')});
        shareEvent('social');
      } else {
        await navigator.clipboard.writeText(inviteUrl(d,plan,'enlace'));
        shareEvent('enlace'); toast('Enlace copiado. Ya puedes enviarlo.');
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      const input = $('#modal .share-link input');
      input?.focus(); input?.select();
      toast('Puedes copiar el enlace del campo y enviarlo.');
    }
  }

  function campaigns() {
    return `<section class="panel discovery-campaign"><img src="paracas.jpg" loading="lazy" alt="Paisaje costero de Paracas"><div><div class="eyebrow">CAMPAÑAS DE DESCUBRIMIENTO</div><h2>¿Hasta dónde te lleva un fin de semana?</h2><p>Explora las escapadas del Perú o deja que MYSTIGO prepare un recorrido con tus gustos y tu presupuesto. En «Y tú qué planes» puedes revisar las ofertas de los operadores, sus condiciones y su vigencia.</p><div class="form-actions"><a class="button yellow" data-campaign="escapadas_peru" href="#explorar?pais=PE">Explorar el Perú</a><a class="text-link" href="https://www.ytuqueplanes.com/ofertas" data-promotion="promperu" target="_blank" rel="noopener noreferrer">Consultar promociones de PROMPERÚ ↗</a><a class="text-link" data-campaign="comienza" href="${state.profile?'#itinerarios':'#registro?modo=nuevo&volver=itinerarios'}">Comienza tu aventura</a></div>${social?`<a class="text-link social-link" data-channel="tiktok" href="${esc(social)}" target="_blank" rel="noopener noreferrer">Síguenos en TikTok · ${esc(social.split('/').pop())}</a>`:''}</div></section>`;
  }
  const existingHome = home;
  home = () => existingHome().replace('<section class="panel automatic-explanation">',campaigns()+'<section class="panel automatic-explanation">');
  const existingHelp = helpView;
  helpView = () => existingHelp() + `<section class="panel spacer-top"><h2>Medición de la app</h2><p>Los eventos de uso se guardan únicamente en este navegador y omiten nombres, correos, presupuestos y búsquedas escritas. MYSTIGO no utiliza Google Analytics.</p><a class="text-link" href="./admin.html">Panel del equipo MYSTIGO</a></section>`;

  document.addEventListener('submit', e => {
    if (e.target.id !== 'catalog-search') return;
    e.preventDefault();
    explore.q = $('#catalog-query').value.trim();
    if (explore.q) explore.view = 'destinos';
    updateExplore();
    $('[data-action="clear-catalog"]').hidden = !explore.q;
    if (explore.q) event('catalog_search');
  });
  document.addEventListener('click', e => {
    const button = e.target.closest('a,button');
    if (!button) return;
    const {action,channel,campaign:slug} = button.dataset;
    if (action === 'watch-trailer') openTrailer();
    if (button.dataset.promotion==='promperu') event('elmr_offer_visit');
    if (button.dataset.provider) event('elmr_booking_visit',{service:button.dataset.provider});
    if (action === 'open-share') openShare(button);
    if (action === 'share-native' || action === 'share-copy') shareAction(action);
    if ((channel === 'whatsapp' || channel === 'x') && activeShare) shareEvent(channel);
    if (channel === 'tiktok') event('social_click',{method:'tiktok'});
    if (slug) event('campaign_click',{campaign_name:slug});
    if (!state.profile && (action==='register' || (action==='profile' && !streakProfiles().length) || button.getAttribute('href')?.startsWith('#registro?modo=nuevo'))) event('register_click');
    if (['surprise-now','surprise-weekend','surprise-more','surprise-again'].includes(action)) event('discovery_start');
    if (action === 'catalog-view') event('catalog_browse',{view:button.dataset.view});
    if (action === 'clear-catalog') {
      explore.q=''; $('#catalog-query').value=''; button.hidden=true; updateExplore(); $('#catalog-query').focus();
    }
  });
  window.addEventListener('hashchange',measureRoute);
  render();
  measureRoute();
})();

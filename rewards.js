'use strict';

(() => {
  const storageKey = 'mystigo.rewards.v1';
  const w13 = window.MystigoW13;
  const creditValue = 5;
  const perks = {
    discount: 'Descuento de S/ 5 en la planificación',
    hotel: 'Mejora de categoría en el hotel',
    transfer: 'Traslado incluido',
    excursion: 'Excursión incluida'
  };
  const badges = [[1, 'Primer destino'], [3, 'Explorador'], [5, 'Trotamundos']];
  const active = () => state.profile?.id;
  const empty = () => ({orders:{}, claims:{}});
  const defaultQuote = () => ({kind:'none', net:MYSTIGO_PLANNING_FEE});
  const drafts = new Map();
  function load() {
    const data = JSON.parse(localStorage.getItem(storageKey) || 'null');
    return data || empty();
  }
  function wallet() {
    try { return load(); } catch { return empty(); }
  }
  function stamps() {
    if (!active()) return [];
    return Object.entries(w13.traveler().trips).flatMap(([id, t]) => {
      if (t.status !== 'done') return [];
      let stamp = t.stamp;
      if (!stamp) {
        const p = state.plans.find(x => x.id === id);
        if (!p?.surprise || (p.rewardOwner && p.rewardOwner !== active())) return [];
        stamp = {dest:p.dest, end:datePlus(p.date, p.days.length - 1)};
      }
      if (!destination(stamp.dest) || travelDayNumber(stamp.end) === null || stamp.end > today()) return [];
      return [{id, ...stamp}];
    }).sort((a,b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id));
  }
  function balance(book) {
    const claims = Object.values(book.claims).filter(id => id === active()).length;
    const used = Object.values(book.orders).filter(o => o.owner === active() && o.kind in perks).length;
    return Math.max(0, stamps().length + claims - used);
  }
  function eligible(p) {
    return active() && (!p.rewardOwner || p.rewardOwner === active());
  }
  function quote(p, book = wallet()) {
    if (book.orders[p.id]) return book.orders[p.id];
    if (p.status === 'requested' || !eligible(p)) return defaultQuote();
    const traveler = w13.traveler();
    const first = !Object.values(book.orders).some(o => o.owner === active()) &&
      !state.plans.some(x => x.status === 'requested' && x.rewardOwner === active());
    if (traveler.referredBy && first) return {kind:'welcome', net:MYSTIGO_PLANNING_FEE - creditValue};
    const selected = drafts.get(active() + ':' + p.id);
    if (!(selected in perks) || !balance(book)) return defaultQuote();
    return {kind:selected, net:MYSTIGO_PLANNING_FEE - (selected === 'discount' ? creditValue : 0)};
  }
  function orderNote(p) {
    const {kind} = quote(p);
    if (kind === 'welcome') return 'Descuento de bienvenida por invitación: S/ 5.';
    if (kind === 'discount') return 'Un crédito aplicado: S/ 5 de descuento.';
    return perks[kind] ? 'Beneficio solicitado: ' + perks[kind] + ' (sujeto a disponibilidad).' : '';
  }
  function checkout(p) {
    const book = wallet(), q = quote(p, book);
    if (!eligible(p)) return '';
    if (q.kind === 'welcome' || book.orders[p.id] || p.status === 'requested') {
      const note = orderNote(p);
      return note ? '<p class="notice">' + esc(note) + ' Tarifa base: S/ 15.</p>' : '';
    }
    const n = balance(book);
    if (!n) return '';
    return `<label class="field club-field">Usar un crédito (${n} disponible${n===1?'':'s'})
      <select data-reward-choice><option value="none">Guardar mis créditos</option>
      ${Object.entries(perks).map(([key,label])=>`<option value="${key}" ${q.kind===key?'selected':''}>${label}</option>`).join('')}</select></label>
      <p class="storage-note">El crédito se usa al guardar esta solicitud. Las mejoras se solicitan al proveedor y están sujetas a disponibilidad.</p>`;
  }
  let pending = Promise.resolve();
  async function changeWallet(work, afterSave) {
    const owner = active();
    const apply = async () => {
      if (!owner || owner !== active()) throw Error('Vuelve a entrar a tu perfil para continuar.');
      w13.reload();
      const book = load();
      const before = JSON.stringify(book);
      const result = await work(book);
      localStorage.setItem(storageKey, JSON.stringify(book));
      if (afterSave && !afterSave(result)) {
        localStorage.setItem(storageKey, before);
        throw Error('La solicitud no se guardó. Vuelve a intentarlo.');
      }
      return result;
    };
    try {
      if (navigator.locks) return await navigator.locks.request(storageKey, apply);
      const task = pending.then(apply);
      pending = task.catch(()=>{});
      return await task;
    }
    catch (err) {
      toast(err.name === 'Error' ? err.message : 'No se pudo guardar el cambio. Revisa el almacenamiento del navegador.');
      return null;
    }
  }
  async function confirm(p) {
    if (!active() && !p.rewardOwner) { finishRequest(p); return; }
    if (!eligible(p)) { toast('Entra al perfil que guardó este viaje para confirmar la solicitud.'); return; }
    const displayed = quote(p);
    const order = await changeWallet(book => {
      const existing = book.orders[p.id];
      if (existing && existing.owner !== active()) throw Error('Este itinerario pertenece a otro perfil.');
      if (existing) return existing;
      const q = quote(p, book);
      if (q.kind !== displayed.kind) throw Error('Tus beneficios cambiaron. Revisa el total antes de continuar.');
      const traveler = w13.traveler();
      return book.orders[p.id] = {...q, owner:active(), gift:q.kind === 'welcome' ? traveler.gift || null : null,
        ref:q.kind === 'welcome' ? traveler.referredBy : null, proofId:q.kind === 'welcome' ? crypto.randomUUID() : null};
    }, entry => {
      p.rewardOwner = entry.owner;
      p.planningFee = entry.net;
      return finishRequest(p);
    });
    if (!order) render();
  }
  function checkCompletion(p, previous, status, start) {
    if (previous.stamp && (status !== 'done' || datePlus(start,p.days.length-1) !== previous.stamp.end)) {
      return 'Este viaje ya tiene un sello. Se conservan su estado y su fecha de viaje.';
    }
    if (status !== 'done') return '';
    if (p.rewardOwner && p.rewardOwner !== active()) return 'Entra al perfil que guardó este viaje para marcarlo como completado.';
    if (datePlus(start,p.days.length-1) > today()) return 'Podrás completar el viaje al llegar a su última jornada.';
    return '';
  }
  async function ticket(ref, gift, proofId) {
    const data = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', data.encode(gift), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
    const body = [ref, gift.slice(0,8), proofId].join('/');
    const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, data.encode('completed/v1/' + body)));
    return body + '/' + Array.from(signature, b => b.toString(16).padStart(2,'0')).join('');
  }
  function completedInvitation(book) {
    const trips = w13.traveler().trips;
    return Object.entries(book.orders).find(([id,o]) => o.owner === active() && o.gift && trips[id]?.status === 'done')?.[1];
  }
  function transferPanel(book) {
    const voucher = completedInvitation(book);
    return `<details class="club-transfer" ${voucher?'open':''}><summary>Recompensas compartidas</summary>
      ${voucher ? `<p>Terminaste tu primer viaje. Envía este comprobante a quien te invitó para que reciba un crédito.</p>
      <label class="field" hidden id="club-ticket-label">Comprobante de viaje completado<input readonly id="club-ticket"></label>
      <button class="button outline small" data-action="copy-ticket">Copiar comprobante</button>` : ''}
      <form id="club-claim"><label class="field">¿Tu invitado ya viajó? Pega su comprobante<input name="ticket" required maxlength="160" autocomplete="off" autocapitalize="off" placeholder="MY-…/…"></label>
      <button class="button small">Recibir mi crédito</button></form>
      <p class="storage-note">Comparte un enlace nuevo con cada amigo. Cada invitación admite un canje en el perfil de origen. Los comprobantes son de demostración y se entregan entre viajeros.</p></details>`;
  }
  function passport() {
    if (!active()) return `<section class="panel club" id="pasaporte"><h2>Pasaporte de destinos</h2><p>Guarda los sellos de tus viajes sorpresa y usa tus créditos en la siguiente escapada.</p><a class="button outline small" href="#registro?modo=nuevo">Crear mi perfil</a> <a class="text-link" href="#registro?modo=entrar">Entrar a mi perfil</a></section>`;
    const list = stamps(), book = wallet(), n = balance(book);
    const places = new Set(list.map(x=>x.dest)).size;
    const next = badges.find(([limit])=>limit>places);
    return `<section class="panel club" id="pasaporte"><div class="club-heading"><div><h2>Pasaporte de destinos</h2><p>${list.length} viaje${list.length===1?'':'s'} sorpresa completado${list.length===1?'':'s'} · ${places} destino${places===1?'':'s'}</p></div><div class="club-balance"><strong>${n}</strong><span>crédito${n===1?'':'s'} disponible${n===1?'':'s'}</span></div></div>
      <p>Por cada viaje sorpresa completado ganas un crédito. Úsalo para descontar S/ 5 de tu próxima planificación o solicitar una mejora de hotel, un traslado o una excursión.</p>
      ${list.length ? `<ul class="club-stamps">${list.slice().reverse().map(s=>`<li><img src="${esc(destination(s.dest).image)}" alt="" loading="lazy"><span><strong>${esc(destination(s.dest).name)}</strong><small>${esc(dateLabel(s.end))}</small></span></li>`).join('')}</ul>` : '<p class="notice">Tu primer sello te espera. En Mis viajes, abre un itinerario sorpresa y guarda su estado como «Completado» al terminarlo.</p>'}
      <div class="chips">${badges.filter(([limit])=>limit<=places).map(([,name])=>`<span class="pill">${icon('check')}${name}</span>`).join('')}</div>
      ${next ? `<p class="storage-note">Próxima insignia: ${next[1]} · ${places} de ${next[0]} destinos distintos.</p>` : ''}
      <a class="text-link" href="#itinerarios">Ver mis viajes</a>${transferPanel(book)}
      <p class="storage-note">La campana te avisa de fines de semana largos en Perú, temporadas de destino y el aniversario de tu primer viaje cuando abres la app. Programa de demostración en este navegador. Los sellos registran viajes declarados por ti. Los créditos carecen de valor en efectivo.</p></section>`;
  }
  function seasonalNotices(day, first, interests) {
    const year = +day.slice(0,4), month = +day.slice(5,7), notices = [];
    for (const y of [year,year+1]) {
      for (const [md,label] of [['01-01','Año Nuevo'],['05-01','el Día del Trabajo'],['07-28','Fiestas Patrias'],['07-29','Fiestas Patrias'],['12-25','Navidad']]) {
        const date = y + '-' + md, weekday = new Date(date+'T12:00:00').getDay();
        if (![1,5].includes(weekday) || date < day || date > datePlus(day,14)) continue;
        notices.push({key:'feriado-'+y+'-'+label,title:'Un fin de semana largo en Perú',body:'Se acerca '+label+'. Prepara tu siguiente escapada con tiempo.',route:'itinerarios'});
      }
    }
    if (+day.slice(8) <= 7) {
      const previous = month === 1 ? 12 : month - 1;
      const d = interests.find(d=>d?.months?.includes(month) && !d.months.includes(previous));
      if (d) notices.push({key:'temporada-'+day.slice(0,7),title:'Empieza la temporada de '+d.name,
        body:'Este mes comienza una época recomendada por el catálogo para visitar '+d.name+'. Consulta el clima antes de viajar.',route:'destino/'+d.id});
    }
    if (first) {
      for (const y of [year,year+1]) {
        let anniversary = y + first.end.slice(4);
        if (travelDayNumber(anniversary) === null) anniversary = y + '-02-28';
        if (y > +first.end.slice(0,4) && day <= anniversary && anniversary <= datePlus(day,7)) {
          notices.push({key:'aniversario-'+y,title:'Aniversario de tu primer viaje',
            body:'Tu primera escapada fue a '+destination(first.dest).name+'. ¿Qué destino sumarás este año?',route:'itinerarios'});
        }
      }
    }
    return notices;
  }
  function notify() {
    if (!active() || !state.notificationPrefs.inApp) return;
    const list = stamps();
    const interested = [...state.favorites.map(destination), ...list.map(s=>destination(s.dest)), ...(+today().slice(8)<=7 ? ranked() : [])];
    for (const item of seasonalNotices(today(),list[0],interested)) {
      addNotice({id:'club:'+active()+':'+item.key, owner:active(), type:'idea', title:item.title, body:item.body, route:item.route}, true);
    }
  }
  const previousExport = stateExportForCurrentProfile;
  stateExportForCurrentProfile = () => {
    const book = wallet();
    return {...previousExport(), rewards:active() ? {stamps:stamps(), available:balance(book),
      orders:Object.entries(book.orders).filter(([,o])=>o.owner===active()).map(([planId,o])=>({planId,benefit:o.kind,net:o.net}))} : null};
  };
  const priorProfile = profileView;
  profileView = () => {
    const html = priorProfile();
    const marker = active() ? '<div class="stats">' : '<section';
    const split = html.indexOf(marker);
    return split < 0 ? html + passport() : html.slice(0,split) + passport() + html.slice(split);
  };
  const priorPlanner = planner;
  planner = (...args) => {
    const shortcut = `<div class="club-shortcut"><a href="#perfil?seccion=pasaporte">${icon('map')} Ver mi pasaporte y mis créditos</a></div>`;
    return priorPlanner(...args).replace('<section',shortcut + '<section');
  };
  const priorEnhance = renderEnhancements;
  renderEnhancements = () => { priorEnhance(); w13.preserveCompletedTrips(); notify(); };
  window.MystigoRewards = {quote, checkout, confirm, checkCompletion, notify, orderNote, seasonalNotices};
  document.addEventListener('change', e => {
    if (!e.target.matches('[data-reward-choice]') || !currentPlan || !active()) return;
    drafts.set(active()+':'+currentPlan.id, e.target.value);
    render();
    document.querySelector('[data-reward-choice]')?.focus({preventScroll:true});
  });
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'club-claim') return;
    e.preventDefault();
    const raw = String(new FormData(e.target).get('ticket')||'').trim();
    const match = /^(MY-[A-Z0-9]{6})\/([a-f0-9]{8})\/([a-f0-9-]{36})\/([a-f0-9]{64})$/.exec(raw);
    const redeemed = await changeWallet(async book => {
      const token = match && w13.traveler().invites?.find(v=>v.startsWith(match[2]));
      if (!token || match[1] !== window.MystigoReferral.code() || raw !== await ticket(match[1],token,match[3])) {
        throw Error('El comprobante debe corresponder a una invitación de este perfil.');
      }
      if (book.claims[token]) throw Error('Este comprobante ya se canjeó.');
      book.claims[token] = active();
      return true;
    });
    if (redeemed) { render(); toast('Recibiste un crédito para tu próxima escapada.'); }
  });
  document.addEventListener('click', async e => {
    const a = e.target.closest('[data-action]')?.dataset.action;
    if (a === 'copy-ticket') {
      const field = document.querySelector('#club-ticket');
      const order = active() && completedInvitation(wallet());
      if (!field || !order) return;
      try { field.value = await ticket(order.ref, order.gift, order.proofId); }
      catch { toast('Abre Mystigo por HTTPS para generar el comprobante.'); return; }
      document.querySelector('#club-ticket-label').hidden = false;
      try { await navigator.clipboard.writeText(field.value); toast('Comprobante copiado. Compártelo con quien te invitó.'); }
      catch { field.focus(); field.select(); toast('Copia el comprobante seleccionado.'); }
    }
    if (a === 'confirm-reset') {
      drafts.clear(); localStorage.removeItem(storageKey); w13.reset(); render();
    }
  });
  render();
})();

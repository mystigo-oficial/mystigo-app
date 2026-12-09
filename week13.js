'use strict';
/* MYSTIGO · Semana 13 — Growth Loops.
   Sin servidor: todo se guarda en este navegador (localStorage), separado por perfil.
   Los indicadores que dependen de otras personas/dispositivos se muestran como «No disponible». */
(() => {
  const STORE = 'mystigo.w13.v1';
  const OFFICIAL = 'https://mystigo-oficial.github.io/mystigo-app/';
  const STATUSES = [['planning','Planificando'],['next','Próximo'],['done','Completado']];
  const REF_RE = /^MY-[A-Z0-9]{6}$/;
  const UNAVAILABLE = 'No disponible';
  const metrics = (n, p) => window.MystigoMetrics?.event(n, p);

  // ---------- almacenamiento por usuario ----------
  function read() {
    try { const v = JSON.parse(localStorage.getItem(STORE)); if (v && typeof v === 'object') return {users:{}, ref:null, ...v}; } catch {}
    return {users:{}, ref:null};
  }
  let db = read();
  function save() { try { localStorage.setItem(STORE, JSON.stringify(db)); return true; } catch { return false; } }
  const uid = () => state.profile?.id || 'visitante';
  function me() {
    const u = db.users[uid()] ||= {shares:[], trips:{}, referredBy:null};
    u.shares ||= []; u.trips ||= {};
    return u;
  }
  const localProfiles = () => (Array.isArray(state.streakProfiles) ? state.streakProfiles : []);
  const codeFor = id => 'MY-' + String(id).replace(/[^a-zA-Z0-9]/g,'').slice(0,6).toUpperCase().padEnd(6,'0');
  const myCode = () => state.profile?.id ? codeFor(state.profile.id) : null;
  function giftKey() {
    if (!state.profile?.id) return '';
    const u = me();
    u.invites ||= [];
    if (!u.currentGift) {
      u.currentGift = crypto.randomUUID();
      u.invites.push(u.currentGift);
      save();
    }
    return u.currentGift;
  }
  const baseUrl = () => location.protocol === 'file:' ? OFFICIAL : location.origin + location.pathname;
  const inviteLink = (channel = 'enlace') => {
    const code = myCode(); if (!code) return null;
    return baseUrl() + '?' + new URLSearchParams({ref:code, gift:giftKey(), utm_source:channel, utm_medium:'referral', utm_campaign:'invita_amigos'}) + '#inicio';
  };

  // ---------- captura de la invitación recibida ----------
  (function captureReferral() {
    const code = new URLSearchParams(location.search).get('ref');
    if (!code || !REF_RE.test(code)) return;
    const gift = new URLSearchParams(location.search).get('gift');
    if (!db.ref || (db.ref.claimed && gift && gift !== db.ref.gift)) {
      db.ref = {code, gift:/^[a-f0-9-]{36}$/.test(gift || '') ? gift : null, at:new Date().toISOString(), knownProfiles:localProfiles().map(p => p.id)};
      save();
    }
    metrics('referral_open', {item_id:code});
  })();

  // Atribuye un perfil recién creado a la invitación (una sola vez, nunca autorreferencia).
  function resolveAttribution() {
    if (!db.ref || db.ref.claimed || !state.profile?.id) return;
    const u = me();
    if (u.referredBy || u.refChecked) return;
    u.refChecked = true;
    const id = state.profile.id;
    const preexisting = db.ref.knownProfiles.includes(id);
    const ownCodes = localProfiles().map(p => codeFor(p.id));
    const self = db.ref.code === codeFor(id) || ownCodes.includes(db.ref.code); // el código pertenece a un perfil de este mismo dispositivo
    if (!preexisting && !self) { u.referredBy = db.ref.code; u.gift = db.ref.gift; db.ref.claimed = id; metrics('referral_signup', {item_id:db.ref.code}); }
    save();
  }

  // ---------- invitaciones ----------
  function registerShare(channel) {
    const u = me(), now = Date.now();
    u.currentGift = null; save();
    const last = u.shares[u.shares.length - 1];
    if (last && last.c === channel && now - last.t < 60000) return false; // evita contar el mismo gesto dos veces
    u.shares.push({c:channel, t:now});
    u.shares = u.shares.slice(-500);
    save();
    metrics('invite_shared', {method:channel});
    return true;
  }
  window.MystigoReferral = {code:myCode, gift:giftKey, shared:registerShare};

  function invitePanel() {
    if (!state.profile) {
      return `<section class="panel invite-panel" id="invita"><div class="eyebrow">INVITA A TUS AMIGOS</div><h2>Crea tu perfil y recibe tu código personal.</h2><p>Con tu perfil, MYSTIGO genera un enlace único para invitar a tus amigos a descubrir su destino.</p><button class="button" data-action="register">Crear mi perfil</button></section>`;
    }
    const u = me(), code = myCode(), link = inviteLink('enlace');
    const wa = 'https://wa.me/?' + new URLSearchParams({text:'¡Descubre tu destino sorpresa con MYSTIGO! Entra con mi enlace: ' + inviteLink('whatsapp')});
    const n = u.shares.length;
    const msg = n === 0 ? 'Comparte tu enlace con un amigo: cada invitación te acerca a viajar acompañado.'
      : n < 5 ? `Ya compartiste ${n} ${n === 1 ? 'invitación' : 'invitaciones'}. ¡Invita a más amigos para viajar en grupo!`
      : `¡${n} invitaciones compartidas! Tu entusiasmo hace crecer a MYSTIGO.`;
    const origin = u.referredBy ? `<p class="invite-origin">Llegaste a MYSTIGO por la recomendación del código <strong>${esc(u.referredBy)}</strong>.</p>` : '';
    return `<section class="panel invite-panel" id="invita"><div class="eyebrow">INVITA A TUS AMIGOS</div><h2>Viajar es mejor en compañía.</h2>
      <p>${esc(msg)}</p><p>Tu invitado recibe S/ 5 en su primera planificación. Cuando termine ese viaje, podrá compartir contigo un comprobante por un crédito de demostración.</p>${origin}
      <div class="invite-code"><span>Tu código personal</span><strong>${esc(code)}</strong></div>
      <label class="share-link">Tu enlace personalizado<input type="url" readonly value="${esc(link)}" data-w13-link></label>
      <div class="form-actions"><button class="button" data-action="w13-copy-invite">Copiar enlace</button>
      <a class="button outline" href="${esc(wa)}" target="_blank" rel="noopener noreferrer" data-action="w13-wa-invite">Compartir por WhatsApp</a></div>
      <dl class="w13-stats">
        <div><dt>Invitaciones compartidas</dt><dd>${n}</dd><small>Copias del enlace y envíos por WhatsApp desde este navegador.</small></div>
        <div><dt>Aperturas del enlace</dt><dd class="na">${UNAVAILABLE}</dd><small>Requiere almacenamiento compartido entre dispositivos.</small></div>
        <div><dt>Registros mediante tu invitación</dt><dd class="na">${UNAVAILABLE}</dd><small>Solo se confirman con una base de datos central.</small></div>
      </dl>
      <p class="storage-note">Compartir no equivale a registrarse: un clic en WhatsApp solo cuenta como invitación compartida. Mientras MYSTIGO funcione sin servidor, las aperturas y los registros de otras personas no pueden verificarse desde tu dispositivo; por eso no se muestran cifras inventadas. Si tu amigo entra con tu enlace, su perfil queda atribuido a tu código (sin autorreferencias ni duplicados).</p></section>`;
  }

  // ---------- Descubre y comparte ----------
  function discoverSection() {
    const list = (typeof ranked === 'function' ? ranked() : MYSTIGO_DESTINATIONS).slice(0, 6);
    const cards = list.map(d => `<article class="w13-card"><a href="#destino/${esc(d.id)}"><img src="${esc(d.image)}" alt="${esc(d.photo)}" loading="lazy"></a>
      <div><span class="pill">${esc(d.categories[0])}</span><h3>${esc(d.name)}</h3><p>${esc(d.description)}</p>
      <p class="w13-budget">${icon('wallet')}<span>Estimado <strong>${money(d.daily)}</strong> por día / persona</span></p>
      <div class="form-actions"><button class="button small" data-action="open-share" data-dest="${esc(d.id)}">Compartir</button><a class="button outline small" href="#destino/${esc(d.id)}">Ver destino</a></div></div></article>`).join('');
    return `<section class="panel" id="descubre"><div class="section-heading" style="margin-top:0"><div><div class="eyebrow">DESCUBRE Y COMPARTE</div><h2>Destinos que vale la pena contar.</h2><p>Comparte un destino por WhatsApp, X, el menú de tu teléfono o con un enlace. Quien lo abra podrá crear su propio viaje.</p></div></div>
      <div class="w13-grid">${cards}</div>
      <div class="form-actions"><a class="button" href="${state.profile ? '#itinerarios' : '#registro?modo=nuevo'}">${state.profile ? 'Organizar mi viaje' : 'Registrarme y organizar mi viaje'}</a><a class="button outline" href="#perfil">Invita a tus amigos</a></div></section>`;
  }
  function referralBanner() {
    if (!db.ref || state.profile) return '';
    return `<section class="panel invitation"><div class="eyebrow">UN AMIGO TE INVITÓ</div><h2>Descubre tu propio destino.</h2><p>Crea tu perfil desde esta invitación y recibe S/ 5 de descuento de demostración en tu primera planificación.</p><a class="button" href="#registro?modo=nuevo">Crear mi perfil</a></section>`;
  }

  // ---------- recomendaciones y comparador ----------
  const BREAKDOWN = [['Alojamiento',.4],['Alimentación',.35],['Actividades y movilidad local',.25]];
  let compare = [];
  function viewedIds() {
    try { return JSON.parse(localStorage.getItem('mystigo.events.v2')).filter(e => e.t === 'destination_view' && e.u === uid()).reverse().map(e => e.i); } catch { return []; }
  }
  const sharedCategories = (a, b) => a.categories.filter(c => b.categories.includes(c)).length;
  function related(base, exclude = []) {
    return MYSTIGO_DESTINATIONS.filter(d => d.id !== base.id && !exclude.includes(d.id) && sharedCategories(d, base) > 0)
      .sort((a, b) => sharedCategories(b, base) - sharedCategories(a, base)).slice(0, 3);
  }
  const mini = (d, why) => `<a class="w13-mini" href="#destino/${esc(d.id)}"><img src="${esc(d.image)}" alt="${esc(d.photo)}" loading="lazy"><span><strong>${esc(d.name)}</strong><small>${esc(why)}</small></span></a>`;
  function recommendations() {
    const out = [];
    const prefs = [...state.prefs.types, ...state.prefs.activities];
    if (prefs.length) {
      const picks = ranked().filter(d => !state.favorites.includes(d.id) && d.categories.some(c => prefs.includes(c))).slice(0, 3);
      if (picks.length) out.push(['Según tus preferencias', picks.map(d => mini(d, 'Coincide con: ' + d.categories.filter(c => prefs.includes(c)).join(', ')))]);
    }
    const seen = viewedIds().map(destination).filter(Boolean)[0];
    if (seen) { const r = related(seen, state.favorites); if (r.length) out.push([`Porque consultaste ${seen.name}`, r.map(d => mini(d, d.categories.filter(c => seen.categories.includes(c)).join(', ')))]); }
    const planned = state.plans[0] && destination(state.plans[0].dest);
    if (planned) { const r = related(planned, state.plans.map(p => p.dest)); if (r.length) out.push([`Relacionados con tu viaje a ${planned.name}`, r.map(d => mini(d, 'Estilo similar: ' + d.categories[0]))]); }
    const favs = state.favorites.map(destination).filter(Boolean);
    const base = favs[0];
    if (base) {
      const items = base.blocks.flatMap(b => b.items.map(i => i[1])).slice(0, 4);
      if (items.length) out.push([`Experiencias para tu favorito ${base.name}`, [`<ul class="w13-list">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`]]);
    }
    if (!out.length) return `<p class="muted">Guarda tus preferencias, consulta destinos o marca favoritos para recibir recomendaciones.</p>`;
    return out.map(([t, items]) => `<h3>${esc(t)}</h3><div class="w13-minis">${items.join('')}</div>`).join('');
  }
  function comparator() {
    compare = compare.filter(id => destination(id));
    if (!compare.length) compare = state.favorites.slice(0, 2);
    const opts = id => `<option value="">— Elige un destino —</option>` + MYSTIGO_DESTINATIONS.map(d => `<option value="${esc(d.id)}" ${d.id === id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
    const selects = [0,1,2].map(i => `<label class="field"><span>Destino ${i + 1}</span><select data-w13-compare="${i}">${opts(compare[i])}</select></label>`).join('');
    const ds = compare.map(destination).filter(Boolean);
    let table = '<p class="muted">Elige al menos dos destinos para compararlos.</p>';
    if (ds.length >= 2) {
      const row = (label, f) => `<tr><th scope="row">${label}</th>${ds.map(d => `<td>${f(d)}</td>`).join('')}</tr>`;
      const min = Math.min(...ds.map(d => d.daily));
      table = `<div class="w13-table"><table><thead><tr><th></th>${ds.map(d => `<th scope="col">${esc(d.name)}</th>`).join('')}</tr></thead><tbody>
        ${row('País / región', d => esc((d.country || 'Perú') + ' · ' + d.region))}
        ${row('Estimado por día / persona', d => `<strong>${money(d.daily)}</strong>${d.daily === min ? ' <span class="pill">Más económico</span>' : ''}`)}
        ${row('Estimado 3 días / persona', d => money(d.daily * 3))}
        ${BREAKDOWN.map(([l, r]) => row(l + ' (por día)', d => money(d.daily * r))).join('')}
        ${row('Transporte hasta el destino', () => UNAVAILABLE)}
        ${row('Estilo', d => esc(d.categories.join(', ')))}
        ${row('Duración sugerida', d => esc(d.days))}</tbody></table></div>
        <p class="storage-note">Estimaciones propias de planificación con la misma fórmula del planificador (40 % alojamiento, 35 % alimentación, 25 % actividades). No son cotizaciones; los pasajes no están incluidos.</p>`;
    }
    return `<section class="panel" id="comparador"><h2>Comparador de destinos</h2><div class="form-grid">${selects}</div><div id="w13-compare-result">${table}</div></section>`;
  }
  function savedPlaces() {
    const items = state.selected.map(k => { const [id, b, i] = k.split('|'); const it = destination(id)?.blocks[b]?.items[i]; return it ? {k, d:destination(id), name:it[1]} : null; }).filter(Boolean);
    return `<section class="panel"><h2>Lugares turísticos guardados</h2>${items.length ? `<ul class="w13-places">${items.map(x => `<li><span>${esc(x.name)} <small>· ${esc(x.d.name)}</small></span><button class="text-link" data-action="w13-unplace" data-key="${esc(x.k)}" aria-label="Quitar ${esc(x.name)}">Quitar</button></li>`).join('')}</ul>` : '<p class="muted">Aún no guardas lugares. Pulsa «+ Mi viaje» en la ficha de un destino.</p>'}</section>`;
  }
  function continuePlanning() {
    if (!state.favorites.length) return '';
    return `<section class="panel"><h2>Continúa planificando</h2><div class="w13-minis">${state.favorites.map(destination).filter(Boolean).map(d => `<div class="w13-mini"><img src="${esc(d.image)}" alt="${esc(d.photo)}" loading="lazy"><span><strong>${esc(d.name)}</strong><a class="text-link" href="#itinerarios?destino=${esc(d.id)}">Planificar este viaje ↗</a></span></div>`).join('')}</div></section>`;
  }
  const priorFavorites = favoriteView;
  favoriteView = () => priorFavorites() + continuePlanning() + savedPlaces() + `<section class="panel"><h2>Recomendaciones para ti</h2>${recommendations()}</section>` + comparator();

  // ---------- Mis viajes: ahorro, fechas, estado ----------
  const num = v => (typeof v === 'string' && v.trim() === '' ? NaN : Number(v));
  const fmtPct = n => n.toLocaleString('es-PE', {maximumFractionDigits:0});
  function tripOf(p) { const t = me().trips[p.id]; return t ? {total:p.budget, saved:0, status:'planning', dates:[], ...t} : {total:p.budget, saved:0, status:'planning', dates:[], updated:null}; }
  function calc(t) {
    const total = Number(t.total), saved = Number(t.saved);
    if (!(total > 0) || !(saved >= 0)) return null;
    const pct = Math.min(100, Math.floor(saved / total * 100));
    return {total, saved, pending:Math.max(0, total - saved), pct, over:Math.max(0, saved - total)};
  }
  function savingMessage(c) {
    if (c.pct >= 100) return '¡Meta alcanzada! Ya tienes todo tu presupuesto para viajar.';
    if (c.pct === 0) return 'Registra tu primer ahorro y empieza a avanzar con MYSTIGO.';
    return `¡Ya tienes el ${fmtPct(c.pct)} % de tu presupuesto para viajar! Sigue avanzando con MYSTIGO`;
  }
  const bar = c => `<div class="w13-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.pct}" aria-label="Progreso del ahorro"><span style="width:${c.pct}%"></span></div>`;
  const statusName = s => (STATUSES.find(x => x[0] === s) || STATUSES[0])[1];
  function trackerPanel(p) {
    const stored = state.plans.some(x => x.id === p.id);
    if (!stored) return `<section class="panel w13-tracker"><h2>Presupuesto y ahorro de tu viaje</h2><p>Guarda este itinerario para registrar tu presupuesto, tu ahorro, tus fechas importantes y el estado de tu viaje.</p><button class="button" data-action="w13-save-first">Guardar itinerario</button></section>`;
    const t = tripOf(p), c = calc(t);
    const dates = t.dates.map((x, i) => `<li><span><strong>${esc(x.label)}</strong> · ${esc(dateLabel(x.date))}</span><button class="text-link" data-action="w13-del-date" data-i="${i}" aria-label="Quitar fecha ${esc(x.label)}">Quitar</button></li>`).join('');
    const rel = destination(p.dest) ? related(destination(p.dest), [p.dest]) : [];
    return `<section class="panel w13-tracker" id="tracker" data-plan="${esc(p.id)}"><div class="section-heading" style="margin-top:0"><div><div class="eyebrow">TU VIAJE · ${esc(statusName(t.status).toUpperCase())}</div><h2>Presupuesto y ahorro</h2></div></div>
      ${c ? `<div class="budget-cards"><div class="budget-card"><small>Presupuesto total</small><strong>${money(c.total)}</strong></div><div class="budget-card"><small>Dinero ahorrado</small><strong>${money(c.saved)}</strong></div><div class="budget-card"><small>Dinero pendiente</small><strong>${money(c.pending)}</strong></div></div>${bar(c)}<p class="w13-msg"><strong>${esc(fmtPct(c.pct))} %</strong> · ${esc(savingMessage(c))}</p>` : '<p class="notice yellow">Ingresa un presupuesto mayor que cero para calcular tu progreso.</p>'}
      <form id="w13-trip-form" data-plan="${esc(p.id)}" class="form-grid" novalidate>
        <div class="field"><label for="w13-total">Presupuesto total (S/)</label><input id="w13-total" name="total" type="number" inputmode="decimal" min="1" step="0.01" value="${esc(t.total)}"></div>
        <div class="field"><label for="w13-saved">Dinero ahorrado (S/)</label><input id="w13-saved" name="saved" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(t.saved)}"></div>
        <div class="field"><label for="w13-status">Estado del viaje</label><select id="w13-status" name="status">${STATUSES.map(([k, l]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field"><label for="w13-start">Fecha de inicio del viaje</label><input id="w13-start" name="start" type="date" value="${esc(p.date)}"></div>
        <div class="field wide"><button class="button" type="submit">Guardar cambios del viaje</button> <span id="w13-trip-status" role="status"></span></div>
      </form>
      ${p.surprise && state.profile ? '<p class="storage-note">Al guardar un viaje sorpresa como completado después de su última jornada, se incorpora a tu pasaporte con un sello permanente y un crédito de demostración.</p>' : ''}<h3>Fechas importantes</h3>${dates ? `<ul class="w13-places">${dates}</ul>` : '<p class="muted">Aún no registras fechas (pago de pasajes, reservas, documentos…).</p>'}
      <form id="w13-date-form" data-plan="${esc(p.id)}" class="form-grid" novalidate><div class="field"><label for="w13-dlabel">Nombre de la fecha</label><input id="w13-dlabel" name="label" maxlength="60" placeholder="Ej.: Reservar alojamiento"></div><div class="field"><label for="w13-ddate">Fecha</label><input id="w13-ddate" name="date" type="date"></div><div class="field"><button class="button outline" type="submit">Agregar fecha</button></div></form>
      ${rel.length ? `<h3>Relacionado con este viaje</h3><div class="w13-minis">${rel.map(d => mini(d, 'También te puede gustar')).join('')}</div>` : ''}
      <p class="storage-note">Tus datos se guardan en este navegador. Los recordatorios aparecen dentro de MYSTIGO al abrir la app; no se envían correos ni notificaciones externas.</p></section>`;
  }
  function enhanceSavedPlans() {
    $$('.saved-plan').forEach(el => {
      const href = el.querySelector('a[href^="#plan/"]')?.getAttribute('href') || '';
      const p = state.plans.find(x => '#plan/' + encodeURIComponent(x.id) === href);
      if (!p || el.querySelector('.w13-mini-progress')) return;
      const t = tripOf(p), c = calc(t);
      el.firstElementChild?.insertAdjacentHTML('beforeend', `<div class="w13-mini-progress"><span class="pill">${esc(statusName(t.status))}</span>${c ? ` ${bar(c)}<small>${fmtPct(c.pct)} % ahorrado · pendiente ${money(c.pending)}</small>` : ''}</div>`);
    });
  }

  // ---------- recordatorios dentro de la app ----------
  const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  function reminders() {
    const out = [], t0 = today(), trips = me().trips;
    for (const p of state.plans) {
      const t = tripOf(p), d = destination(p.dest), name = d?.name || 'tu viaje';
      if (t.status === 'done') continue;
      for (const x of t.dates) {
        const n = daysBetween(t0, x.date);
        if (n >= 0 && n <= 7) out.push({n, text: n === 0 ? `Hoy: ${x.label} (${name})` : `En ${n} ${n === 1 ? 'día' : 'días'}: ${x.label} (${name})`, href:'#plan/' + encodeURIComponent(p.id)});
      }
      const start = daysBetween(t0, p.date), c = calc(t);
      if (start >= 0 && start <= 30 && c && c.pending > 0) out.push({n:start, text:`Tu viaje a ${name} empieza en ${start} ${start === 1 ? 'día' : 'días'} y aún faltan ${money(c.pending)} por ahorrar.`, href:'#plan/' + encodeURIComponent(p.id)});
      const upd = trips[p.id]?.updated;
      if (c && c.pct < 100 && upd && (Date.now() - new Date(upd)) / 864e5 >= 14) out.push({n:99, text:`Actualiza tu ahorro para ${name}: no lo registras hace 2 semanas.`, href:'#plan/' + encodeURIComponent(p.id)});
    }
    return out.sort((a, b) => a.n - b.n).slice(0, 5);
  }
  function remindersPanel() {
    const r = reminders();
    if (!r.length) return '';
    return `<section class="panel w13-reminders" aria-label="Recordatorios"><h2>Recordatorios de tus viajes</h2><ul class="w13-places">${r.map(x => `<li><a href="${esc(x.href)}">${esc(x.text)}</a></li>`).join('')}</ul></section>`;
  }

  // ---------- integración con las pantallas existentes ----------
  const priorHome = home;
  home = () => {
    const html = priorHome();
    const marker = '<section class="panel automatic-explanation">';
    const block = referralBanner() + remindersPanel() + discoverSection();
    return html.includes('class="panel discovery-campaign"') ? html.replace(/(<section class="panel discovery-campaign">[\s\S]*?<\/section>)/, '$1' + block) : html.replace(marker, block + marker);
  };
  const priorProfile = profileView;
  profileView = () => priorProfile() + invitePanel();
  const priorSaved = savedPlans;
  savedPlans = () => remindersPanel() + priorSaved();
  const priorDetails = details;
  details = d => {
    const html = priorDetails(d);
    if (routeInfo().params.get('de') === 'amigo' && !state.profile) {
      return html.replace('</section>', '</section>' + `<section class="panel invitation"><h2>¿Quieres tu propio viaje?</h2><p>Regístrate y organiza un viaje personalizado según tus gustos y presupuesto.</p><a class="button" href="#registro?modo=nuevo">Registrarme y organizar mi viaje</a></section>`);
    }
    return html;
  };
  const priorEnhance = renderEnhancements;
  renderEnhancements = () => {
    priorEnhance();
    resolveAttribution();
    const {page, id} = routeInfo();
    if (page === 'itinerarios') enhanceSavedPlans();
    if (page === 'plan' && currentPlan && findPlan(id) && !$('#tracker') && $('.plan-header')) {
      const anchor = $('.budget-cards') || $('.plan-header');
      anchor.insertAdjacentHTML('afterend', trackerPanel(currentPlan));
    }
  };

  // ---------- eventos reales de uso ----------
  let before = [];
  document.addEventListener('click', e => { if (e.target.closest('[data-action="favorite"]')) before = [...state.favorites]; }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-action="favorite"]');
    if (b && state.favorites.includes(b.dataset.id) && !before.includes(b.dataset.id)) metrics('favorite_add', {item_id:b.dataset.id});
  });
  const priorSaveCurrent = saveCurrent;
  saveCurrent = function (show = true) {
    const isNew = currentPlan && !state.plans.some(p => p.id === currentPlan.id);
    const saved = priorSaveCurrent(show);
    if (isNew && currentPlan && state.plans.some(p => p.id === currentPlan.id)) metrics('plan_created', {item_id:currentPlan.id});
    return saved;
  };

  // ---------- acciones ----------
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const a = b.dataset.action;
    if (a === 'w13-copy-invite') {
      const link = inviteLink('enlace');
      try { await navigator.clipboard.writeText(link); toast('Enlace copiado. Ya puedes enviarlo.'); }
      catch { const i = $('[data-w13-link]'); i?.focus(); i?.select(); toast('Copia el enlace del campo y envíalo.'); return; }
      registerShare('enlace'); refreshInvite();
    } else if (a === 'w13-wa-invite') {
      registerShare('whatsapp'); setTimeout(refreshInvite, 0);
    } else if (a === 'w13-unplace') {
      const i = state.selected.indexOf(b.dataset.key);
      if (i >= 0) { state.selected.splice(i, 1); persist(); toast('Lugar retirado de tu selección.'); render(); }
    } else if (a === 'w13-save-first') {
      saveCurrent(true); render();
    } else if (a === 'w13-del-date') {
      const p = currentPlan, t = tripOf(p); t.dates.splice(Number(b.dataset.i), 1); storeTrip(p, t); render();
    }
  });
  function refreshInvite() { const el = $('#invita'); if (el) el.outerHTML = invitePanel(); }
  function storeTrip(p, t) {
    const trips = me().trips, old = trips[p.id];
    trips[p.id] = {...t, updated:new Date().toISOString()};
    if (!save()) {
      if (old) trips[p.id] = old; else delete trips[p.id];
      toast('No se pudo guardar el viaje en este navegador.'); return false;
    }
    metrics('trip_updated', {item_id:p.id}); return true;
  }

  document.addEventListener('change', e => {
    const s = e.target.closest('[data-w13-compare]');
    if (!s) return;
    const ids = $$('[data-w13-compare]').map(x => x.value).filter(Boolean);
    compare = [...new Set(ids)];
    if (compare.length >= 2) metrics('compare_destinations', {item_id:compare.join('+').slice(0, 60)});
    const sec = $('#comparador'); if (sec) sec.outerHTML = comparator();
  });

  document.addEventListener('submit', e => {
    const f = e.target;
    if (f.id !== 'w13-trip-form' && f.id !== 'w13-date-form') return;
    e.preventDefault();
    const p = state.plans.find(x => x.id === f.dataset.plan);
    if (!p) { toast('Guarda el itinerario para actualizar tu viaje.'); return; }
    const data = new FormData(f), status = $('#w13-trip-status');
    const say = m => { if (status) status.textContent = m; toast(m); };
    if (f.id === 'w13-date-form') {
      const label = String(data.get('label') || '').trim(), date = String(data.get('date') || '');
      if (!label || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + 'T12:00:00'))) { toast('Escribe un nombre y elige una fecha válida.'); return; }
      const t = tripOf(p);
      if (t.dates.some(x => x.label.toLowerCase() === label.toLowerCase() && x.date === date)) { toast('Esa fecha ya está registrada.'); return; }
      if (t.dates.length >= 20) { toast('Puedes registrar hasta 20 fechas por viaje.'); return; }
      t.dates.push({label:label.slice(0, 60), date}); t.dates.sort((x, y) => x.date.localeCompare(y.date));
      storeTrip(p, t); render(); toast('Fecha importante guardada.'); return;
    }
    const total = num(String(data.get('total'))), saved = num(String(data.get('saved'))), start = String(data.get('start') || ''), st = String(data.get('status'));
    if (!Number.isFinite(total)) return say('Escribe un presupuesto total válido.');
    if (total <= 0) return say('El presupuesto total debe ser mayor que cero.');
    if (total > 1e9) return say('El presupuesto total es demasiado alto.');
    if (!Number.isFinite(saved)) return say('Escribe el dinero ahorrado (puede ser 0).');
    if (saved < 0) return say('El dinero ahorrado no puede ser negativo.');
    if (saved > 1e9) return say('El dinero ahorrado es demasiado alto.');
    if (!STATUSES.some(x => x[0] === st)) return say('Elige un estado válido.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || isNaN(new Date(start + 'T12:00:00'))) return say('Elige una fecha de inicio válida.');
    const t = tripOf(p);
    const issue = window.MystigoRewards?.checkCompletion(p, t, st, start);
    if (issue) return say(issue);
    const stamp = t.stamp || (st === 'done' && p.surprise && state.profile?.id
      ? {dest:p.dest, end:datePlus(start, p.days.length - 1)} : null);
    if (!storeTrip(p, {...t, ...(stamp ? {stamp} : {}), total:Math.round(total * 100) / 100, saved:Math.round(saved * 100) / 100, status:st})) return;
    if (stamp && !p.rewardOwner) { p.rewardOwner = uid(); persist(); }
    if (start !== p.date) { p.date = start; if (currentPlan?.id === p.id) currentPlan.date = start; persist(); }
    render(); toast('Viaje actualizado.');
  });

  // Expone utilidades de prueba y de lectura para el panel (solo conteos, sin datos personales).
  function preserveCompletedTrips() {
    if (!state.profile?.id) return;
    let changed = false;
    const trips = me().trips;
    for (const p of state.plans) {
      const t = trips[p.id];
      if (!p.surprise || (p.rewardOwner && p.rewardOwner !== uid()) || t?.status !== 'done' || t.stamp) continue;
      const end = datePlus(p.date, p.days.length - 1);
      if (travelDayNumber(end) !== null && end <= today()) { t.stamp = {dest:p.dest, end}; changed = true; }
    }
    if (changed) save();
  }
  window.MystigoW13 = {preserveCompletedTrips, codeFor, calc, savingMessage, inviteLink, reminders,
    traveler:me, reload() { db = read(); },
    reset() { db = {users:{}, ref:null}; localStorage.removeItem(STORE); }
  };
  window.addEventListener('storage', e => { if (e.key === STORE || e.key === null) db = read(); });
  resolveAttribution();
  render();
})();

'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const NONE = 'Sin datos registrados', NA = 'No disponible';
  const fmt = new Intl.NumberFormat('es-PE');
  const elmrKey = 'mystigo.growth.elmr.v2';
  function read(key,fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function element(tag, text, css) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (css) node.className=css;
    return node;
  }
  const events = (() => { const v = read('mystigo.events.v2', []); return Array.isArray(v) ? v : []; })();
  const app = read('mystigo.v1', {}) || {};
  const profiles = Array.isArray(app.streakProfiles) ? app.streakProfiles : [];
  const DAY = 864e5;
  let period = 'week';

  const cfg = {
    week: {label:'Últimos 7 días', days:7, buckets:7, unit:'day'},
    month: {label:'Últimos 30 días', days:30, buckets:30, unit:'day'},
    year: {label:'Últimos 12 meses', days:365, buckets:12, unit:'month'}
  };
  const startOfDay = d => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
  function range(p) {
    const end = new Date(); end.setHours(23,59,59,999);
    let start;
    if (cfg[p].unit === 'month') { start = new Date(end.getFullYear(), end.getMonth() - 11, 1); }
    else { start = startOfDay(new Date(end.getTime() - (cfg[p].days - 1) * DAY)); }
    return [start, end];
  }
  const inRange = (e, [s, t]) => { const d = new Date(e.at); return d >= s && d <= t; };
  const count = (list, type, pred = () => true) => list.filter(e => e.t === type && pred(e)).length;
  const distinct = (list, key) => new Set(list.map(e => e[key])).size;

  function indicators(list) {
    const week = events.filter(e => inRange(e, [startOfDay(new Date(Date.now() - 6 * DAY)), new Date()]));
    const month = events.filter(e => inRange(e, [startOfDay(new Date(Date.now() - 29 * DAY)), new Date()]));
    const named = list.filter(e => e.u !== 'visitante');
    const days = {};
    for (const e of named) (days[e.u] ||= new Set()).add(e.at.slice(0, 10));
    const shares = list.filter(e => e.t === 'share'), invites = count(list, 'invite_shared') + shares.length;
    const views = count(list, 'page_view');
    return {
      stages: [
        ['Adquisición', [
          ['Vistas de pantalla (este navegador)', views || null],
          ['Clics para registrarse', count(list,'register_click') || null],
          ['Aperturas de invitaciones (este navegador)', count(list,'referral_open') || null, 'Las aperturas en otros dispositivos: ' + NA + ' (requiere almacenamiento compartido).'],
          ['Porcentaje de conversión de visitantes a registrados', NA, 'Requiere contar visitantes de todos los dispositivos.']
        ]],
        ['Activación', [
          ['Usuarios que guardaron sus preferencias', distinct(list.filter(e => e.t === 'preferences_saved'), 'u') || null],
          ['Destinos consultados', count(list,'destination_view') || null],
          ['Itinerarios creados', count(list,'plan_created') || null],
          ['Búsquedas en el catálogo', count(list,'catalog_search') || null],
          ['Comparaciones de destinos', count(list,'compare_destinations') || null]
        ]],
        ['Retención', [
          ['Usuarios activos', distinct(named, 'u') || null],
          ['Usuarios recurrentes (2 o más días)', Object.values(days).filter(s => s.size >= 2).length || null],
          ['Destinos favoritos guardados', count(list,'favorite_add') || null],
          ['Actualizaciones de viajes y ahorro', count(list,'trip_updated') || null]
        ]],
        ['Referencia', [
          ['Invitaciones compartidas', invites || null],
          ['Viajes compartidos (destinos e itinerarios)', shares.length || null],
          ['Usuarios registrados mediante invitaciones (este navegador)', count(list,'referral_signup') || null, 'Total global: ' + NA + '.'],
          ['Clics en «Compartir mi destino»', count(list,'share_click') || null]
        ]],
        ['Conversión', [
          ['Total de usuarios registrados (perfiles en este navegador)', profiles.length || null],
          ['Nuevos usuarios en 7 días', count(week,'sign_up') || null],
          ['Nuevos usuarios en 30 días', count(month,'sign_up') || null],
          ['Registros completados en el periodo', count(list,'sign_up') || null]
        ]],
        ['ELMR', [
          ['Reproducciones del adelanto', count(list,'elmr_video_play') || null],
          ['Consultas sobre la recomendación', count(list,'elmr_logic_open') || null],
          ['Visitas a promociones', count(list,'elmr_offer_visit') || null],
          ['Clics hacia servicios de reserva', count(list,'elmr_booking_visit') || null]
        ]]
      ],
      invites, shares
    };
  }
  function draw(list) {
    const data = indicators(list), root = $('metrics');
    root.replaceChildren();
    for (const [name, entries] of data.stages) {
      const group = element('section', undefined, 'metric-stage');
      group.append(element('h3', name));
      const dl = element('dl');
      for (const [label, value, note] of entries) {
        const tile = element('div');
        const dd = element('dd', value === NA ? NA : Number.isFinite(value) ? fmt.format(value) : NONE);
        if (value === NA) dd.className = 'na';
        tile.append(element('dt', label), dd);
        if (note) tile.append(element('small', note));
        dl.append(tile);
      }
      group.append(dl); root.append(group);
    }
    return data;
  }
  function drawChart(list) {
    const [start] = range(period), unit = cfg[period].unit, n = cfg[period].buckets, buckets = Array(n).fill(0), labels = [];
    for (let i = 0; i < n; i++) {
      const d = unit === 'month' ? new Date(start.getFullYear(), start.getMonth() + i, 1) : new Date(start.getTime() + i * DAY);
      labels.push(unit === 'month' ? d.toLocaleDateString('es-PE', {month:'short', year:'2-digit'}) : d.toLocaleDateString('es-PE', {day:'numeric', month:'short'}));
    }
    for (const e of list) {
      if (!['sign_up','invite_shared','share','plan_created','favorite_add','trip_updated','referral_signup'].includes(e.t)) continue;
      const d = new Date(e.at);
      const i = unit === 'month' ? (d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth() : Math.floor((startOfDay(d) - start) / DAY);
      if (i >= 0 && i < n) buckets[i]++;
    }
    const max = Math.max(...buckets), chart = $('growth-chart');
    chart.replaceChildren();
    $('chart-caption').textContent = max ? 'Acciones de crecimiento por ' + (unit === 'month' ? 'mes' : 'día') + ' (registros, invitaciones, compartidos, itinerarios, favoritos y actualizaciones de viaje).' : NONE + ' en este periodo.';
    buckets.forEach((v, i) => { const bar = element('div'); bar.style.height = max ? Math.max(2, v / max * 100) + '%' : '2px'; bar.title = labels[i] + ': ' + v; chart.append(bar); });
    $('chart-from').textContent = labels[0]; $('chart-to').textContent = labels[n - 1];
  }
  function popular(list) {
    const counts = {};
    for (const e of list) if (e.t === 'destination_view' || e.t === 'favorite_add') counts[e.i] = (counts[e.i] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const ol = $('popular'); ol.replaceChildren();
    if (!top.length) { ol.append(element('li', NONE)); return top; }
    for (const [id, n] of top) ol.append(element('li', labelOf(id) + ' · ' + n + (n === 1 ? ' interacción' : ' interacciones')));
    return top;
  }
  const labelOf = id => {
    const d = typeof MYSTIGO_DESTINATIONS !== 'undefined' && MYSTIGO_DESTINATIONS.find(x => x.id === id);
    if (d) return d.name;
    const s = String(id).replace(/^world-/, '').replace(/-/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  function opportunities(list, data, top) {
    const out = [], c = t => count(list, t);
    const methods = {};
    for (const e of list) if ((e.t === 'share' || e.t === 'invite_shared') && e.m) methods[e.m] = (methods[e.m] || 0) + 1;
    const bestMethod = Object.entries(methods).sort((a, b) => b[1] - a[1])[0];
    out.push(['Estrategias con mejores resultados', bestMethod ? `El canal más usado para compartir es «${bestMethod[0]}» (${bestMethod[1]} acciones). Refuerza ese canal con mensajes y botones visibles.` : NONE + '.']);
    out.push(['Destinos con mayor interés', top.length ? `${labelOf(top[0][0])} lidera con ${top[0][1]} interacciones. Priorízalo en las campañas y en «Descubre y comparte».` : NONE + '.']);
    const funnel = [['vistas', c('page_view')], ['clics para registrarse', c('register_click')], ['registros', c('sign_up')], ['preferencias guardadas', c('preferences_saved')], ['itinerarios creados', c('plan_created')]];
    let drop = null;
    for (let i = 1; i < funnel.length; i++) if (funnel[i - 1][1] > 0 && (!drop || funnel[i][1] / funnel[i - 1][1] < drop.r)) drop = {from:funnel[i - 1], to:funnel[i], r:funnel[i][1] / funnel[i - 1][1]};
    out.push(['Etapas donde disminuye la participación', drop && drop.r < 1 ? `Entre «${drop.from[0]}» (${drop.from[1]}) y «${drop.to[0]}» (${drop.to[1]}) se pierde la mayor parte de la participación registrada.` : NONE + ' suficientes para comparar etapas.']);
    out.push(['Rendimiento de las invitaciones', data.invites ? `${data.invites} invitaciones compartidas. Aperturas y registros de otros dispositivos: ${NA} (requiere almacenamiento compartido). No se estiman cifras.` : NONE + '.']);
    const clicks = c('register_click'), regs = c('sign_up');
    out.push(['Oportunidades para mejorar la conversión', clicks > regs ? `${clicks - regs} clics para registrarse no terminaron en un registro. Simplifica el formulario de perfil.` : clicks ? 'Los clics para registrarse terminan en registros. Aumenta las visitas desde TikTok y enlaces compartidos.' : NONE + '.']);
    const plans = c('plan_created'), upd = c('trip_updated');
    out.push(['Oportunidades para mejorar la retención', plans > 0 && upd === 0 ? `Hay ${plans} itinerarios guardados y ninguna actualización de ahorro. Recuerda registrar el ahorro en «Mis viajes».` : upd ? `Se registraron ${upd} actualizaciones de viajes. Mantén los recordatorios dentro de la app.` : NONE + '.']);
    const tips = [];
    if (!data.invites) tips.push('anima a los usuarios a compartir su código de invitación');
    if (!c('favorite_add')) tips.push('destaca el botón de favoritos en las tarjetas');
    if (!c('compare_destinations')) tips.push('promueve el comparador de destinos');
    out.push(['Recomendaciones para optimizar el crecimiento', tips.length ? 'Siguiente paso: ' + tips.join('; ') + '.' : 'Los flujos principales ya registran actividad. Para medir crecimiento global se necesita almacenamiento compartido.']);
    const root = $('opportunities'); root.replaceChildren();
    for (const [h, p] of out) { const a = element('article'); a.append(element('h3', h), element('p', p)); root.append(a); }
  }
  function refresh() {
    const list = events.filter(e => inRange(e, range(period)));
    $('report-status').textContent = events.length ? cfg[period].label + ' · ' + fmt.format(list.length) + ' eventos en este navegador.' : NONE + ': aún no hay eventos en este navegador.';
    const data = draw(list); drawChart(list); const top = popular(list); opportunities(list, data, top);
  }
  document.querySelectorAll('[data-period]').forEach(b => b.addEventListener('click', () => {
    period = b.dataset.period;
    document.querySelectorAll('[data-period]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    refresh();
  }));
  function addRow(data={},focus=false) {
    const row=element('fieldset',undefined,'elmr-row');
    row.append(element('legend','Componente del curso'));
    for(const [key,label] of [['component','Nombre según el material'],['action','Acción en MYSTIGO'],['measure','Medición indicada']]){
      const field=element('label',label,'field');
      const input=element(key==='component'?'input':'textarea');
      input.name=key; input.maxLength=key==='component'?160:600; input.required=key==='component';
      input.value=typeof data[key]==='string'?data[key]:'';
      field.append(input);row.append(field);
    }
    const remove=element('button','Quitar componente','text-link');remove.type='button';
    remove.addEventListener('click',()=>{row.remove();$('elmr-status').textContent='Cambio pendiente de guardar.';});
    row.append(remove);$('elmr-rows').append(row);
    if(focus){row.querySelector('input').focus();$('elmr-status').textContent='Cambio pendiente de guardar.';}
  }
  const course=[
    {component:'Emoción',action:'Ver el adelanto de viajes sorpresa desde Inicio.',measure:'Reproducciones del video (elmr_video_play).'},
    {component:'Lógica',action:'Consultar por qué una propuesta encaja con los gustos y el presupuesto del grupo.',measure:'Aperturas de la explicación (elmr_logic_open).'},
    {component:'Motivación',action:'Explorar recomendaciones y consultar promociones publicadas por los operadores en Y tú qué planes.',measure:'Visitas a las promociones (elmr_offer_visit).'},
    {component:'Recompensa',action:'Abrir el itinerario y consultar hoteles, restaurantes y tours en el destino.',measure:'Clics hacia servicios de reserva (elmr_booking_visit).'}
  ];
  const oldDraft=read('mystigo.growth.elmr',[]);
  const legacyRows=Array.isArray(oldDraft)?oldDraft.filter(row=>typeof row?.component==='string'):[];
  const savedNames=new Set(legacyRows.map(row=>row.component.trim().toLocaleLowerCase('es')));
  const firstEdition=[...legacyRows,...course.filter(row=>!savedNames.has(row.component.toLocaleLowerCase('es')))];
  const rows=read(elmrKey,firstEdition);
  if(Array.isArray(rows))rows.filter(row=>row&&typeof row==='object').forEach(row=>addRow(row));
  $('elmr-status').textContent=$('elmr-rows').children.length?'Modelo del curso disponible para editar.':'Agrega un componente para guardar tu configuración.';
  $('elmr-add').addEventListener('click',()=>addRow({},true));
  $('elmr-form').addEventListener('submit',e=>{
    e.preventDefault();
    const values=Array.from($('elmr-rows').children,row=>Object.fromEntries(Array.from(row.querySelectorAll('input,textarea'),el=>[el.name,el.value.trim()])));
    if(values.some(row=>!row.component)){$('elmr-status').textContent='Escribe el nombre del componente.';return;}
    try {localStorage.setItem(elmrKey,JSON.stringify(values));$('elmr-status').textContent=values.length?'ELMR guardado en este navegador.':'Agrega un componente para guardar tu configuración.';}
    catch {$('elmr-status').textContent='El navegador no permitió guardar el borrador.';}
  });
  refresh();
})();

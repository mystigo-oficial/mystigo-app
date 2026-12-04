'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const empty = 'Sin datos registrados';
  const fmt = new Intl.NumberFormat('es-PE');
  const settingsKey = 'mystigo.growth.settings';
  const elmrKey = 'mystigo.growth.elmr.v2';
  function read(key,fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  const deployed = window.MYSTIGO_GROWTH || {};
  let settings = {...deployed,...read(settingsKey,{})};
  let token = '', request = 0, identity, script;
  const oauthScope = 'https://www.googleapis.com/auth/analytics.readonly';
  const stages = [
    ['Adquisición', [['Vistas de pantalla','page_view'],['Clics para registrarse','register_click']]],
    ['Activación', [['Usuarios que guardaron sus preferencias','activated'],['Búsquedas en el catálogo','catalog_search'],['Solicitudes de descubrir un destino','discovery_start'],['Fichas de destino vistas','destination_view']]],
    ['Retención', [['Usuarios recurrentes','returning']]],
    ['Referencia', [['Clics en «Compartir mi destino»','share_click'],['Acciones de compartir','share'],['Aperturas de invitaciones','referral_open']]],
    ['Conversión', [['Registros completados','sign_up']]],
    ['ELMR', [['Reproducciones del adelanto','elmr_video_play'],['Consultas sobre la recomendación','elmr_logic_open'],['Visitas a promociones','elmr_offer_visit'],['Consultas de servicios de reserva','elmr_booking_visit']]]
  ];
  function element(tag, text, css) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (css) node.className=css;
    return node;
  }
  function draw(values={}) {
    const root=$('metrics');
    root.replaceChildren();
    for (const [name, entries] of stages) {
      const group=element('section',undefined,'metric-stage');
      group.append(element('h3',name));
      const list=element('dl');
      for (const [label,key] of entries) {
        const tile=element('div');
        tile.append(element('dt',label),element('dd',Number.isFinite(values[key])?fmt.format(values[key]):empty));
        list.append(tile);
      }
      group.append(list); root.append(group);
    }
  }
  function editableSettings() {
    return {...deployed,measurementId:$('measurement').value.trim(),propertyId:$('property').value.trim(),oauthClientId:$('oauth').value.trim()};
  }
  function ready() {
    return /^\d+$/.test(settings.propertyId) && /^[a-z0-9.-]+\.apps\.googleusercontent\.com$/i.test(settings.oauthClientId);
  }
  function stopSession() {
    request++; token=''; identity=null; draw();
    $('disconnect').hidden=true; $('connect').disabled=!ready();
    $('connect').textContent='Conectar con Google Analytics';
    $('report-status').textContent=ready()?'Inicia sesión en Google para consultar la propiedad.':'Pendiente de configurar la propiedad GA4 y el cliente OAuth de lectura.';
  }
  // Loading GIS separately keeps all visitor pages independent of the reporting login.
  function loadIdentity() {
    if (!ready() || script) return;
    script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';
    script.async=true;
    script.onload=()=>{ if(ready()) $('connect').disabled=false; };
    script.onerror=()=>{script.remove();script=null;$('report-status').textContent='No se pudo cargar el acceso de Google. Pulsa Conectar para reintentar.';};
    document.head.append(script);
  }
  function filter(name,value) {
    return {filter:{fieldName:name,stringFilter:{matchType:'EXACT',value}}};
  }
  async function runReport(body,accessToken) {
    const property=settings.propertyId;
    const response=await fetch('https://analyticsdata.googleapis.com/v1beta/properties/'+property+':runReport',{
      method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
      body:JSON.stringify({dateRanges:[{startDate:'27daysAgo',endDate:'today'}],...body})
    });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }
  async function refresh() {
    const sequence=++request;
    draw(); $('report-status').textContent='Consultando Google Analytics…'; $('connect').disabled=true;
    const appFilter={filter:{fieldName:'pageLocation',stringFilter:{matchType:'BEGINS_WITH',value:new URL('./',location.href).href}}};
    const combined=f=>({andGroup:{expressions:[appFilter,f]}});
    try {
      const [events,retention]=await Promise.all([
        runReport({dimensions:[{name:'eventName'}],metrics:[{name:'eventCount'},{name:'totalUsers'}],dimensionFilter:appFilter,limit:'1000'},token),
        runReport({metrics:[{name:'totalUsers'}],dimensionFilter:combined(filter('newVsReturning','returning'))},token)
      ]);
      if(sequence!==request)return;
      const values={};
      for(const row of events.rows||[]) {
        const name=row.dimensionValues[0].value;
        values[name]=Number(row.metricValues[0].value);
        if(name==='preferences_saved')values.activated=Number(row.metricValues[1].value);
      }
      if(retention.rows?.length && Number(retention.rows[0].metricValues[0].value)>0)values.returning=Number(retention.rows[0].metricValues[0].value);
      draw(values);
      $('report-status').textContent=Object.keys(values).length?'Informe actualizado · últimos 28 días.':'Google Analytics aún no devuelve actividad para este sitio en el período.';
    } catch(err) {
      if(sequence!==request)return;
      if(err.message==='401')stopSession();
      $('report-status').textContent=err.message==='401'?'La sesión caducó. Vuelve a conectar.':err.message==='403'?'Google no autorizó el informe. Revisa el acceso de lectura a la propiedad y la activación de Google Analytics Data API.':'No se pudo consultar el informe. Revisa la propiedad y la conexión.';
    } finally {
      if(sequence===request){$('connect').disabled=false;$('connect').textContent=token?'Actualizar informe':'Conectar con Google Analytics';}
    }
  }
  $('connect').addEventListener('click',()=>{
    if(token){refresh();return;}
    const googleAuth=window.google?.accounts?.oauth2;
    if(!googleAuth){loadIdentity();$('report-status').textContent='Esperando la conexión con Google. Vuelve a pulsar Conectar.';return;}
    const generation=request;
    identity=googleAuth.initTokenClient({client_id:settings.oauthClientId,scope:oauthScope,
      callback:response=>{
        if(generation!==request)return;
        if(!response.access_token){$('report-status').textContent='Google no autorizó la consulta.';return;}
        token=response.access_token; $('disconnect').hidden=false;refresh();
      },
      error_callback:()=>{if(generation===request)$('report-status').textContent='Se cerró el acceso de Google. Puedes conectar cuando quieras.';}
    });
    identity.requestAccessToken();
  });
  $('disconnect').addEventListener('click',stopSession);
  $('measurement').value=settings.measurementId||'';
  $('property').value=settings.propertyId||'';
  $('oauth').value=settings.oauthClientId||'';
  $('settings-form').addEventListener('submit',e=>{
    e.preventDefault();settings=editableSettings();stopSession();loadIdentity();
    try {localStorage.setItem(settingsKey,JSON.stringify(settings));$('settings-status').textContent='Ajustes del panel guardados en este navegador.';}
    catch {$('settings-status').textContent='Ajustes aplicados únicamente a esta sesión.';}
  });
  $('export-settings').addEventListener('click',()=>{
    if(!$('settings-form').reportValidity())return;
    const content='window.MYSTIGO_GROWTH = Object.freeze('+JSON.stringify(editableSettings(),null,2)+');\n';
    const url=URL.createObjectURL(new Blob([content],{type:'text/javascript'}));
    const link=element('a'); link.href=url;link.download='growth-config.js';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  });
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
  stopSession();loadIdentity();
})();

'use strict';
// Pruebas de la Semana 13 en un navegador real (Playwright + servidor estático local).
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {chromium} = require('playwright');
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.mp4':'video/mp4','.webp':'image/webp'};
const server = http.createServer((req, res) => {
  const f = path.join(__dirname, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
  fs.readFile(f, (e, b) => e ? (res.writeHead(404), res.end()) : (res.writeHead(200, {'content-type': types[path.extname(f)] || 'application/octet-stream'}), res.end(b)));
});
let passed = 0;
const ok = (c, m) => { assert(c, m); passed++; console.log('✓', m); };
(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port + '/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({viewport:{width:1280,height:900}, permissions:['clipboard-read','clipboard-write']});
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base);
  await page.waitForSelector('#descubre');
  ok(await page.locator('#descubre .w13-card').count() === 6, 'Descubre y comparte muestra 6 tarjetas');
  ok(await page.locator('.discovery-campaign').count() === 1, 'Se conserva la campaña de la Semana 12');
  ok(await page.locator('#descubre .w13-card img').first().evaluate(i => i.complete && i.naturalWidth > 0), 'Las fotografías cargan');
  // compartir destino
  await page.locator('#descubre [data-action="open-share"]').first().click();
  ok(await page.locator('#modal [data-channel="whatsapp"]').count() === 1 && await page.locator('#modal [data-channel="x"]').count() === 1, 'Modal con WhatsApp y X');
  ok((await page.locator('#modal .share-link input').inputValue()).includes('#destino/'), 'Enlace compartido apunta al destino');
  await page.locator('[data-action="close-modal"]').click();
  // sin perfil: invitación pide crear perfil
  await page.goto(base + '#perfil');
  ok(await page.locator('#invita [data-action="register"]').count() === 1, 'Sin perfil: invitación pide crear perfil');
  // crear perfil
  await page.goto(base + '#registro?modo=nuevo');
  await page.fill('input[name="name"]', 'Ana Prueba'); await page.fill('input[name="email"]', 'ana@example.test');
  await page.locator('#profile-form button[type="submit"]').click();
  await page.waitForTimeout(300);
  await page.goto(base + '#perfil');
  const code = await page.locator('.invite-code strong').innerText();
  ok(/^MY-[A-Z0-9]{6}$/.test(code), 'Código personal generado: ' + code);
  const link = await page.locator('[data-w13-link]').inputValue();
  ok(link.includes('ref=' + code), 'Enlace personalizado contiene el código');
  ok(await page.locator('.w13-stats dd').first().innerText() === '0', 'Invitaciones compartidas inicia en 0');
  await page.locator('[data-action="w13-copy-invite"]').click(); await page.waitForTimeout(200);
  ok(await page.locator('.w13-stats dd').first().innerText() === '1', 'Copiar enlace cuenta 1 invitación');
  await page.locator('[data-action="w13-copy-invite"]').click(); await page.waitForTimeout(200);
  ok(await page.locator('.w13-stats dd').first().innerText() === '1', 'Copias repetidas en <60 s no se duplican');
  ok((await page.locator('.w13-stats dd.na').allInnerTexts()).join() === 'No disponible,No disponible', 'Aperturas y registros externos: No disponible');
  // favoritos + comparador
  await page.goto(base + '#explorar'); await page.locator('[data-action="catalog-view"][data-view="destinos"]').first().click(); await page.waitForSelector('[data-action="favorite"]');
  await page.locator('[data-action="favorite"]').nth(0).click(); await page.locator('[data-action="favorite"]').nth(1).click();
  await page.goto(base + '#favoritos');
  ok(await page.locator('.destination-card').count() === 2, 'Favoritos guardados');
  ok(await page.locator('#comparador table').count() === 1, 'Comparador muestra tabla con 2 favoritos');
  const ids = await page.locator('[data-w13-compare="2"] option').evaluateAll(o => o.map(x => x.value).filter(Boolean));
  await page.selectOption('[data-w13-compare="2"]', ids[5]);
  ok(await page.locator('#comparador thead th').count() === 4, 'Comparador admite 3 destinos');
  await page.reload(); await page.goto(base + '#favoritos'); await page.waitForTimeout(200);
  ok(await page.locator('.destination-card').count() === 2, 'Favoritos persisten tras recargar');
  await page.locator('.favorite-button').first().click();
  ok(await page.locator('.destination-card').count() === 1, 'Eliminar favorito');
  // plan (se siembran preferencias para cruzar la pantalla de bienvenida)
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('mystigo.v1')); s.prefs = {...s.prefs, types:['Cultura'], activities:['Cultura'], tripBudget:800, configured:true}; localStorage.setItem('mystigo.v1', JSON.stringify(s)); });
  await page.goto(base + '#inicio'); await page.reload(); await page.goto(base + '#itinerarios');
  await page.locator('[data-action="choose-surprise"]').first().click(); await page.waitForTimeout(400);
  if (await page.locator('[data-action="save-plan"]').count()) { await page.locator('[data-action="save-plan"]').first().click(); await page.waitForTimeout(200); }
  ok(await page.locator('#tracker').count() === 1, 'Panel de ahorro visible en el itinerario');
  const submitTrip = async (total, saved) => { await page.fill('#w13-total', total); await page.fill('#w13-saved', saved); await page.locator('#w13-trip-form button[type=submit]').click(); await page.waitForTimeout(150); };
  await submitTrip('2000', '1400');
  ok((await page.locator('#tracker .w13-msg').innerText()).includes('¡Ya tienes el 70 % de tu presupuesto para viajar! Sigue avanzando con MYSTIGO'), '2000/1400 → 70 % con mensaje');
  ok((await page.locator('#tracker .budget-card strong').allInnerTexts()).join('|') === 'S/ 2,000|S/ 1,400|S/ 600', 'Pendiente S/ 600 calculado');
  ok(await page.locator('#tracker .w13-bar').getAttribute('aria-valuenow') === '70', 'Barra de progreso 70');
  await submitTrip('0', '10'); ok((await page.locator('#toast').innerText()).includes('mayor que cero'), 'Presupuesto 0 rechazado');
  await submitTrip('1000', '-5'); ok((await page.locator('#toast').innerText()).includes('negativo'), 'Monto negativo rechazado');
  await submitTrip('1000', ''); ok((await page.locator('#toast').innerText()).includes('ahorrado'), 'Valor vacío rechazado');
  ok(await page.locator('#tracker .w13-bar').getAttribute('aria-valuenow') === '70', 'Datos inválidos no alteran lo guardado');
  await page.selectOption('#w13-status', 'next'); await page.fill('#w13-total', '2000'); await page.fill('#w13-saved', '1400'); await page.locator('#w13-trip-form button[type=submit]').click(); await page.waitForTimeout(150);
  ok((await page.locator('#tracker .eyebrow').innerText()).includes('PRÓXIMO'), 'Cambio de estado a Próximo');
  // fecha importante y recordatorio
  const soon = new Date(Date.now() + 2 * 864e5); const iso = `${soon.getFullYear()}-${String(soon.getMonth()+1).padStart(2,'0')}-${String(soon.getDate()).padStart(2,'0')}`;
  await page.fill('#w13-dlabel', 'Comprar pasajes'); await page.fill('#w13-ddate', iso); await page.locator('#w13-date-form button[type=submit]').click(); await page.waitForTimeout(150);
  ok(await page.locator('#tracker .w13-places li').count() === 1, 'Fecha importante guardada');
  await page.goto(base + '#inicio'); ok((await page.locator('.w13-reminders').innerText()).includes('Comprar pasajes'), 'Recordatorio en Inicio');
  await page.goto(base + '#itinerarios'); ok((await page.locator('.saved-plan .w13-mini-progress').innerText()).includes('70 %'), 'Mis viajes muestra progreso');
  await page.reload(); await page.goto(base + '#itinerarios'); await page.waitForTimeout(200); ok((await page.locator('.saved-plan .w13-mini-progress').innerText()).includes('Próximo'), 'Viajes persisten tras recargar');
  // separación entre usuarios
  await page.goto(base + '#perfil'); await page.locator('[data-action="leave-streak-profile"]').first().click(); await page.waitForTimeout(300);
  await page.goto(base + '#registro?modo=nuevo');
  await page.fill('input[name="name"]', 'Beto Prueba'); await page.fill('input[name="email"]', 'beto@example.test');
  await page.locator('#profile-form button[type="submit"]').click(); await page.waitForTimeout(300);
  await page.goto(base + '#perfil');
  const code2 = await page.locator('.invite-code strong').innerText();
  ok(code2 !== code, 'Segundo perfil con otro código');
  ok(await page.locator('.w13-stats dd').first().innerText() === '0', 'Contadores independientes por usuario');
  await page.goto(base + '#itinerarios'); ok(await page.locator('.saved-plan .w13-mini-progress .w13-bar').count() === 0 || (await page.locator('.saved-plan .w13-mini-progress').innerText()).includes('Planificando'), 'Ahorro del otro usuario no se mezcla');
  ok(!errors.length, 'Sin errores de JavaScript: ' + errors.join(';'));
  // invitación recibida: otra sesión limpia
  const ctx2 = await browser.newContext({viewport:{width:390,height:800}}); const p2 = await ctx2.newPage(); const err2 = [];
  p2.on('pageerror', e => err2.push(e.message));
  await p2.goto(base + '?ref=' + code + '#destino/trujillo?de=amigo');
  ok(await p2.locator('.invitation a[href="#registro?modo=nuevo"]').count() >= 1, 'Destino compartido invita a registrarse');
  await p2.goto(base + '#registro?modo=nuevo'); await p2.goto(base + '#registro?modo=nuevo#');
  await p2.fill('input[name="name"]', 'Carla Invitada'); await p2.fill('input[name="email"]', 'carla@example.test');
  await p2.locator('#profile-form button[type="submit"]').click(); await p2.waitForTimeout(300);
  const w = await p2.evaluate(() => JSON.parse(localStorage.getItem('mystigo.w13.v1')));
  const u = Object.values(w.users).find(x => x.referredBy);
  ok(u && u.referredBy === code, 'Registro atribuido al código del invitador');
  const evs = await p2.evaluate(() => JSON.parse(localStorage.getItem('mystigo.events.v2')));
  ok(evs.filter(e => e.t === 'referral_signup').length === 1, 'referral_signup se registra una sola vez');
  await p2.goto(base + '#perfil'); ok((await p2.locator('.invite-origin').innerText()).includes(code), 'Muestra quién originó la recomendación');
  // autorreferencia: perfil local abre su propio enlace
  const ctx3 = await browser.newContext(); const p3 = await ctx3.newPage();
  await p3.goto(base); await p3.goto(base + '#registro?modo=nuevo'); await p3.fill('input[name="name"]', 'Dani'); await p3.fill('input[name="email"]', 'dani@example.test');
  await p3.locator('#profile-form button[type="submit"]').click(); await p3.waitForTimeout(300);
  await p3.goto(base + '#perfil'); const c3 = await p3.locator('.invite-code strong').innerText();
  await p3.locator('[data-action="leave-streak-profile"]').first().click(); await p3.waitForTimeout(300);
  await p3.goto(base + '?ref=' + c3 + '#inicio'); await p3.goto(base); await p3.goto(base + '#registro?modo=nuevo');
  await p3.fill('input[name="name"]', 'Dani Dos'); await p3.fill('input[name="email"]', 'dani2@example.test');
  await p3.locator('#profile-form button[type="submit"]').click(); await p3.waitForTimeout(300);
  const w3 = await p3.evaluate(() => JSON.parse(localStorage.getItem('mystigo.w13.v1')));
  ok(!Object.values(w3.users).some(x => x.referredBy), 'Autorreferencia no se atribuye');
  // admin
  const adm = await ctx.newPage(); const aerr = []; adm.on('pageerror', e => aerr.push(e.message));
  await adm.goto(base + 'admin.html'); await adm.waitForSelector('#opportunities article');
  const txt = await adm.locator('body').innerText();
  ok(!/Google Analytics|G-[A-Z0-9]{5}/.test(txt.replace('MYSTIGO no utiliza Google Analytics','')) , 'Admin sin Google Analytics');
  ok(await adm.locator('.metric-stage').count() >= 5, 'Admin conserva las cinco etapas');
  ok(txt.includes('No disponible') && txt.includes('Oportunidades de mejora'), 'Admin: No disponible y Oportunidades de mejora');
  const weekChart = await adm.locator('#growth-chart div').count();
  await adm.click('[data-period="month"]'); const monthChart = await adm.locator('#growth-chart div').count();
  await adm.click('[data-period="year"]'); const yearChart = await adm.locator('#growth-chart div').count();
  ok(weekChart === 7 && monthChart === 30 && yearChart === 12, 'Filtros semanal/mensual/anual cambian el gráfico');
  ok(!/@example\.test|Ana Prueba/.test(txt), 'Admin no expone datos personales');
  ok(!aerr.length, 'Admin sin errores JS: ' + aerr.join(';'));
  // móvil
  await page.setViewportSize({width:375,height:800}); await page.goto(base + '#inicio'); await page.waitForSelector('#descubre');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Móvil: sin desbordamiento horizontal en Inicio');
  await page.goto(base + '#favoritos'); ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Móvil: sin desbordamiento en Favoritos');
  ok(!err2.length, 'Sesión de invitado sin errores JS');
  await browser.close(); server.close();
  console.log(`\n${passed} comprobaciones superadas`);
})().catch(e => { console.error(e); process.exit(1); });

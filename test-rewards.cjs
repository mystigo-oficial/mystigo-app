'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {boot} = require('./test-client.cjs');

function browser(search='', stored) {
  const env = boot(stored?.get('mystigo.v1'));
  if (stored) for (const [key,value] of stored) env.storage.set(key,value);
  Object.assign(env.context.location,{origin:'https://example.test',pathname:'/',search,href:'https://example.test/'+search});
  Object.assign(env.context,{URL,TextEncoder});
  env.context.navigator.clipboard={writeText:async()=>{}};
  for (const file of ['week13.js','rewards.js']) env.run(fs.readFileSync(file,'utf8'));
  return env;
}
function profile(env,name) {
  env.context.person=name;
  env.run('state.profile=prepareStreakProfile(person,""); persist(); render()');
}
function plan(env,id) {
  env.context.planId=id;
  env.run(`currentPlan=buildItinerary({dest:'cusco',days:1,people:1,date:today(),budget:4000,style:'Moderado',surprise:true});
    currentPlan.id=planId;currentPlan.rewardOwner=state.profile.id;saveCurrent(false);selectPaymentMethod(planId,'Yape');navigate('solicitud/'+planId);render()`);
}
const runEvent=async (env,type,event)=>{for(const fn of env.events[type]||[])await fn(event);};
function submit(env,form,data) {
  return runEvent(env,'submit',{target:{id:form,dataset:{plan:env.run('currentPlan?.id')},data},preventDefault(){}});
}
const trip=(env,date,status='done')=>submit(env,'w13-trip-form',{status,start:date,total:800,saved:100});
const summary=env=>env.run('profileView()');
async function run(){
  const host=browser();profile(host,'Ana');
  const link=new URL(host.run('window.MystigoW13.inviteLink()'));
  assert(link.searchParams.get('gift'));
  const guest=browser(link.search);profile(guest,'Luis');
  assert.equal(guest.run('window.MystigoW13.traveler().referredBy'),link.searchParams.get('ref'));
  plan(guest,'primer-viaje');
  assert.equal(guest.run('netPlanningFee(currentPlan)'),10);
  assert.match(guest.run('paymentDetails(currentPlan)'),/S\/ 10/);
  await guest.run('window.MystigoRewards.confirm(currentPlan)');
  assert.match(guest.run('decodeURIComponent(requestMail(currentPlan))'),/Servicio de planificación: S\/ 10/);
  assert.match(guest.run('paymentConfirmation(currentPlan)'),/S\/ 10/);
  assert(!summary(guest).includes('id="club-ticket"'));
  await trip(guest,'2099-01-01');
  assert(!summary(guest).includes('id="club-ticket"'));
  await trip(guest,'2025-06-12');
  await trip(guest,'2025-06-12');
  assert.match(summary(guest),/1 viaje sorpresa completado/);
  assert.match(summary(guest),/Primer destino/);
  await runEvent(guest,'click',{target:{closest:s=>s==='[data-action]'?{dataset:{action:'copy-ticket'}}:null}});
  const voucher=guest.els['#club-ticket'].value;
  assert(voucher?.length>100);assert(!voucher.includes(link.searchParams.get('gift')));
  await submit(host,'club-claim',{ticket:voucher.slice(0,-2)+'zz'});
  assert.match(host.els['#toast'].textContent,/debe corresponder/);
  await submit(host,'club-claim',{ticket:voucher});
  assert.match(summary(host),/<strong>1<\/strong><span>crédito disponible/);
  await submit(host,'club-claim',{ticket:voucher});
  assert.match(host.els['#toast'].textContent,/ya se canjeó/);
  const wrong=browser();profile(wrong,'Otro');
  await submit(wrong,'club-claim',{ticket:voucher});
  assert.match(wrong.els['#toast'].textContent,/debe corresponder/);
  plan(host,'reserva-con-credito');
  const select=async(env,k)=>runEvent(env,'change',{target:{value:k,matches:s=>s==='[data-reward-choice]',closest:()=>null}});
  await select(host,'discount');
  assert.equal(host.run('netPlanningFee(currentPlan)'),10);
  await host.run('window.MystigoRewards.confirm(currentPlan)');
  await host.run('window.MystigoRewards.confirm(currentPlan)');
  assert.match(summary(host),/<strong>0<\/strong><span>créditos disponibles/);
  const reopened=browser('',host.storage);
  assert.match(summary(reopened),/<strong>0<\/strong><span>créditos disponibles/);
  assert.equal(reopened.run('netPlanningFee(state.plans[0])'),10);
  plan(guest,'segunda-solicitud');
  assert.equal(guest.run('netPlanningFee(currentPlan)'),15);
  for(const perk of ['hotel','transfer','excursion']){
    await select(guest,perk);assert.equal(guest.run('netPlanningFee(currentPlan)'),15);
    assert.match(guest.run('window.MystigoRewards.orderNote(currentPlan)'),/sujeto a disponibilidad/);
  }
  await guest.run('window.MystigoRewards.confirm(currentPlan)');
  assert.match(guest.run('decodeURIComponent(requestMail(currentPlan))'),/Excursión incluida/);
  const notices=(day,first='null',ds='[]')=>guest.run('window.MystigoRewards.seasonalNotices("'+day+'",'+first+','+ds+')');
  assert(notices('2026-12-20').some(n=>n.key.startsWith('feriado')));
  assert(!notices('2026-06-20').some(n=>n.key.startsWith('feriado')));
  assert(notices('2026-06-09',"{end:'2025-06-12',dest:'cusco'}").some(n=>n.key.startsWith('aniversario')));
  assert(notices('2026-03-01','null',"[{id:'cusco',name:'Cusco',months:[3,4]}]").some(n=>n.key.startsWith('temporada')));
  guest.run("state.notifications=[{id:'temp',owner:'otro',read:false}];");
  assert.equal(guest.run('visibleNotices().length'),0);
  await trip(guest,'2025-06-13');
  assert.match(summary(guest),/2 viajes sorpresa completados/);
  console.log('PASS: dos navegadores, bienvenida, cierre del viaje, sellos y créditos, comprobante, importe de pago y correo, canje único, mejoras y tres tipos de avisos.');
}
run().catch(e=>{console.error(e);process.exitCode=1;});

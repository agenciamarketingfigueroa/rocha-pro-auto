import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {tvSlides,tvPage,tvMarketingSnapshot,tvDispatchDeadline} from './sales-tv.mjs';
import {demoSales} from './sales-core.mjs';

test('TV contains distinct content screens and includes every restock priority across pages',()=>{
  const demo=demoSales('2026-12-02');
  demo.stock=Array.from({length:17},(_,i)=>({key:`DEMO-${i}:`,id:`DEMO-${i}`,title:`Produto ${i}`,quantity:0,status:'active'}));
  const slides=tvSlides(demo,7);
  assert.ok(slides.some(slide=>slide.type==='overview'));assert.ok(slides.some(slide=>slide.type==='history'));assert.ok(slides.some(slide=>slide.type==='products'));assert.ok(slides.some(slide=>slide.type==='stock'));
  const restock=slides.filter(slide=>slide.type==='restock');
  assert.equal(restock.length,3);assert.equal(restock.flatMap(slide=>slide.items).length,17);assert.ok(restock.every(slide=>slide.items.length<=6));
  const compact=tvSlides(demo,7,3,3).filter(slide=>slide.type==='restock');
  assert.equal(compact.length,6);assert.equal(compact.flatMap(slide=>slide.items).length,17);assert.ok(compact.every(slide=>slide.items.length<=3));
});

test('TV disconnected state preserves unavailable metrics and the embedded client parses',()=>{
  assert.equal(tvSlides({mode:'disconnected',orders:null,stock:null}).filter(slide=>slide.type==='restock')[0].items.length,0);
  const html=tvPage('','test-tv-nonce');
  assert.match(html,/SOMENTE PRODUTOS ROCHAPRO/);assert.match(html,/20 segundos/);assert.match(html,/Conexão/);
  new vm.Script(html.match(/<script nonce="test-tv-nonce">([\s\S]*)<\/script>/)[1]);
});

test('private TV keeps inventory in the rotation through missing, empty and failed snapshots',()=>{
  const base={mode:'live',source:'supabase',end:'2026-12-18',orders:[],stock:null};
  for(const data of [base,{...base,mode:'disconnected',orders:null},{...base,stockError:'Falha de atualização'}]) {
    const inventory=tvSlides(data).find(s=>s.type==='inventory');
    assert.ok(inventory);assert.equal(inventory.available,false);assert.deepEqual(inventory.items,[]);
  }
  const empty=tvSlides({...base,stock:[]}).find(s=>s.type==='inventory');
  assert.equal(empty.available,true);assert.deepEqual(empty.items,[]);
});

test('dispatch cutoff follows São Paulo time, respects the exact boundary and resets at midnight',()=>{
  const at=value=>tvDispatchDeadline(new Date(value));
  assert.deepEqual(at('2026-12-17T17:29:59Z'),{closed:false,remainingSeconds:1,label:'Faltam 0h 01min'});
  assert.equal(at('2026-12-17T17:30:00Z').closed,true);
  assert.equal(at('2026-12-18T02:59:59Z').closed,true);
  assert.deepEqual(at('2026-12-18T03:00:00Z'),{closed:false,remainingSeconds:52200,label:'Faltam 14h 30min'});
  assert.equal(tvDispatchDeadline(new Date('2026-12-17T17:30:00Z'),'16:00').remainingSeconds,5400);
  assert.throws(()=>tvDispatchDeadline(new Date(),'24:60'),/inválido/);
});


test('TV audience metrics require a scoped source, observation date and daily window',()=>{
  assert.equal(tvMarketingSnapshot({marketing:{scope:'all',source:'ML',observedAt:'2026-12-17T12:00:00Z',visits:20}}),null);
  assert.equal(tvMarketingSnapshot({marketing:{scope:'rochapro',source:'ML',observedAt:'bad-date',visits:20}}),null);
  const info=tvMarketingSnapshot({marketing:{scope:'rochapro',source:'ML',observedAt:'2026-12-17T12:00:00Z',visitDay:'2026-12-17',visits:20,conversion:2.5,conversionDefinition:'Pedidos pagos por visita',active:5,inactive:0,pending:1,qualityIssues:2}});
  assert.equal(info.visits,20);assert.equal(info.conversion,2.5);assert.equal(info.inactive,0);
  assert.equal(tvMarketingSnapshot({marketing:{scope:'rochapro',source:'ML',observedAt:'2026-12-17T12:00:00Z',visitDay:'2026-12-17',conversion:12}}).conversion,null);
  const missing=tvMarketingSnapshot({marketing:{scope:'rochapro',source:'ML',observedAt:'2026-12-17T12:00:00Z',visitDay:'2026-02-30',visits:20,conversion:101,active:-1}});
  assert.equal(missing.visits,null);assert.equal(missing.conversion,null);assert.equal(missing.active,null);
  const source={mode:'live',source:'supabase',orders:[],stock:null,end:'2026-12-17'};
  assert.ok(tvSlides(source).some(slide=>slide.type==='audience'));
  assert.ok(tvSlides({...source,marketing:{scope:'all',source:'ML',observedAt:'2026-12-17T12:00:00Z',active:4}}).some(slide=>slide.type==='audience'));
  assert.ok(tvSlides({...source,marketing:{scope:'rochapro',source:'ML',observedAt:'2026-12-17T12:00:00Z'}}).some(slide=>slide.type==='audience'));
  assert.ok(tvSlides({...source,marketing:{scope:'rochapro',source:'ML',observedAt:'2026-12-17T12:00:00Z',active:0}}).some(slide=>slide.type==='audience'));
});

test('TV paginates every located state, excludes returns and keeps unknown destinations visible',()=>{
  const ufs='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB'.split(' ');
  const orders=ufs.map((uf,i)=>({id:'DEMO-'+i,status:'paid',currency:'BRL',day:'2026-12-17',destinationState:uf,items:[]}));
  orders.push({...orders[0]},{...orders[0],id:'DEMO-UNKNOWN',destinationState:null},{...orders[0],id:'DEMO-RETURN',status:'returned',destinationState:'SP'});
  const data={mode:'live',source:'supabase',end:'2026-12-17',orders,stock:null};
  for(const size of [14,28]) {
    const slides=tvSlides(data,7,3,4,size).filter(s=>s.type==='geography');
    assert.equal(slides.length,Math.ceil(ufs.length/size));
    assert.deepEqual(slides.flatMap(s=>s.items).map(([uf])=>uf).sort(),[...ufs].sort());
    assert.equal(slides[0].geography.total,16);assert.equal(slides[0].geography.located,15);assert.equal(slides[0].geography.unknown,1);
  }
  assert.equal(tvSlides(data,7,3,4).filter(s=>s.type==='geography').length,1);
  const pending=tvSlides({mode:'disconnected',source:'supabase',orders:null,stock:null}).find(s=>s.type==='geography');
  assert.equal(pending.geography,null);assert.deepEqual(pending.items,[]);
  const html=tvPage('','map-test',{privateSales:true});
  assert.match(html,/<template id="tv-brazil-map">/);assert.match(html,/function salesByState/);
  new vm.Script(html.match(/<script nonce="map-test">([\s\S]*)<\/script>/)[1]);
});

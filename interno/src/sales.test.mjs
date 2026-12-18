import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {dayInSaoPaulo,periodRange,salesReportRange,salesPreviousSummary,salesSummary,productRanking,inventoryRows,percentChange,csvCell,demoSales} from './sales-core.mjs';
import {salesData} from './sales-api.mjs';
import {dashboardPage,hubPage} from './internal-ui.mjs';
import worker from './worker.mjs';
import {isRochaProduct,rochaOnly} from './sales-scope.mjs';

const origin='https://interno.rochaproauto.com.br';
const order=(id,status,gross,day='2026-12-02')=>({id,status,gross,day,currency:'BRL',items:[{id:'MLB1',sku:'KIT1',title:'Kit',quantity:2,unitPrice:gross/2}]});

test('report periods follow São Paulo, include whole days and preserve unavailable comparisons',()=>{
  assert.equal(dayInSaoPaulo('2026-12-02T02:59:00Z'),'2026-12-01');
  assert.equal(dayInSaoPaulo('2026-12-02T03:00:00Z'),'2026-12-02');
  assert.deepEqual(periodRange(7,'2026-12-02'),{start:'2026-11-26',end:'2026-12-02'});
  assert.equal(percentChange(100,0),null);
  assert.equal(percentChange(null,100),null);
  assert.equal(percentChange(0,100),-100);
  assert.throws(()=>periodRange(99));
});

test('yesterday closes the previous Brasília day; maximum starts at the first recorded sale without a fictitious comparison',()=>{
  const data={end:'2026-12-18',orders:[order('old','paid',10,'2026-01-01'),order('today','paid',20,'2026-12-18')]};
  const yesterday=salesReportRange(-1,data);
  assert.equal(yesterday.start,'2026-12-17');assert.equal(yesterday.end,'2026-12-17');assert.equal(yesterday.duration,1);
  assert.equal(yesterday.comparisonStart,'2026-12-16');assert.equal(yesterday.comparisonEnd,'2026-12-16');
  const all=salesReportRange(0,data);
  assert.equal(all.start,'2026-01-01');assert.equal(all.end,'2026-12-18');assert.equal(all.comparisonStart,null);
  assert.equal(salesSummary(data.orders,all.start,all.end).gross,30);assert.equal(salesPreviousSummary(data.orders,all).gross,null);
  assert.equal(salesReportRange(0,{end:data.end,orders:[]}).duration,1);
});

test('paid orders determine gross; cancellations, unknown currency and outside dates are excluded',()=>{
  const orders=[order('paid','paid',200),order('cancelled','cancelled',800),order('pending','payment_required',900),order('old','paid',1000,'2026-11-01'),{...order('foreign','paid',1000),currency:'USD'}];
  assert.deepEqual(salesSummary(orders,'2026-12-01','2026-12-02'),{gross:200,orders:1,units:2,ticket:200,cancelled:1});
  assert.equal(salesSummary([],'2026-12-01','2026-12-02').ticket,null);
  assert.equal(productRanking(orders,'2026-12-01','2026-12-02')[0].units,2);
});

test('stock alerts keep zero, unknown and closed stock distinct and do not merge equal SKUs',()=>{
  const stock=[
    {key:'MLB1:',id:'MLB1',sku:'SAME',title:'A',quantity:0,status:'paused'},
    {key:'MLB2:',id:'MLB2',sku:'SAME',title:'B',quantity:10,status:'active'},
    {key:'MLB3:',id:'MLB3',title:'C',quantity:null,status:'active'},
    {key:'MLB4:',id:'MLB4',title:'D',quantity:0,status:'closed'},
  ];
  const orders=[order('one','paid',100)];
  const rows=inventoryRows(stock,orders,'2026-12-02');
  assert.equal(rows.length,3);
  assert.equal(rows.find(r=>r.id==='MLB1').state,'zero');
  assert.equal(rows.find(r=>r.id==='MLB1').sold,2);
  assert.equal(rows.find(r=>r.id==='MLB2').sold,0);
  assert.equal(rows.find(r=>r.id==='MLB2').coverage,null);
  assert.equal(rows.find(r=>r.id==='MLB3').state,'unknown');
});

test('CSV escapes spreadsheet formulas and demo data is explicitly identified',()=>{
  assert.equal(csvCell('=HYPERLINK("x")'),'"\'=HYPERLINK(""x"")"');
  const demo=demoSales('2026-12-02');
  assert.equal(demo.mode,'demo');assert.equal(demo.financial,null);
  assert.equal(demo.start,'2026-10-04');
  assert.ok(demo.orders.every(row=>row.id.startsWith('DEMO-')));
});

function meliFixture(token,override={}) {
  const calls=[];
  let scans=0;
  const fetcher=async(url,options)=>{
    calls.push(new URL(url));
    assert.equal(options.headers.Authorization,`Bearer ${token}`);
    const path=new URL(url).pathname;
    if(path==='/users/me') return Response.json({id:123,site_id:'MLB',nickname:'RochaPro'});
    if(path==='/orders/search') return Response.json({paging:{total:1},results:[{id:1,seller:{id:123},status:'paid',total_amount:140,currency_id:'BRL',date_created:'2026-12-02T12:00:00-03:00',buyer:{email:'never-return@example.test'},order_items:[{item:{id:'MLB1',title:'Bucha',seller_sku:'KIT10055'},quantity:2,unit_price:70}]}]});
    if(path==='/users/123/items/search') return Response.json({results:scans++?[]:['MLB1'],paging:{total:1},scroll_id:'next'});
    if(path==='/items/bulk') return Response.json([{id:'MLB1',status_code:200,body:{id:'MLB1',seller_id:123,title:'Bucha',status:'paused',available_quantity:0,attributes:[{id:'BRAND',value_name:'Borrachas Rocha'}],...override}}]);
    throw new Error('Unexpected URL');
  };
  return {calls,fetcher};
}

test('no credentials means no requests and no invented zero totals',async()=>{
  const data=await salesData({},()=>{throw new Error('Must not fetch');});
  assert.equal(data.mode,'disconnected');assert.equal(data.orders,null);assert.equal(data.stock,null);assert.equal(data.financial,null);
});

test('authorized seller API uses current bulk endpoint, includes paused stock and strips buyer data',async()=>{
  const fixture=meliFixture('test-valid');
  const data=await salesData({MELI_ACCESS_TOKEN:'test-valid'},fixture.fetcher);
  assert.equal(data.mode,'live');assert.equal(data.stock[0].quantity,0);assert.equal(data.stock[0].status,'paused');
  assert.equal(data.orders[0].gross,140);assert.equal(data.financial,null);
  assert.doesNotMatch(JSON.stringify(data),/never-return|buyer|test-valid|Authorization/);
  assert.ok(fixture.calls.some(url=>url.pathname==='/items/bulk'));
  const count=fixture.calls.length;
  await salesData({MELI_ACCESS_TOKEN:'test-valid'},fixture.fetcher);
  assert.equal(fixture.calls.length,count,'snapshot is reused for one minute');
});

test('missing stock stays unavailable and variations preserve individual quantities',async()=>{
  const unknown=meliFixture('test-missing',{available_quantity:undefined});
  assert.equal((await salesData({MELI_ACCESS_TOKEN:'test-missing'},unknown.fetcher)).stock[0].quantity,null);
  const variations=meliFixture('test-variations',{variations:[{id:99,available_quantity:0,attribute_combinations:[{value_name:'30 mm'}]},{id:100,available_quantity:4}]});
  const data=await salesData({MELI_ACCESS_TOKEN:'test-variations'},variations.fetcher);
  assert.equal(data.stock.length,2);assert.equal(data.stock[0].key,'MLB1:99');assert.equal(data.stock[1].quantity,4);
});

test('authorization or partial failures publish no incomplete totals and leak no response details',async()=>{
  const expired=await salesData({MELI_ACCESS_TOKEN:'test-expired'},async()=>new Response('sensitive upstream details',{status:401}));
  assert.equal(expired.mode,'error');assert.equal(expired.orders,null);assert.doesNotMatch(JSON.stringify(expired),/sensitive/);
  const fixture=meliFixture('test-wrong-owner',{seller_id:999});
  const invalid=await salesData({MELI_ACCESS_TOKEN:'test-wrong-owner'},fixture.fetcher);
  assert.equal(invalid.mode,'error');assert.equal(invalid.stock,null);
});

test('scope identifies catalog codes, known listings and exact brands without accepting generic beauty kits',()=>{
  assert.equal(isRochaProduct({sku:'KIT10055'}),true);
  assert.equal(isRochaProduct({sku:'kit 55'}),true);
  assert.equal(isRochaProduct({id:'MLB5446329571',title:'Título antigo sem SKU'}),true);
  assert.equal(isRochaProduct({brand:'Rocha Pro'}),true);
  assert.equal(isRochaProduct({brand:'Borrachas Rocha'}),true);
  assert.equal(isRochaProduct({title:'Kit 10 Toalhas de Microfibra',brand:'Vonixx',seller:'RochaPro'}),false);
  assert.equal(isRochaProduct({title:'Kit de estética automotiva',sku:'55'}),false);
  assert.equal(isRochaProduct({title:'Shampoo automotivo Rocha Pro',brand:'Outra marca'}),false);
  assert.equal(isRochaProduct({sku:'KIT999999'}),false);
});

test('mixed orders contribute only RochaPro values and units, never the unrelated order total',()=>{
  const own={id:'MLB1',sku:'KIT10055',title:'Buchas',quantity:2,unitPrice:100};
  const beauty={id:'MLB2',title:'Kit de estética automotiva',quantity:3,unitPrice:50};
  const stock=[{...own,key:'MLB1:',quantity:0,status:'active'},{...beauty,key:'MLB2:',quantity:0,status:'active'}];
  const scoped=rochaOnly([{...order('mixed','paid',350),items:[own,beauty]},{...order('beauty-only','paid',150),items:[beauty]}],stock);
  assert.equal(scoped.orders.length,1);assert.equal(scoped.orders[0].gross,200);
  assert.equal(scoped.stock.length,1);assert.equal(scoped.scope.excludedStock,1);assert.equal(scoped.scope.excludedLines,2);
  const summary=salesSummary(scoped.orders,'2026-12-01','2026-12-02');
  assert.equal(summary.gross,200);assert.equal(summary.units,2);assert.equal(summary.orders,1);assert.equal(summary.ticket,200);
  assert.equal(productRanking(scoped.orders,'2026-12-01','2026-12-02').length,1);
  assert.equal(inventoryRows(scoped.stock,scoped.orders,'2026-12-02').length,1);
  assert.doesNotMatch(JSON.stringify(scoped.orders),/estética/);
});

test('an order with no SKU can use a confirmed current listing identity, with variation boundaries preserved',()=>{
  const stock=[{key:'MLB1:99',id:'MLB1',variation:99,sku:'KIT10055',title:'Kit',quantity:3,status:'active'}];
  const items=[{id:'MLB1',variation:99,title:'Título antigo',quantity:1,unitPrice:100},{id:'MLB1',variation:100,title:'Outro produto',quantity:1,unitPrice:900}];
  const scoped=rochaOnly([{...order('variation','paid',1000),items}],stock);
  assert.equal(scoped.orders[0].gross,100);assert.equal(scoped.orders[0].items.length,1);
});

test('hub and dashboard preserve branding and embedded client parses under the nonce policy',()=>{
  const hub=hubPage('');
  assert.match(hub,/Central de ferramentas/);assert.match(hub,/href="\/consulta"/);assert.match(hub,/href="\/pedido-de-compra"/);assert.match(hub,/href="\/painel-vendas"/);
  const dashboard=dashboardPage('','test-nonce');
  assert.match(dashboard,/--positive:#148044/);assert.match(dashboard,/--negative:#c01720/);
  assert.match(dashboard,/<script nonce="test-nonce">/);
  new vm.Script(dashboard.match(/<script nonce="test-nonce">([\s\S]*)<\/script>/)[1]);
});

test('all tools require login; hub is the landing page; API never redirects to login HTML',async()=>{
  const env={ADMIN_PASSWORD:'admin-test',STAFF_PASSWORD:'staff-test',SESSION_SECRET:'test-secret-with-at-least-thirty-two-characters',LOGIN_LIMITER:{limit:async()=>({success:true})},PRIVATE_ASSETS:{fetch:async()=>new Response('fixture')}};
  for(const path of ['/','/central','/painel-vendas','/consulta','/pedido-de-compra']) assert.equal((await worker.fetch(new Request(origin+path),env)).status,303);
  const unauth=await worker.fetch(new Request(origin+'/api/vendas'),env);
  assert.equal(unauth.status,401);assert.match(unauth.headers.get('Content-Type'),/application\/json/);
  const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:'staff-test'})}),env);
  assert.equal(login.headers.get('Location'),'/');
  const headers={Cookie:login.headers.get('Set-Cookie').split(';')[0]};
  const hub=await worker.fetch(new Request(origin+'/',{headers}),env);
  assert.equal(hub.status,200);assert.match(await hub.text(),/Central de ferramentas/);
  const dashboard=await worker.fetch(new Request(origin+'/painel-vendas',{headers}),env);
  assert.equal(dashboard.status,200);assert.match(dashboard.headers.get('Content-Security-Policy'),/connect-src 'self'/);assert.match(dashboard.headers.get('Content-Security-Policy'),/script-src 'nonce-/);
  assert.equal((await worker.fetch(new Request(origin+'/api/vendas',{headers}),env)).status,200);
  assert.equal((await worker.fetch(new Request(origin+'/api/vendas',{method:'POST',headers}),env)).status,405);
});

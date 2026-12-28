import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {parseCsv,normalizeBatch,decimalMoney,salesColumns} from './sales-import.mjs';
import {salesSummary,productRanking,dailySales,dayInSaoPaulo,shiftDay,formatSalesMoney,exactMoneySum} from './sales-core.mjs';
import {supabaseSalesData} from './supabase-sales.mjs';
import {importSales} from '../../scripts/import_sales.mjs';
import {dashboardPage} from './internal-ui.mjs';
import {tvPage,tvSlides} from './sales-tv.mjs';
import worker from './worker.mjs';
import {authenticateUser} from './supabase-server.mjs';

const origin='https://interno.example.test';
const id='00000000-0000-4000-8000-000000000001';
const env={AUTH_PROVIDER:'supabase',SALES_SOURCE:'supabase',SUPABASE_URL:'https://project.example.test',SUPABASE_API_KEY:'synthetic-key',SUPABASE_READER_TOKEN:'synthetic-reader',AUTH_USERS_JSON:JSON.stringify({[id]:'staff'}),SESSION_SECRET:'synthetic-session-key-with-at-least-32-characters',LOGIN_LIMITER:{limit:async()=>({success:true})},PRIVATE_ASSETS:{fetch:async()=>new Response('synthetic')}};
const record=(overrides={})=>({sold_at_local:'2026-12-02T23:30:00',order_id:'009007199254740993123',line_id:'1',sku:'DEMO-001',product:'Kit fictício A',quantity:'2',status:'paid',gross:'100,10',fee:'10,01',seller_shipping:'5,02',net:'85,07',...overrides});
const options={observedAt:'2026-12-03T04:00:00Z'};
const csv=rows=>salesColumns.join(';')+'\r\n'+rows.map(row=>salesColumns.map(k=>'"'+row[k].replaceAll('"','""')+'"').join(';')).join('\r\n');

test('canonical import preserves IDs, exact cents, Brasília wall time and missing values',()=>{
  const batch=normalizeBatch(parseCsv('\uFEFF'+csv([record({product:'Kit "fictício"; A'})])),options);
  assert.equal(batch.rows[0].order_id,'009007199254740993123');assert.equal(batch.rows[0].gross,'100.10');
  assert.equal(batch.rows[0].sold_at_local,'2026-12-02T23:30:00');assert.equal(batch.rows[0].product,'Kit "fictício"; A');
  assert.equal(normalizeBatch([record({fee:'',net:''})],options).rows[0].net,null);
  assert.equal(normalizeBatch([record({net:''})],options).rows[0].net,'85.07');
  assert.equal(decimalMoney('0,01'),'0.01');assert.equal(decimalMoney(''),null);
  assert.equal(dayInSaoPaulo('2026-12-03T02:30:00Z'),'2026-12-02');
  const withState=csv([record()]).replace('net\r\n','net;destination_state\r\n').replace(/\r\n$/, '')+';"MG"';
  assert.equal(normalizeBatch(parseCsv(withState),options).rows[0].destination_state,'MG');
});

test('import rejects rounded IDs, duplicate identities, bad dates, unknown statuses and inconsistent net',()=>{
  for(const patch of [{order_id:9007199254740992},{order_id:'9.007e+20'},{gross:'1.001'},{gross:'1.000,00'},{quantity:'1.5'},{status:'unknown'},{sold_at_local:'2026-02-30'},{net:'1.00'},{buyer:'never accepted'}])assert.throws(()=>normalizeBatch([record(patch)],options));
  assert.throws(()=>normalizeBatch([record(),record()],options),/DUPLICATE_LINE/);
  assert.throws(()=>parseCsv(csv([record()]).replace('product;','buyer;')),/CSV_COLUMNS/);
  assert.throws(()=>normalizeBatch([record()],{observedAt:'2026-02-30T00:00:00Z'}));
});

test('importer is dry-run by default and keeps writer credential out of the Worker',async()=>{
  let calls=0;
  assert.deepEqual(await importSales(csv([record()]),options,{},async()=>{calls++;throw new Error('no');}),{mode:'dry-run',rows:1});assert.equal(calls,0);
  const result=await importSales(csv([record()]),{...options,apply:true},{...env,SUPABASE_IMPORTER_TOKEN:'synthetic-writer'},async(url,init)=>{
    assert.match(url,/rocha_import_sales$/);assert.equal(init.headers.Authorization,'Bearer synthetic-writer');assert.equal(JSON.parse(init.body).p_batch.rows[0].order_id,record().order_id);return Response.json({applied:1,replayed:false});
  });assert.deepEqual(result,{mode:'applied',applied:1,replayed:false});
});

test('private reader requests full history, strips extra fields, preserves missing values and sanitizes errors',async()=>{
  const end=dayInSaoPaulo();
  const data=await supabaseSalesData(env,async(url,init)=>{
    assert.match(url,/rocha_sales_snapshot$/);assert.equal(init.headers.Authorization,'Bearer synthetic-reader');
    assert.deepEqual(JSON.parse(init.body),{p_start:null,p_end:end});
    return Response.json({as_of:'2026-12-03T04:00:00Z',rows:[{...normalizeBatch([record()],options).rows[0],sale_day:shiftDay(end,-100),fee:null,buyer:'must disappear'}]});
  });
  assert.equal(data.mode,'live');assert.equal(data.stock,null);assert.equal(data.orders[0].fee,null);assert.doesNotMatch(JSON.stringify(data),/buyer|must disappear|synthetic-reader|synthetic-key/);
  assert.equal(data.operationStart,shiftDay(end,-100));
  const error=await supabaseSalesData(env,async()=>{throw new Error('secret upstream buyer');});assert.equal(error.mode,'error');assert.doesNotMatch(JSON.stringify(error),/secret upstream buyer/);
  assert.equal((await supabaseSalesData({},()=>{throw new Error('no network');})).mode,'disconnected');
});

test('private reader exposes only a validated destination state, including older snapshots',async()=>{
  const end=dayInSaoPaulo();
  const row={...normalizeBatch([record()],options).rows[0],sale_day:end};
  const fetchWith=uf=>async()=>Response.json({as_of:'2026-12-03T04:00:00Z',rows:[{...row,...uf}]});
  assert.equal((await supabaseSalesData(env,fetchWith({destination_state:'SP'}))).orders[0].destinationState,'SP');
  assert.equal((await supabaseSalesData(env,fetchWith({}))).orders[0].destinationState,null);
  assert.equal((await supabaseSalesData(env,fetchWith({destination_state:'XX'}))).mode,'error');
});

const line=(id,sku,gross,fee,shipping,net,status='paid',day='2026-12-02')=>({id,day,status,currency:'BRL',gross,fee,sellerShipping:shipping,net,items:[{id:sku,sku,title:sku,quantity:1,gross}]});
test('exact totals and ranking deduplicate orders, exclude returns and respect date filters',()=>{
  const orders=[line('order-a','DEMO-A','0.10','0.01','0.02','0.07'),line('order-a','DEMO-B','0.20','0.02','0.01','0.17'),line('returned','DEMO-A','90.00','9.00','1.00','80.00','returned'),line('cancel','DEMO-A','90.00','9.00','1.00','80.00','cancelled'),line('old','DEMO-A','50.00','5.00','2.00','43.00','paid','2026-11-01')];
  assert.deepEqual(salesSummary(orders,'2026-12-01','2026-12-02'),{gross:'0.30',fee:'0.03',sellerShipping:'0.03',net:'0.24',refundGross:'90.00',refundOrders:1,orders:1,units:2,ticket:'0.30',cancelled:2});
  const refunded=[...orders,line('returned','DEMO-B','0.75',null,null,null,'refunded')];
  const summary=salesSummary(refunded,'2026-12-01','2026-12-02');
  assert.equal(summary.refundOrders,1);
  assert.equal(summary.refundGross,'90.75');
  assert.equal(summary.gross,'0.30');
  assert.equal(salesSummary([...refunded,line('missing','DEMO-C',null,null,null,null,'returned')],'2026-12-01','2026-12-02').refundGross,null);
  assert.equal(productRanking(orders,'2026-12-01','2026-12-02').length,2);
  assert.equal(salesSummary(orders,'2026-11-01','2026-11-01').gross,'50.00');
  assert.equal(dailySales(orders,'2026-12-01','2026-12-02')[0].gross,'0.00');
  assert.equal(salesSummary([...orders,line('unknown','DEMO-C',null,null,null,null)],'2026-12-01','2026-12-02').gross,null);
  assert.equal(exactMoneySum(['999999999999.99','0.01']),'1000000000000.00');assert.equal(formatSalesMoney('-0.01'),'-R$ 0,01');
});

test('real login protects pages and API; only confirmed allowlisted identities receive a session',async()=>{
  const original=globalThis.fetch;let authCalls=0;
  try {
    globalThis.fetch=async(url,init)=>{authCalls++;assert.match(url,/\/auth\/v1\/token\?grant_type=password$/);assert.equal(JSON.parse(init.body).email,'user@example.test');return Response.json({access_token:'synthetic-private-access',refresh_token:'synthetic-private-refresh',user:{id,email_confirmed_at:'2026-01-01'}});};
    for(const path of ['/painel-vendas','/painel-vendas/tv','/consulta','/pedido-de-compra'])assert.equal((await worker.fetch(new Request(origin+path),env)).status,303);
    assert.equal((await worker.fetch(new Request(origin+'/api/vendas'),env)).status,401);assert.equal(authCalls,0);
    const page=await worker.fetch(new Request(origin+'/login'),env);assert.match(await page.text(),/autocomplete="username"/);
    const login=()=>worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({email:'user@example.test',password:'synthetic-password'})}),env);
    const response=await login();assert.equal(response.status,303);
    const cookie=response.headers.get('Set-Cookie');assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);assert.doesNotMatch(cookie,/synthetic-private|synthetic-password/);
    const req=path=>new Request(origin+path,{headers:{Cookie:cookie.split(';')[0]}});
    assert.equal((await worker.fetch(req('/painel-vendas'),env)).status,200);
    assert.equal((await worker.fetch(req('/api/vendas'),{...env,AUTH_USERS_JSON:'{}'})).status,401);
    assert.equal((await worker.fetch(req('/api/vendas'),{...env,SUPABASE_URL:'https://different.example.test'})).status,401);
    assert.equal((await worker.fetch(req('/api/vendas'),{...env,AUTH_PROVIDER:undefined,ADMIN_PASSWORD:'legacy-a',STAFF_PASSWORD:'legacy-b'})).status,401);
    const denied=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:'https://other.example'},body:new URLSearchParams({email:'user@example.test',password:'synthetic-password'})}),env);assert.equal(denied.status,403);
    globalThis.fetch=async()=>Response.json({access_token:'token',user:{id:'00000000-0000-4000-8000-000000000002',email_confirmed_at:'yes'}});
    assert.equal((await login()).headers.get('Set-Cookie'),null);
  } finally {globalThis.fetch=original;}
});

test('private TV includes totals, destinations, rankings and announcement indicators; clients parse',()=>{
  const data={mode:'live',source:'supabase',end:'2026-12-02',orders:[line('a','DEMO-A','1.00','0.10','0.20','0.70')],stock:null};
  assert.deepEqual(tvSlides(data,7).map(s=>s.type),['overview','geography','products','fleet-general','fleet-detail','inventory','audience']);
  for(const render of [dashboardPage,tvPage]) {
    const html=render('','private-test',{privateSales:true});new vm.Script(html.match(/<script nonce="private-test">([\s\S]*)<\/script>/)[1]);
    assert.match(html,/Líquido após tarifas e frete/);assert.doesNotMatch(html,/synthetic-key|supabase\.com/);
  }
});

test('three individual accounts use explicit UUID roles; unconfirmed accounts and unavailable Auth fail closed',async()=>{
  const identities=[id,'00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000003'];
  const configured={...env,AUTH_USERS_JSON:JSON.stringify(Object.fromEntries(identities.map(uuid=>[uuid,'staff'])))};
  for(const uuid of identities) {
    const identity=await authenticateUser(configured,'user@example.test','synthetic-password',async()=>Response.json({access_token:'synthetic-token',user:{id:uuid,email_confirmed_at:'2026-01-01'}}));
    assert.equal(identity.sub,uuid);assert.equal(identity.role,'staff');
  }
  assert.equal(await authenticateUser(configured,'user@example.test','synthetic-password',async()=>Response.json({access_token:'synthetic-token',user:{id}})),null);
  assert.equal(await authenticateUser(configured,'user@example.test','synthetic-password',async()=>{throw new Error('private upstream error');}),null);
  const unavailable=await worker.fetch(new Request(origin+'/api/vendas'),{...env,AUTH_PROVIDER:'unknown'});assert.equal(unavailable.status,503);
});

test('a database without an import is distinguished from an empty sales period',async()=>{
  const noImport=await supabaseSalesData(env,async()=>Response.json({as_of:null,rows:[]}));
  assert.equal(noImport.mode,'disconnected');
  assert.match(noImport.message,/ainda não recebeu uma carga/);
  assert.equal(noImport.orders,null);

  const noSalesInPeriod=await supabaseSalesData(env,async(url)=>String(url).includes('stock_snapshot')
    ? Response.json({as_of:null,rows:null})
    : Response.json({as_of:'2026-12-15T23:12:58.045Z',rows:[]}));
  assert.equal(noSalesInPeriod.mode,'live');
  assert.deepEqual(noSalesInPeriod.orders,[]);

  const inconsistent=await supabaseSalesData(env,async()=>Response.json({as_of:null,rows:[{}]}));
  assert.equal(inconsistent.mode,'error');
  assert.equal(inconsistent.orders,null);
});

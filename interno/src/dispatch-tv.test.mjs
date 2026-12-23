import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchInventory,dispatchPage} from './dispatch-tv.mjs';
import {supabaseStockData} from './stock-data.mjs';

test('dispatch shows only stock sheet kits, deduplicates shared balances and applies all color thresholds',()=>{
  const item=(sku,quantity,status='active')=>({sku,quantity,status,gross:'999.99'});
  const rows=dispatchInventory([item('KIT10',5),item(' kit10 ',5),item('KIT2',0),item('KIT3',1),item('KIT4',2),
    item('KIT5',null),item('KIT6',3),item('KIT6',4),item('KIT7',3,'paused'),item('KIT8',1,'closed'),
    item('KIT9',4,'unknown'),item('OTHER',4)]);
  assert.deepEqual(rows.map(r=>[r.sku,r.quantity,r.state]),[
    ['KIT2',0,'critical'],['KIT3',1,'critical'],['KIT4',2,'critical'],['KIT7',3,'low'],
    ['KIT9',4,'low'],['KIT10',5,'ok'],['KIT5',null,'unknown'],['KIT6',null,'unknown']
  ]);
  assert.equal(rows.find(r=>r.sku==='KIT6').conflict,true);
  assert.deepEqual(dispatchInventory(null),[]);
  for(const row of rows)assert.deepEqual(Object.keys(row),['sku','quantity','state','conflict']);
});

test('zero-stock orders come first across kit numbers and unknown balances stay last',()=>{
  const rows=dispatchInventory([{sku:'KIT1',quantity:null},{sku:'KIT3',quantity:6},{sku:'KIT2',quantity:1},
    {sku:'KIT99',quantity:0},{sku:'KIT20',quantity:0},{sku:'KIT7',quantity:2}]);
  assert.deepEqual(rows.map(row=>row.sku),['KIT20','KIT99','KIT2','KIT7','KIT3','KIT1']);
});

test('dispatch stock reader queries only stock, including when sales have never been imported',async()=>{
  const env={SUPABASE_URL:'https://synthetic.example.test',SUPABASE_API_KEY:'synthetic-key',SUPABASE_READER_TOKEN:'synthetic-reader',AUTH_SESSION_STORE:'durable'};
  const calls=[];
  const fetcher=async(url)=>{calls.push(String(url));return Response.json({as_of:'2026-12-18T12:00:00Z',rows:[{listing_id:'MLB123',variation_id:null,sku:'KIT1',product:'Kit 1',quantity:0,status:'active',components:null,gross:'999.99'}]});};
  const data=await supabaseStockData(env,fetcher);
  assert.equal(data.mode,'live');assert.equal(data.stock[0].quantity,0);assert.equal(data.stock[0].gross,undefined);
  assert.equal(calls.length,1);assert.match(calls[0],/\/rocha_authenticated_stock_snapshot$/);
  assert.equal((await supabaseStockData(env,async()=>Response.json({as_of:null,rows:null}))).mode,'disconnected');
  assert.equal((await supabaseStockData(env,async()=>Response.json({as_of:'2026-12-18',rows:[{quantity:-1}]}))).mode,'error');
  assert.equal((await supabaseStockData(env,async()=>{throw Error('secret');})).message,'Estoque temporariamente indisponível.');
});

test('dispatch page has a standalone client and no financial API or UI',()=>{
  const html=dispatchPage('','dispatch-nonce');
  assert.match(html,/<script nonce="dispatch-nonce">/);
  assert.match(html,/\/api\/expedicao\/estoque/);
  assert.doesNotMatch(html,/\/api\/vendas|salesSummary|formatSalesMoney|R\$|faturamento|BRUTO|LÍQUIDO/);
  const script=html.match(/<script nonce="dispatch-nonce">([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(()=>new Function(script));
});

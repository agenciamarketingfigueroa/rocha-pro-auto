import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchInventory,dispatchPage} from './dispatch-tv.mjs';
import {supabaseStockData} from './stock-data.mjs';

test('dispatch includes every catalog kit, every balance, and deduplicates shared listings without summing',()=>{
  const item=(sku,quantity,status='active')=>({sku,quantity,status,gross:'999.99'});
  const rows=dispatchInventory([item('KIT10',7),item('KIT10',7),item('KIT2',0),item('KIT3',1),item('KIT4',2),item('KIT5',null),item('KIT6',3),item('KIT6',4),item('KIT7',8,'paused'),item('KIT8',1,'closed'),item('OTHER',4)],[{code:'KIT9'},{code:'KIT10'}]);
  assert.deepEqual(rows.map(r=>r.sku),['KIT2','KIT3','KIT4','KIT5','KIT6','KIT7','KIT9','KIT10']);
  assert.equal(rows.at(-1).quantity,7);
  assert.equal(rows[0].state,'zero');assert.equal(rows[1].state,'low');assert.equal(rows[2].state,'low');
  assert.equal(rows[3].state,'unknown');assert.equal(rows[4].quantity,null);assert.equal(rows[4].conflict,true);
  assert.equal(rows[5].quantity,8);assert.equal(rows[6].quantity,null);
  for(const row of rows)assert.deepEqual(Object.keys(row),['sku','quantity','state','conflict']);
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

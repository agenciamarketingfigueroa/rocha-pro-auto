import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeStockBatch} from './stock-import.mjs';
import {tvStockState,tvStockForSku,productRanking} from './sales-core.mjs';
import {tvSlides,tvPage} from './sales-tv.mjs';
import {importStock} from '../../scripts/import_stock.mjs';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';

const source=await readFile(new URL('../supabase/fixtures/stock.synthetic.json',import.meta.url),'utf8');
const rows=JSON.parse(source), observedAt='2026-12-03T04:00:00Z';
test('stock validation preserves listing identity and rejects partial or unsafe formats',async()=>{
  const batch=normalizeStockBatch(rows,observedAt);
  assert.equal(batch.rows[1].variation_id,'12345678901234567890');
  assert.equal(batch.rows[3].quantity,null);
  assert.throws(()=>normalizeStockBatch([],observedAt));
  assert.throws(()=>normalizeStockBatch([rows[0],rows[0]],observedAt));
  assert.throws(()=>normalizeStockBatch([{...rows[0],quantity:-1}],observedAt));
  assert.throws(()=>normalizeStockBatch([{...rows[0],buyer:'private'}],observedAt));
  const product=normalizeStockBatch([{...rows[0],user_product_id:'MLBU1234567890'}],observedAt).rows[0];
  assert.equal(product.user_product_id,'MLBU1234567890');assert.equal(product.variation_id,rows[0].variation_id);
  assert.throws(()=>normalizeStockBatch([{...rows[0],user_product_id:'MLB123'}],observedAt),/INVALID_USER_PRODUCT/);
  assert.deepEqual(await importStock(source,{observedAt}),{mode:'dry-run',rows:4});
});
test('TV uses explicit stock colors, independent listings and exact net',()=>{
  assert.deepEqual([0,1,2,3,null].map(tvStockState),['zero','low','low','ok','unknown']);
  const stock=rows.map(r=>({id:r.listing_id,key:r.listing_id+':',sku:r.sku,title:r.product,status:r.status,quantity:r.quantity,components:r.components}));
  assert.equal(tvStockForSku(stock,'DEMO-001'),0);
  assert.equal(tvStockForSku([...stock,{...stock[0],id:'MLB999'}],'DEMO-001'),0);
  assert.equal(tvStockForSku([...stock,{...stock[0],id:'MLB999',quantity:2}],'DEMO-001'),null);
  const orders=[{id:'1',status:'paid',day:'2026-12-02',currency:'BRL',net:'0.07',items:[{id:'DEMO-001',sku:'DEMO-001',title:'Kit',quantity:1,gross:'0.10'}]}];
  assert.equal(productRanking(orders,'2026-12-02','2026-12-02')[0].net,'0.07');
  const base={mode:'live',source:'supabase',stock:null,orders,end:'2026-12-02'};
  assert.deepEqual(tvSlides(base).map(s=>s.type),['overview','geography','products','inventory','audience','fleet-general','fleet-detail']);
  const slides=tvSlides({...base,stock},7,3,2);assert.equal(slides.filter(s=>s.type==='inventory').length,1);assert.equal(slides.filter(s=>s.type==='inventory').flatMap(s=>s.items).length,1);
  const parts=Array.from({length:7},(_,i)=>({code:`P${i}`,name:`Peça ${i}`,quantity:1}));
  const pages=tvSlides({...base,stock:[{...stock[0],components:parts}]},7,3,2).filter(s=>s.type==='inventory');
  assert.equal(pages.length,1);assert.equal(pages[0].items.length,1);assert.deepEqual(pages[0].items[0].components,parts);
  const html=tvPage('','test',{privateSales:true});assert.match(html,/Kits para repor/);assert.match(html,/LÍQUIDO/);
});
test('stock SQL snapshots are atomic, idempotent, reject old data and enforce role isolation',async()=>{
  const db=new PGlite();try {
    await db.exec('create role anon; create role authenticated; create role service_role; create role authenticator;');
    await db.exec(await readFile(new URL('../supabase/migrations/001_private_sales.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/002_stock_snapshot.sql',import.meta.url),'utf8'));
    const put=async b=>(await db.query('select public.rocha_import_stock($1::jsonb) v',[JSON.stringify(b)])).rows[0].v;
    const get=async()=>(await db.query('select public.rocha_stock_snapshot() v')).rows[0].v;
    const first=normalizeStockBatch(rows,observedAt);assert.deepEqual(await put(first),{applied:4,replayed:false});assert.deepEqual(await put(first),{applied:0,replayed:true});
    const later=normalizeStockBatch([{...rows[0],quantity:1}], '2026-12-04T04:00:00Z');await put(later);await assert.rejects(()=>put(first),/Stale stock snapshot/);
    assert.equal((await get()).rows[0].quantity,1);
    const bad={...later,observed_at:'2026-12-05T04:00:00Z',rows:[{...later.rows[0],quantity:-1}]};await assert.rejects(()=>put(bad),/Invalid stock row/);assert.equal((await get()).rows[0].quantity,1);
    await db.exec('set role rocha_sales_reader');assert.equal((await get()).rows.length,1);await assert.rejects(()=>put(first),/permission denied/);await db.exec('reset role');
    await db.exec('set role rocha_sales_importer');await assert.rejects(get,/permission denied/);await assert.rejects(()=>db.query('select * from rocha_private.stock_snapshot'),/permission denied/);await db.exec('reset role');
    await db.exec('set role anon');await assert.rejects(get,/permission denied/);await db.exec('reset role');
  }finally{await db.close();}
});

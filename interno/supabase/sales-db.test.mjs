// Real PostgreSQL engine in WASM, entirely local; no Supabase/network required.
// npm install --prefix .tmp/sales-test-tools --no-save @electric-sql/pglite@0.6.3
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';
import {normalizeBatch} from '../src/sales-import.mjs';

const row=(patch={})=>({sold_at_local:'2026-12-02T23:30:00',order_id:'000900719925474099312345',line_id:'1',sku:'DEMO-001',product:'Kit fictício A',quantity:'2',status:'paid',gross:'100.10',fee:'10.01',seller_shipping:'5.02',net:'85.07',...patch});
test('migration enforces privileges, atomic replay, returns, stale loads and exact amounts in PostgreSQL',async()=>{
  const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create role authenticator;');
    await db.exec(await readFile(new URL('./migrations/001_private_sales.sql',import.meta.url),'utf8'));
    const importBatch=async batch=>(await db.query('select public.rocha_import_sales($1::jsonb) as result',[JSON.stringify(batch)])).rows[0].result;
    const load=(records,observedAt='2026-12-03T04:00:00Z')=>normalizeBatch(records,{observedAt});
    const snapshot=async()=>(await db.query("select public.rocha_sales_snapshot('2026-12-01','2026-12-03') as result")).rows[0].result;
    const first=load([row(),row({line_id:'2',sku:'DEMO-002',gross:'0.20',fee:'0.01',seller_shipping:'0.00',net:'0.19'})]);
    assert.deepEqual(await importBatch(first),{applied:2,replayed:false});
    assert.deepEqual(await importBatch(first),{applied:0,replayed:true});
    let data=await snapshot();assert.equal(data.rows.length,2);assert.equal(data.rows[0].order_id,row().order_id);assert.equal(data.rows[0].sale_day,'2026-12-02');assert.equal(data.rows[0].gross,'100.10');
    const time=(await db.query("select (sold_at at time zone 'UTC')::text as utc from rocha_private.sales where line_id='1'")).rows[0].utc;
    assert.match(String(time),/2026-12-03 02:30:00/);
    // A return changes the original line; it never inserts a second sale.
    assert.equal((await importBatch(load([row({status:'returned'})],'2026-12-04T04:00:00Z'))).applied,1);
    assert.deepEqual(await importBatch(first),{applied:0,replayed:true});
    assert.equal((await importBatch(load([row()],'2026-12-02T04:00:00Z'))).applied,0);
    data=await snapshot();assert.equal(data.rows.length,2);assert.equal(data.rows.find(r=>r.line_id==='1').status,'returned');
    assert.equal((await db.query("select sum(gross)::text as gross from rocha_private.sales where status='paid'")).rows[0].gross,'0.20');
    await assert.rejects(()=>importBatch(load([row({status:'paid'})],'2026-12-04T04:00:00Z')),/Conflicting observation/);
    // Direct RPC clients cannot bypass normalization to round fractional cents.
    const bad=load([row({order_id:'DEMO-VALID-BUT-ROLLED-BACK'}),row({order_id:'DEMO-INVALID'})]);bad.rows[1].gross='1.001';
    await assert.rejects(()=>importBatch(bad),/Invalid money/);
    assert.equal((await snapshot()).rows.length,2);
    const mismatch=load([row({order_id:'DEMO-MISMATCH'})]);mismatch.rows[0].net='0.00';
    await assert.rejects(()=>importBatch(mismatch),/check constraint/);
    assert.equal((await snapshot()).rows.length,2);
    assert.equal((await db.query("select count(*)::int as n from rocha_private.sales_batches where observed_at='2026-12-03T04:00:00Z'")).rows[0].n,1);
    const unknown=load([row({order_id:'DEMO-UNKNOWN',fee:'',net:''})],'2026-12-05T04:00:00Z');
    await importBatch(unknown);assert.equal((await snapshot()).rows.find(r=>r.order_id==='DEMO-UNKNOWN').fee,null);
    for(const role of ['anon','authenticated','service_role','rocha_sales_reader','rocha_sales_importer']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(()=>db.query('select * from rocha_private.sales'),/permission denied/);
      if(role==='rocha_sales_reader') {
        assert.equal((await snapshot()).rows.length,3);
        await assert.rejects(()=>importBatch(first),/permission denied/);
      }else if(role==='rocha_sales_importer') {
        assert.equal((await importBatch(first)).replayed,true);
        await assert.rejects(snapshot,/permission denied/);
      }else {
        await assert.rejects(snapshot,/permission denied/);await assert.rejects(()=>importBatch(first),/permission denied/);
      }
      await db.exec('reset role');
    }
    await assert.rejects(()=>db.query("select public.rocha_sales_snapshot('2026-01-01','2026-12-01')"),/Invalid range/);
  } finally {await db.close();}
});

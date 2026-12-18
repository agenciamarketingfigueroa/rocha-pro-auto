import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';
import {normalizeBatch} from '../src/sales-import.mjs';

const row=(patch={})=>({sold_at_local:'2026-12-02T23:30:00',order_id:'ORDER-001',line_id:'1',sku:'DEMO-001',product:'Kit fictício',quantity:'2',status:'paid',gross:'100.10',fee:'10.01',seller_shipping:'5.02',net:'85.07',...patch});
test('destination migration keeps old imports compatible and safely supports UF',async()=>{
  const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create role authenticator;');
    await db.exec(await readFile(new URL('./migrations/001_private_sales.sql',import.meta.url),'utf8'));
    const load=(record,observedAt)=>normalizeBatch([record],{observedAt});
    const run=async batch=>(await db.query('select public.rocha_import_sales($1::jsonb) as result',[JSON.stringify(batch)])).rows[0].result;
    const snapshot=async()=>(await db.query("select public.rocha_sales_snapshot('2026-12-01','2026-12-03') as result")).rows[0].result;
    await run(load(row(),'2026-12-03T04:00:00Z'));
    await db.exec(await readFile(new URL('./migrations/005_sales_destination_state.sql',import.meta.url),'utf8'));
    assert.equal((await snapshot()).rows[0].destination_state,null);
    const withState=load(row({destination_state:'sp'}),'2026-12-04T04:00:00Z');
    assert.equal(withState.rows[0].destination_state,'SP');
    assert.equal((await run(withState)).applied,1);
    assert.equal((await snapshot()).rows[0].destination_state,'SP');
    await run(load(row({status:'returned'}),'2026-12-05T04:00:00Z'));
    assert.equal((await snapshot()).rows[0].destination_state,'SP');
    await assert.rejects(()=>run(load(row({destination_state:'RJ'}),'2026-12-05T04:00:00Z')),/Conflicting observation/);
    await run(load(row({destination_state:''}),'2026-12-06T04:00:00Z'));
    assert.equal((await snapshot()).rows[0].destination_state,null);
    const invalid=load(row(),'2026-12-07T04:00:00Z'); invalid.rows[0].destination_state='XX';
    await assert.rejects(()=>run(invalid),/Invalid destination state/);
    assert.throws(()=>load(row({destination_state:'SP - São Paulo'}),'2026-12-07T04:00:00Z'),/UF/);
    await db.exec('set role authenticated');
    await assert.rejects(()=>db.query('select * from rocha_private.sales'),/permission denied/);
    await db.exec('reset role');
  } finally {await db.close();}
});

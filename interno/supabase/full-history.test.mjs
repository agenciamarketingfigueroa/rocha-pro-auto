import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';
import {normalizeBatch} from '../src/sales-import.mjs';

test('full-history snapshot includes old sales across gaps and preserves direct-access restrictions',async()=>{
  const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create role authenticator;');
    for(const name of ['001_private_sales.sql','005_sales_destination_state.sql','008_sales_full_history.sql'])await db.exec(await readFile(new URL('./migrations/'+name,import.meta.url),'utf8'));
    const rows=['2026-01-01','2026-12-17'].map((day,i)=>({sold_at_local:day+'T10:00:00',order_id:'TEST-'+i,line_id:'1',sku:'TEST',product:'Kit fictício',quantity:'1',status:'paid',gross:'10.00',fee:'1.00',seller_shipping:'1.00',net:'8.00',destination_state:'SP'}));
    await db.query('select public.rocha_import_sales($1::jsonb)',[JSON.stringify(normalizeBatch(rows,{observedAt:'2026-12-18T03:00:00Z'}))]);
    await db.exec('set role rocha_sales_reader');
    const all=(await db.query("select public.rocha_sales_snapshot(null,'2026-12-18') as data")).rows[0].data;
    assert.equal(all.rows.length,2);assert.equal(all.operation_start,'2026-01-01');assert.equal(all.rows[0].gross,'10.00');assert.equal(all.rows[0].destination_state,'SP');
    assert.equal((await db.query("select public.rocha_sales_snapshot('2026-12-01','2026-12-18') as data")).rows[0].data.rows.length,1);
    await assert.rejects(()=>db.query("select public.rocha_sales_snapshot('2026-01-01','2026-12-18')"),/Invalid range/);
    await db.exec('reset role');
    for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(()=>db.query("select public.rocha_sales_snapshot(null,'2026-12-18')"),/permission denied/);await db.exec('reset role');}
  } finally {await db.close();}
});

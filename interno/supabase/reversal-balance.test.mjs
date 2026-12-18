import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';
import {normalizeBatch} from '../src/sales-import.mjs';

test('preserves observed refund balances while enforcing arithmetic for sales',async()=>{
  const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role; create role authenticator;');
    for(const file of ['001_private_sales.sql','005_sales_destination_state.sql','006_sales_reversal_balance.sql'])
      await db.exec(await readFile(new URL('./migrations/'+file,import.meta.url),'utf8'));
    const sale={sold_at_local:'2026-12-02T23:30:00',order_id:'DEMO-001',line_id:'1',sku:'DEMO-001',product:'Kit fictício',quantity:'1',status:'paid',gross:'59.90',fee:'0.00',seller_shipping:'48.84',net:'11.06'};
    const load=async patch=>{
      const batch=normalizeBatch([{...sale,...patch}],{observedAt:'2026-12-03T04:00:00Z'});
      await db.query('select public.rocha_import_sales($1::jsonb)',[JSON.stringify(batch)]);
    };
    await load({status:'returned',net:'-48.84'});
    await load({order_id:'DEMO-002',status:'cancelled',net:'0.00'});
    await load({order_id:'DEMO-003',status:'refunded',net:''});
    const rows=(await db.query('select order_id,gross::text,net::text from rocha_private.sales order by order_id')).rows;
    assert.equal(rows[0].gross,'59.90');assert.equal(rows[0].net,'-48.84');
    assert.equal(rows[1].net,'0.00');assert.equal(rows[2].net,null);
    assert.throws(()=>normalizeBatch([{...sale,net:'0.00'}],{observedAt:'2026-12-03T04:00:00Z'}),/NET_MISMATCH/);
    await assert.rejects(()=>db.exec("update rocha_private.sales set status='paid' where order_id='DEMO-001'"),/sales_net_by_status_check/);
    await assert.rejects(()=>db.exec("update rocha_private.sales set status='pending' where order_id='DEMO-001'"),/sales_net_by_status_check/);
    await db.exec('set role authenticated');
    await assert.rejects(()=>db.query('select * from rocha_private.sales'),/permission denied/);
  } finally {await db.close();}
});

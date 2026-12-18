import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';
import {normalizeStockBatch} from '../src/stock-import.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');

test('reviewed stock import preserves user-product IDs, consumes authorization and keeps reader isolation',async()=>{
  const db=new PGlite(),user='10000000-0000-0000-0000-000000000001',cap='a'.repeat(64);
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create role authenticator; create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;");
    for(const file of ['migrations/001_private_sales.sql','migrations/002_stock_snapshot.sql','migrations/003_authenticated_snapshots.sql','migrations/004_authenticated_stock_snapshot.sql','one-time-sales-import.sql','migrations/007_stock_source_identity.sql'])await db.exec(await readFile(new URL(file,import.meta.url),'utf8'));
    const batch=normalizeStockBatch([{listing_id:'MLB123',variation_id:null,user_product_id:'MLBU1234567890',sku:'KITDEMO',product:'Kit fictício',quantity:2,status:'unknown',components:null}],'2026-12-18T03:15:28Z');
    const text=JSON.stringify(batch);
    await db.query("insert into rocha_private.one_time_sales_imports values($1,$2,$3,clock_timestamp()+interval '1 hour')",[hash(cap),hash(text),user]);
    await db.query('insert into rocha_private.reader_authorizations values($1,$2)',[user,hash(cap)]);
    await db.exec('set role authenticated');
    const run=(token,body)=>db.query('select public.rocha_import_sales_once($1,$2) as result',[token,body]);
    await assert.rejects(()=>run(cap,text),/Import not authorized/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
    await assert.rejects(()=>run(cap,text+' '),/Import not authorized/);
    assert.deepEqual((await run(cap,text)).rows[0].result,{applied:1,replayed:false});
    await assert.rejects(()=>run(cap,text),/Import not authorized/);
    await assert.rejects(()=>db.query('select public.rocha_import_stock($1::jsonb)',[text]),/permission denied/);
    await assert.rejects(()=>db.query('select * from rocha_private.stock_snapshot'),/permission denied/);
    await assert.rejects(()=>db.query('select public.rocha_authenticated_stock_snapshot()'),/Not authorized/);
    await db.query("select set_config('request.headers',$1,false)",[JSON.stringify({'x-rocha-capability':cap})]);
    const snapshot=(await db.query('select public.rocha_authenticated_stock_snapshot() as result')).rows[0].result;
    assert.equal(snapshot.rows[0].user_product_id,'MLBU1234567890');assert.equal(snapshot.rows[0].variation_id,null);assert.equal(snapshot.rows[0].quantity,2);
    await db.exec('reset role');
    const invalid={...batch,observed_at:'2026-12-19T03:15:28Z',rows:[{...batch.rows[0],user_product_id:'MLB123'}]};
    // A historical timestamp avoids the future-observation check in this test.
    invalid.observed_at=batch.observed_at;
    await assert.rejects(()=>db.query('select public.rocha_import_stock($1::jsonb)',[JSON.stringify(invalid)]),/Invalid user product/);
    await db.exec('set role anon');await assert.rejects(()=>db.query('select public.rocha_stock_snapshot()'),/permission denied/);
  } finally {await db.close();}
});

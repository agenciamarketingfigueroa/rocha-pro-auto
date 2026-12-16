// Entirely local: tests use synthetic records and an emulated Auth claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';
import {normalizeBatch} from '../src/sales-import.mjs';
import {prepareOneTimeImport,applyOneTimeImport} from '../../scripts/one_time_sales_import.mjs';

const digest = value => createHash('sha256').update(value, 'utf8').digest('hex');
const user='10000000-0000-0000-0000-000000000001';
const other='10000000-0000-0000-0000-000000000002';
const token='a'.repeat(64);
const row={sold_at_local:'2026-12-02T12:00:00',order_id:'000123',line_id:'1',sku:'DEMO',product:'Kit fictício',quantity:'1',status:'paid',gross:'10.00',fee:'1.00',seller_shipping:'0.50',net:'8.50'};

test('single-use import requires matching Auth user, capability and exact UTF-8 batch; failures are atomic',async()=>{
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create role authenticator; create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;");
    await db.exec(await readFile(new URL('./migrations/001_private_sales.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('./one-time-sales-import.sql',import.meta.url),'utf8'));
    const batch=JSON.stringify(normalizeBatch([row],{source:'spreadsheet',observedAt:'2026-12-03T04:00:00Z'}));
    const prepared=prepareOneTimeImport(batch,user,token);
    assert.ok(prepared.sql.includes(digest(batch)));
    assert.ok(prepared.sql.includes(digest(token)));
    assert.ok(!prepared.sql.includes(token));
    assert.ok(!prepared.sql.includes(batch));
    const applied=await applyOneTimeImport(prepared,{SUPABASE_URL:'https://example.test',SUPABASE_API_KEY:'test',ROCHA_IMPORT_USER_TOKEN:'test-user-token'},async(_url,request)=>{
      const body=JSON.parse(request.body);
      assert.equal(body.p_batch_text,batch);assert.equal(body.p_capability,token);
      return Response.json({applied:1,replayed:false});
    });
    assert.deepEqual(applied,{applied:1,replayed:false});
    const add=async(expiry='1 hour')=>db.query(`insert into rocha_private.one_time_sales_imports values($1,$2,$3,clock_timestamp()+$4::interval)`,[digest(token),digest(batch),user,expiry]);
    const claim=async(id)=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
    const run=(cap,text)=>db.query('select public.rocha_import_sales_once($1,$2) as result',[cap,text]);
    await add(); await claim(other); await db.exec('set role authenticated');
    await assert.rejects(()=>run(token,batch),/Import not authorized/);
    await claim(user);
    await assert.rejects(()=>run('b'.repeat(64),batch),/Import not authorized/);
    await assert.rejects(()=>run(token,batch+' '),/Import not authorized/);
    await assert.rejects(()=>db.query('select * from rocha_private.sales'),/permission denied/);
    await assert.rejects(()=>db.query('select * from rocha_private.one_time_sales_imports'),/permission denied/);
    assert.deepEqual((await run(token,batch)).rows[0].result,{applied:1,replayed:false});
    await assert.rejects(()=>run(token,batch),/Import not authorized/);
    await db.exec('reset role');
    assert.equal((await db.query('select count(*)::int as n from rocha_private.sales')).rows[0].n,1);
    await add('-1 minute'); await db.exec('set role authenticated');
    await assert.rejects(()=>run(token,batch),/Import not authorized/);
    await db.exec('reset role');
    await db.query('delete from rocha_private.one_time_sales_imports');
    const invalid=JSON.stringify({...JSON.parse(batch),rows:[{...JSON.parse(batch).rows[0],gross:'1.001'}]});
    await db.query("insert into rocha_private.one_time_sales_imports values($1,$2,$3,clock_timestamp()+interval '1 hour')",[digest(token),digest(invalid),user]);
    await db.exec('set role authenticated');
    await assert.rejects(()=>run(token,invalid),/Invalid money/);
    await db.exec('reset role');
    assert.equal((await db.query('select count(*)::int as n from rocha_private.one_time_sales_imports')).rows[0].n,1);
  } finally {await db.close();}
});

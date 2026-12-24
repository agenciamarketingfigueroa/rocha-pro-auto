import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';

test('despacho preserva a última confirmação do dia e os acessos da carga e do leitor',async()=>{
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create role authenticator; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$");
    const dir=new URL('migrations/',import.meta.url);
    for(const name of (await readdir(dir)).filter(n=>n.endsWith('.sql')).sort()){
      if(name.startsWith('007'))await db.exec(await readFile(new URL('one-time-sales-import.sql',import.meta.url),'utf8'));
      await db.exec(await readFile(new URL(name,dir),'utf8'));
    }
    const uid='10000000-0000-4000-8000-000000000001';
    await db.query('insert into auth.users values ($1)',[uid]);
    await db.query('insert into rocha_private.sheet_sync_identity(user_id) values ($1)',[uid]);
    const row={day:'2026-12-23',cutoff:'15:15',observed_at:'2026-12-23T22:31:00Z'};
    const write=async rows=>(await db.query('select public.rocha_import_dispatch_deadlines($1) as r',[JSON.stringify(rows)])).rows[0].r;
    const read=async day=>(await db.query('select public.rocha_sales_snapshot(null,$1) as r',[day])).rows[0].r.dispatch;
    await db.exec('set role authenticated');
    await assert.rejects(()=>write([row]),/Not authorized/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
    assert.equal((await write([row])).applied,1);
    assert.equal((await write([row])).replayed,true);
    assert.equal((await write([{...row,cutoff:'14:30',observed_at:'2026-12-23T15:00:00Z'}])).applied,0);
    await assert.rejects(()=>write([{...row,cutoff:'25:15'}]),/Invalid dispatch/);
    assert.equal((await write([])).applied,0);
    await db.exec('reset role; set role rocha_sales_reader');
    assert.equal((await read(row.day)).time,'15:15');
    assert.equal(await read('2026-12-24'),null);
    await assert.rejects(()=>write([row]),/permission denied/);
    await db.exec('reset role; set role anon');
    await assert.rejects(()=>read(row.day),/permission denied/);
    await assert.rejects(()=>db.query('select * from rocha_private.dispatch_deadlines'),/permission denied/);
  } finally {await db.close();}
});

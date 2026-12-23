import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';

test('importação da planilha preserva cadastro e recusa capturas incompletas e antigas', async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create role authenticator; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$");
    for (const path of ['migrations/001_private_sales.sql','migrations/002_stock_snapshot.sql','one-time-sales-import.sql','migrations/007_stock_source_identity.sql','migrations/009_sheet_stock_import.sql','migrations/010_sheet_sync_identity.sql']) {
      await db.exec(await readFile(new URL(path,import.meta.url),'utf8'));
    }
    const row = {sku:'KIT00001',product:'Kit de teste',listing_id:'MLB123',variation_id:null,user_product_id:'MLBU123',
      quantity:1,status:'active',components:[{code:'A',name:'Peça',quantity:1}]};
    const initial = {version:1,source:'mercado_livre',observed_at:'2025-01-01T00:00:00Z',rows:[row]};
    await db.query('select public.rocha_import_stock($1)', [initial]);
    const incoming = {...row,product:row.sku,status:'unknown',components:null,quantity:3};
    const batch = {...initial,observed_at:'2025-01-02T00:00:00Z',rows:[incoming,{...incoming,listing_id:'MLB124'}]};
    const send = b => db.query('select public.rocha_import_sheet_stock($1) as r',[b]);
    await db.exec('set role anon');
    await assert.rejects(()=>send(batch),/permission denied/);
    await db.exec('reset role; set role rocha_sales_importer');
    assert.equal((await send(batch)).rows[0].r.applied,2);
    assert.equal((await send(batch)).rows[0].r.replayed,true);
    await assert.rejects(()=>send({...batch,rows:[incoming]}), /Incomplete stock coverage/);
    await assert.rejects(()=>send({...batch,observed_at:initial.observed_at}), /Stale stock/);
    await db.exec('reset role');
    const uid = '10000000-0000-0000-0000-000000000001';
    await db.query('insert into auth.users values($1)',[uid]);
    await db.query('insert into rocha_private.sheet_sync_identity(user_id) values($1)',[uid]);
    const sync = tab=>db.query('select public.rocha_sheet_sync($1,$2) as r',[tab,batch]);
    await db.exec('set role anon');
    await assert.rejects(()=>sync('Estoque'),/permission denied/);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(()=>sync('Estoque'),/Not authorized/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
    await assert.rejects(()=>sync('Pedidos'),/Invalid import source/);
    assert.equal((await sync('Estoque')).rows[0].r.replayed,true);
    await assert.rejects(()=>send(batch),/permission denied/);
    await db.exec('reset role');
    const snapshot = (await db.query('select rows from rocha_private.stock_snapshot')).rows[0].rows;
    assert.deepEqual(snapshot[0],{...row,quantity:3});
    assert.deepEqual(snapshot[1],batch.rows[1]);
  } finally { await db.close(); }
});

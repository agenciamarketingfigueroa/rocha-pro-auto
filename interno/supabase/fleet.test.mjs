import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';

const month='2025-09';
const source='https://dados.transportes.gov.br/recurso-de-teste';
const date='2025-10-02T02:00:00Z';
const city=(model,uf,name,quantity,ufTotal)=>[model,uf,uf==='S/I'?'Sem Informação':uf,name,quantity,'','',ufTotal,quantity/ufTotal,month];
const control=(model,uf,quantity,national)=>[model,uf,uf==='S/I'?'Sem Informação':uf,quantity,'',national,quantity/national,'',month,source,''];
const models=['Nissan Frontier','Mitsubishi Pajero TR4'];
const [frontier,tr4]=models;
const facts=[city(frontier,'SP','CENTRO',8,12),city(frontier,'SP','OUTRA',4,12),city(frontier,'S/I','Sem Informação',2,2),
  city(tr4,'RS','CENTRO',7,7),city(tr4,'SP','CENTRO',3,3)];
const general=[control(frontier,'SP',12,14),control(frontier,'S/I',2,14),control(tr4,'RS',7,10),control(tr4,'SP',3,10)];

test('frota privada publica apenas edições reconciliadas e conserva cada mês e correção',async()=>{
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create role authenticator; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$");
    for (const migration of ['001_private_sales','003_authenticated_snapshots','010_sheet_sync_identity','012_fleet']) {
      await db.exec(await readFile(new URL('migrations/'+migration+'.sql',import.meta.url),'utf8'));
    }
    const uid='10000000-0000-0000-0000-000000000001';
    await db.query('insert into auth.users values($1)',[uid]);
    await db.query('insert into rocha_private.sheet_sync_identity(user_id) values($1)',[uid]);
    const call=async(sql,args)=>(await db.query('select '+sql+' as result',args)).rows[0].result;
    const stage=rows=>call('public.rocha_stage_fleet_chunk($1)',[JSON.stringify(rows)]);
    const publish=(controls,ids,at=date)=>call('public.rocha_publish_fleet($1,$2,$3)',[JSON.stringify(controls),ids,at]);
    const get=(model=null,uf=null)=>call('public.rocha_fleet_snapshot($1,$2)',[model,uf]);
    assert.equal((await get()).total,null);
    await db.exec('set role anon');
    await assert.rejects(()=>get(),/permission denied/);
    await assert.rejects(()=>stage(facts),/permission denied/);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(()=>stage(facts),/Not authorized/);
    await assert.rejects(()=>call('public.rocha_authenticated_fleet_snapshot(null,null)',[]),/Not authorized/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);
    await assert.rejects(()=>db.query('select * from rocha_private.fleet_editions'),/permission denied/);
    const first=await stage(facts.slice(0,2));
    const second=await stage(facts.slice(2));
    assert.equal((await stage(facts.slice(0,2))).replayed,true);
    assert.equal((await publish(general,[first.chunk,second.chunk])).applied,5);
    assert.equal((await publish(general,[first.chunk,second.chunk])).replayed,true);
    await db.exec('reset role; set role rocha_sales_reader');
    const all=await get();
    assert.equal(all.total,24);
    assert.equal(all.national_total,24);
    assert.equal(all.state_count,2);
    assert.equal(all.city_count,3);
    assert.equal(all.unknown_uf_quantity,2);
    assert.equal(all.unknown_city_quantity,2);
    assert.deepEqual(all.states,[{uf:'SP',quantity:15},{uf:'RS',quantity:7}]);
    assert.deepEqual(all.cities.map(r=>r.quantity),[11,7,4]);
    assert.equal((await get(frontier,'SP')).total,12);
    assert.equal((await get(frontier,'SP')).national_total,14);
    assert.equal((await get(tr4)).total,10);
    assert.equal((await get(tr4,'AC')).total,null);
    await db.exec('reset role; set role authenticated');
    const later='2025-10-03T02:00:00Z';
    await assert.rejects(()=>publish(general,[first.chunk],later),/FROTA_CONTROLE_UF/);
    await assert.rejects(()=>publish(general,[first.chunk,first.chunk],later),/FROTA_PAGINAS/);
    await assert.rejects(()=>publish([...general,general[0]],[first.chunk,second.chunk],later),/FROTA_CONTROLE_NACIONAL/);
    const alias=control('NISSAN-FRONTIER','SP',12,12);
    await assert.rejects(()=>publish([...general,alias],[first.chunk,second.chunk],later),/FROTA_CONTROLE_NACIONAL/);
    const duplicate=await stage([city(frontier,'SP',' centro ',8,12)]);
    await assert.rejects(()=>publish(general,[first.chunk,second.chunk,duplicate.chunk],later),/FROTA_MUNICIPIO_DUPLICADO/);
    const invalid=await stage([city(frontier,'SP','CENTRO',8,50),facts[1]]);
    await assert.rejects(()=>publish(general,[invalid.chunk,second.chunk],later),/FROTA_CONTROLE_UF/);
    await assert.rejects(()=>stage([city(tr4,'SP','CENTRO',-3,3)]),/FROTA_LINHA/);
    const revised=await stage([city(frontier,'SP','CENTRO',7,12),city(frontier,'SP','OUTRA',5,12)]);
    await publish(general,[revised.chunk,second.chunk],later);
    await assert.rejects(()=>publish(general,[first.chunk,second.chunk],date),/FROTA_OBSERVACAO_ANTIGA/);
    const earlier=facts.map(row=>row.map((v,i)=>i===9?'2025-08':v));
    const august=await stage(earlier);
    await publish(general.map(row=>row.map((v,i)=>i===8?'2025-08':v)),[august.chunk],later);
    await db.exec('reset role');
    assert.equal((await get()).reference_month,month);
    assert.equal((await get(frontier)).cities[0].quantity,7);
    assert.equal((await db.query('select count(*)::int n from rocha_private.fleet_editions')).rows[0].n,3);
  } finally { await db.close(); }
});

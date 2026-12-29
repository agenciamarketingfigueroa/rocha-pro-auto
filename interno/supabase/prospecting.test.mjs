// Real PostgreSQL semantics in local WASM. PostgREST claims are simulated.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '../../.tmp/sales-test-tools/node_modules/@electric-sql/pglite/dist/index.js';
import {prospectingApi} from '../src/prospecting-api.mjs';

const admin = '00000000-0000-4000-8000-000000000001';
const staff = '00000000-0000-4000-8000-000000000002';
const outsider = '00000000-0000-4000-8000-000000000003';
const capability = 'a'.repeat(64);

async function prepare(db) {
  await db.exec(`create role anon; create role authenticated; create role service_role; create role authenticator;
    create schema auth;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;`);
  for (const name of ['001_private_sales.sql','003_authenticated_snapshots.sql','013_prospecting.sql']) {
    await db.exec(await readFile(new URL(`./migrations/${name}`, import.meta.url), 'utf8'));
  }
  for (const [id,name] of [[admin,'admin'],[staff,'staff'],[outsider,'outside']]) {
    await db.query('insert into auth.users values ($1,$2)', [id,`${name}@example.test`]);
  }
  for (const id of [admin,staff]) {
    await db.query(`insert into rocha_private.reader_authorizations(user_id,capability_sha256)
      values ($1,encode(sha256(convert_to($2,'UTF8')),'hex'))`, [id,capability]);
  }
  await db.query('insert into rocha_private.prospecting_importers(user_id) values ($1)', [admin]);
}

function client(db) {
  return {
    async as(id,key=capability) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.headers',$2,false)",
        [id || '',JSON.stringify(key===null ? {} : {'x-rocha-capability':key})]);
    },
    async rpc(action,payload={}) {
      const result = await db.query('select public.rocha_prospecting($1,$2::jsonb) as result',
        [action,JSON.stringify(payload)]);
      return result.rows[0].result;
    },
  };
}

test('visit routes persist across sessions, retain completed stops and write one CRM event per result',async()=>{
  const db=new PGlite();
  try {
    await prepare(db);
    await db.exec(await readFile(new URL('./migrations/014_prospecting_visits.sql',import.meta.url),'utf8'));
    const {as,rpc}=client(db);
    const visits=async(action,payload={})=>(await db.query('select public.rocha_prospecting_visits($1,$2::jsonb) as result',[action,JSON.stringify(payload)])).rows[0].result;
    await db.exec('set role anon');
    await assert.rejects(()=>visits('list'),/permission denied/);
    await db.exec('set role authenticated');await as(admin);
    await assert.rejects(()=>db.query('select * from rocha_private.prospecting_visit_routes'),/permission denied/);
    const leads=[];
    for(let index=1;index<=6;index++)leads.push((await rpc('create',{fields:{company:'Empresa '+index,address:'Rua Um, '+index,city:'Contagem'}})).lead);
    const routeId='55555555-1111-4111-8111-555555555555';
    const recordId='55555555-2222-4222-8222-555555555555';
    const plan={date:'2026-12-29',depart:'09:00',minutes:20,origin:{kind:'base'},end:{kind:'return'},priority:leads[0].id,
      stops:leads.map(lead=>({id:lead.id,open:null,close:null}))};
    const created=await visits('save',{id:routeId,version:0,plan});
    assert.equal(created.version,1);
    assert.deepEqual(await visits('save',{id:routeId,version:0,plan}),created);
    await as(staff);assert.deepEqual(await visits('detail',{id:routeId}),{error:'not_found'});
    await as(admin);assert.deepEqual(await visits('detail',{id:routeId}),created);
    assert.equal((await visits('location',{id:leads[0].id,address_key:'Endereço antigo',lat:-19.9,lon:-44.1,source:'manual'})).error,'conflict');
    const {location}=await visits('location',{id:leads[0].id,address_key:'Rua Um, 1, Contagem',lat:-19.9,lon:-44.1,source:'manual'});
    assert.equal(location.source,'manual');
    await rpc('update',{id:leads[0].id,version:1,fields:{address:'Rua Dois, 1'}});
    assert.equal((await visits('list')).leads.find(lead=>lead.id===leads[0].id).location,null);

    const noContact={id:routeId,version:1,lead_id:leads[0].id,request_id:recordId,outcome:'closed',notes:'Sem atendimento',
      fields:{next_action:'Voltar',next_action_at:'2026-12-30T12:00:00.000Z'}};
    const once=await visits('record',noContact);
    assert.equal(once.version,2);assert.equal(once.plan.stops.length,5);assert.equal(once.plan.priority,null);
    assert.equal(once.history[0].outcome,'closed');
    assert.deepEqual(await visits('record',noContact),once);
    const first=await rpc('detail',{id:leads[0].id});
    assert.equal(first.lead.was_contacted,false);assert.equal(first.lead.first_contact_at,null);
    assert.equal(first.lead.next_action,'Voltar');
    assert.equal(first.history.filter(event=>event.summary==='Cliente fechado\nSem atendimento').length,1);
    assert.deepEqual(await visits('save',{id:routeId,version:1,plan}),{error:'conflict'});
    assert.deepEqual(await visits('save',{id:routeId,version:2,plan}),{error:'conflict'});
    const reordered={...once.plan,stops:once.plan.stops.toReversed()};
    const saved=await visits('save',{id:routeId,version:2,plan:reordered});
    const skipped=await visits('record',{id:routeId,version:saved.version,lead_id:leads[5].id,request_id:crypto.randomUUID(),outcome:'skipped'});
    assert.deepEqual(skipped.history.map(row=>row.outcome),['closed','skipped']);
    const contacted=await visits('record',{id:routeId,version:skipped.version,lead_id:leads[4].id,request_id:crypto.randomUUID(),outcome:'contacted'});
    assert.equal(contacted.plan.stops.length,3);
    const detail=await rpc('detail',{id:leads[4].id});
    assert.equal(detail.lead.was_contacted,true);assert.equal(detail.lead.last_contact_channel,'visit');
    assert.equal(detail.history.filter(event=>event.kind==='interaction').length,1);
  } finally {await db.close();}
});

test('CRM protects tables, reads, writes and import with the existing private auth capability', async () => {
  const db = new PGlite();
  try {
    await prepare(db);
    const {as,rpc} = client(db);
    await as(admin);
    for (const role of ['anon','service_role','rocha_sales_reader','rocha_sales_importer']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(() => rpc('list'), /permission denied/);
      await db.exec('reset role');
    }
    await db.exec('set role authenticated');
    for (const [user,key] of [[null,capability],[outsider,capability],[admin,null],[admin,'b'.repeat(64)]]) {
      await as(user,key);
      await assert.rejects(() => rpc('list'), /Not authorized/);
      await assert.rejects(() => rpc('create',{fields:{company:'Negado'}}), /Not authorized/);
    }
    await as(staff);
    for (const table of ['prospecting_leads','prospecting_history','prospecting_identities','prospecting_importers']) {
      await assert.rejects(() => db.query(`select * from rocha_private.${table}`), /permission denied/);
    }
    assert.deepEqual(await rpc('import',{rows:[{company:'Negado'}],preview:false}),{error:'forbidden'});
    assert.deepEqual(await rpc('list'),{leads:[],owners:[
      {id:admin,name:'admin@example.test'},{id:staff,name:'staff@example.test'},
    ]});
    assert.deepEqual(await rpc('create',{fields:{company:'Inválido',owner_id:outsider}}),{error:'invalid'});
    assert.deepEqual(await rpc('create',{fields:{company:'Inválido',first_contact_at:'2000-01-01'}}),{error:'invalid'});
    assert.deepEqual(await rpc('create',{fields:{company:'Inválido',next_action_at:'2026-02-30T10:00:00Z'}}),{error:'invalid'});
  } finally {
    await db.close();
  }
});

test('CRM imports insert-only, keeps old identities and audits staff changes with optimistic revisions', async () => {
  const db = new PGlite();
  try {
    await prepare(db);
    await db.exec('set role authenticated');
    const {as,rpc} = client(db);
    await as(admin);
    const source = {
      company:'Auto Peças Fictícia',priority:'P1',city:'São João',segment:'Oficina',
      brands:'Marca 1; Marca 2',phone:'(31) 99999-0000',social:'@ficticia',
      address:'Rua Um, 20',starting_point:'Falar com recepção',
      map_url:'https://maps.google.com/?q=local',additional_source:'Planilha de exemplo',
      source_contacted:'Sim',source_notes:'Ligou anteriormente',
    };
    const rows = [source,{...source,company:'AUTO-PECAS FICTICIA',city:'Sao Joao',priority:'P2'},
      {company:'Outro exemplo',city:'Betim',priority:'P3'},{company:'Sem prioridade'}];
    const expected = {received:4,duplicates:1,existing:0,eligible:3,inserted:0,skipped:1,
      priorities:{P1:1,P2:1,P3:1,unassigned:1}};
    assert.deepEqual(await rpc('import',{rows,preview:true}),expected);
    assert.equal((await rpc('list')).leads.length,0);
    assert.deepEqual(await rpc('import',{rows:[...rows,{company:'Inválido',priority:'P0'}],preview:false}),{error:'invalid'});
    assert.equal((await rpc('list')).leads.length,0);
    assert.deepEqual(await rpc('import',{rows,preview:false}),{...expected,inserted:3});
    let {leads} = await rpc('list');
    assert.equal(leads.length,3);
    const lead = leads.find(item => item.company===source.company);
    for (const [field,value] of Object.entries(source)) assert.equal(lead[field],value);
    assert.equal(lead.stage,'contacted');
    assert.equal(lead.was_contacted,true);
    assert.equal(lead.first_contact_at,null);
    assert.equal(lead.last_contact_at,null);
    assert.deepEqual(await rpc('create',{fields:{company:'Auto Pecas Ficticia',city:'São João'}}),{error:'duplicate'});

    await as(staff);
    const {lead:updated} = await rpc('update',{id:lead.id,version:lead.version,fields:{
      company:'Novo nome da oficina',city:'Contagem',stage:'interested',owner_id:staff,
      next_action:'Ligar',next_action_at:'2027-01-04T09:00:00-03:00',notes:'Anotação comercial',
    }});
    assert.equal(updated.version,2);
    assert.equal(updated.next_action_at,'2027-01-04T12:00:00+00:00');
    assert.deepEqual(await rpc('update',{id:lead.id,version:1,fields:{stage:'lost'}}),{error:'conflict'});
    assert.deepEqual(await rpc('update',{id:lead.id,version:2,fields:{company:'Outro exemplo',city:'Betim'}}),{error:'duplicate'});
    assert.deepEqual(await rpc('update',{id:lead.id,version:2,fields:{notes:'Anotação comercial'}}),{lead:updated});

    const {lead:called} = await rpc('interact',{id:lead.id,version:2,channel:'phone',summary:'Ligação atendida',
      occurred_at:'2026-12-01T09:00:00-03:00',fields:{stage:'visit',next_action:'Visitar'}});
    assert.equal(called.first_contact_at,'2026-12-01T12:00:00+00:00');
    assert.equal(called.last_contact_channel,'phone');
    const {lead:afterBackfill} = await rpc('interact',{id:lead.id,version:3,channel:'instagram',
      summary:'Conversa anterior',occurred_at:'2026-11-29T09:00:00-03:00'});
    assert.equal(afterBackfill.first_contact_at,'2026-11-29T12:00:00+00:00');
    assert.equal(afterBackfill.last_contact_at,called.last_contact_at);
    assert.equal(afterBackfill.last_contact_channel,'phone');

    await as(admin);
    assert.deepEqual(await rpc('import',{rows,preview:false}),
      {...expected,eligible:0,existing:3,skipped:4});
    const detail = await rpc('detail',{id:lead.id});
    assert.equal(detail.lead.company,'Novo nome da oficina');
    assert.equal(detail.lead.notes,'Anotação comercial');
    assert.equal(detail.lead.source_notes,source.source_notes);
    assert.equal(detail.lead.version,4);
    assert.equal(detail.history.length,4);
    const audit = detail.history.find(entry => entry.kind==='updated');
    assert.equal(audit.actor_id,staff);
    assert.ok(Number.isFinite(Date.parse(audit.created_at)));
    assert.deepEqual(audit.changes.stage,{before:'contacted',after:'interested'});
    assert.deepEqual(audit.changes.owner_id,{before:null,after:staff});
    assert.equal(detail.history.find(entry => entry.kind==='imported').actor_id,admin);
    assert.ok(detail.history.findIndex(entry => entry.channel==='phone') <
      detail.history.findIndex(entry => entry.channel==='instagram'));
    ({leads} = await rpc('list'));
    assert.equal(leads.length,3);
    const untouched = leads.find(item => item.company==='Outro exemplo');
    assert.equal(untouched.was_contacted,false);
    const {lead:previousContact} = await rpc('update',{
      id:untouched.id,version:untouched.version,fields:{stage:'contacted'},
    });
    const {lead:lost} = await rpc('update',{
      id:untouched.id,version:previousContact.version,fields:{stage:'lost'},
    });
    assert.equal(lost.was_contacted,true);
    assert.equal(lost.first_contact_at,null);
  } finally {
    await db.close();
  }
});

test('CRM Worker API and PostgreSQL share imported leads and history across durable sessions', async () => {
  const db = new PGlite();
  try {
    await prepare(db);
    await db.exec('set role authenticated');
    const {as,rpc} = client(db);
    const origin = 'https://interno.example.test';
    const identities = {
      admin:{sub:admin,role:'admin',sid:'a'.repeat(43)},
      staff:{sub:staff,role:'staff',sid:'b'.repeat(43)},
    };
    const env = {
      AUTH_PROVIDER:'supabase',AUTH_SESSION_STORE:'durable',
      AUTH_USERS_JSON:JSON.stringify({[admin]:'admin',[staff]:'staff'}),
      SUPABASE_URL:'https://supabase.example.test',SUPABASE_API_KEY:'synthetic-publishable-key',
      SUPABASE_WORKER_KEY:capability,
      SUPABASE_SESSIONS:{
        idFromName:sid => sid,
        get:sid => ({
          async fetch(url,init) {
            assert.equal(url,'https://session.internal/token');
            const identity = Object.values(identities).find(item => item.sid===sid);
            assert.equal(JSON.parse(init.body).sub,identity.sub);
            return Response.json({access_token:identity.sub});
          },
        }),
      },
    };
    const sqlAdapter = async (url,init) => {
      assert.equal(url,'https://supabase.example.test/rest/v1/rpc/rocha_prospecting');
      await as(init.headers.Authorization.slice('Bearer '.length),init.headers['x-rocha-capability']);
      const {p_action,p_payload} = JSON.parse(init.body);
      return Response.json(await rpc(p_action,p_payload));
    };
    const request = async (role,path,method='GET',body) => {
      const makeHeaders = type => ({'Content-Type':type});
      const sameOrigin = candidate => candidate.headers.get('Origin')===origin;
      const response = await prospectingApi(new Request(origin+path,{
        method,
        headers:{Origin:origin,'Content-Type':'application/json'},
        body:body===undefined ? undefined : JSON.stringify(body),
      }),env,identities[role],makeHeaders,sameOrigin,sqlAdapter);
      assert.equal(response.headers.get('Cache-Control'),'private, no-store');
      return {status:response.status,body:await response.json()};
    };
    const base = '/api/prospeccao';
    const csv = [
      'Loja/oficina,Prioridade,Município,Área de atuação,Marcas identificadas,Telefone comercial,Rede social,Endereço,Por onde começar,Mapa,Fonte adicional,Contatado,Retorno/observações',
      'Oficina Sintética,P1 · Serviço de aplicação,Betim,Oficina,,,,,,,,FALSE,Histórico da fonte',
    ].join('\n');
    const importCsv = (role,preview) => request(role,base+'/importacao','POST',{csv,preview});
    const preview = await importCsv('admin',true);
    assert.deepEqual(preview.body,{total:1,priorities:{P1:1,P2:0,P3:0,unassigned:0},
      duplicates:0,eligible:1,inserted:0,existing:0});
    assert.equal((await request('staff',base+'/leads')).body.leads.length,0);
    assert.equal((await importCsv('staff',false)).status,403);
    assert.equal((await importCsv('admin',false)).body.inserted,1);

    const {leads:[lead]} = (await request('staff',base+'/leads')).body;
    assert.equal(lead.stage,'new');
    assert.equal(lead.was_contacted,false);
    assert.equal(lead.source_contacted,'FALSE');
    assert.equal(lead.source_notes,'Histórico da fonte');
    const path = base+'/leads/'+lead.id;
    const recorded = await request('staff',path+'/interacoes','POST',{
      version:lead.version,channel:'phone',summary:'Contato comercial confirmado',stage:'interested',
      next_action:'Conferir peça',next_action_at:'2027-01-04T09:00:00-03:00',
    });
    assert.equal(recorded.status,200);
    assert.equal(recorded.body.lead.next_action_at,'2027-01-04T12:00:00+00:00');
    assert.equal(recorded.body.lead.was_contacted,true);
    assert.equal((await importCsv('admin',false)).body.existing,1);

    const detail = await request('admin',path);
    assert.deepEqual(detail.body.lead,recorded.body.lead);
    assert.equal(detail.body.history[0].actor_id,staff);
    assert.equal(detail.body.history[0].summary,'Contato comercial confirmado');
    assert.equal(detail.body.history[1].actor_id,admin);
    assert.equal((await request('admin',path,'PATCH',{version:lead.version,stage:'waiting'})).status,409);
  } finally {
    await db.close();
  }
});

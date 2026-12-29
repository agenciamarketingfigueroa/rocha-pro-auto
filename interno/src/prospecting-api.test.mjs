import assert from 'node:assert/strict';
import test from 'node:test';
import {prospectingApi} from './prospecting-api.mjs';
import {prospectsFromCsv} from './prospecting-domain.mjs';

const origin = 'https://interno.example.test';
const leadPath = '/api/prospeccao/leads';
const importPath = '/api/prospeccao/importacao';
const leadId = '11111111-1111-1111-1111-111111111111';
const adminId = '22222222-2222-2222-2222-222222222222';
const staffId = '33333333-3333-3333-3333-333333333333';
const removedId = '44444444-4444-4444-4444-444444444444';
const lead = {id:leadId,version:1,company:'Oficina de Teste',stage:'new'};
const heading = ['Loja/oficina','Prioridade','Município','Área de atuação','Marcas identificadas','Telefone comercial','Rede social','Endereço','Por onde começar','Link do mapa','Fonte adicional','Contatado','Retorno/observações'];
const row = [
  'Auto, oficina "Central"', 'P1', 'Belo Horizonte', 'Oficina',
  'Marca 1; Marca 2', '(31) 98888-0000', '@perfil.teste', 'R. Oficina, 10',
  'Ligar e perguntar pelo balcão', 'https://maps.google.com/?q=pecas',
  'https://example.test', 'SIM', 'Primeira linha\nOutra linha ✅',
];

function csvData(rows, separator = ',', headers = heading) {
  return [headers,...rows].map(columns => columns.map(value => `"${value.replaceAll('"','""')}"`).join(separator)).join('\r\n');
}

function fixture(initialResult) {
  const calls = {database:[],session:[]};
  let result = initialResult;
  const env = {
    AUTH_PROVIDER:'supabase',AUTH_SESSION_STORE:'durable',
    AUTH_USERS_JSON:JSON.stringify({[adminId]:'admin',[staffId]:'staff'}),
    SUPABASE_URL:'https://supabase.example.test',SUPABASE_API_KEY:'fixture-public-key',
    SUPABASE_WORKER_KEY:'a'.repeat(64),
    SUPABASE_SESSIONS:{
      idFromName:id => id,
      get:sid => ({
        async fetch(url, init) {
          calls.session.push({sid, url, body:JSON.parse(init.body)});
          return Response.json({access_token:'fixture-durable-access'});
        },
      }),
    },
  };
  const fetcher = async (url, init) => {
    calls.database.push({url, init, body:JSON.parse(init.body)});
    return result instanceof Response ? result : Response.json(result);
  };
  const admin = {sub:adminId,sid:'a'.repeat(43),role:'admin'};
  const staff = {sub:staffId,sid:'b'.repeat(43),role:'staff'};
  const headers = type => ({'Content-Type':type});
  const sameOrigin = request => {
    const supplied = request.headers.get('Origin');
    const site = request.headers.get('Sec-Fetch-Site');
    return (!site || site === 'same-origin') && (!supplied || supplied === origin);
  };
  const request = (path, method = 'GET', body, moreHeaders = {Origin:origin}, identity = staff) => {
    return prospectingApi(new Request(origin+path, {
      method, body:body === undefined ? undefined : JSON.stringify(body),
      headers:{'Content-Type':'application/json',...moreHeaders},
    }), env, identity, headers, sameOrigin, fetcher);
  };
  return {request,calls,admin,staff,setResult(value){result=value;}};
}

test('CSV preserves source fields, accents, multiline observations and empty values for both delimiters', () => {
  const second = ['Oficina sem telefone','','Contagem'];
  for (const delimiter of [',',';']) {
    const parsed = prospectsFromCsv('\uFEFF'+csvData([row,second],delimiter));
    assert.equal(parsed.total,2);
    assert.deepEqual(parsed.priorities,{P1:1,P2:0,P3:0,unassigned:1});
    assert.deepEqual(Object.values(parsed.rows[0]),row);
    assert.equal(parsed.rows[1].phone,null);
    assert.equal(parsed.rows[1].source_contacted,null);
    assert.equal(parsed.rows[1].source_notes,null);
  }
});

test('CSV accepts the source tab map column and its original priority labels', () => {
  const sourceHeading = heading.map(value => value === 'Link do mapa' ? 'Mapa' : value);
  const priorities = ['P1 · Serviço de aplicação','P2 · Especialista de marca','P3 · Revenda ou oficina geral'];
  const sourceRows = priorities.map(priority => row.map((value,index) => index === 1 ? priority : index === 11 ? 'FALSE' : value));
  const parsed = prospectsFromCsv(csvData(sourceRows,',',sourceHeading));
  assert.deepEqual(parsed.priorities,{P1:1,P2:1,P3:1,unassigned:0});
  assert.deepEqual(parsed.rows.map(({priority,map_url,source_contacted}) => [priority,map_url,source_contacted]),
    ['P1','P2','P3'].map(priority => [priority,row[9],'FALSE']));
  assert.throws(() => prospectsFromCsv(csvData([['Oficina','P1 · Revenda ou oficina geral','Betim']])),/Registro 1.*P1/);
});

test('CSV rejects missing or ambiguous headers and rows whose contents would be dropped', () => {
  assert.throws(() => prospectsFromCsv(csvData([row],',',heading.slice(1))),/13 colunas/);
  assert.throws(() => prospectsFromCsv(csvData([row],',',[...heading,heading[0]])),/13 colunas/);
  assert.throws(() => prospectsFromCsv(csvData([[...row,'valor sem cabeçalho']])),/coluna sem identificação/);
  assert.throws(() => prospectsFromCsv(csvData([['','P3','Betim']])),/Registro 1.*nome/);
  assert.throws(() => prospectsFromCsv(csvData([['Oficina','alta','Betim']])),/Registro 1.*P1/);
  assert.throws(() => prospectsFromCsv(csvData([row])+'\n"apenas abre'),/sem fechamento/);
  assert.throws(() => prospectsFromCsv(csvData([])),/não contém leads/);
  assert.throws(() => prospectsFromCsv('x'.repeat(500001)),/500 KB/);
  assert.throws(() => prospectsFromCsv(csvData(Array.from({length:1001},() => ['Oficina']))),/1\.000 registros/);
});

test('list and detail delegate to the durable user JWT and preserve the private, no-store HTTP boundary', async () => {
  const {request,calls,staff,setResult} = fixture({leads:[lead],owners:[
    {id:staffId,name:'Equipe',private_value:'nao entregar'},
    {id:adminId,name:'Admin'},
    {id:removedId,name:'Conta removida'},
  ]});
  const list = await request(leadPath);
  assert.equal(list.status,200);
  assert.equal(list.headers.get('Cache-Control'),'private, no-store');
  assert.deepEqual(await list.json(),{
    leads:[lead],owners:[{id:staffId,name:'Equipe'},{id:adminId,name:'Admin'}],viewer:{id:staffId,role:'staff'},
  });
  const [rpc] = calls.database;
  assert.equal(rpc.url,'https://supabase.example.test/rest/v1/rpc/rocha_prospecting');
  assert.equal(rpc.init.headers.Authorization,'Bearer fixture-durable-access');
  assert.equal(rpc.init.headers['x-rocha-capability'],'a'.repeat(64));
  assert.deepEqual(rpc.body,{p_action:'list',p_payload:{}});
  assert.deepEqual(calls.session[0],{sid:staff.sid,url:'https://session.internal/token',body:{sub:staffId}});
  const history = [{id:4,kind:'interaction',actor_id:staffId,channel:'phone',summary:'Marcada nova conversa'}];
  setResult({lead,history});
  const detail = await request(leadPath+'/'+leadId);
  assert.deepEqual(await detail.json(),{lead,history});
  assert.deepEqual(calls.database[1].body,{p_action:'detail',p_payload:{id:leadId}});
});

test('authentication, role, method and origin failures do not request any CRM data', async () => {
  const {request,calls,staff} = fixture({});
  assert.equal((await request(leadPath,'GET',undefined,{},null)).status,401);
  assert.equal((await request(leadPath,'GET',undefined,{}, {...staff,sub:removedId})).status,403);
  assert.equal((await request(leadPath,'GET',undefined,{}, {...staff,role:'admin'})).status,403);
  assert.equal((await request(importPath,'POST',{csv:csvData([row]),preview:true})).status,403);
  assert.equal((await request(leadPath,'POST',{company:'Oficina'},{Origin:'https://another.example.test'})).status,403);
  assert.equal((await request(leadPath,'POST',{company:'Oficina'},{})).status,403);
  assert.equal((await request(leadPath,'POST',{company:'Oficina'},{Origin:origin,'Sec-Fetch-Site':'cross-site'})).status,403);
  assert.equal((await request(leadPath,'DELETE')).headers.get('Allow'),'GET, POST');
  assert.equal((await request(leadPath+'/invalid')).status,404);
  assert.deepEqual(calls,{session:[],database:[]});
});

test('validated lead writes use revision and UTC instants while blocking writes to history fields', async () => {
  const {request,calls,setResult} = fixture({lead});
  const create = await request(leadPath,'POST',{company:' Oficina de Teste ',stage:'new',priority:null,owner_id:staffId});
  assert.equal(create.status,201);
  assert.deepEqual(calls.database[0].body,{p_action:'create',p_payload:{fields:{company:'Oficina de Teste',stage:'new',priority:null,owner_id:staffId}}});
  const path = leadPath+'/'+leadId;
  const update = await request(path,'PATCH',{version:1,stage:'visit',next_action_at:'2027-02-28T10:15:00-03:00'});
  assert.equal(update.status,200);
  assert.deepEqual(calls.database[1].body,{p_action:'update',p_payload:{id:leadId,version:1,fields:{stage:'visit',next_action_at:'2027-02-28T13:15:00.000Z'}}});
  const interaction = await request(path+'/interacoes','POST',{
    version:2,channel:'phone',summary:'Retorno do cliente',occurred_at:'2027-02-28T14:00Z',next_action_at:null,
  });
  assert.equal(interaction.status,200);
  assert.deepEqual(calls.database[2].body,{p_action:'interact',p_payload:{
    id:leadId,version:2,channel:'phone',summary:'Retorno do cliente',occurred_at:'2027-02-28T14:00:00.000Z',fields:{next_action_at:null},
  }});
  for (const body of [
    {stage:'visit'},{version:'2',stage:'visit'},{version:2,stage:'hack'},{version:2,owner_id:removedId},
    {version:2,actor_id:removedId},{version:2,first_contact_at:'2027-02-28T10:15:00Z'},
    {version:2,next_action_at:'2027-02-29T10:15:00Z'},{version:2,next_action_at:'2027-02-28T10:15:00'},
  ]) assert.equal((await request(path,'PATCH',body)).status,400);
  assert.equal(calls.database.length,3);
  setResult({error:'conflict',private:'upstream'});
  const stale = await request(path,'PATCH',{version:1,stage:'waiting'});
  assert.equal(stale.status,409);
  assert.deepEqual(Object.keys(await stale.json()),['error']);
});

test('import reports source totals, semantically separates preview and commit, and validates upstream results', async () => {
  const extra = ['Outra oficina','P2','Contagem'];
  const csv = csvData([row,row,extra]);
  const {request,calls,admin,setResult} = fixture({duplicates:1,eligible:1,existing:1,inserted:0});
  const preview = await request(importPath,'POST',{csv,preview:true},{Origin:origin},admin);
  assert.equal(preview.status,200);
  assert.deepEqual(await preview.json(),{total:3,priorities:{P1:2,P2:1,P3:0,unassigned:0},duplicates:1,eligible:1,existing:1,inserted:0});
  assert.equal(calls.database[0].body.p_action,'import');
  assert.deepEqual(calls.database[0].body.p_payload,{rows:prospectsFromCsv(csv).rows,preview:true});
  setResult({duplicates:1,eligible:1,existing:1,inserted:1});
  const commit = await request(importPath,'POST',{csv,preview:false},{Origin:origin},admin);
  assert.equal(commit.status,200);
  assert.equal((await commit.json()).inserted,1);
  assert.equal(calls.database[1].body.p_payload.preview,false);
  setResult({error:'forbidden'});
  assert.equal((await request(importPath,'POST',{csv,preview:false},{Origin:origin},admin)).status,403);
  setResult(new Response('private upstream details',{status:403}));
  const unavailable = await request(leadPath);
  assert.equal(unavailable.status,503);
  assert.doesNotMatch(await unavailable.text(),/upstream details|fixture-durable|supabase/);
});

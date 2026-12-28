import test from 'node:test';
import assert from 'node:assert/strict';
import {aiLedger,reservationUsd,AI_MONTHLY_USD} from './scanner-ai-budget.mjs';
import {scannerAi,validateAiResult,selectAiReferences} from './scanner-ai.mjs';
import {scannerApi} from './scanner-api.mjs';
import {singleCodeKit} from '../../scripts/prepare_scanner_contexts.mjs';

function storage(){
  const data=new Map();let pending=Promise.resolve();
  const store={data,get:async key=>structuredClone(data.get(key)),put:async(key,value)=>{data.set(key,structuredClone(value));},
    transaction:fn=>{const result=pending.then(()=>fn(store));pending=result.catch(()=>{});return result;}};
  return store;
}
const now=Date.parse('2026-12-28T12:00:00Z'),user='a'.repeat(64),key='b'.repeat(64);
const reserve=(store,patch={},time=now)=>aiLedger(store,'/ai/reserve',{user,key,model:'gpt-6-luna',...patch},time).then(r=>r.json());
test('concurrent reservations and per-user overlap cannot exceed the shared ceiling',async()=>{
  const store=storage();await store.put('ai:ledger:2026-12',{committed:AI_MONTHLY_USD-reservationUsd('gpt-6-luna')*1.5,active:[],users:{},cache:[],cooldown:0});
  const rows=await Promise.all([reserve(store),reserve(store,{user:'c'.repeat(64)})]);
  assert.deepEqual(rows.map(r=>r.state).sort(),['budget_limit','reserved']);
  assert((await store.get('ai:ledger:2026-12')).committed<=AI_MONTHLY_USD);
});
test('crashes/timeouts retain conservative charge while slots eventually expire',async()=>{
  const store=storage(),first=await reserve(store);
  assert.equal((await reserve(store)).state,'busy');
  assert.equal((await reserve(store,{},now+61000)).state,'reserved');
  assert.equal((await store.get('ai:ledger:2026-12')).committed,first.reservedUsd*2);
});
test('actual tokens reconcile once and cache is user-scoped, version-keyed and expiring',async()=>{
  const store=storage(),ticket=await reserve(store),result={state:'similar',candidates:[]};
  const body={user,key,id:ticket.id,month:ticket.month,usage:{input_tokens:1000,output_tokens:100},result};
  await aiLedger(store,'/ai/settle',body,now);
  const charged=(await store.get('ai:ledger:2026-12')).committed;
  assert.equal(charged,.00015*1.25);
  await aiLedger(store,'/ai/settle',body,now);
  assert.equal((await store.get('ai:ledger:2026-12')).committed,charged);
  assert.equal((await reserve(store)).state,'cached');
  assert.equal((await reserve(store,{user:'c'.repeat(64)})).state,'reserved');
  assert.equal((await reserve(store,{key:'d'.repeat(64)})).state,'reserved');
});
test('user hourly limit persists and UTC month has a new budget',async()=>{
  const store=storage();
  for(let i=0;i<10;i++)assert.equal((await reserve(store,{},now+i*61000)).state,'reserved');
  assert.equal((await reserve(store,{},now+11*61000)).state,'user_limit');
  assert.equal((await reserve(store,{},Date.parse('2027-01-01T00:00:01Z'))).state,'reserved');
});
const candidate={code:'1023',reason:'Curvatura e base semelhantes.',differences:['Ângulo da tomada diferente.'],confidence:'medium',measurements:['length']};
test('unknown codes, kit SKUs, duplicate codes and invented dimensions are rejected',()=>{
  const allowed=new Set(['1023']);
  for(const row of [{...candidate,code:'KIT10544'},{...candidate,code:'FAKE'},{...candidate,reason:'Comprimento 40mm'}])
    assert.throws(()=>validateAiResult({insufficientEvidence:false,candidates:[row]},allowed));
  assert.throws(()=>validateAiResult({insufficientEvidence:false,candidates:[candidate,candidate]},allowed));
  assert.equal(validateAiResult({insufficientEvidence:false,candidates:[candidate]},allowed).humanConfirmationRequired,true);
  assert.deepEqual(validateAiResult({insufficientEvidence:true,candidates:[candidate]},allowed).candidates,[]);
});
test('selection diversifies codes and adds only a genuine additional angle',()=>{
  const refs=[{id:'one',code:'1023',angle:'front'},{id:'two',code:'1023',angle:'side'},{id:'three',code:'1016',angle:'front'}];
  assert.deepEqual(selectAiReferences([{code:'1023',id:'one'},{code:'1023',id:'two'},{code:'1016',id:'three'}],refs).map(r=>r.id),['one','three','two']);
});
test('only documented multi-unit single-code kits can propose individual crops',()=>{
  assert.deepEqual(singleCodeKit({composicao:'0912: 02 PC'}),{code:'0912',quantity:2});
  assert.equal(singleCodeKit({composicao:'0912: 02 PC / 0912A: 01 PC'}),null);
  assert.equal(singleCodeKit({composicao:'0912: 01 PC'}),null);
  assert.equal(singleCodeKit({composicao:'0912: 02 PAR'}),null);
  assert.equal(singleCodeKit({composicao:'0912: 02 PC / ?'}),null);
});
async function fixture(){
  // JPEG parser fixture; these tests make no visual-quality claim.
  const bytes=Buffer.alloc(32);Buffer.from([255,216,255,192,0,11,8,0,40,0,40,1,1,17,0,255,218,0,8,1,1,0,0,63,0,1]).copy(bytes);bytes[30]=255;bytes[31]=217;
  const photo=bytes.toString('base64');
  const vector=Array(56).fill(.5),reference={id:'seed-'+'1'.repeat(24),code:'1023',vector};
  const store=storage();
  return {body:{photo,vector,scope:'full'},context:{env:{SCANNER_AI_ENABLED:'true',OPENAI_API_KEY:'test-only'},identity:{sub:'qa'},
    stub:{fetch:async request=>aiLedger(store,new URL(request.url).pathname,await request.json())},parts:[{code:'1023'}],references:[reference],byPart:new Map(),data:{},
    loadImage:async()=>new Response(Buffer.from(photo,'base64'))},store};
}
test('Responses request sends actual images, strict schema, no tools or customer data and no storage',async()=>{
  const {body,context}=await fixture();let calls=0;
  const result=await scannerAi(body,{...context,fetcher:async(url,request)=>{
    calls++;assert.equal(url,'https://api.openai.com/v1/responses');
    const payload=JSON.parse(request.body);assert.equal(payload.model,'gpt-6-luna');assert.equal(payload.store,false);assert.equal(payload.tools,undefined);
    assert.equal(payload.text.format.strict,true);assert.equal(payload.max_output_tokens,1800);
    assert.equal(payload.input[0].content.filter(row=>row.type==='input_image').length,2);
    return Response.json({status:'completed',usage:{input_tokens:1000,output_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({candidates:[candidate],insufficientEvidence:false})}]}]});
  }});
  assert.equal(result.state,'similar');assert.equal(result.candidates[0].code,'1023');assert.equal(calls,1);
  assert.equal(result.analyses[0].inputTokens,1000);
  const cached=await scannerAi(body,{...context,fetcher:async()=>{throw Error('cache must prevent IO');}});
  assert.equal(cached.cached,true);
});
test('provider errors are hidden, never retried and keep reservations; next attempt is circuit-broken',async()=>{
  const {body,context,store}=await fixture();let calls=0;
  const fetcher=async()=>{calls++;return new Response('private provider error',{status:429});};
  assert.equal((await scannerAi(body,{...context,fetcher})).state,'provider_unavailable');
  assert.equal((await scannerAi(body,{...context,fetcher})).state,'provider_unavailable');
  assert.equal(calls,1);assert.equal([...store.data.values()][0].committed,reservationUsd('gpt-6-luna'));
});
test('Terra is a budgeted second analysis only for multiple uncertain candidates and its result is reused',async()=>{
  const {body,context}=await fixture();context.env.SCANNER_AI_TERRA_ENABLED='true';
  context.parts.push({code:'1016'});context.references.push({...context.references[0],id:'seed-'+'2'.repeat(24),code:'1016'});
  const calls=[],fetcher=async(url,request)=>{
    const model=JSON.parse(request.body).model;calls.push(model);
    const rows=model==='gpt-6-luna'?[candidate,{...candidate,code:'1016'}]:[{...candidate,confidence:'high'}];
    return Response.json({status:'completed',usage:{input_tokens:1000,output_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({candidates:rows,insufficientEvidence:false})}]}]});
  };
  assert.equal((await scannerAi(body,{...context,fetcher})).model,'gpt-6.1-terra');
  assert.deepEqual(calls,['gpt-6-luna','gpt-6.1-terra']);
  assert.equal((await scannerAi(body,{...context,fetcher})).model,'gpt-6.1-terra');assert.equal(calls.length,2);
});
test('disabled or missing-key scanner never calls the provider',async()=>{
  for(const env of [{},{SCANNER_AI_ENABLED:'true'}]){
    assert.equal((await scannerAi({}, {env,fetcher:async()=>{throw Error('unexpected');}})).state,'disabled');
  }
});
test('AI endpoint requires authentication, same origin and POST but allows authenticated staff',async()=>{
  const call=(identity,method='POST',origin='https://scanner.local',same=true)=>scannerApi(new Request('https://scanner.local/api/scanner/analisar',
    {method,headers:{Origin:origin,'Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{})}),{},identity,type=>({'Content-Type':type}),()=>same);
  assert.equal((await call(null)).status,401);
  assert.equal((await call({role:'operator'},'GET')).status,405);
  assert.equal((await call({role:'operator'},'POST','https://evil.invalid')).status,403);
  assert.equal((await call({role:'operator'},'POST','https://scanner.local',false)).status,403);
  assert.equal((await call({role:'operator'})).status,200);
});

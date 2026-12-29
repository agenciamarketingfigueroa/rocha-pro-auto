import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {salesManualSyncApi} from './sales-manual-sync.mjs';

const script=await readFile(new URL('../apps-script/ManualSync.gs',import.meta.url),'utf8');
const secret='f'.repeat(64);
const origin='https://interno.example.test';
const endpoint=origin+'/api/vendas/sincronizacao';
const env={SALES_SOURCE:'supabase',AUTH_PROVIDER:'supabase',AUTH_SESSION_STORE:'durable',SALES_SYNC_SHARED_SECRET:secret,
  SALES_SYNC_WEB_APP_URL:'https://script.google.com/macros/s/synthetic-execution-id/exec'};
const admin={role:'admin',sub:'synthetic-admin'};
const id='aaaaaaaa-0000-4000-8000-000000000001';
const other='aaaaaaaa-0000-4000-8000-000000000002';
const saleStamp='2026-12-29T15:44:00.000Z';
const stockStamp='2026-12-29T15:40:00.000Z';
const headers=()=>({'Cache-Control':'private, no-store'});
const sameOrigin=r=>!r.headers.get('Origin')||r.headers.get('Origin')===origin;
const post=(value=id,from=origin)=>new Request(endpoint,{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify({id:value})});
const status=value=>new Request(endpoint+'?id='+value);

function fixture() {
  const properties=new Map([['SALES_SYNC_SHARED_SECRET',secret],['SPREADSHEET_ID','synthetic']]);
  const props={getProperty:key=>properties.get(key),setProperty:(key,value)=>properties.set(key,value),getProperties:()=>Object.fromEntries(properties)};
  const state={lock:false,hold:false,fail:false,runs:[],active:null,checkedStatus:null};
  const context={console:{warn(){}},Utilities:{Charset:{UTF_8:'utf8'},computeHmacSha256Signature:(message,key)=>[...createHmac('sha256',key).update(message).digest()]},
    LockService:{getScriptLock:()=>({tryLock:()=>!(state.hold||state.lock)&&(state.lock=true),releaseLock:()=>{state.lock=false;}})},
    PropertiesService:{getScriptProperties:()=>props},ContentService:{MimeType:{JSON:'json'},createTextOutput:value=>({setMimeType:()=>value})},
    importTab_(_props,_config,tab){
      state.runs.push(tab);
      const envelope={...state.active,action:'status'};
      envelope.signature=createHmac('sha256',secret).update(['rocha-sales-sync-v1',envelope.action,envelope.id,envelope.at].join('\n')).digest('hex');
      state.checkedStatus=context.manualSyncRequest_(envelope,props,Date.now()).state;
      if(tab==='Pedidos'&&state.fail)throw Error('STATUS_REVIEW');
      return tab==='Pedidos'?saleStamp:stockStamp;
    },syncError_:error=>error.message};
  runInNewContext(script,context);
  let output;
  async function fetcher(url,options) {
    if(url.startsWith('https://script.google.com')) {
      assert.equal(options.method,'POST');
      assert.equal(options.redirect,'manual');
      state.active=JSON.parse(options.body);
      assert.ok(!url.includes(state.active.signature));
      output=context.doPost({postData:{contents:options.body},parameter:{}});
      return new Response(null,{status:302,headers:{Location:'https://script.googleusercontent.com/macros/echo?demo=1'}});
    }
    assert.equal(options.method,'GET');assert.equal(options.body,undefined);assert.equal(options.headers,undefined);
    return new Response(output,{headers:{'Content-Type':'application/json'}});
  }
  return {state,fetcher,context};
}

test('manual and scheduled synchronization share the lock, signed jobs are idempotent and status is available while running',async()=>{
  const {fetcher,state,context}=fixture();
  const run=request=>salesManualSyncApi(request,env,admin,headers,sameOrigin,fetcher);
  assert.equal(JSON.parse(context.doPost({postData:{contents:JSON.stringify({action:'start',id,at:Date.now(),signature:secret})}})).state,'denied');
  state.hold=true;
  assert.deepEqual(await (await run(post())).json(),{state:'busy'});
  assert.deepEqual(state.runs,[]);
  state.hold=false;
  const done=await (await run(post())).json();
  assert.equal(state.checkedStatus,'running');
  assert.deepEqual(state.runs,['Pedidos','Estoque']);
  assert.equal(done.state,'succeeded');assert.equal(done.salesAsOf,saleStamp);assert.equal(done.stockAsOf,stockStamp);
  assert.deepEqual(await (await run(post())).json(),done);
  assert.deepEqual(await (await run(status(id))).json(),done);
  assert.equal((await (await run(post(other))).json()).state,'cooldown');
  assert.equal(state.runs.length,2);
});

test('lost replies recover by job id, partial Apps Script failures are never successful',async()=>{
  const {fetcher,state}=fixture();
  const lost=async(url,options)=>{
    const response=await fetcher(url,options);
    if(options.method==='GET')throw new DOMException('timeout','TimeoutError');
    return response;
  };
  state.fail=true;
  const missing=await salesManualSyncApi(post(),env,admin,headers,sameOrigin,lost);
  assert.equal(missing.status,202);
  const statusResponse=await salesManualSyncApi(status(id),env,admin,headers,sameOrigin,fetcher);
  assert.deepEqual(await statusResponse.json(),{state:'failed',message:'Há uma situação de pedido que exige conferência na planilha.'});
  assert.deepEqual(state.runs,['Pedidos','Estoque']);
});

test('sync rejects anonymous, unauthorized, cross-origin and unsafe redirects before sending or exposing credentials',async()=>{
  let calls=0;
  const upstream=async()=>{calls++;return new Response(null,{status:302,headers:{Location:'https://wrong.example.test/macros/echo'}});};
  const run=(request,identity=admin,settings=env)=>salesManualSyncApi(request,settings,identity,headers,sameOrigin,upstream);
  for(const [request,identity,code] of [[post(),null,401],[post(),{...admin,role:'staff'},403],[post(id,'https://other.example.test'),admin,403],[post('bad'),admin,400]]) {
    assert.equal((await run(request,identity)).status,code);
  }
  assert.equal((await run(post(),admin,{...env,SALES_SYNC_WEB_APP_URL:'https://script.google.com/macros/s/synthetic-execution-id/exec?secret=bad'})).status,503);
  assert.equal(calls,0);
  assert.equal((await run(post())).status,502);
  assert.equal(calls,1);
});

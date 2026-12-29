import test from 'node:test';
import assert from 'node:assert/strict';
import {SupabaseSession,storeSupabaseSession,getSupabaseToken,REMEMBER_SESSION_SECONDS} from './supabase-session.mjs';
import worker from './worker.mjs';
import {importSalesOnce} from './sales-import-once.mjs';

const sub='00000000-0000-4000-8000-000000000001';
const sid='a'.repeat(43);
const origin='https://interno.example.test';
function fixture() {
  const instances=new Map(),records=new Map();
  const env={AUTH_PROVIDER:'supabase',AUTH_SESSION_STORE:'durable',SALES_SOURCE:'supabase',SUPABASE_URL:'https://project.example.test',SUPABASE_API_KEY:'synthetic-key',SUPABASE_WORKER_KEY:'a'.repeat(64),AUTH_USERS_JSON:JSON.stringify({[sub]:'admin'}),SESSION_SECRET:'synthetic-secret-at-least-thirty-two-characters',LOGIN_LIMITER:{limit:async()=>({success:true})},PRIVATE_ASSETS:{fetch:async()=>new Response('fixture')}};
  env.SUPABASE_SESSIONS={idFromName:id=>id,get:id=>{
    if(!instances.has(id)) {
      const data=new Map();records.set(id,data);
      const storage={get:async k=>structuredClone(data.get(k)),put:async(k,v)=>data.set(k,structuredClone(v)),deleteAll:async()=>data.clear(),setAlarm:async()=>{}};
      instances.set(id,new SupabaseSession({storage},env));
    }
    return {fetch:(url,options)=>instances.get(id).fetch(new Request(url,options))};
  }};
  return {env,records};
}
const upstream=(expiresAt=Date.now()+3600000)=>({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expiresAt});

test('sessions encrypt tokens, restrict identity and serialize token refresh',async t=>{
  const {env,records}=fixture();
  await storeSupabaseSession(env,sid,sub,upstream(Date.now()+500),Date.now()+300000);
  const serialized=JSON.stringify([...records.get(sid)]);
  assert.ok(!serialized.includes('synthetic-access'));
  assert.ok(!serialized.includes('synthetic-refresh'));
  await assert.rejects(()=>getSupabaseToken(env,sid,'00000000-0000-4000-8000-000000000002'));
  let calls=0;
  t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({access_token:'new-access',refresh_token:'new-refresh',expires_in:3600,user:{id:sub}});});
  const result=await Promise.all([getSupabaseToken(env,sid,sub),getSupabaseToken(env,sid,sub)]);
  assert.deepEqual(result,['new-access','new-access']);assert.equal(calls,1);
  assert.ok(!JSON.stringify([...records.get(sid)]).includes('new-refresh'));
});

test('durable login keeps Supabase tokens off browser and uses scoped capability for RPC',async t=>{
  const {env}=fixture();let salesCalls=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.includes('/auth/v1/token')) return Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,user:{id:sub,email_confirmed_at:'2026-01-01'}});
    assert.equal(options.headers.Authorization,'Bearer synthetic-access');
    assert.equal(options.headers['x-rocha-capability'],'a'.repeat(64));
    if(url.endsWith('/rocha_authenticated_sales_snapshot')) {salesCalls++;return Response.json({as_of:'2026-12-01T00:00:00Z',rows:[]});}
    assert.ok(url.endsWith('/rocha_authenticated_stock_snapshot'));return Response.json({as_of:null,rows:null});
  });
  const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'email=user%40example.test&password=synthetic-password'}),env);
  assert.equal(login.status,303);
  const cookie=login.headers.get('set-cookie');
  assert.ok(!cookie.includes('synthetic-access')&&!cookie.includes('synthetic-refresh')&&!cookie.includes('synthetic-capability'));
  const response=await worker.fetch(new Request(origin+'/api/vendas',{headers:{Cookie:cookie}}),env);
  assert.equal(response.status,200);assert.equal((await response.json()).mode,'live');assert.equal(salesCalls,1);
  const logout=await worker.fetch(new Request(origin+'/logout',{method:'POST',headers:{Cookie:cookie,Origin:origin}}),env);
  assert.equal(logout.status,303);
  const after=await worker.fetch(new Request(origin+'/api/vendas',{headers:{Cookie:cookie}}),env);
  assert.equal(after.status,401);
});

test('remembered durable login lasts 30 days, refreshes after eight hours and remains revocable',async t=>{
  let now = Date.now();
  t.mock.method(Date,'now',()=>now);
  const {env,records}=fixture();
  let refreshes=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.includes('/auth/v1/token')) {
      if(url.includes('refresh_token')) {refreshes++;assert.equal(JSON.parse(options.body).refresh_token,'synthetic-refresh');}
      return Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,user:{id:sub,email_confirmed_at:'2026-01-01'}});
    }
    return Response.json({as_of:null,rows:null});
  });
  const login=async remember=>worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({email:'user@example.test',password:'synthetic-password',remember})}),env);
  const normal=await login('');
  assert.equal(normal.status,303);
  assert.doesNotMatch(normal.headers.get('Set-Cookie'),/Max-Age|Expires=/);
  const remembered=await login('1');
  assert.equal(remembered.status,303);
  const cookie=remembered.headers.get('Set-Cookie');
  assert.match(cookie,/Max-Age=2592000/);
  assert.doesNotMatch(cookie,/synthetic-access|synthetic-refresh|synthetic-password/);
  const payload=JSON.parse(Buffer.from(cookie.split('=')[1].split('.')[0],'base64url'));
  assert.equal(payload.expires,now+REMEMBER_SESSION_SECONDS*1000);
  const req=path=>new Request(origin+path,{headers:{Cookie:cookie.split(';')[0]}});
  now+=9*60*60*1000;
  assert.equal((await worker.fetch(new Request(origin+'/',{headers:{Cookie:normal.headers.get('Set-Cookie').split(';')[0]}}),env)).status,303);
  assert.equal((await worker.fetch(req('/'),env)).status,200);
  assert.equal(await getSupabaseToken(env,payload.sid,sub),'synthetic-access');
  assert.equal(refreshes,1);
  assert.equal((await worker.fetch(req('/'),{...env,AUTH_USERS_JSON:'{}'})).status,303);
  now=payload.expires-1;
  assert.equal((await worker.fetch(req('/'),env)).status,200);
  now++;
  assert.equal((await worker.fetch(req('/'),env)).status,303);
  assert.ok(!JSON.stringify([...records.values()].map(data=>[...data])).includes('synthetic-refresh'));
  const fresh=await login('1');
  const freshCookie=fresh.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await worker.fetch(new Request(origin+'/logout',{method:'POST',headers:{Cookie:freshCookie,Origin:origin}}),env)).status,303);
  assert.equal((await worker.fetch(new Request(origin+'/',{headers:{Cookie:freshCookie}}),env)).status,303);
});

test('prospecting routes require an allowlisted durable email session', async t => {
  const {env} = fixture();
  const api = '/api/prospeccao/leads';
  let rpcCalls = 0;
  t.mock.method(globalThis,'fetch',async (url,options) => {
    if (url.includes('/auth/v1/token?')) return Response.json({
      access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,
      user:{id:sub,email_confirmed_at:'2026-01-01'},
    });
    assert.ok(url.endsWith('/rocha_prospecting'));
    assert.equal(options.headers.Authorization,'Bearer synthetic-access');
    assert.equal(options.headers['x-rocha-capability'],env.SUPABASE_WORKER_KEY);
    assert.deepEqual(JSON.parse(options.body),{p_action:'list',p_payload:{}});
    rpcCalls++;
    return Response.json({leads:[],owners:[{id:sub,name:'user@example.test'}]});
  });

  const get = (path,cookie,method = 'GET') => worker.fetch(new Request(origin+path,{
    method,headers:cookie ? {Cookie:cookie} : {},
  }),env);
  assert.equal((await get('/prospeccao')).headers.get('Location'),'/login');
  assert.equal((await get(api)).status,401);
  assert.equal(rpcCalls,0);

  const login = await worker.fetch(new Request(origin+'/login',{
    method:'POST',headers:{Origin:origin},body:new URLSearchParams({email:'user@example.test',password:'synthetic-password'}),
  }),env);
  assert.equal(login.status,303);
  const cookie = login.headers.get('Set-Cookie').split(';')[0];
  assert.match(await (await get('/',cookie)).text(),/href="\/prospeccao"/);
  const page = await get('/prospeccao/',cookie);
  assert.equal(page.status,200);
  assert.equal(page.headers.get('Cache-Control'),'private, no-store');
  const html = await page.text();
  assert.match(html,/Prospecção de Clientes/);
  assert.match(html,/href="\/prospeccao" aria-current="page"/);
  const nonce = page.headers.get('Content-Security-Policy').match(/'nonce-([^']+)'/)[1];
  assert.ok(html.includes(`<script type="module" nonce="${nonce}" src="/prospeccao/prospecting-client.mjs"></script>`));
  assert.match(page.headers.get('Content-Security-Policy'),/script-src 'self' 'nonce-/);
  assert.doesNotMatch(html,/synthetic-access|synthetic-refresh|user@example\.test/);
  assert.equal(await (await get('/prospeccao',cookie,'HEAD')).text(),'');

  const list = await get(api,cookie);
  assert.equal(list.status,200);
  assert.equal(list.headers.get('Cache-Control'),'private, no-store');
  assert.deepEqual((await list.json()).viewer,{id:sub,role:'admin'});
  env.AUTH_USERS_JSON = JSON.stringify({[sub]:'staff'});
  assert.doesNotMatch(await (await get('/prospeccao',cookie)).text(),/id="crm-import"/);
  env.AUTH_USERS_JSON = '{}';
  assert.equal((await get(api,cookie)).status,401);
  assert.equal((await get('/prospeccao',cookie)).headers.get('Location'),'/login');
  assert.equal(rpcCalls,1);
});

test('durable session storage refuses expiration beyond the remember limit',async t=>{
  const now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const {env}=fixture();
  await assert.rejects(()=>storeSupabaseSession(env,sid,sub,upstream(),now+REMEMBER_SESSION_SECONDS*1000+1));
  await storeSupabaseSession(env,sid,sub,upstream(),now+REMEMBER_SESSION_SECONDS*1000);
});

test('one-time import requires feature flag, admin session and same origin; keeps secrets and data out of HTML',async t=>{
  const {env}=fixture();
  env.SUPABASE_IMPORT_KEY='b'.repeat(64);
  let calls=0,fail=false;
  const payload=JSON.stringify({version:1,source:'fixture',observed_at:'2026-01-01T00:00:00Z',rows:[{order_id:'synthetic-order-90071992547409931'}]});
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.includes('/auth/v1/token'))return Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,user:{id:sub,email_confirmed_at:'2026-01-01'}});
    assert.ok(url.endsWith('/rocha_import_sales_once'));calls++;
    assert.equal(options.headers.Authorization,'Bearer synthetic-access');
    const input=JSON.parse(options.body);
    assert.equal(input.p_capability,'b'.repeat(64));assert.equal(input.p_batch_text,payload);
    return fail?new Response('private details',{status:400}):Response.json({applied:1,replayed:false});
  });
  const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'email=user%40example.test&password=synthetic-password'}),env);
  const cookie=login.headers.get('set-cookie');
  const get=()=>worker.fetch(new Request(origin+'/admin/importacao',{headers:{Cookie:cookie}}),env);
  const post=(from=origin)=>{const form=new FormData();form.append('batch',new Blob([payload],{type:'application/json'}),'fixture.json');return worker.fetch(new Request(origin+'/admin/importacao',{method:'POST',headers:{Cookie:cookie,Origin:from},body:form}),env);};
  assert.equal((await get()).status,404);
  env.ONE_TIME_SALES_IMPORT='enabled';
  assert.equal((await worker.fetch(new Request(origin+'/admin/importacao'),env)).status,303);
  env.AUTH_USERS_JSON=JSON.stringify({[sub]:'staff'});assert.equal((await get()).status,403);assert.equal((await post()).status,403);
  env.AUTH_USERS_JSON=JSON.stringify({[sub]:'admin'});
  assert.equal((await post('https://attacker.example.test')).status,403);
  const missingOrigin=new FormData();missingOrigin.append('batch',new Blob([payload]),'fixture.json');
  assert.equal((await worker.fetch(new Request(origin+'/admin/importacao',{method:'POST',headers:{Cookie:cookie},body:missingOrigin}),env)).status,403);
  const formHtml=await (await get()).text();
  assert.ok(!formHtml.includes(env.SUPABASE_IMPORT_KEY) && !formHtml.includes('synthetic-access'));
  const success=await post();const html=await success.text();
  assert.equal(success.status,200);assert.match(html,/Registros aplicados: 1/);
  assert.ok(!html.includes(env.SUPABASE_IMPORT_KEY)&&!html.includes('synthetic-access')&&!html.includes('synthetic-order-90071992547409931'));
  fail=true;const failure=await post();assert.equal(failure.status,400);assert.ok(!(await failure.text()).includes('private details'));assert.equal(calls,2);
});

test('one-time import rejects oversized bodies and an import key reused for reads',async()=>{
  const {env}=fixture();env.SUPABASE_IMPORT_KEY='b'.repeat(64);
  const oversized=new Request(origin+'/admin/importacao',{method:'POST',headers:{'content-type':'multipart/form-data; boundary=test','content-length':'10000001'},body:'x'});
  await assert.rejects(()=>importSalesOnce(oversized,env,'synthetic-access'));
  env.SUPABASE_IMPORT_KEY=env.SUPABASE_WORKER_KEY;
  const reused=new Request(origin+'/admin/importacao',{method:'POST',headers:{'content-type':'multipart/form-data; boundary=test'},body:'x'});
  await assert.rejects(()=>importSalesOnce(reused,env,'synthetic-access'));
});

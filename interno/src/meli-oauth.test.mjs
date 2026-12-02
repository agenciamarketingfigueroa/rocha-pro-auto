import test from 'node:test';
import assert from 'node:assert/strict';
import {MercadoLivreConnection,MELI_CALLBACK,finishMeliAuthorization,connectedAccessToken,connectionStatus} from './meli-oauth.mjs';
import worker from './worker.mjs';

function fixture() {
  const values=new Map();let alarm=null;
  const state={storage:{get:async key=>structuredClone(values.get(key)),put:async(key,value)=>{values.set(key,structuredClone(value));},delete:async key=>values.delete(key),list:async({prefix})=>new Map([...values].filter(([key])=>key.startsWith(prefix))),setAlarm:async value=>{alarm=value;},deleteAlarm:async()=>{alarm=null;}}};
  const env={MELI_CLIENT_ID:'123456',MELI_CLIENT_SECRET:'synthetic-client-secret',SESSION_SECRET:'synthetic-oauth-key-with-at-least-thirty-two-characters'};
  const object=new MercadoLivreConnection(state,env);
  env.MELI_CONNECTION={idFromName:name=>name,get:()=>({fetch:(request,options)=>object.fetch(request instanceof Request?request:new Request(request,options))})};
  return {values,state,env,object,alarm:()=>alarm};
}
const rawToken=(expiry=3600)=>({access_token:'synthetic-access-secret',refresh_token:'synthetic-refresh-secret',user_id:123,expires_in:expiry});
const call=(object,path,body)=>object.fetch(new Request('https://connection.internal'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}));

test('new connection has no credential and no invented connected state',async()=>{
  const f=fixture();
  assert.equal(await connectedAccessToken(f.env),null);
  assert.equal((await connectionStatus(f.env)).connected,false);
});

test('OAuth state and PKCE protect the callback; credentials are encrypted at rest and absent from public status',async t=>{
  const f=fixture();let exchanges=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.endsWith('/oauth/token')) {
      exchanges++;
      assert.equal(options.body.get('redirect_uri'),MELI_CALLBACK);
      assert.equal(options.body.get('grant_type'),'authorization_code');
      assert.equal(options.body.get('code_verifier').length,43);
      return Response.json(rawToken());
    }
    assert.equal(url,'https://api.mercadolibre.com/users/me');
    return Response.json({id:123,site_id:'MLB',nickname:'RochaPro'});
  });
  const begin=await f.object.fetch(new Request('https://connection.internal/begin',{method:'POST'}));
  const {state,url}=await begin.json();
  const target=new URL(url);
  assert.equal(target.origin,'https://auth.mercadolivre.com.br');assert.equal(target.searchParams.get('code_challenge_method'),'S256');assert.equal(target.searchParams.get('code_challenge').length,43);
  assert.doesNotMatch(JSON.stringify([...f.values.values()]),/verifier|synthetic-client-secret/);
  assert.equal((await call(f.object,'/complete',{state,code:'test-code'})).status,200);
  assert.equal((await call(f.object,'/complete',{state,code:'test-code'})).status,400,'state is single use');
  assert.equal(exchanges,1);
  assert.doesNotMatch(JSON.stringify([...f.values.values()]),/synthetic-access-secret|synthetic-refresh-secret/);
  const status=await connectionStatus(f.env);
  assert.equal(status.connected,true);assert.equal(status.account,'RochaPro');
  assert.doesNotMatch(JSON.stringify(status),/access_token|refresh_token|synthetic/);
  assert.ok(f.alarm()>Date.now());
});

test('refresh requests are serialized and rotated credentials survive a new object instance',async t=>{
  const f=fixture();await f.object.persist(rawToken(1),'RochaPro');let calls=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls++;assert.equal(options.body.get('grant_type'),'refresh_token');assert.equal(options.body.get('refresh_token'),'synthetic-refresh-secret');
    return Response.json({...rawToken(),access_token:'rotated-access',refresh_token:'rotated-refresh'});
  });
  const results=await Promise.all(Array.from({length:3},()=>call(f.object,'/token')));
  assert.ok(results.every(result=>result.status===200));assert.equal(calls,1);
  const replacement=new MercadoLivreConnection(f.state,f.env);
  assert.equal((await (await call(replacement,'/token')).json()).access_token,'rotated-access');
  assert.equal(calls,1);
});

test('revoked refresh requires consent again, does not leak upstream errors, and stops alarms',async t=>{
  const f=fixture();await f.object.persist(rawToken(1),'RochaPro');
  t.mock.method(globalThis,'fetch',async()=>Response.json({error:'invalid_grant',details:'secret upstream detail'},{status:400}));
  const result=await call(f.object,'/token');assert.equal(result.status,401);assert.equal((await result.json()).error,'reauthorize');
  assert.equal(f.values.has('token'),false);assert.equal(f.alarm(),null);
  assert.equal((await connectionStatus(f.env)).reauthorize,true);
});

test('expired states and forged browser state cookies never exchange a code',async()=>{
  const f=fixture();const {state}=await (await f.object.fetch(new Request('https://connection.internal/begin',{method:'POST'}))).json();
  const saved=f.values.get('state:'+state);saved.expiresAt=0;f.values.set('state:'+state,saved);
  assert.equal((await call(f.object,'/complete',{state,code:'test'})).status,400);
  let called=false;f.env.MELI_CONNECTION.get=()=>({fetch:()=>{called=true;throw new Error('must not call');}});
  const response=await finishMeliAuthorization(new Request(MELI_CALLBACK+'?state='+state+'&code=private-code'),f.env,{'Content-Type':'text/html'},'test-nonce');
  assert.equal(called,false);const html=await response.text();assert.match(html,/result=invalid/);assert.doesNotMatch(html,/private-code/);assert.match(response.headers.get('Set-Cookie'),/Max-Age=0/);
});

test('only administrators can initiate OAuth and browser POST needs our origin',async()=>{
  const f=fixture();const env={...f.env,ADMIN_PASSWORD:'admin-test',STAFF_PASSWORD:'staff-test',LOGIN_LIMITER:{limit:async()=>({success:true})},PRIVATE_ASSETS:{fetch:async()=>new Response('asset')}};
  const origin='https://interno.rochaproauto.com.br';
  for(const [password,expected]of [['staff-test',403],['admin-test',303]]) {
    const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password})}),env);
    const Cookie=login.headers.get('Set-Cookie').split(';')[0];
    const response=await worker.fetch(new Request(origin+'/mercado-livre/conectar',{method:'POST',headers:{Cookie,Origin:origin}}),env);
    assert.equal(response.status,expected);
    if(expected===303){assert.match(response.headers.get('Location'),/^https:\/\/auth\.mercadolivre\.com\.br\//);assert.match(response.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Lax/);}
    assert.equal((await worker.fetch(new Request(origin+'/mercado-livre/conectar',{method:'POST',headers:{Cookie,Origin:'https://other.example'}}),env)).status,403);
  }
});

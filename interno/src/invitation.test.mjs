import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {acceptInvitation} from './supabase-server.mjs';

const id='11111111-1111-4111-8111-111111111111', hash='a'.repeat(64), password='synthetic-password-123';
const env={AUTH_PROVIDER:'supabase',SUPABASE_URL:'https://project.example.test',SUPABASE_API_KEY:'fixture',AUTH_USERS_JSON:JSON.stringify({[id]:'staff'}),SESSION_SECRET:'fixture-secret-at-least-32-characters',PRIVATE_ASSETS:{fetch:async()=>new Response('fixture')},LOGIN_LIMITER:{limit:async()=>({success:true})}};

test('invitation verification updates only an allowlisted confirmed user, without exposing session',async()=>{
  let used=false,updates=0;
  const fake=async(url,options)=>{
    if(url.endsWith('/verify')) {assert.deepEqual(JSON.parse(options.body),{token_hash:hash,type:'invite'}); if(used)return new Response(null,{status:400});used=true;return Response.json({access_token:'fixture-access',user:{id,email_confirmed_at:'2026-01-01'}});}
    assert.match(url,/\/auth\/v1\/user$/);assert.equal(options.headers.Authorization,'Bearer fixture-access');assert.equal(JSON.parse(options.body).password,password);updates++;return Response.json({});
  };
  assert.equal(await acceptInvitation(env,hash,password,fake),true);
  assert.equal(await acceptInvitation(env,hash,password,fake),false);
  assert.equal(updates,1);
  assert.equal(await acceptInvitation(env,'invalid',password,()=>{throw Error('unexpected')}),false);
  assert.equal(await acceptInvitation(env,hash,'short',()=>{throw Error('unexpected')}),false);
  let calls=0;
  assert.equal(await acceptInvitation({...env,AUTH_USERS_JSON:'{}'},hash,password,async()=>{calls++;return Response.json({access_token:'fixture-access',user:{id,email_confirmed_at:'2026-01-01'}})}),false);
  assert.equal(calls,1);
  assert.equal(await acceptInvitation(env,hash,password,async()=>{throw Error('private detail')}),false);
});

test('invitation page and endpoint enforce origin, throttling and generic errors',async()=>{
  const origin='https://internal.example.test';
  const page=await worker.fetch(new Request(origin+'/convite'),env);const html=await page.text();
  assert.equal(page.status,200);assert.match(html,/history\.replaceState/);assert.equal(page.headers.get('Referrer-Policy'),'same-origin');assert.match(page.headers.get('Content-Security-Policy'),/script-src 'nonce-/);
  const script=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];assert.ok(script);assert.doesNotThrow(()=>new Function(script));
  const request=(headers={})=>new Request(origin+'/convite',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({token_hash:hash,password})});
  assert.equal((await worker.fetch(request({Origin:'https://evil.example'}),env)).status,403);
  assert.equal((await worker.fetch(request({Origin:origin}),{...env,LOGIN_LIMITER:{limit:async()=>({success:false})}})).status,429);
  const previous=globalThis.fetch;let used=false;
  globalThis.fetch=async(url)=>{if(url.endsWith('/verify')){if(used)return new Response(null,{status:400});used=true;return Response.json({access_token:'fixture-access',user:{id,email_confirmed_at:'2026-01-01'}});}return Response.json({});};
  try {const ok=await worker.fetch(request({Origin:origin}),env);assert.equal(ok.status,204);assert.equal(await ok.text(),'');const replay=await worker.fetch(request({Origin:origin}),env);assert.equal(replay.status,400);assert.equal(await replay.text(),'');} finally {globalThis.fetch=previous;}
});

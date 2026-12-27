import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {MOBILE_INPUT_REVISION,mobileInputStyles,withMobileInputStyles} from './mobile-input-styles.mjs';

const origin='https://interno.example.test';
const stylePattern=/<style\b[^>]*\bid="mobile-inputs-style"[^>]*>[\s\S]*?<\/style>/g;
const request=(path,options)=>new Request(origin+path,options);
const legacyForm='<form id="fixture-form"><input id="fixture-code" value="00116" autocomplete="off"><textarea id="fixture-notes">Furo interno: 12,5 mm</textarea><select id="fixture-unit"><option selected>PC</option></select></form>';

function environment(){
  return {
    ADMIN_PASSWORD:'admin-test-password',STAFF_PASSWORD:'staff-test-password',
    SESSION_SECRET:'mobile-style-fixture-session-secret-over-thirty-two-characters',
    LOGIN_LIMITER:{limit:async()=>({success:true})},
    PRIVATE_ASSETS:{fetch:async request=>{
      const path=new URL(request.url).pathname;
      if(['/expedicao.html','/pedido-compra.html','/custos.html'].includes(path))return new Response('<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style id="fixture-local-style">input{font-size:12px}</style></head><body><header>Fixture</header><main>'+legacyForm+'</main><script>const KITS=[];</script></body></html>');
      if(path==='/brand/pwa-192.png')return new Response(new Uint8Array([137,80,78,71]));
      return new Response('Not found',{status:404});
    }},
  };
}

function assertSharedStyle(html){
  const matches=[...html.matchAll(stylePattern)];
  assert.equal(matches.length,1,'every HTML renderer receives one mobile rule');
  const headEnd=html.search(/<\/head\s*>/i);
  assert.ok(headEnd>matches[0].index);
  assert.equal(html.slice(matches[0].index+matches[0][0].length,headEnd).trim(),'','mobile rule follows page-specific style declarations');
  const viewport=[...html.matchAll(/<meta\b[^>]*\bname="viewport"[^>]*>/gi)];
  assert.equal(viewport.length,1);
  assert.match(viewport[0][0],/content="width=device-width,initial-scale=1"/);
  assert.doesNotMatch(html,/(?:maximum-scale|user-scalable)\s*=/i,'manual zoom remains available');
}

test('HTML decoration preserves data, status, cookies and CSP while replacing stale representation headers',async()=>{
  const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>input{font-size:12px}</style></head><body>'+legacyForm+'<script nonce="fixture-nonce">window.fixture=true;</script></body></html>';
  const original=new Response(html,{status:422,statusText:'Unprocessable Content',headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; script-src 'nonce-fixture-nonce'; style-src 'unsafe-inline'",'Set-Cookie':'fixture=value; HttpOnly; Secure; SameSite=Lax','Content-Length':String(Buffer.byteLength(html)),'ETag':'"old-html"','X-Fixture':'kept'}});
  const response=await withMobileInputStyles(original);
  assert.equal(response.status,422);
  assert.equal(response.statusText,'Unprocessable Content');
  for(const name of ['Content-Type','Cache-Control','Content-Security-Policy','Set-Cookie','X-Fixture'])assert.equal(response.headers.get(name),original.headers.get(name),name);
  assert.equal(response.headers.get('Content-Length'),null);
  assert.equal(response.headers.get('ETag'),null);
  const result=await response.text();
  assertSharedStyle(result);
  assert.ok(result.includes(legacyForm),'leading zeros, selected options and textarea contents remain exact');
  assert.ok(result.includes('<script nonce="fixture-nonce">window.fixture=true;</script>'));
  assert.ok(result.includes(MOBILE_INPUT_REVISION));
});

test('decoration is idempotent and leaves HEAD, redirects, bodyless and non-HTML responses unchanged',async()=>{
  const decorated=await withMobileInputStyles(new Response('<html><head></head><body>fixture</body></html>',{headers:{'Content-Type':'text/html'}}));
  const html=await decorated.text();
  const duplicate=await withMobileInputStyles(new Response(html,{headers:{'Content-Type':'text/html'}}));
  assert.equal(await duplicate.text(),html);
  for(const [method,response] of [
    ['HEAD',new Response('<html><head></head></html>',{headers:{'Content-Type':'text/html'}})],
    ['GET',new Response(null,{status:204,headers:{'Content-Type':'text/html'}})],
    ['GET',new Response(null,{status:304,headers:{'Content-Type':'text/html'}})],
    ['GET',new Response(null,{status:303,headers:{'Content-Type':'text/html',Location:'/login'}})],
    ['GET',new Response('{"value":"<head>"}',{headers:{'Content-Type':'application/json'}})],
    ['GET',new Response(new Uint8Array([137,80,78,71]),{headers:{'Content-Type':'image/png'}})],
  ])assert.equal(await withMobileInputStyles(response,method),response,method+' '+response.status+' '+response.headers.get('Content-Type'));
});

test('mobile typography policy stays scoped to mobile editable controls and preserves native zoom',()=>{
  assert.match(mobileInputStyles,/@media[^{}]*max-width\s*:\s*767px/);
  assert.match(mobileInputStyles,/pointer\s*:\s*coarse/);
  assert.match(mobileInputStyles,/hover\s*:\s*none/);
  assert.match(mobileInputStyles,/font-size\s*:\s*max\(16px,\s*1rem\)\s*!important/);
  for(const control of ['input','textarea','select','contenteditable'])assert.ok(mobileInputStyles.includes(control),control);
  assert.doesNotMatch(mobileInputStyles,/transform\s*:|zoom\s*:|touch-action\s*:\s*none|user-select\s*:\s*none/);
});

test('shared policy reaches authenticated renderers and preserves legacy forms',async()=>{
  const env=environment();
  const login=await worker.fetch(request('/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:env.ADMIN_PASSWORD})}),env);
  assert.equal(login.status,303);
  const cookie=login.headers.get('Set-Cookie').split(';')[0];
  for(const path of ['/','/scanner-de-pecas','/consulta','/pedido-de-compra','/custos','/painel-vendas','/painel-vendas/tv','/painel-expedicao','/painel-expedicao/tv','/mercado-livre']){
    const response=await worker.fetch(request(path,{headers:{Cookie:cookie}}),env);
    assert.equal(response.status,200,path);
    assert.equal(response.headers.get('Cache-Control'),'private, no-store',path);
    const html=await response.text();
    assertSharedStyle(html);
    const nonce=html.match(/<script\b[^>]*nonce="([^"]+)"/)?.[1];
    if(nonce)assert.ok(response.headers.get('Content-Security-Policy').includes("'nonce-"+nonce+"'"),'existing CSP nonce remains paired with the scripts');
    if(['/consulta','/pedido-de-compra','/custos'].includes(path))assert.ok(html.includes(legacyForm));
  }
});

test('login, password recovery, invitation and error forms receive the same policy',async()=>{
  const env={...environment(),AUTH_PROVIDER:'supabase',SUPABASE_URL:'https://fixture.example.test',SUPABASE_API_KEY:'fixture-key',AUTH_USERS_JSON:JSON.stringify({'fixture-user':'admin'})};
  for(const path of ['/login','/nao-sei-a-senha','/convite','/recuperar-senha']){
    const response=await worker.fetch(request(path),env);
    assert.equal(response.status,200,path);
    assertSharedStyle(await response.text());
  }
  const invalid=await worker.fetch(request('/nao-sei-a-senha',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded'},body:'email=invalid'}),env);
  assert.equal(invalid.status,400);
  assertSharedStyle(await invalid.text());
});

test('worker keeps non-HTML assets, JSON manifests, redirects and HEAD bodies unchanged',async()=>{
  const env=environment();
  const redirect=await worker.fetch(request('/'),env);
  assert.equal(redirect.status,303);
  assert.equal(redirect.headers.get('Location'),'/login');
  assert.equal(await redirect.text(),'');
  const manifest=await worker.fetch(request('/manifest.webmanifest'),env);
  assert.equal(manifest.headers.get('Cache-Control'),'public, max-age=3600');
  assert.equal((await manifest.json()).display,'standalone');
  const icon=await worker.fetch(request('/brand/pwa-192.png'),env);
  assert.equal(icon.headers.get('Content-Type'),'image/png');
  assert.deepEqual(new Uint8Array(await icon.arrayBuffer()),new Uint8Array([137,80,78,71]));
  const head=await worker.fetch(request('/manifest.webmanifest',{method:'HEAD'}),env);
  assert.equal(head.body,null);
  assert.equal(head.headers.get('Content-Type'),'application/manifest+json; charset=utf-8');
});

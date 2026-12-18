// Exercises actual workerd fetch semantics; Node alone accepts unsupported redirect modes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,realpath} from 'node:fs/promises';
import {createRequire} from 'node:module';

const require=createRequire(await realpath(new URL('../../.tmp/cloudflare-tools/node_modules/wrangler/package.json',import.meta.url)));
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const sub='00000000-0000-4000-8000-000000000001';

test('Cloudflare runtime completes recovery, login, password update and refresh without following redirects',async()=>{
  const server=await readFile(new URL('./supabase-server.mjs',import.meta.url),'utf8');
  const session=(await readFile(new URL('./supabase-session.mjs',import.meta.url),'utf8')).replace("import {supabaseOrigin} from './supabase-server.mjs';",'').replace('export const REMEMBER_SESSION_SECONDS', 'const REMEMBER_SESSION_SECONDS');
  const calls=[];
  let upstreamStatus=200;
  const options={modules:true,compatibilityDate:'2026-11-18',script:server+'\n'+session+`
    export default {async fetch(request){
      const env={SUPABASE_URL:'https://synthetic.example.test',SUPABASE_API_KEY:'synthetic-key',AUTH_USERS_JSON:JSON.stringify({'${sub}':'admin'}),AUTH_SESSION_STORE:'durable',SESSION_SECRET:'synthetic-secret-at-least-thirty-two-characters'};
      const storage=new Map();storage.put=storage.set.bind(storage);storage.setAlarm=async()=>{};
      const object=new SupabaseSession({storage},env);
      const objectRequest=(path,body)=>new Request('https://session.internal/'+path,{method:'POST',body:JSON.stringify(body)});
      if(new URL(request.url).pathname==='/redirects') {
        const recovery=await requestPasswordRecovery(env,'synthetic@example.test','https://interno.example.test');
        const login=await authenticateUser(env,'synthetic@example.test','synthetic-password');
        const changed=await acceptInvitation(env,'a'.repeat(56),'synthetic-password',fetch,'recovery');
        let rpcRejected=false;try{await supabaseRpc(env,'synthetic_rpc',{},'synthetic-token');}catch{rpcRejected=true;}
        return Response.json({recovery,login,changed,rpcRejected});
      }
      const recovery=await requestPasswordRecovery(env,'synthetic@example.test','https://interno.example.test');
      const login=await authenticateUser(env,'synthetic@example.test','synthetic-password');
      const changed=await acceptInvitation(env,'a'.repeat(56),'synthetic-password',fetch,'recovery');
      const rpc=await supabaseRpc(env,'synthetic_rpc',{},'synthetic-token');
      await object.fetch(objectRequest('init',{sub:'${sub}',expiresAt:Date.now()+300000,upstream:{access_token:'old',refresh_token:'synthetic-refresh',expiresAt:Date.now()+500}}));
      const refreshed=await object.fetch(objectRequest('token',{sub:'${sub}'}));
      return Response.json({recovery,login:login?.role,changed,rpc,refreshStatus:refreshed.status});
    }};`,outboundService:async request=>{
    const url=new URL(request.url);
    calls.push({origin:url.origin,path:url.pathname,grant:url.searchParams.get('grant_type')});
    if(upstreamStatus!==200)return new Response(null,{status:upstreamStatus,headers:{Location:'https://unrelated.example'}});
    if(url.pathname==='/auth/v1/token'||url.pathname==='/auth/v1/verify')return Response.json({access_token:'synthetic-token',refresh_token:'synthetic-refresh',expires_in:3600,user:{id:sub,email_confirmed_at:'yes'}});
    return Response.json({ok:true});
  }};
  const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
  try {
    const result=await mf.dispatchFetch('https://interno.example.test/success');
    assert.deepEqual(await result.json(),{recovery:'sent',login:'admin',changed:true,rpc:{ok:true},refreshStatus:200});
    assert.ok(calls.some(call=>call.grant==='refresh_token'));
    assert.ok(calls.every(call=>call.origin==='https://synthetic.example.test'));
    calls.length=0;upstreamStatus=302;
    const redirected=await mf.dispatchFetch('https://interno.example.test/redirects');
    assert.deepEqual(await redirected.json(),{recovery:'unavailable',login:null,changed:false,rpcRejected:true});
    assert.equal(calls.length,4);
    assert.ok(calls.every(call=>call.origin==='https://synthetic.example.test'));
  }finally{await mf.dispose();}
});

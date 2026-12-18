// A separate object per browser session; access and refresh tokens never leave the Worker.
import {supabaseOrigin} from './supabase-server.mjs';
export const REMEMBER_SESSION_SECONDS = 30 * 24 * 60 * 60;
const encoder=new TextEncoder();
const decoder=new TextDecoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
const idOk=id=>typeof id==='string' && /^[A-Za-z0-9_-]{43}$/.test(id);
const object=(env,id)=>{
  if(!idOk(id)||!env.SUPABASE_SESSIONS)throw new Error('SESSION_UNAVAILABLE');
  return env.SUPABASE_SESSIONS.get(env.SUPABASE_SESSIONS.idFromName(id));
};
async function call(env,id,path,body) {
  const response=await object(env,id).fetch('https://session.internal/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok)throw new Error('SESSION_UNAVAILABLE');
  return response.json();
}
export async function storeSupabaseSession(env,id,sub,upstream,expiresAt) { await call(env,id,'init',{sub,upstream,expiresAt}); }
export async function checkSupabaseSession(env,id,sub) { return (await call(env,id,'status',{sub})).ok===true; }
export async function getSupabaseToken(env,id,sub) {
  const result=await call(env,id,'token',{sub});
  if(typeof result.access_token!=='string'||!result.access_token)throw new Error('SESSION_UNAVAILABLE');
  return result.access_token;
}
export async function deleteSupabaseSession(env,id) { await call(env,id,'delete',{}); }

export class SupabaseSession {
  constructor(state,env) {this.ctx=state;this.env=env;this.queue=Promise.resolve();}
  serial(fn) {const next=this.queue.then(fn,fn);this.queue=next.catch(()=>{});return next;}
  async key() {
    if(typeof this.env.SESSION_SECRET!=='string'||this.env.SESSION_SECRET.length<32)throw new Error('SESSION_CONFIG');
    const raw=await crypto.subtle.digest('SHA-256',encoder.encode('rochapro-supabase-session-v1:'+this.env.SESSION_SECRET));
    return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  }
  async seal(value) {
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},await this.key(),encoder.encode(JSON.stringify(value)));
    return {iv:b64(iv),data:b64(new Uint8Array(ciphertext))};
  }
  async open(value) {
    if(!value)return null;
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(value.iv)},await this.key(),unb64(value.data));
    return JSON.parse(decoder.decode(plain));
  }
  async persist(session) {await this.ctx.storage.put('session',await this.seal(session));await this.ctx.storage.setAlarm(session.expiresAt);}
  async fetch(request) {
    return this.serial(async()=>{
      const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
      try {
        if(request.method!=='POST')return reply({error:'not_found'},404);
        const path=new URL(request.url).pathname;
        const body=await request.json();
        if(path==='/delete') {await this.ctx.storage.deleteAll();return reply({ok:true});}
        if(path==='/init') {
          const upstream=body.upstream;
          if(await this.ctx.storage.get('session') || typeof body.sub!=='string' || !/^[0-9a-f-]{36}$/i.test(body.sub) || !Number.isSafeInteger(body.expiresAt) || body.expiresAt<=Date.now() || body.expiresAt>Date.now()+REMEMBER_SESSION_SECONDS*1000 || typeof upstream?.access_token!=='string' || !upstream.access_token || typeof upstream.refresh_token!=='string' || !upstream.refresh_token || !Number.isFinite(upstream.expiresAt))return reply({error:'invalid'},400);
          await this.persist({sub:body.sub,expiresAt:body.expiresAt,upstream});
          return reply({ok:true});
        }
        if(path!=='/token' && path!=='/status')return reply({error:'not_found'},404);
        const session=await this.open(await this.ctx.storage.get('session'));
        if(!session || session.expiresAt<=Date.now() || body.sub!==session.sub) {if(session?.expiresAt<=Date.now())await this.ctx.storage.deleteAll();return reply({error:'expired'},401);}
        if(path==='/status')return reply({ok:true});
        if(session.upstream.expiresAt<=Date.now()+60000) {
          const response=await fetch(`${supabaseOrigin(this.env)}/auth/v1/token?grant_type=refresh_token`,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{apikey:this.env.SUPABASE_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:session.upstream.refresh_token})});
          if(!response.ok) {if(response.status===400||response.status===401)await this.ctx.storage.deleteAll();return reply({error:'unavailable'},503);}
          const next=await response.json();
          if(typeof next.access_token!=='string'||!next.access_token||typeof next.refresh_token!=='string'||!next.refresh_token||!Number.isFinite(next.expires_in)||next.expires_in<=0||next.user?.id!==session.sub)return reply({error:'unavailable'},503);
          session.upstream={access_token:next.access_token,refresh_token:next.refresh_token,expiresAt:Date.now()+next.expires_in*1000};
          await this.persist(session);
        }
        return reply({access_token:session.upstream.access_token});
      } catch {return reply({error:'unavailable'},503);}
    });
  }
  async alarm() {await this.serial(async()=>{await this.ctx.storage.deleteAll();});}
}

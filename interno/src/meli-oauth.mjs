const encoder=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=value=>Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(value.length/4)*4,'=')),c=>c.charCodeAt(0));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const STATE_COOKIE='__Host-rochapro_meli_state';
export const MELI_CALLBACK='https://interno.rochaproauto.com.br/mercado-livre/callback';

export function connectionObject(env) {
  return env.MELI_CONNECTION?.get(env.MELI_CONNECTION.idFromName('rochapro-v1'));
}

export function oauthConfigured(env) {
  return Boolean(env.MELI_CONNECTION && /^\d+$/.test(String(env.MELI_CLIENT_ID||'')) && env.MELI_CLIENT_SECRET && env.SESSION_SECRET?.length>=32);
}

export async function connectionStatus(env) {
  if(!oauthConfigured(env))return {configured:false,connected:false};
  try {
    const response=await connectionObject(env).fetch('https://connection.internal/status');
    return response.ok?{configured:true,...await response.json()}:{configured:true,connected:false,error:true};
  }catch{return {configured:true,connected:false,error:true};}
}

export async function connectedAccessToken(env) {
  if(oauthConfigured(env)) {
    const response=await connectionObject(env).fetch('https://connection.internal/token');
    if(response.ok)return (await response.json()).access_token;
    const status=await response.json().catch(()=>({}));
    if(status.error==='unconnected')return env.MELI_ACCESS_TOKEN||null;
    throw new Error(response.status===401?'MELI_AUTH':'MELI_UNAVAILABLE');
  }
  return env.MELI_ACCESS_TOKEN||null;
}

export async function startMeliAuthorization(env,securityHeaders) {
  if(!oauthConfigured(env))return new Response('A configuração inicial da conexão ainda está pendente.',{status:503,headers:securityHeaders});
  try {
    const response=await connectionObject(env).fetch('https://connection.internal/begin',{method:'POST'});
    if(!response.ok)throw new Error('begin');
    const {url,state}=await response.json();
    return new Response(null,{status:303,headers:{...securityHeaders,Location:url,'Set-Cookie':`${STATE_COOKIE}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`,'Referrer-Policy':'no-referrer'}});
  }catch{return new Response('Não foi possível iniciar a autorização. Tente novamente.',{status:503,headers:securityHeaders});}
}

export async function finishMeliAuthorization(request,env,securityHeaders,nonce='') {
  const url=new URL(request.url);
  const state=url.searchParams.get('state')||'';
  const cookie=request.headers.get('Cookie')?.match(new RegExp(`(?:^|;\\s*)${STATE_COOKIE}=([^;]+)`))?.[1];
  const clear=`${STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
  // Complete the cross-site navigation on our origin before resuming the Strict session.
  const redirect=result=>new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conexão Mercado Livre · RochaPro</title><p>Retornando à conexão RochaPro.</p><a href="/mercado-livre?result=${result}">Continuar</a>${nonce?`<script nonce="${nonce}">location.replace('/mercado-livre?result=${result}');</script>`:''}</html>`,{headers:{...securityHeaders,'Set-Cookie':clear,'Referrer-Policy':'no-referrer'}});
  if(!oauthConfigured(env) || !/^[\w-]{43}$/.test(state) || cookie!==state)return redirect('invalid');
  if(url.searchParams.has('error'))return redirect('cancelled');
  const code=url.searchParams.get('code');
  if(!code || code.length>2048)return redirect('invalid');
  try {
    const response=await connectionObject(env).fetch('https://connection.internal/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state,code})});
    return redirect(response.ok?'connected':'failed');
  }catch{return redirect('failed');}
}

// Private, single-account storage. A serialized queue prevents concurrent refresh-token use.
// Legacy fetch-style DO classes remain compatible with the SQLite storage backend.
export class MercadoLivreConnection {
  constructor(state,env) {this.ctx=state;this.env=env;this.queue=Promise.resolve();}
  serial(operation) {const result=this.queue.then(operation,operation);this.queue=result.catch(()=>{});return result;}
  async key() {
    const material=await crypto.subtle.digest('SHA-256',encoder.encode('rochapro-meli-v1:'+this.env.SESSION_SECRET));
    return crypto.subtle.importKey('raw',material,'AES-GCM',false,['encrypt','decrypt']);
  }
  async seal(value) {
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},await this.key(),encoder.encode(JSON.stringify(value)));
    return {iv:b64(iv),data:b64(new Uint8Array(encrypted))};
  }
  async open(value) {
    if(!value)return null;
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(value.iv)},await this.key(),unb64(value.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  async exchange(values) {
    const body=new URLSearchParams({client_id:this.env.MELI_CLIENT_ID,client_secret:this.env.MELI_CLIENT_SECRET,...values});
    const response=await fetch('https://api.mercadolibre.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw new Error(response.status===400 || response.status===401?'reauthorize':'temporary');
    const token=await response.json();
    if(typeof token.access_token!=='string'||!token.access_token||typeof token.refresh_token!=='string'||!token.refresh_token||!Number.isFinite(token.expires_in)||token.expires_in<=0||!Number.isSafeInteger(Number(token.user_id)))throw new Error('temporary');
    return token;
  }
  async persist(token,account) {
    const value={access_token:token.access_token,refresh_token:token.refresh_token,userId:Number(token.user_id),expiresAt:Date.now()+token.expires_in*1000,account};
    await this.ctx.storage.put('token',await this.seal(value));
    await this.ctx.storage.delete('reauthorize');
    await this.ctx.storage.setAlarm(Math.max(Date.now()+60000,value.expiresAt-120000));
    return value;
  }
  async access() {
    const token=await this.open(await this.ctx.storage.get('token'));
    if(!token)throw new Error((await this.ctx.storage.get('reauthorize'))?'reauthorize':'unconnected');
    if(token.expiresAt>Date.now()+120000)return token;
    try {
      const next=await this.exchange({grant_type:'refresh_token',refresh_token:token.refresh_token});
      if(Number(next.user_id)!==token.userId)throw new Error('reauthorize');
      return await this.persist(next,token.account);
    }catch(error) {
      if(error.message==='reauthorize') {await this.ctx.storage.delete('token');await this.ctx.storage.put('reauthorize',true);await this.ctx.storage.deleteAlarm();}
      throw error;
    }
  }
  async fetch(request) {
    const url=new URL(request.url);
    const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
    if(url.pathname==='/status' && request.method==='GET') {
      try {
        const token=await this.open(await this.ctx.storage.get('token'));
        const reauthorize=Boolean(await this.ctx.storage.get('reauthorize'));
        return json({connected:Boolean(token)&&!reauthorize,reauthorize,account:token?.account||null,expiresAt:token?.expiresAt||null});
      }catch{return json({connected:false,reauthorize:true});}
    }
    if(url.pathname==='/begin' && request.method==='POST')return this.serial(async()=>{
      const states=await this.ctx.storage.list({prefix:'state:'});
      let active=0;
      for(const [key,value]of states)if(value.expiresAt<Date.now())await this.ctx.storage.delete(key);else active++;
      if(active>=20)return json({error:'too_many_attempts'},429);
      const state=random(),verifier=random();
      const challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(verifier))));
      await this.ctx.storage.put('state:'+state,{expiresAt:Date.now()+600000,sealed:await this.seal({verifier})});
      const target=new URL('https://auth.mercadolivre.com.br/authorization');
      target.search=new URLSearchParams({response_type:'code',client_id:this.env.MELI_CLIENT_ID,redirect_uri:MELI_CALLBACK,state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
      return json({url:target.href,state});
    });
    if(url.pathname==='/complete' && request.method==='POST')return this.serial(async()=>{
      try {
        const {state,code}=await request.json();
        if(!/^[\w-]{43}$/.test(state)||typeof code!=='string'||code.length>2048)return json({error:'invalid'},400);
        const saved=await this.ctx.storage.get('state:'+state);
        await this.ctx.storage.delete('state:'+state);
        if(!saved||saved.expiresAt<Date.now())return json({error:'expired_state'},400);
        const {verifier}=await this.open(saved.sealed);
        const token=await this.exchange({grant_type:'authorization_code',code,redirect_uri:MELI_CALLBACK,code_verifier:verifier});
        const response=await fetch('https://api.mercadolibre.com/users/me',{headers:{Authorization:`Bearer ${token.access_token}`},signal:AbortSignal.timeout(20000)});
        if(!response.ok)throw new Error('account');
        const user=await response.json();
        if(user.site_id!=='MLB'||Number(user.id)!==Number(token.user_id))throw new Error('account');
        await this.persist(token,user.nickname||'Conta Mercado Livre');
        return json({connected:true});
      }catch{return json({error:'authorization_failed'},400);}
    });
    if(url.pathname==='/token' && request.method==='GET')return this.serial(async()=>{
      try {const token=await this.access();return json({access_token:token.access_token});}
      catch(error){return json({error:['unconnected','reauthorize'].includes(error.message)?error.message:'temporary'},['unconnected','reauthorize'].includes(error.message)?401:503);}
    });
    return json({error:'not_found'},404);
  }
  async alarm() {
    return this.serial(async()=>{
      try {await this.access();}
      catch(error) {if(['reauthorize','unconnected'].includes(error.message))return;await this.ctx.storage.setAlarm(Date.now()+300000);return;}
      const token=await this.open(await this.ctx.storage.get('token'));
      if(token)await this.ctx.storage.setAlarm(Math.max(Date.now()+60000,token.expiresAt-120000));
    });
  }
}

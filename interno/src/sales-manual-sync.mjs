import {limitedJson} from './scanner-api-body.mjs';

const jobId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const appPath = /^\/macros\/s\/[A-Za-z0-9_-]{15,150}\/exec$/;
const encoder = new TextEncoder();

function appEndpoint(env) {
  if (!/^[a-f0-9]{64}$/.test(env.SALES_SYNC_SHARED_SECRET || '')) return null;
  try {
    const url = new URL(env.SALES_SYNC_WEB_APP_URL);
    if (url.origin==='https://script.google.com' && appPath.test(url.pathname) &&
        !url.username && !url.password && !url.search && !url.hash) return url;
  } catch {}
  return null;
}

export const salesManualSyncEnabled = env => env.SALES_SOURCE==='supabase' && env.AUTH_PROVIDER==='supabase' &&
  env.AUTH_SESSION_STORE==='durable' && Boolean(appEndpoint(env));

async function signedRequest(action,id,secret,at) {
  const key = await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(['rocha-sales-sync-v1',action,id,at].join('\n'))));
  return JSON.stringify({action,id,at,signature:Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('')});
}

async function upstream(env,action,id,fetcher) {
  const signal = AbortSignal.timeout(action==='start'?22000:10000);
  let response = await fetcher(appEndpoint(env).href,{
    method:'POST',redirect:'manual',signal,headers:{'Content-Type':'application/json'},
    body:await signedRequest(action,id,env.SALES_SYNC_SHARED_SECRET,Date.now()),
  });
  if ([302,303].includes(response.status)) {
    const destination = new URL(response.headers.get('Location'));
    await response.body?.cancel();
    if (destination.origin!=='https://script.googleusercontent.com' || destination.pathname!=='/macros/echo' ||
        destination.username || destination.password || destination.hash) throw new Error('APP_REDIRECT');
    response = await fetcher(destination.href,{method:'GET',redirect:'manual',signal});
  }
  if (!response.ok) throw new Error('APP_HTTP');
  const result = await limitedJson(response,4096);
  if (!result || result.id!==id) throw new Error('APP_RESPONSE');
  return result;
}

const isoTime = value => typeof value==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));

function publicResult(result) {
  if (['running','busy','cooldown','unknown'].includes(result.state)) return {state:result.state};
  if (result.state==='succeeded' && [result.salesAsOf,result.stockAsOf,result.completedAt].every(isoTime)) {
    const {salesAsOf,stockAsOf,completedAt} = result;
    return {state:'succeeded',salesAsOf,stockAsOf,completedAt};
  }
  if (result.state==='failed') {
    const message = result.errors?.sales==='STATUS_REVIEW' ? 'Há uma situação de pedido que exige conferência na planilha.'
      : result.errors?.stock==='COBERTURA_ESTOQUE' ? 'A captura de estoque não cobre todos os anúncios esperados.'
        : 'O importador não confirmou a sincronização de vendas e estoque.';
    return {state:'failed',message};
  }
  throw new Error('APP_RESULT');
}

export async function salesManualSyncApi(request,env,identity,headers,sameOrigin,fetcher=fetch) {
  const reply = (body,status=200,extra={})=>Response.json(body,{status,headers:{...headers('application/json; charset=utf-8'),...extra}});
  if (!identity) return reply({message:'Sessão expirada. Entre novamente.'},401);
  if (identity.role!=='admin' || !identity.sub || env.AUTH_PROVIDER!=='supabase' || env.AUTH_SESSION_STORE!=='durable') {
    return reply({message:'A sincronização manual é restrita a administradores.'},403);
  }
  if (!salesManualSyncEnabled(env)) return reply({message:'A sincronização manual ainda não está configurada.'},503);
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  const url = new URL(request.url);
  const action = request.method==='POST'?'start':request.method==='GET'?'status':null;
  if (!action) return reply({message:'Método não permitido.'},405,{Allow:'GET, POST'});
  if (!sameOrigin(request) || (action==='start' && !(origin===url.origin || site==='same-origin'))) {
    return reply({message:'Origem inválida.'},403);
  }
  let id;
  try {id=action==='start'?(await limitedJson(request,512))?.id:url.searchParams.get('id');} catch {}
  if (typeof id!=='string' || !jobId.test(id)) return reply({message:'Identificador de sincronização inválido.'},400);
  try {
    const result = publicResult(await upstream(env,action,id,fetcher));
    return reply(result,['succeeded','failed'].includes(result.state)?200:202);
  } catch (error) {
    if (action==='start' && (error.name==='TimeoutError' || error.name==='AbortError' || error instanceof TypeError)) {
      return reply({state:'running'},202);
    }
    return reply({message:'Não foi possível confirmar a resposta do importador.'},502);
  }
}

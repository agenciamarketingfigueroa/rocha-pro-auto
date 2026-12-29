import {limitedJson} from './scanner-api-body.mjs';
import {supabaseRpc} from './supabase-server.mjs';
import {getSupabaseToken} from './supabase-session.mjs';
import {cleanVisitText,coordinates,isVisitId,mapCoordinates,nearbyVisits,orderedVisits,routeSchedule,visitAddress,visitOutcomes,visitPlan} from './visit-planner-domain.mjs';

const geoHost = 'https://api.geoapify.com';
const configured = env => /^[A-Za-z0-9_-]{16,128}$/.test(env.VISIT_GEOAPIFY_KEY || '');
const safeVersion = value => Number.isSafeInteger(value)&&value>=0&&value<=2147483647;
const validTime = value => typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)&&Number.isFinite(Date.parse(value));

class PlannerError extends Error {}

async function geo(env,pathname,params,fetcher,body) {
  const url=new URL(pathname,geoHost);
  url.search=new URLSearchParams({...params,apiKey:env.VISIT_GEOAPIFY_KEY});
  const response=await fetcher(url.href,{redirect:'manual',signal:AbortSignal.timeout(12000),
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  if(!response.ok)throw new PlannerError('O serviço de mapas não respondeu. Tente novamente.');
  return response;
}

async function locate(env,address,fetcher) {
  const response=await geo(env,'/v1/geocode/search',{text:address,filter:'countrycode:br',limit:'1',format:'json',lang:'pt'},fetcher);
  const result=(await response.json()).results?.[0];
  const point=coordinates(result);
  if(!point || result.country_code!=='br')return null;
  const confidence=Number.isFinite(result.rank?.confidence)?Math.max(0,Math.min(1,result.rank.confidence)):0;
  const exact=confidence>=0.85 && (result.rank?.confidence_building_level>=0.75 ||
    result.result_type==='building'&&confidence>=0.95&&!!result.housenumber);
  return {...point,confidence,exact,label:cleanVisitText(result.formatted||'',360)};
}

async function leadLocation(env,lead,rpc,fetcher) {
  const existing=coordinates(lead.location);
  if(existing)return {location:lead.location};
  const key=visitAddress(lead);
  const link=mapCoordinates(lead.map_url);
  if(!link && !cleanVisitText(lead.address||'',360))return {};
  const candidate=link||await locate(env,key,fetcher);
  if(!candidate)return {};
  if(!link&&!candidate.exact)return {candidate};
  const result=await rpc('location',{id:lead.id,address_key:key,lat:candidate.lat,lon:candidate.lon,
    confidence:candidate.confidence??null,source:link?'map_link':'geoapify'});
  if(!coordinates(result.location))throw new PlannerError('O endereço do cliente mudou. Atualize a lista e tente novamente.');
  return result;
}

async function endpointLocation(env,value,fetcher) {
  if(value.kind==='current')return coordinates(value);
  const address=value.kind==='base'?cleanVisitText(env.VISIT_BASE_ADDRESS||'',360):value.address;
  if(value.kind==='base' && env.VISIT_BASE_COORDINATES) {
    const parts=env.VISIT_BASE_COORDINATES.split(',');
    const point=parts.length===2&&parts.every(part=>part.trim())?coordinates({lat:Number(parts[0]),lon:Number(parts[1])}):null;
    if(point)return point;
  }
  if(!address)throw new PlannerError('A sede ainda não está configurada. Use um endereço manual ou sua localização.');
  const found=await locate(env,address,fetcher);
  if(!found?.exact)throw new PlannerError('Não foi possível confirmar a posição da origem ou do destino final. Confira o endereço completo.');
  return coordinates(found);
}

async function staticMap(env,polyline,points,fetcher) {
  if(typeof polyline!=='string'||!polyline.length||polyline.length>6500||/[^?-~]/.test(polyline))return null;
  try {
    const response=await geo(env,'/v1/staticmap',{
      style:'osm-bright',width:'660',height:'380',format:'png',lang:'pt',
      geometry:'polyline5:'+polyline+';linecolor:#d1151d;linewidth:4',
      marker:points.map(({lat,lon},index)=>`lonlat:${lon},${lat};type:circle;color:#242424;text:${index};size:medium`).join('|'),
    },fetcher);
    if(!response.headers.get('content-type')?.startsWith('image/png')||Number(response.headers.get('content-length'))>600000)return null;
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.length>600000)return null;
    let binary='';
    for(let offset=0;offset<bytes.length;offset+=8192)binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
    return 'data:image/png;base64,'+btoa(binary);
  } catch {return null;}
}

async function estimate(env,plan,keepOrder,resumeId,rpc,fetcher) {
  const {leads}=await rpc('list',{});
  const selected=plan.stops.map(stop=>leads?.find(lead=>lead.id===stop.id));
  if(selected.some(lead=>!lead))throw new PlannerError('Alguns clientes não estão mais disponíveis.');
  const points=[];
  const unresolved=[];
  for(const lead of selected) {
    const found=await leadLocation(env,lead,rpc,fetcher);
    if(found.location) {
      lead.location=found.location;
      points.push(coordinates(found.location));
    } else unresolved.push({id:lead.id,candidate:found.candidate??null});
  }
  const suggestions=nearbyVisits(leads,selected,points);
  if(unresolved.length)return {state:'locations_required',unresolved,suggestions};

  const home=await endpointLocation(env,plan.origin,fetcher);
  let origin=home;
  if(isVisitId(resumeId)) {
    const saved=await rpc('detail',{id:resumeId});
    const latest=saved.history?.findLast(visit=>['completed','closed','contacted'].includes(visit.outcome));
    const previous=leads.find(lead=>lead.id===latest?.lead_id);
    origin=coordinates(previous?.location)||home;
  }
  const end=plan.end.kind==='address'?await endpointLocation(env,plan.end,fetcher):plan.end.kind==='return'?home:null;
  const separateEnd=Boolean(end&&end!==origin);
  const all=[origin,...points,...(separateEnd?[end]:[])];
  let stops=plan.stops;
  if(!keepOrder) {
    const places=all.map(({lat,lon})=>({location:[lon,lat]}));
    const result=await geo(env,'/v1/routematrix',{},fetcher,{mode:'drive',sources:places,targets:places});
    const matrix=(await result.json()).sources_to_targets;
    if(!Array.isArray(matrix)||matrix.length!==all.length||matrix.some(row=>!Array.isArray(row)||row.length!==all.length)) {
      throw new PlannerError('A matriz de deslocamento chegou incompleta.');
    }
    stops=orderedVisits(matrix,separateEnd?{...plan,end:{kind:'address'}}:plan);
    if(!stops)throw new PlannerError('Sem rota viável para esses horários e destinos. Revise as janelas ou ajuste a ordem.');
  }
  const waypoints=[origin,...stops.map(stop=>points[plan.stops.findIndex(item=>item.id===stop.id)]),...(end?[end]:[])];
  const routeResponse=await geo(env,'/v1/routing',{mode:'drive',units:'metric',format:'geojson',details:'polyline5',
    waypoints:waypoints.map(({lat,lon})=>`${lat},${lon}`).join('|')},fetcher);
  const route=(await routeResponse.json()).features?.[0]?.properties;
  const summary=Array.isArray(route?.legs)?routeSchedule(stops,route.legs,plan):null;
  if(!summary)throw new PlannerError('O serviço não confirmou os tempos e as distâncias de todos os trechos.');
  const map=await staticMap(env,route.polyline5,waypoints,fetcher);
  return {state:'estimated',stops,summary,map,suggestions};
}

export async function visitPlannerApi(request,env,identity,headers,sameOrigin,fetcher=fetch) {
  const reply=(data,status=200)=>Response.json(data,{status,headers:headers('application/json; charset=utf-8')});
  if(!identity)return reply({error:'Sessão expirada. Entre novamente.'},401);
  if(!identity.sub || !['admin','staff'].includes(identity.role) || env.AUTH_PROVIDER!=='supabase'||env.AUTH_SESSION_STORE!=='durable')return reply({error:'Acesso restrito à equipe autenticada.'},403);
  if(!['GET','POST'].includes(request.method))return reply({error:'Método não permitido.'},405);
  const url=new URL(request.url);
  if(!sameOrigin(request)||request.method==='POST'&&(request.headers.get('Origin')!==url.origin&&request.headers.get('Sec-Fetch-Site')!=='same-origin'))return reply({error:'Origem inválida.'},403);
  let rpc;
  try {
    const token=await getSupabaseToken(env,identity.sid,identity.sub);
    rpc=(action,body)=>supabaseRpc(env,'rocha_prospecting_visits',{p_action:action,p_payload:body},token,fetcher);
  } catch {return reply({error:'A sessão não pôde acessar a base de visitas.'},503);}

  function dbResult(result) {
    const errors={conflict:[409,'O roteiro foi alterado. Reabra a versão atual.'],not_found:[404,'Roteiro ou cliente indisponível.'],invalid:[400,'Confira os dados do roteiro.']};
    const [status,message]=errors[result?.error]||[];
    return status?reply({error:message},status):reply(result);
  }

  try {
    if(request.method==='GET') {
      const id=url.searchParams.get('id');
      if(id)return isVisitId(id)?dbResult(await rpc('detail',{id})):reply({error:'Roteiro inválido.'},400);
      const result=await rpc('list',{});
      return reply({...result,providerReady:configured(env),baseReady:Boolean(env.VISIT_BASE_ADDRESS||env.VISIT_BASE_COORDINATES)});
    }
    const body=await limitedJson(request,26000);
    if(!body||typeof body!=='object')return reply({error:'Dados inválidos.'},400);
    const {action,id,version}=body;
    if(action==='save'||action==='estimate') {
      let plan;
      try {plan=visitPlan(body.plan,{allowEmpty:action==='save'&&version>0});}
      catch(error){return reply({error:error.message},400);}
      if(action==='save')return isVisitId(id)&&safeVersion(version)?dbResult(await rpc('save',{id,version,plan})):reply({error:'Roteiro inválido.'},400);
      if(!configured(env))return reply({error:'O serviço de roteamento ainda não está configurado. A ordem manual pode ser salva.'},503);
      if(!(await env.LOGIN_LIMITER.limit({key:'visits:'+identity.sub})).success)return reply({error:'Aguarde um minuto para outra estimativa.'},429);
      let lastRequest=0;
      const pacedFetch=async (...args)=>{
        const remaining=250-(Date.now()-lastRequest);
        if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
        lastRequest=Date.now();
        return fetcher(...args);
      };
      return reply(await estimate(env,plan,body.keepOrder===true,body.resumeId,rpc,pacedFetch));
    }
    if(action==='location') {
      const position=coordinates(body);
      if(!isVisitId(id)||!position||typeof body.address_key!=='string'||body.address_key.length>2400)return reply({error:'Informe coordenadas válidas.'},400);
      return dbResult(await rpc('location',{id,...position,address_key:body.address_key,source:'manual',confidence:null}));
    }
    if(action==='record' && isVisitId(id)&&safeVersion(version)&&isVisitId(body.lead_id)&&isVisitId(body.request_id)&&Object.hasOwn(visitOutcomes,body.outcome)) {
      const notes=cleanVisitText(body.notes||'',2000);
      if(body.notes&&!notes || body.next_action_at&&!validTime(body.next_action_at))return reply({error:'Confira a observação e o horário de retorno.'},400);
      const fields={};
      if(body.next_action) {
        fields.next_action=cleanVisitText(body.next_action,2000);
        if(!fields.next_action)return reply({error:'Próxima ação inválida.'},400);
      }
      if(body.next_action_at)fields.next_action_at=body.next_action_at;
      return dbResult(await rpc('record',{id,version,lead_id:body.lead_id,request_id:body.request_id,outcome:body.outcome,notes,fields}));
    }
    return reply({error:'Operação inválida.'},400);
  } catch(error) {
    return reply({error:error instanceof PlannerError?error.message:'A agenda de visitas está indisponível. Tente novamente.'},503);
  }
}

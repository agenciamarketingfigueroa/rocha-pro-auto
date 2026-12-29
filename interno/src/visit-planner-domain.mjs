const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const visitOutcomes = {completed:'Concluída sem registro de contato',closed:'Cliente fechado',postponed:'Adiada',not_found:'Não encontrada',contacted:'Contato realizado',skipped:'Parada pulada'};
export const routeLimit = 8;
export const isVisitId = value => typeof value==='string' && uuid.test(value);

export function coordinates(value) {
  if (!value || !Number.isFinite(value.lat) || !Number.isFinite(value.lon) || Math.abs(value.lat)>90 || Math.abs(value.lon)>180 ||
      (value.lat===0 && value.lon===0)) return null;
  return {lat:Number(value.lat.toFixed(6)),lon:Number(value.lon.toFixed(6))};
}

export function mapCoordinates(value) {
  try {
    const url = new URL(value);
    if (url.protocol!=='https:' || !/^(?:www\.)?google\.com(?:\.br)?$|^maps\.google\.com(?:\.br)?$/i.test(url.hostname) ||
        url.username || url.password || !/^\/maps(?:\/|$)/.test(url.pathname)) return null;
    const literal=url.searchParams.get('query') || url.searchParams.get('q');
    const match=literal?.trim().match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
    return match?coordinates({lat:Number(match[1]),lon:Number(match[2])}):null;
  } catch {return null;}
}

export function visitLink(provider,point,address) {
  const location=coordinates(point);
  const query=location?`${location.lat},${location.lon}`:String(address||'').trim();
  if(!query)return '';
  if(provider==='waze') {
    const params=new URLSearchParams({[location?'ll':'q']:query,utm_source:'rochapro'});
    if(location)params.set('navigate','yes');
    return 'https://waze.com/ul?'+params;
  }
  return 'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query});
}

export const visitAddress = lead => [lead?.address,lead?.city].filter(Boolean).join(', ');

export function cleanVisitText(value,max) {
  if(typeof value!=='string' || value.length>max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) return '';
  return value.trim();
}

function endpoint(value,origin) {
  if(value?.kind==='address') {
    const address=cleanVisitText(value.address,360);
    if(address.length>=8)return {kind:'address',address};
  }
  if(origin && value?.kind==='current') {
    const position=coordinates(value);
    if(position && value.consent===true)return {kind:'current',...position,consent:true};
  }
  if((origin?['base']:['return','last']).includes(value?.kind))return {kind:value.kind};
  throw new Error('Confira o endereço ou a localização do ponto de partida e de chegada.');
}

export function visitPlan(input,{allowEmpty=false}={}) {
  const {date,depart,minutes,stops}=input??{};
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
      !clock.test(depart||'')||!Number.isInteger(minutes)||minutes<5||minutes>240||!Array.isArray(stops)||
      stops.length>routeLimit||(!allowEmpty&&!stops.length)) throw new Error('Informe data, saída, atendimento e até oito clientes.');
  const cleaned = stops.map(stop=>{
    if(!isVisitId(stop?.id))throw new Error('Há um cliente inválido no roteiro.');
    const {open=null,close=null}=stop;
    if((open!==null&&!clock.test(open))||(close!==null&&!clock.test(close))||(open&&close&&open>=close)) {
      throw new Error('Confira as janelas de atendimento e compromissos.');
    }
    return {id:stop.id,open,close};
  });
  if(new Set(cleaned.map(stop=>stop.id)).size!==cleaned.length)throw new Error('Cada cliente pode aparecer uma vez na rota.');
  const priority=cleaned.some(stop=>stop.id===input.priority)?input.priority:null;
  return {date,depart,minutes,origin:endpoint(input.origin,true),end:endpoint(input.end,false),stops:cleaned,priority};
}

const seconds = time => Number(time.slice(0,2))*3600 + Number(time.slice(3))*60;
const validLeg = leg => leg && Number.isFinite(leg.time) && leg.time>=0 && Number.isFinite(leg.distance) && leg.distance>=0;

export function routeSchedule(stops,legs,plan) {
  if(legs.length!==stops.length+(plan.end.kind==='last'?0:1) || legs.some(leg=>!validLeg(leg))) return null;
  let at=seconds(plan.depart);
  const departures=stops.map((stop,index)=>{
    at+=legs[index].time;
    if(stop.open)at=Math.max(at,seconds(stop.open));
    const arrival=at;
    at+=plan.minutes*60;
    return {id:stop.id,arrival,departure:at,late:!!stop.close&&at>seconds(stop.close)};
  });
  if(plan.end.kind!=='last')at+=legs.at(-1).time;
  return {stops:departures,travelSeconds:legs.reduce((sum,leg)=>sum+leg.time,0),
    distanceMeters:legs.reduce((sum,leg)=>sum+leg.distance,0),elapsedSeconds:at-seconds(plan.depart),endSeconds:at};
}

export function orderedVisits(matrix,plan,keepOrder=false) {
  const length=plan.stops.length;
  const end=plan.end.kind==='return'?0:plan.end.kind==='last'?null:length+1;
  let best=null;
  function search(order,from,at,distance) {
    if(best && at>best.endSeconds)return;
    if(order.length===length) {
      const tail=end===null?{time:0,distance:0}:matrix[from]?.[end];
      if(!validLeg(tail))return;
      const endSeconds=at+tail.time;
      const meters=distance+tail.distance;
      if(!best||endSeconds<best.endSeconds||endSeconds===best.endSeconds&&meters<best.meters)best={order,endSeconds,meters};
      return;
    }
    for(let index=0;index<length;index++) {
      const stop=plan.stops[index];
      if(order.includes(index)||keepOrder&&index!==order.length||!order.length&&plan.priority&&!keepOrder&&stop.id!==plan.priority)continue;
      const leg=matrix[from]?.[index+1];
      if(!validLeg(leg))continue;
      const arrival=Math.max(at+leg.time,stop.open?seconds(stop.open):0);
      const after=arrival+plan.minutes*60;
      if(stop.close&&after>seconds(stop.close)&&!keepOrder)continue;
      search([...order,index],index+1,after,distance+leg.distance);
    }
  }
  search([],0,seconds(plan.depart),0);
  return best?.order?.map(index=>plan.stops[index])??null;
}

export function nearbyVisits(leads,chosen,locations) {
  const selected=new Set(chosen.map(lead=>lead.id));
  const sameCities=new Set(chosen.map(lead=>lead.city).filter(Boolean));
  const radians=value=>value*Math.PI/180;
  const km=(a,b)=>6371*2*Math.asin(Math.min(1,Math.hypot(Math.sin(radians(b.lat-a.lat)/2),
    Math.sqrt(Math.cos(radians(a.lat))*Math.cos(radians(b.lat)))*Math.sin(radians(b.lon-a.lon)/2))));
  return leads.filter(lead=>!selected.has(lead.id)&&!['lost','converted'].includes(lead.stage)).flatMap(lead=>{
    const point=coordinates(lead.location);
    const distance=point&&locations.length?Math.min(...locations.map(other=>km(point,other))):null;
    return distance!==null&&distance<=8||distance===null&&sameCities.has(lead.city)?[{id:lead.id,distance}]:[];
  }).sort((a,b)=>(a.distance??Infinity)-(b.distance??Infinity)).slice(0,6);
}

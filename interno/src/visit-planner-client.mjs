import {coordinates,routeLimit,visitLink,visitAddress,visitOutcomes,nearbyVisits} from './visit-planner-domain.mjs';
import {prospectingChannels,prospectingFields,prospectingStages,prospectingViewTools} from '../prospecting-view.mjs';

const view=prospectingViewTools(prospectingStages,prospectingChannels,prospectingFields);
const esc=view.escape;
const by=id=>document.getElementById('visit-'+id);
const form=by('form').elements;
const api='/api/prospeccao/visitas';
const state={leads:[],routes:[],stops:[],history:[],id:crypto.randomUUID(),version:0,position:null,
  pendingResult:null,estimate:null,suggestions:[],candidates:new Map(),busy:false,dirty:false,baseReady:false,providerReady:false};

const tidy=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const region=city=>{
  const name=tidy(city);
  if(name==='belo horizonte')return 'Belo Horizonte';
  if(['betim','contagem','ibirite','sao joaquim de bicas','sarzedo'].includes(name))return 'Oeste e sudoeste';
  if(['ribeirao das neves','santa luzia','vespasiano'].includes(name))return 'Norte';
  if(name==='nova lima')return 'Sul';
  return 'Outros municípios';
};
const leadOf=id=>state.leads.find(lead=>lead.id===id);
const hasStop=id=>state.stops.some(stop=>stop.id===id);
const finished=id=>state.history.some(visit=>visit.lead_id===id);
const dateTime=sc=>view.displayDate(sc)||'—';
const fmtMinutes=seconds=>`${Math.floor(Math.round(seconds/60)/60)} h ${Math.round(seconds/60)%60} min`;
const clock=seconds=>`${String(Math.floor(seconds/3600)%24).padStart(2,'0')}:${String(Math.floor(seconds/60)%60).padStart(2,'0')}${seconds>=86400?' (+1 dia)':''}`;
const sourceMap=lead=>{
  const url=view.safeUrl(lead?.map_url);
  return url && (/^maps\.app\.goo\.gl$/i.test(url.hostname)||
    /^(?:www\.)?google\.com(?:\.br)?$/i.test(url.hostname)&&/^\/maps(?:\/|$)/.test(url.pathname))?url.href:'';
};
const originKey=point=>JSON.stringify([point.kind,point.address??null,point.lat??null,point.lon??null]);

function message(text,error=false) {
  by('status').textContent=text;
  by('status').dataset.error=String(error);
}

async function request(path='',body) {
  const response=await fetch(api+path,{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(120000),
    ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  if(response.status===401||response.type==='opaqueredirect') {location.assign('/login');throw Error('Sessão expirada.');}
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'A operação não pôde ser concluída.');
  return data;
}

async function work(task) {
  if(state.busy)return;
  state.busy=true;
  by('editor').inert=true;
  by('next').inert=true;
  by('routes').disabled=true;
  try {await task();}
  catch(error){message(error instanceof TypeError?'Falha de rede. Confira sua conexão e tente novamente.':error.message,true);}
  finally {state.busy=false;by('editor').inert=false;by('next').inert=false;by('routes').disabled=false;}
}

const option=(value,label)=>`<option value="${esc(value)}">${esc(label)}</option>`;
function fillFilters() {
  const filters=by('filters');
  const towns=[...new Set(state.leads.map(lead=>lead.city).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const fields={city:towns.map(town=>[town,town]),region:[...new Set(towns.map(region))].map(name=>[name,name]),
    priority:['P1','P2','P3'].map(x=>[x,x]),stage:Object.entries(prospectingStages)};
  for(const [name,choices] of Object.entries(fields))filters.querySelector(`[name=${name}]`).innerHTML=option('','Todos')+choices.map(([v,l])=>option(v,l)).join('');
}

function renderRoutes() {
  by('routes').innerHTML=option('','Selecione uma rota')+state.routes.map(route=>option(route.id,
    `${route.plan.date.split('-').reverse().join('/')} · ${route.plan.stops.length?`${route.plan.stops.length} pendentes`:'Concluída'}`)).join('');
  by('routes').value=state.version?state.id:'';
}

function filteredLeads() {
  const filters=Object.fromEntries([...by('filters').querySelectorAll('input,select')].map(control=>[control.name,control.value]));
  const pending=new Set(state.routes.flatMap(route=>route.plan.stops.map(stop=>stop.id)));
  return state.leads.filter(lead=>(!filters.city||lead.city===filters.city)&&(!filters.region||region(lead.city)===filters.region)&&
    (!filters.priority||lead.priority===filters.priority)&&(!filters.stage||lead.stage===filters.stage)&&
    (!filters.pending||lead.stage==='visit'||pending.has(lead.id))&&
    tidy([lead.company,lead.city,lead.address,lead.segment].join(' ')).includes(tidy(filters.search)));
}

function renderList() {
  by('count').textContent=`${state.stops.length} de ${routeLimit} paradas selecionadas`;
  by('results').innerHTML=filteredLeads().map(lead=>`<label><input type="checkbox" data-lead="${esc(lead.id)}" ${hasStop(lead.id)?'checked':''} ${finished(lead.id)?'disabled':''}><span>${esc(lead.company)} ${lead.priority?`· ${esc(lead.priority)}`:''}<small>${esc(visitAddress(lead)||'Endereço indisponível')}${finished(lead.id)?' · já registrada neste roteiro':''}</small></span></label>`).join('') || '<p>Nenhum cliente para estes filtros.</p>';
}

function renderPriority(value=form.priority.value) {
  form.priority.innerHTML=option('','Sem parada obrigatória')+state.stops.map(stop=>option(stop.id,leadOf(stop.id)?.company||'Cliente')).join('');
  form.priority.value=hasStop(value)?value:'';
}

function renderOrder() {
  by('order').innerHTML=state.stops.map((stop,index)=>{
    const lead=leadOf(stop.id);
    const p=state.candidates.get(stop.id)||lead?.location;
    return `<li data-stop="${esc(stop.id)}"><div class="visit-row"><div><strong>${index+1}. ${esc(lead?.company||'Cliente indisponível')}</strong><small class="visit-note">${esc(visitAddress(lead))}</small></div>
      <div class="visit-actions"><button type="button" class="button secondary" data-act="up" aria-label="Subir parada ${index+1}" ${index?'':'disabled'}>↑</button><button type="button" class="button secondary" data-act="down" aria-label="Descer parada ${index+1}" ${index+1<state.stops.length?'':'disabled'}>↓</button><button type="button" class="button secondary" data-act="remove" aria-label="Remover parada ${index+1}">×</button></div></div>
      <details${state.candidates.has(stop.id)?' open':''}><summary>Horário e localização</summary>
        <div class="visit-fields"><label>Atendimento a partir de<input type="time" data-window="open" value="${esc(stop.open)}"></label><label>Atendimento até<input type="time" data-window="close" value="${esc(stop.close)}"></label></div>
        <small class="visit-note">${p?.label?'Sugestão a conferir: '+esc(p.label):lead?.location?'Coordenadas registradas · '+esc(lead.location.source==='geoapify'?'Geoapify':lead.location.source==='map_link'?'link de mapa':'revisão manual'):'Informe as coordenadas de um local confirmado, se necessário.'}</small>
        ${sourceMap(lead)?`<a href="${esc(sourceMap(lead))}" target="_blank" rel="noopener noreferrer">Conferir mapa da ficha</a>`:''}
        <form class="visit-fields" data-location><label>Latitude<input name="lat" inputmode="decimal" required value="${esc(p?.lat)}"></label><label>Longitude<input name="lon" inputmode="decimal" required value="${esc(p?.lon)}"></label><div class="visit-actions visit-wide"><button class="button secondary" type="submit">Confirmar localização</button></div></form>
      </details></li>`;
  }).join('')||'<li>Selecione clientes para montar a sequência.</li>';
}

function renderEstimate() {
  const result=state.estimate;
  const suggestions=state.suggestions.filter(item=>!hasStop(item.id)&&!finished(item.id));
  by('estimate').replaceChildren();
  if(result) {
    const summary=result.summary;
    by('estimate').innerHTML=`<p><strong>${esc((summary.distanceMeters/1000).toLocaleString('pt-BR',{maximumFractionDigits:1}))} km</strong> · ${esc(fmtMinutes(summary.travelSeconds))} ao volante · ${esc(fmtMinutes(summary.elapsedSeconds))} com visitas e espera</p>
      <p class="visit-note">Chegada estimada ao fim às ${esc(clock(summary.endSeconds))}. Estimativa pelas vias, sem trânsito do Waze.</p>
      ${summary.stops.some(stop=>stop.late)?'<p>Esta ordem ultrapassa pelo menos uma janela de atendimento.</p>':''}
      <ol>${summary.stops.map(stop=>`<li>${esc(leadOf(stop.id)?.company)} · ${esc(clock(stop.arrival))}${stop.late?' · fora do horário':''}</li>`).join('')}</ol>`;
    if(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(result.map||'')) {
      const image=document.createElement('img');image.className='visit-map';image.alt='Mapa das vias e paradas da sequência de visitas';image.src=result.map;
      by('estimate').append(image);
    } else by('estimate').insertAdjacentHTML('beforeend','<p class="visit-note">A imagem do mapa está indisponível.</p>');
    by('estimate').insertAdjacentHTML('beforeend','<small class="visit-note"><a href="https://www.geoapify.com/" target="_blank" rel="noopener noreferrer">Powered by Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></small>');
  }
  by('suggestions').innerHTML=suggestions.length?`<h3>Clientes próximos para considerar</h3><ul class="visit-order">${suggestions.map(item=>`<li class="visit-row"><span>${esc(leadOf(item.id)?.company)}<small class="visit-note">${item.distance==null?'Mesma cidade · distância indisponível':esc(item.distance.toLocaleString('pt-BR',{maximumFractionDigits:1}))+' km aproximados em linha reta'}</small></span><button type="button" class="button secondary" data-act="suggestion" data-id="${esc(item.id)}">Incluir</button></li>`).join('')}</ul>`:'';
}

function renderNext() {
  const lead=leadOf(state.stops[0]?.id);
  by('next').hidden=!state.version;
  if(!state.version)return;
  if(!lead){by('next').innerHTML='<h2>Roteiro concluído</h2><p>As paradas registradas estão no histórico.</p>';return;}
  const address=visitAddress(lead);
  const usableAddress=lead.address?.trim().length>=8&&!/(?:não informado|não localizado|sem endereço)/i.test(lead.address)?address:'';
  const waze=visitLink('waze',lead.location,usableAddress);
  const maps=lead.location?visitLink('maps',lead.location,''):sourceMap(lead)||visitLink('maps',null,usableAddress);
  by('next').innerHTML=`<h2>Próximo cliente</h2><h3>${esc(lead.company)}</h3><p>${esc(address||'Endereço não informado')}</p>
    <p>${esc([lead.priority,prospectingStages[lead.stage],lead.segment,lead.contact_name,lead.phone].filter(Boolean).join(' · '))}</p>
    <div class="visit-actions">${waze?`<a class="button" href="${esc(waze)}" target="_blank" rel="noopener noreferrer">Navegar no Waze</a>`:''}${maps?`<a class="button secondary" href="${esc(maps)}" target="_blank" rel="noopener noreferrer">Google Maps</a>`:''}</div>
    ${state.dirty?'<p>Salve as alterações da sequência antes de registrar uma parada.</p>':`<form data-result class="visit-fields">
      <label class="visit-wide">Resultado<select name="outcome">${Object.entries(visitOutcomes).filter(([key])=>key!=='skipped').map(([key,text])=>option(key,text)).join('')}</select></label>
      <label class="visit-wide">Observações<textarea name="notes" maxlength="2000" rows="2"></textarea></label>
      <label>Próxima ação<input name="next_action" maxlength="2000"></label><label>Retorno (Brasília)<input name="next_action_at" type="datetime-local"></label>
      <div class="visit-wide visit-actions"><button class="button" type="submit">Registrar visita</button><button type="button" class="button secondary" data-act="skip">Pular parada</button></div></form>`}`;
}

function renderHistory() {
  by('history').hidden=!state.history.length;
  by('history').innerHTML=state.history.length?`<h2>Histórico do roteiro</h2><ol class="visit-history">${state.history.map(visit=>`<li><strong>${esc(leadOf(visit.lead_id)?.company||'Cliente')}</strong> · ${esc(visitOutcomes[visit.outcome])} · ${esc(dateTime(visit.occurred_at))}${visit.notes?`<p>${esc(visit.notes)}</p>`:''}</li>`).join('')}</ol>`:'';
}

function renderOrigin() {
  by('origin-address').hidden=form.origin.value!=='address';
  by('end-address').hidden=form.end.value!=='address';
  by('gps').hidden=form.origin.value!=='current';
}

function edit(redraw=true) {
  state.dirty=true;state.estimate=null;
  const selected=state.stops.map(stop=>leadOf(stop.id)).filter(Boolean);
  state.suggestions=nearbyVisits(state.leads,selected,selected.map(lead=>coordinates(lead.location)).filter(Boolean));
  if(redraw){renderList();renderPriority();renderOrder();}
  renderEstimate();renderNext();
}

function readPlan() {
  if(!by('form').reportValidity())throw Error('Confira os campos da rota.');
  const origin=form.origin.value;
  if(origin==='current'&&!state.position)throw Error('Autorize a localização ou escolha um endereço de saída.');
  return {date:form.date.value,depart:form.depart.value,minutes:Number(form.minutes.value),priority:form.priority.value||null,
    origin:{kind:origin,...(origin==='current'?{...state.position,consent:true}:origin==='address'?{address:form.originAddress.value}:{})},
    end:{kind:form.end.value,...(form.end.value==='address'?{address:form.endAddress.value}:{})},stops:state.stops};
}

function applyRoute(route,{keepEstimate=false}={}) {
  state.id=route.id;state.version=route.version;state.stops=route.plan.stops;state.history=route.history||[];
  state.dirty=false;state.pendingResult=null;
  if(!keepEstimate){state.estimate=null;state.suggestions=[];}
  state.position=coordinates(route.plan.origin);
  state.savedOrigin=originKey(route.plan.origin);
  form.date.value=route.plan.date;form.depart.value=route.plan.depart;form.minutes.value=route.plan.minutes;
  form.origin.value=route.plan.origin.kind;form.originAddress.value=route.plan.origin.address||'';
  form.end.value=route.plan.end.kind;form.endAddress.value=route.plan.end.address||'';
  if(route.version)state.routes=[route,...state.routes.filter(item=>item.id!==route.id)];
  renderRoutes();renderOrigin();renderPriority(route.plan.priority);renderList();renderOrder();renderNext();renderEstimate();renderHistory();
}

function newRoute() {
  const now=view.localDate(new Date());
  applyRoute({id:crypto.randomUUID(),version:0,plan:{date:now.slice(0,10),depart:'09:00',minutes:20,
    origin:{kind:state.baseReady?'base':'address'},end:{kind:'return'},stops:[],priority:null}});
  message('');
}

function toggle(id,selected) {
  if(selected) {
    if(!leadOf(id)||finished(id)||hasStop(id))return;
    if(state.stops.length>=routeLimit){renderList();message('Selecione até oito paradas por roteiro.',true);return;}
    const lead=leadOf(id);
    const scheduled=lead.stage==='visit'?view.localDate(lead.next_action_at):'';
    const open=scheduled.slice(0,10)===form.date.value?scheduled.slice(11,16):null;
    const scheduledEnd=open?(Number(open.slice(0,2))*60+Number(open.slice(3))+Number(form.minutes.value))*60:0;
    state.stops.push({id,open,close:scheduledEnd>0&&scheduledEnd<86400?clock(scheduledEnd):null});
  } else state.stops=state.stops.filter(stop=>stop.id!==id);
  message('');edit();
}

async function calculate(keepOrder) {
  message('Consultando os endereços e as vias…');
  const plan=readPlan();
  const resumeId=state.version&&originKey(plan.origin)===state.savedOrigin?state.id:null;
  const result=await request('',{action:'estimate',plan,keepOrder,resumeId});
  state.suggestions=result.suggestions||[];
  if(result.state==='locations_required') {
    for(const item of result.unresolved)state.candidates.set(item.id,item.candidate);
    state.estimate=null;renderEstimate();renderOrder();
    message(`Confira a localização de ${result.unresolved.length} cliente(s) antes de calcular a rota.`,true);
    return;
  }
  state.stops=result.stops;state.dirty=true;state.estimate=result;
  renderOrder();renderNext();renderEstimate();
  message('Sequência calculada. Confira e salve o roteiro.');
}

async function record(outcome,fields={}) {
  if(state.dirty||!state.version||!state.stops.length)return;
  const lead_id=state.stops[0].id;
  const notes=fields.notes||'';
  const next_action=fields.next_action||'';
  const next_action_at=fields.next_action_at?view.toIso(fields.next_action_at):null;
  const signature=JSON.stringify([lead_id,outcome,notes,next_action,next_action_at]);
  if(state.pendingResult?.signature!==signature)state.pendingResult={signature,id:crypto.randomUUID()};
  const route=await request('',{action:'record',id:state.id,version:state.version,lead_id,outcome,notes,next_action,next_action_at,request_id:state.pendingResult.id});
  applyRoute(route);message(route.plan.stops.length?'Visita registrada. Próxima parada disponível.':'Última parada registrada.');
}

by('filters').addEventListener('input',renderList);
by('results').addEventListener('change',event=>{if(event.target.dataset.lead)toggle(event.target.dataset.lead,event.target.checked);});
by('form').addEventListener('input',()=>{renderOrigin();edit(false);});
by('form').closest('form').addEventListener('submit',event=>event.preventDefault());
by('routes').addEventListener('change',event=>{if(event.target.value)void work(async()=>{applyRoute(await request('?id='+encodeURIComponent(event.target.value)));message('Roteiro retomado.');});});
by('order').addEventListener('change',event=>{
  if(!event.target.dataset.window)return;
  const stop=state.stops.find(item=>item.id===event.target.closest('[data-stop]')?.dataset.stop);
  if(stop){stop[event.target.dataset.window]=event.target.value||null;edit(false);}
});
document.addEventListener('submit',event=>{
  if(event.target.matches('[data-result]')) {
    event.preventDefault();const values=Object.fromEntries(new FormData(event.target));
    void work(()=>record(values.outcome,values));
  }
  if(event.target.matches('[data-location]')) {
    event.preventDefault();const lead=leadOf(event.target.closest('[data-stop]')?.dataset.stop);
    if(!lead)return;
    const values=new FormData(event.target);
    const position={lat:Number(String(values.get('lat')).trim().replace(',','.')),lon:Number(String(values.get('lon')).trim().replace(',','.'))};
    if(!coordinates(position)){message('Informe latitude e longitude válidas.',true);return;}
    void work(async()=>{const result=await request('',{action:'location',id:lead.id,address_key:visitAddress(lead),...position});
      lead.location=result.location;state.candidates.delete(lead.id);edit();message('Localização confirmada.');});
  }
});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-act]');
  if(!button||state.busy)return;
  const action=button.dataset.act;
  if(action==='gps') {
    if(!navigator.geolocation){message('A localização não está disponível neste aparelho. Use um endereço manual.',true);return;}
    navigator.geolocation.getCurrentPosition(result=>{
      const position=coordinates({lat:result.coords.latitude,lon:result.coords.longitude});
      if(!position){message('O aparelho não informou uma localização válida.',true);return;}
      state.position=position;edit(false);message('Localização recebida.');
    },()=>message('Sem acesso à localização. Você pode usar um endereço manual.',true),{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  } else if(action==='new')newRoute();
  else if(action==='estimate'||action==='measure')void work(()=>calculate(action==='measure'));
  else if(action==='save')void work(async()=>{const route=await request('',{action:'save',id:state.id,version:state.version,plan:readPlan()});applyRoute(route,{keepEstimate:true});message('Roteiro salvo.');});
  else if(action==='skip')void work(()=>record('skipped'));
  else if(action==='suggestion')toggle(button.dataset.id,true);
  else if(['up','down','remove'].includes(action)) {
    const id=button.closest('[data-stop]')?.dataset.stop;
    const index=state.stops.findIndex(stop=>stop.id===id);
    if(index<0)return;
    if(action==='remove'){toggle(id,false);return;}
    const next=index+(action==='up'?-1:1);
    if(next<0||next>=state.stops.length)return;
    [state.stops[index],state.stops[next]]=[state.stops[next],state.stops[index]];edit();
  }
});

void work(async()=>{
  const initial=await request();
  state.leads=initial.leads;state.routes=initial.routes;state.baseReady=initial.baseReady;state.providerReady=initial.providerReady;
  if(!state.providerReady){by('service').hidden=false;by('service').textContent='Roteamento indisponível nesta instância. Você pode ordenar as paradas manualmente e abrir cada destino no Waze.';}
  fillFilters();newRoute();by('editor').hidden=false;
});

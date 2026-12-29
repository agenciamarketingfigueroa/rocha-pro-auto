import test from 'node:test';
import assert from 'node:assert/strict';
import {coordinates,mapCoordinates,nearbyVisits,orderedVisits,routeSchedule,visitLink,visitPlan} from './visit-planner-domain.mjs';
import {visitPlannerApi} from './visit-planner-api.mjs';

const ids=Array.from({length:7},(_,i)=>`99999999-0000-4000-8000-00000000000${i}`);
const example={date:'2026-12-29',depart:'09:00',minutes:20,origin:{kind:'base'},end:{kind:'return'},
  priority:ids[2],stops:ids.slice(0,6).map(id=>({id,open:null,close:null}))};
const order=[0,3,5,1,4,2,6,0];
const matrix=Array.from({length:7},(_,from)=>Array.from({length:7},(_,to)=>({time:from===to?0:200,distance:from===to?0:5000})));
for(let i=1;i<order.length;i++)matrix[order[i-1]][order[i]]={time:25,distance:650};

test('six destinations follow the road matrix, priority, appointment windows and return',()=>{
  const plan=visitPlan(example);
  assert.deepEqual(orderedVisits(matrix,plan).map(stop=>stop.id),order.slice(1,-1).map(index=>ids[index-1]));
  assert.deepEqual(orderedVisits(matrix,plan,true).map(stop=>stop.id),ids.slice(0,6));
  const legs=order.slice(1).map((to,i)=>matrix[order[i]][to]);
  const summary=routeSchedule(orderedVisits(matrix,plan),legs,plan);
  assert.equal(summary.distanceMeters,4550);assert.equal(summary.travelSeconds,175);assert.equal(summary.elapsedSeconds,7375);
  const early={...plan,stops:plan.stops.map(stop=>stop.id===ids[2]?{...stop,open:'09:45',close:'09:50'}:stop)};
  assert.equal(orderedVisits(matrix,early),null);
  assert.equal(routeSchedule(early.stops,legs,early).stops[2].late,true);
  assert.throws(()=>visitPlan({...plan,stops:[plan.stops[0],plan.stops[0]]}),/uma vez/);
  assert.throws(()=>visitPlan({...plan,origin:{kind:'current',lat:-19,lon:-44}}),/localização/);
  assert.throws(()=>visitPlan({...plan,date:'2027-02-30'}),/data/);
});

test('Waze uses a verified point or an encoded address and never treats a map viewport as a destination',()=>{
  const point=mapCoordinates('https://www.google.com/maps/search/?api=1&query=-19.921%2C-44.03');
  const waze=new URL(visitLink('waze',point,''));
  assert.equal(waze.origin,'https://waze.com');assert.equal(waze.pathname,'/ul');
  assert.equal(waze.searchParams.get('ll'),'-19.921,-44.03');assert.equal(waze.searchParams.get('navigate'),'yes');
  assert.equal(waze.searchParams.get('utm_source'),'rochapro');
  const fallback=new URL(visitLink('waze',null,'Rua Um, 10 & 15 – Ibirité'));
  assert.equal(fallback.searchParams.get('q'),'Rua Um, 10 & 15 – Ibirité');assert.equal(fallback.searchParams.has('navigate'),false);
  assert.equal(mapCoordinates('https://www.google.com/maps/@-19.921,-44.03,18z'),null);
  assert.equal(mapCoordinates('https://maps.example.test/maps?q=-19.921,-44.03'),null);
  assert.equal(coordinates({lat:-99,lon:-44}),null);assert.equal(visitLink('waze',null,''),'');
  const chosen={id:'a',city:'Contagem'};
  const near={id:'b',city:'Betim',location:{lat:-19.92101,lon:-44.03}};
  const missing={id:'c',city:'Contagem'};
  const suggestions=nearbyVisits([chosen,near,missing],[chosen],[point]);
  assert.deepEqual(suggestions.map(item=>item.id),['b','c']);assert.ok(suggestions[0].distance<0.1);assert.equal(suggestions[1].distance,null);
});

function providerFixture({failure,unverified}={}) {
  const calls=[];
  const leads=ids.slice(0,6).map((id,index)=>({id,company:'Cliente privado '+index,city:'Contagem',address:'Rua Exemplo, '+(index+1),
    location:unverified&&index===0?null:{lat:-19.9-index/100,lon:-44.02+index/100}}));
  const env={AUTH_PROVIDER:'supabase',AUTH_SESSION_STORE:'durable',SUPABASE_URL:'https://demo.supabase.co',SUPABASE_API_KEY:'public-test',
    VISIT_GEOAPIFY_KEY:'fake-provider-key-for-tests',VISIT_BASE_COORDINATES:'-19.87,-44.12',
    LOGIN_LIMITER:{limit:async()=>({success:true})},SUPABASE_SESSIONS:{idFromName:sid=>sid,get:()=>({fetch:async()=>Response.json({access_token:'fixture-auth'})})}};
  const fetcher=async(url,options)=>{
    const host=new URL(url);
    calls.push({host:host.hostname,path:host.pathname,body:options?.body});
    if(host.hostname==='demo.supabase.co')return Response.json({leads,routes:[]});
    if(host.pathname==='/v1/geocode/search')return Response.json({results:[{lat:-19.9,lon:-44,country_code:'br',rank:{confidence:0.3},formatted:'Local aproximado'}]});
    assert.equal(host.hostname,'api.geoapify.com');
    assert.ok(!url.includes('Cliente')&&!options?.body?.includes('Cliente privado'));
    if(failure)return new Response('',{status:503});
    if(host.pathname==='/v1/routematrix')return Response.json({sources_to_targets:matrix});
    if(host.pathname==='/v1/routing')return Response.json({features:[{properties:{legs:order.slice(1).map((to,i)=>matrix[order[i]][to]),polyline5:'abcdEF'}}]});
    return new Response(new Uint8Array([137,80,78,71]),{headers:{'Content-Type':'image/png'}});
  };
  const site='https://interno.example.test';
  const run=(body,identity={sub:ids[6],sid:'f'.repeat(43),role:'staff'})=>visitPlannerApi(new Request(site+'/api/prospeccao/visitas',{
    method:'POST',headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify(body),
  }),env,identity,()=>({'Cache-Control':'private, no-store'}),()=>true,fetcher);
  return {run,calls,env};
}

test('protected route request uses a real-road provider contract, emits no key and never guesses missing metrics',async()=>{
  const request={action:'estimate',plan:example};
  const fixture=providerFixture();
  assert.equal((await fixture.run(request,null)).status,401);
  assert.equal(fixture.calls.length,0);
  const response=await fixture.run(request);
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.state,'estimated');assert.equal(result.summary.distanceMeters,4550);
  assert.deepEqual(fixture.calls.map(call=>call.path),['/rest/v1/rpc/rocha_prospecting_visits','/v1/routematrix','/v1/routing','/v1/staticmap']);
  assert.doesNotMatch(JSON.stringify(result),/fake-provider-key/);
  assert.match(result.map,/^data:image\/png;base64,/);
  const location=providerFixture({unverified:true});
  const incomplete=await (await location.run(request)).json();
  assert.equal(incomplete.state,'locations_required');assert.equal(incomplete.unresolved[0].id,ids[0]);assert.equal(incomplete.summary,undefined);
  assert.equal(location.calls.length,2);
  const failed=providerFixture({failure:true});
  assert.equal((await failed.run(request)).status,503);
  const disabled=providerFixture();delete disabled.env.VISIT_GEOAPIFY_KEY;
  assert.equal((await disabled.run(request)).status,503);assert.equal(disabled.calls.length,0);
});

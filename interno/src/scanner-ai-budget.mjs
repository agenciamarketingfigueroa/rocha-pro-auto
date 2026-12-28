// One ledger in the existing catalog Durable Object. Reserve before network IO.
// An interrupted/unknown charge keeps its full reservation, including after restart.
export const AI_MODELS=Object.freeze({
  'gpt-6-luna':{input:.10,output:.50},
  'gpt-6.1-terra':{input:1,output:5}
});
export const AI_OUTPUT_TOKENS=1800;
export const AI_MONTHLY_USD=4.50; // $0.50 headroom below the project $5 budget.
export function reservationUsd(model){
  const rate=AI_MODELS[model];
  // Conservative full model context ceiling, double input tariff + 25% margin.
  // No cache discount assumed. Images count as input tokens.
  return rate?(1050000*rate.input*2+AI_OUTPUT_TOKENS*rate.output*1.5)/1e6*1.25:null;
}
export function usageUsd(model,usage){
  if(!AI_MODELS[model]||!Number.isSafeInteger(usage?.input_tokens)||usage.input_tokens<0||
    !Number.isSafeInteger(usage?.output_tokens)||usage.output_tokens<0)return null;
  const rate=AI_MODELS[model],long=usage.input_tokens>272000;
  return (usage.input_tokens*rate.input*(long?2:1)+usage.output_tokens*rate.output*(long?1.5:1))/1e6;
}
export async function aiLedger(storage,path,body,now=Date.now()){
  const month=new Date(now).toISOString().slice(0,7),key='ai:ledger:'+month;
  if(path==='/ai/status'){
    const state=await storage.get(key);
    return Response.json({month,ceilingUsd:AI_MONTHLY_USD,committedUsd:state?.committed||0});
  }
  if(!body||!/^[a-f0-9]{64}$/.test(body.user||'')||!/^[a-f0-9]{64}$/.test(body.key||''))return Response.json({state:'invalid'},{status:400});
  return storage.transaction(async tx=>{
    const state=await tx.get(key)||{committed:0,active:[],users:{},cache:[],cooldown:0};
    state.active=state.active.filter(row=>row.until>now);
    state.cache=state.cache.filter(row=>row.until>now);
    // Bounded user buckets; no names/emails, and no queries or photographs stored.
    for(const [id,bucket] of Object.entries(state.users))if(bucket.day!==Math.floor(now/86400000))delete state.users[id];
    if(path==='/ai/reserve'){
      const cached=state.cache.find(row=>row.key===body.key&&row.user===body.user);
      if(cached)return Response.json({state:'cached',result:cached.result});
      const amount=reservationUsd(body.model);
      if(!amount)return Response.json({state:'model_unavailable'},{status:400});
      const hour=Math.floor(now/3600000),day=Math.floor(now/86400000);
      const bucket=state.users[body.user]||{day,hour,daily:0,hourly:0};
      if(bucket.hour!==hour){bucket.hour=hour;bucket.hourly=0;}
      if(state.cooldown>now)return Response.json({state:'provider_unavailable'},{status:503});
      if(bucket.daily>=30||bucket.hourly>=10||Object.keys(state.users).length>=100&&!state.users[body.user])return Response.json({state:'user_limit'},{status:429});
      if(state.active.length>=2||state.active.some(row=>row.user===body.user))return Response.json({state:'busy'},{status:429});
      if(state.committed+amount>AI_MONTHLY_USD)return Response.json({state:'budget_limit'},{status:429});
      const id=crypto.randomUUID();
      state.committed+=amount;bucket.daily++;bucket.hourly++;state.users[body.user]=bucket;
      state.active.push({id,user:body.user,key:body.key,model:body.model,amount,until:now+60000});
      await tx.put(key,state);
      return Response.json({state:'reserved',id,month,reservedUsd:amount});
    }
    if(path!=='/ai/settle'||body.month!==month)return Response.json({state:'conservative_charge'});
    const entry=state.active.find(row=>row.id===body.id&&row.key===body.key&&row.user===body.user);
    if(!entry)return Response.json({state:'conservative_charge'});
    const actual=usageUsd(entry.model,body.usage);
    if(actual!==null)state.committed=Math.max(0,state.committed-entry.amount+actual*1.25);
    state.active=state.active.filter(row=>row.id!==entry.id);
    if(body.failure)state.cooldown=now+5*60000;
    if(body.result){state.cache.push({key:entry.key,user:entry.user,result:body.result,until:now+3600000});state.cache=state.cache.slice(-8);}
    if(body.technical)state.recent=[...(state.recent||[]),body.technical].slice(-30);
    await tx.put(key,state);
    return Response.json({state:'settled',estimatedUsd:actual,committedUsd:state.committed});
  });
}

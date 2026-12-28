import test from 'node:test';
import assert from 'node:assert/strict';
import {fleetResponse} from './fleet-api.mjs';

const env={SALES_SOURCE:'supabase',SUPABASE_URL:'https://preview.example.test',SUPABASE_API_KEY:'test-key',
  SUPABASE_READER_TOKEN:'test-token',AUTH_SESSION_STORE:'durable',SUPABASE_WORKER_KEY:'test-capability'};
const headers={'cache-control':'private, no-store'};

test('frota usa a leitura autenticada do Worker e mantém recusas, edição ausente e erro distintos',async()=>{
  const params=new URLSearchParams({model:'Mitsubishi Pajero TR4',uf:'SP'});
  const pending=await fleetResponse(env,params,headers,(url,init)=>{
    assert.ok(url.endsWith('/rpc/rocha_authenticated_fleet_snapshot'));
    assert.deepEqual(JSON.parse(init.body),{p_model:'Mitsubishi Pajero TR4',p_uf:'SP'});
    assert.equal(init.headers.Authorization,'Bearer test-token');
    assert.equal(init.headers['x-rocha-capability'],'test-capability');
    return Response.json({version:null});
  });
  assert.equal(pending.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await pending.json(),{state:'pending'});
  for(const uf of ['ZZ','S/I',' SP ']){
    assert.equal((await fleetResponse(env,new URLSearchParams({uf}),headers)).status,400);
  }
  for(const respond of [()=>Response.json({upstream:'private detail'},{status:403}),()=>Response.json({version:'incomplete'})]){
    const failed=await fleetResponse(env,params,headers,respond);
    assert.equal(failed.status,503);
    assert.equal((await failed.json()).state,'error');
  }
});

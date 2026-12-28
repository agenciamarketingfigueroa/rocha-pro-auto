import test from 'node:test';
import assert from 'node:assert/strict';
import {fleetController} from './fleet-client.mjs';

test('uma resposta atrasada não substitui o modelo nem os indicadores do filtro atual',async t=>{
  const pending=[];
  t.mock.method(globalThis,'fetch',url=>new Promise(resolve=>pending.push({url,resolve})));
  const updates=[];
  const controller=fleetController(type=>updates.push(type));
  const detail='fleet-detail';
  const present=()=>controller.present(detail,{mode:'disconnected'},[],'');
  const snapshot=(model,total)=>({version:'test',reference_month:'2025-02',as_of:'2025-03-01T12:00:00Z',
    source:'https://www.gov.br/',available_models:['Nissan Frontier','Mitsubishi Pajero TR4'],available_ufs:['MG'],
    total,national_total:total,city_count:1,state_count:1,models:[{model,quantity:total}],
    states:[{uf:'MG',quantity:total}],cities:[{city:'Município de teste',uf:'MG',quantity:total}]});
  async function finish(index,model,total) {
    pending[index].resolve(Response.json({state:'ready',snapshot:snapshot(model,total)}));
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(present().view.total,null);
  controller.change(detail,'model','Mitsubishi Pajero TR4');
  assert.equal(present().view.total,null);
  assert.match(pending[1].url,/Mitsubishi\+Pajero\+TR4/);
  await finish(1,'Mitsubishi Pajero TR4',7);
  assert.equal(present().view.total,7);
  await finish(0,'Nissan Frontier',19);
  assert.deepEqual(updates,[detail]);
  assert.equal(present().view.total,7);
  assert.equal(present().view.filters.model,'Mitsubishi Pajero TR4');
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {salesByState} from './sales-geography.mjs';
import {brazilStates, brazilMapSvg} from './brazil-map.mjs';

const order=(id,uf,extra={})=>({id,destinationState:uf,day:'2026-12-15',currency:'BRL',status:'paid',...extra});
test('conta cada pedido pago uma vez e mantém localizações desconhecidas ou conflitantes',()=>{
  const result=salesByState([order('1','sp'),order('1','SP'),order('2',null),order('3','RJ'),order('3','MG'),order('4','XX'),order('5','BA',{status:'cancelled'}),order('6','SP',{day:'2026-11-01'})], '2026-12-01','2026-12-31');
  assert.deepEqual(result,{counts:{SP:1},unknown:3,total:4,located:1});
});
test('a malha contém as 27 UFs únicas',()=>{
  assert.equal(brazilStates.length,27);
  assert.equal(new Set(brazilStates.map(s=>s.uf)).size,27);
  assert.match(brazilMapSvg(),/data-uf="SP"/);
});

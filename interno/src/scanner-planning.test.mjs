import test from 'node:test';
import assert from 'node:assert/strict';
import {planAssembly,requiredAssemblyCounts,assemblyCountKey} from './scanner-planning.mjs';

const line=(code,quantity=1,unit='PC',supplier='')=>({code,quantity,unit,supplier});

test('assembly preserves code zeros, suffixes, supplier and physical units as separate counts',()=>{
  const requests=[{sku:'A',wanted:2,lines:[line('0012'),line('0012PU'),line('0012',1,'PAR','ROCHA')]}];
  const counts=requiredAssemblyCounts(requests);
  assert.deepEqual(counts.map(x=>[x.code,x.unit,x.supplier,x.required]),[['0012','PC','',2],['0012PU','PC','',2],['0012','PAR','ROCHA',2]]);
  assert.equal(planAssembly(requests,[line('12',2),line('0012PU',2),line('0012',2,'PAR','ROCHA')])[0].buildable,null);
  assert.equal(planAssembly(requests,[line('0012',2),line('0012PU',2),line('0012',2,'PC','ROCHA')])[0].buildable,null);
  assert.equal(planAssembly(requests,[line('0012',2),line('0012PU',2),line('0012',2,'PAR','ROCHA')])[0].buildable,2);
});

test('the allocation shares one working stock balance across kits and aggregates repeated lines',()=>{
  const requests=[{sku:'ZERADO',wanted:2,lines:[line('0012',2),line('0012')]},{sku:'BAIXO',wanted:2,lines:[line('0012',2)]}];
  const available=[line('0012',7)],copy=structuredClone(available);
  assert.deepEqual(planAssembly(requests,available).map(r=>r.buildable),[2,0]);
  assert.equal(planAssembly(requests,available)[1].missing[0].quantity,3);
  assert.deepEqual(available,copy);
  const [needed]=requiredAssemblyCounts(requests);assert.equal(needed.required,10);assert.deepEqual(needed.kits,['ZERADO','BAIXO']);
});

test('unknown counts and uncertain compositions do not become zero counts or reserve a possible kit',()=>{
  const requests=[{sku:'A',wanted:1,lines:[line('01'),line('02')]},{sku:'B',wanted:1,lines:[line('01')]}];
  assert.deepEqual(planAssembly(requests,[line('01')]).map(r=>r.buildable),[null,1]);
  assert.equal(planAssembly([{sku:'C',wanted:1,lines:[line('01'),{raw:'anotação'}]}],[line('01')])[0].unverified,true);
  assert.equal(planAssembly([{sku:'C',wanted:1,lines:[]}],[])[0].buildable,null);
  assert.equal(planAssembly([requests[1]],[line('01',0)])[0].buildable,0);
});

test('duplicate and out-of-range counts are rejected rather than silently summed',()=>{
  assert.throws(()=>planAssembly([],[line('0012'),line('0012')]),/repetido/);
  assert.throws(()=>planAssembly([],[line('0012',-1)]),/inválido/);
  assert.throws(()=>planAssembly([{sku:'A',wanted:1000000,lines:[line('01')]}],[]),/inválida/);
  assert.notEqual(assemblyCountKey(line('0012')),assemblyCountKey(line('12')));
});

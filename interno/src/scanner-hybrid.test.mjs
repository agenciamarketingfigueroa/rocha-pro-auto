import test from 'node:test';
import assert from 'node:assert/strict';
import {differentiatingMeasure,refineCandidates,searchCatalog} from './scanner-hybrid.mjs';
const p=(code,outer,patch={})=>({code,spec:{dimensions:outer?{outer:{value:outer},inner:{value:14.2}}:{}},...patch});
test('asks only a distinguishing documented measurement and retains unknown dimensions',()=>{
  const rows=[p('0912',37),p('0912A',41.5),p('0009',null)];
  assert.equal(differentiatingMeasure(rows),'outer');
  assert.equal(differentiatingMeasure(rows,{outer:37}),null);
  assert.deepEqual(refineCandidates(rows,{measured:{outer:37}}).map(r=>r.part.code),['0912','0009']);
  assert.equal(refineCandidates(rows,{measured:{outer:37}})[1].measures,'missing');
});
test('overlapping documented tolerances never promise a distinguishing measurement',()=>{
  const rows=[p('01',37),p('02',37.1)];
  rows.forEach(r=>r.spec.dimensions.outer.tolerance=.1);
  assert.equal(differentiatingMeasure(rows),null);
});
test('material is explicitly supplied metadata, never inferred from color',()=>{
  const rows=[p('01',37,{material:'Borracha'}),p('01PU',37,{material:'Poliuretano'}),p('01A',37)];
  assert.deepEqual(refineCandidates(rows,{material:'borracha'}).map(r=>r.part.code),['01','01A']);
});
test('full exact identities and technical text remain searchable without photos',()=>{
  const rows=[p('0012PU',37,{description:'Bucha metálica',originalCode:'BR-040'}),p('12',41.5),p('0012A',null)];
  assert.deepEqual(searchCatalog(rows,{text:'metalica BR-040'}).map(r=>r.code),['0012PU']);
  assert.deepEqual(searchCatalog(rows,{text:'0012',measured:{outer:37}}).map(r=>r.code),['0012PU']);
  assert.deepEqual(searchCatalog(rows,{text:'0012',measured:{outer:37},includeMissing:true}).map(r=>r.code),['0012PU','0012A']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {visualMatches} from './scanner-vision.mjs';
import {scannerApi} from './scanner-api.mjs';
const vector=Array(56).fill(.5),embedding=Buffer.alloc(512,120).toString('base64');
test('detail and optional detail crops are excluded from normal whole-piece retrieval',()=>{
  for(const ref of [{scope:'detail'},{angle:'detail',scope:'full'},{angle:'extra'}]){
    assert.equal(visualMatches(vector,[{code:'0001',id:'detail',vector,embedding,...ref}],embedding).state,'unknown');
  }
});
test('labelled details use their own neural-only pool and always require checking',()=>{
  const refs=[{code:'WHOLE',id:'full',vector,embedding,angle:'front',scope:'full'},
    {code:'0001A',id:'d',vector,embedding,angle:'detail',scope:'detail'}];
  const result=visualMatches(vector,refs,embedding,embedding,{scope:'detail'});
  assert.equal(result.state,'ambiguous');assert.deepEqual(result.matches.map(r=>r.code),['0001A']);
  assert.equal(result.matches[0].evidence,'neural');assert.equal(result.matches[0].angle,'detail');
  assert.equal(visualMatches(vector,refs,null,null,{scope:'detail'}).state,'unknown');
});
test('unclassified legacy and separate full-view angles preserve existing retrieval',()=>{
  for(const angle of [undefined,'front','side','oblique']){
    const result=visualMatches(vector,[{code:'0012PU',id:'f',vector,embedding,angle}],embedding);
    assert.equal(result.matches[0].code,'0012PU');assert.equal(result.matches[0].angle,angle||'unclassified');
  }
});
test('older clients receive no detail evidence until they opt into the labelled index schema',async()=>{
  const data={references:[{id:'seed-'+'a'.repeat(24),code:'0001',vector,embedding},
    {id:'seed-'+'b'.repeat(24),code:'0002',vector:null,embedding,angle:'detail',scope:'detail'}],
    catalogParts:[{code:'0001'},{code:'0002'}]};
  const env={PRIVATE_ASSETS:{fetch:async request=>new URL(request.url).pathname==='/scanner-index.json'?Response.json(data):new Response('const KITS = [];')},
    SCANNER_REFERENCES:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json([])})}};
  const call=async query=>(await scannerApi(new Request('https://test.local/api/scanner/catalogo'+query),env,{role:'staff'},type=>({'Content-Type':type}),()=>true)).json();
  const legacy=await call(''),current=await call('?vistas=1');
  assert.deepEqual(legacy.references.map(ref=>ref.code),['0001']);assert.equal(legacy.referenceSchema,'full-v1');
  assert.equal(current.references.length,2);assert.equal(current.referenceSchema,'views-v1');assert.equal(current.references[1].scope,'detail');
});

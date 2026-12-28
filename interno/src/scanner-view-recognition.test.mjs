import test from 'node:test';
import assert from 'node:assert/strict';
import {visualMatches} from './scanner-vision.mjs';
import {scannerApi} from './scanner-api.mjs';
const vector=Array(56).fill(.5),embedding=Buffer.alloc(512,120).toString('base64');
test('confirmed whole-piece optional views are searchable while detail crops stay in their own scope',()=>{
  for(const ref of [{scope:'detail'},{angle:'detail',scope:'full'},{angle:'extra'},{angle:'front',wholePiece:false}]){
    assert.equal(visualMatches(vector,[{code:'0001',id:'detail',vector,embedding,...ref}],embedding,null,{showComparisons:true}).state,'unknown');
  }
  const extra={code:'0001',id:'extra',vector,embedding,angle:'extra',scope:'full',wholePiece:true};
  assert.equal(visualMatches(vector,[extra],embedding).matches[0].id,'extra');
  assert.equal(visualMatches(vector,[extra],embedding,null,{scope:'detail'}).state,'unknown');
});

test('manual comparison can show three distinct nearby codes while live and distant queries abstain',()=>{
  const offset=Array(56).fill(.44);
  const refs=['A','A','B','C','D'].map((code,i)=>({code,id:'reference-'+i,vector:offset}));
  refs.push({code:'DETAIL',id:'detail',angle:'front',scope:'detail',vector});
  assert.equal(visualMatches(vector,refs).state,'unknown');
  const compared=visualMatches(vector,refs,null,null,{showComparisons:true});
  assert.equal(compared.state,'comparison');
  assert.deepEqual(compared.matches.map(row=>row.code),['A','B','C']);
  assert.equal(visualMatches(Array(56).fill(1),refs,null,null,{showComparisons:true}).state,'unknown');
  assert.equal(visualMatches(null,refs,null,null,{showComparisons:true}).state,'unknown');
  const strong={code:'MATCH',id:'exact',vector};
  assert.deepEqual(visualMatches(vector,[...refs,strong],null,null,{showComparisons:true}).matches.map(row=>row.code),['MATCH']);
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

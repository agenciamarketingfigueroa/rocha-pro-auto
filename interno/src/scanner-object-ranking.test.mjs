import test from 'node:test';
import assert from 'node:assert/strict';
import {visualMatches} from './scanner-vision.mjs';

const vector=Array(56).fill(.5);
const embedding=offset=>{
  const bytes=Buffer.alloc(512);bytes.fill(180,offset,offset+80);return bytes.toString('base64');
};

test('normalized framing cannot introduce a code rejected by the raw comparison',()=>{
  const raw=embedding(0),object=embedding(200);
  const references=[
    {code:'RIGHT',id:'r',vector,embedding:embedding(100),objectEmbedding:object},
    {code:'BACKGROUND',id:'b',vector,embedding:raw,objectEmbedding:embedding(350)}
  ];
  assert.equal(visualMatches(vector,references,raw).matches[0].code,'BACKGROUND');
  const normalized=visualMatches(vector,references,raw,object);
  assert.deepEqual(normalized.matches.map(row=>row.code),['BACKGROUND']);
  assert.equal(normalized.state,'ambiguous');
});

test('normalized framing can reorder admitted candidates but cannot promote certainty',()=>{
  const raw=embedding(0),object=embedding(200),near=Buffer.alloc(512);
  near.fill(180,0,80);near.fill(72,80,160);
  const references=[
    {code:'RIGHT',id:'r',vector,embedding:near.toString('base64'),objectEmbedding:object},
    {code:'BACKGROUND',id:'b',vector,embedding:raw,objectEmbedding:embedding(350)}
  ];
  const before=visualMatches(vector,references,raw),after=visualMatches(vector,references,raw,object);
  assert.equal(before.matches[0].code,'BACKGROUND');assert.equal(before.state,'suggested');
  assert.equal(after.matches[0].code,'RIGHT');assert.equal(after.state,'ambiguous');
  assert.deepEqual(new Set(after.matches.map(row=>row.code)),new Set(before.matches.map(row=>row.code)));
  assert.equal(after.matches[0].objectDistance,0);
});

test('normalized framing with corroborating shape and RGB can recover a candidate below the raw gate',()=>{
  const raw=embedding(0),object=embedding(200),near=Buffer.alloc(512);
  near.fill(180,0,80);near.fill(146,80,160);
  const references=[{id:'known',code:'1023',angle:'front',scope:'full',vector,embedding:near.toString('base64'),objectEmbedding:object}];
  assert.equal(visualMatches(vector,references,raw).state,'unknown');
  const diagnostics={};
  const result=visualMatches(vector,references,raw,object,{diagnostics});
  assert.equal(result.state,'ambiguous');
  assert.equal(result.matches[0].code,'1023');
  assert.equal(result.matches[0].normalizedOnly,true);
  assert.equal(diagnostics.normalizedOnly,1);
  assert.equal(visualMatches(null,references,raw,object).state,'unknown');
  assert.equal(visualMatches(vector,references,embedding(350),object).state,'unknown');
  assert.equal(visualMatches(vector,[{...references[0],scope:'detail'}],raw,object).state,'unknown');
});

test('legacy references still use raw embeddings and representations are never crossed',()=>{
  const raw=embedding(0),object=embedding(200),references=[{code:'LEGACY',id:'l',vector,embedding:raw}];
  assert.equal(visualMatches(vector,references,raw,object).matches[0].code,'LEGACY');
  assert.equal(visualMatches(null,references,null,raw).state,'unknown');
});

test('normalized shared photographs remain possibilities with their explicit family',()=>{
  const object=embedding(200),sharedCodes=['PART','PART-A'];
  const result=visualMatches(vector,[{code:'PART',id:'p',vector,embedding:object,objectEmbedding:object,sharedCodes}],object,object);
  assert.equal(result.state,'ambiguous');
  assert.deepEqual(result.matches[0].sharedCodes,sharedCodes);
  assert.equal(visualMatches(null,[{code:'FAR',id:'f',objectEmbedding:embedding(0)}],null,object).state,'unknown');
});

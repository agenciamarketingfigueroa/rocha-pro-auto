import test from 'node:test';
import assert from 'node:assert/strict';
import {mergedReferences} from './scanner-store.mjs';

const seedId='seed-'+'a'.repeat(24);
const oldVector=Array(56).fill(.1),currentVector=Array(56).fill(.4);
const current={id:seedId,code:'0304',vector:currentVector,embedding:'rebuilt-embedding',objectEmbedding:'rebuilt-object',proof:'Catálogo original',sharedCodes:['0304','0304A']};
const revision={kind:'ref',id:seedId,code:'0304A',active:true,revision:3,vector:oldVector,embedding:'old-embedding',objectEmbedding:'old-object',proof:'Código conferido na embalagem',reviewer:'admin',updatedAt:'2026-12-26T12:00:00Z'};
const codes=new Set(['0304','0304A']);

test('a seed rebuild uses current visual evidence while keeping the human correction and revision',()=>{
  const [merged]=mergedReferences([current],[revision],codes);
  assert.equal(merged.code,'0304A');assert.equal(merged.active,true);assert.equal(merged.revision,3);
  assert.equal(merged.proof,revision.proof);assert.equal(merged.reviewer,'admin');
  assert.deepEqual(merged.vector,currentVector);assert.equal(merged.embedding,'rebuilt-embedding');
  assert.equal(merged.objectEmbedding,'rebuilt-object');
  assert.deepEqual(merged.sharedCodes,['0304','0304A']);
  assert.deepEqual(current.vector,currentVector);assert.deepEqual(revision.vector,oldVector);
});

test('an explicit withdrawal remains withdrawn after reindexing and retired source seeds cannot return',()=>{
  assert.deepEqual(mergedReferences([current],[{...revision,active:false}],codes),[]);
  assert.deepEqual(mergedReferences([],[revision],codes),[]);
  assert.deepEqual(mergedReferences([current],[{...revision,code:'UNKNOWN'}],codes),[]);
});

test('a rebuild without a neural vector never falls back to an obsolete reviewed embedding',()=>{
  const [merged]=mergedReferences([{...current,embedding:null,objectEmbedding:null}],[revision],codes);
  assert.equal(merged.embedding,null);assert.equal(merged.objectEmbedding,null);assert.deepEqual(merged.vector,currentVector);
});

test('individually uploaded references retain their own visual evidence and administrative retirement',()=>{
  const upload={...revision,id:'b'.repeat(8)+'-'+'b'.repeat(4)+'-'+'b'.repeat(4)+'-'+'b'.repeat(4)+'-'+'b'.repeat(12)};
  const results=mergedReferences([current],[upload],codes);
  assert.equal(results.length,2);
  assert.deepEqual(results.find(ref=>ref.id===upload.id),upload);
  assert.equal(mergedReferences([current],[{...upload,active:false}],codes).length,1);
});

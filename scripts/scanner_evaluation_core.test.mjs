import test from 'node:test';
import assert from 'node:assert/strict';
import {assertIndependentSources,withoutFamily,shownCodes,scoreViews} from './scanner_evaluation_core.mjs';

test('held-out photos cannot duplicate an enrolled original or another test photo',()=>{
  const sha='a'.repeat(64),other='b'.repeat(64);
  assert.throws(()=>assertIndependentSources([{sha256:sha}],new Set([sha])),/já está cadastrada/);
  assert.throws(()=>assertIndependentSources([{sha256:other},{sha256:other}],new Set([sha])),/repete/);
  assert.doesNotThrow(()=>assertIndependentSources([{sha256:other}],new Set([sha])));
});
test('unknown controls remove transitive visual families and identical embeddings',()=>{
  const refs=[{code:'0912',embedding:'same',sharedCodes:['0912','0912A']},{code:'0912A',embedding:'a'},
    {code:'3056',embedding:'b'},{code:'other',embedding:'same'},{code:'safe',embedding:'c'}];
  assert.deepEqual(withoutFamily('0912',refs,[['0912A','3056']]).map(ref=>ref.code),['safe']);
});
test('ambiguous shared codes remain alternatives and scoring includes abstentions',()=>{
  assert.deepEqual(shownCodes({matches:[{code:'0912',sharedCodes:['0912','0912A']},{code:'third'},{code:'fourth'}]}),['0912','0912A','third']);
  const rows=[{sha256:'a',expected:['0912','0912A'],codes:['0912A'],state:'ambiguous'},
    {sha256:'a',expected:['0912','0912A'],codes:[],state:'unknown'},
    {sha256:'b',expected:['1023'],codes:['wrong','1023'],state:'suggested'}];
  assert.deepEqual(scoreViews(rows),{queries:3,independentSourcePhotos:2,top1:1,top3:2,incorrectFirst:1,abstained:1,alternatives:1,singleSuggestionWrong:1});
});

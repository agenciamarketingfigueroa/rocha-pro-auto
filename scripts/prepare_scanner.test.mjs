import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeScannerFamilies} from './prepare_scanner.mjs';

test('a reviewed family joins overlapping catalog families instead of hiding variants behind the first group',()=>{
  const groups=[['A','B'],['C','D'],['B','C'],['OTHER','OTHER-A']],original=structuredClone(groups);
  const result=mergeScannerFamilies(groups);
  assert.equal(result.length,2);
  assert.deepEqual(new Set(result.find(group=>group.includes('A'))),new Set(['A','B','C','D']));
  assert.deepEqual(result.find(group=>group.includes('OTHER')),['OTHER','OTHER-A']);
  assert.deepEqual(groups,original);
});

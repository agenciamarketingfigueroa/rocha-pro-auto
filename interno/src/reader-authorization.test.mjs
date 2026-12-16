import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeReaderAuthorization} from '../../scripts/prepare_reader_authorization.mjs';
test('a autorização usa somente o hash da capacidade e valida o usuário',()=>{
  const id='00000000-0000-4000-8000-000000000001',key='a'.repeat(64),p=makeReaderAuthorization(id,key);
  assert.equal(p.capability,key);assert.ok(p.sql.includes(createHash('sha256').update(key).digest('hex')));assert.ok(!p.sql.includes(key));
  assert.throws(()=>makeReaderAuthorization("';drop table x;--",key));assert.throws(()=>makeReaderAuthorization(id,'bad'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWorkerSecrets} from '../../scripts/prepare_worker_private_config.mjs';
test('configuração limita o login a um administrador e separa as capacidades',()=>{
  const values={url:'https://project.example.test',userId:'00000000-0000-4000-8000-000000000001',readerKey:'a'.repeat(64),importKey:'b'.repeat(64)};
  const c=makeWorkerSecrets(values);assert.deepEqual(JSON.parse(c.AUTH_USERS_JSON),{[values.userId]:'admin'});assert.equal(c.SUPABASE_URL,values.url);
  assert.throws(()=>makeWorkerSecrets({...values,importKey:values.readerKey}));assert.throws(()=>makeWorkerSecrets({...values,url:'http://project.example.test'}));
});

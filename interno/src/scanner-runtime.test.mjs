import test from 'node:test';
import assert from 'node:assert/strict';
import {deadline,createInferenceGate} from './scanner-runtime.mjs';

test('deadline ends a never-settling operation and aborts its signal',async()=>{
  let signal;
  await assert.rejects(deadline(s=>{signal=s;return new Promise(()=>{});},8,'tempo esgotado'),{message:'tempo esgotado',code:'SCANNER_TIMEOUT'});
  assert.equal(signal.aborted,true);
});
test('late permission/model results are cleaned up rather than returned',async()=>{
  let resolve,late;
  const work=new Promise(r=>resolve=r);
  await assert.rejects(deadline(()=>work,8,'timeout',{onLate:value=>late=value}));
  resolve('resource');await new Promise(r=>setTimeout(r,0));
  assert.equal(late,'resource');
});
test('an unresolved timed-out inference cannot accumulate queued or overlapping work',async()=>{
  let finish,starts=0;
  const gate=createInferenceGate({timeout:8});
  await assert.rejects(gate.run(()=>{starts++;return new Promise(r=>finish=r);}),{code:'SCANNER_TIMEOUT'});
  await assert.rejects(gate.run(()=>starts++),{code:'SCANNER_BUSY'});
  assert.equal(starts,1);assert.equal(gate.busy,true);
  finish('late');await new Promise(r=>setTimeout(r,0));
  assert.equal(gate.busy,false);assert.equal(await gate.run(()=>++starts),2);
});
test('deadline forwards real operation failures without labeling them timeout',async()=>{
  await assert.rejects(deadline(()=>Promise.reject(new Error('sessão expirada')),100,'timeout'),{message:'sessão expirada'});
});

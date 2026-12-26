import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameStability,createTemporalConsensus,createSequentialLoop} from './scanner-live.mjs';

const pixels=value=>new Uint8ClampedArray(Array.from({length:16},()=>[value,value,value,255]).flat());
test('moving or unqualified frames cannot become stable',()=>{
  const gate=createFrameStability();
  assert.equal(gate.observe(pixels(20)).stable,false);
  assert.equal(gate.observe(pixels(90)).stable,false);
  assert.equal(gate.observe(pixels(90)).stable,false);
  assert.equal(gate.observe(pixels(90)).stable,true);
  assert.equal(gate.observe(pixels(90),false).stable,false);
  gate.reset();assert.equal(gate.observe(pixels(90)).stable,false);
});
test('three consecutive suggestions stabilize without upgrading ambiguity',()=>{
  const consensus=createTemporalConsensus();
  const result=code=>({state:'ambiguous',matches:[{code}]});
  assert.equal(consensus.observe(result('A')).stable,false);
  assert.equal(consensus.observe(result('B')).stable,false);
  assert.equal(consensus.observe(result('A')).stable,false);
  assert.equal(consensus.observe(result('A')).stable,false);
  const stable=consensus.observe(result('A'));
  assert.equal(stable.stable,true);assert.equal(stable.result.state,'ambiguous');
  const lessCertain=consensus.observe({state:'suggested',matches:[{code:'A'}]});
  assert.equal(lessCertain.result.state,'ambiguous');
  consensus.reset();assert.equal(consensus.observe(result('A')).stable,false);
});
test('pause invalidates in-flight work and resume waits for it before scheduling',async()=>{
  const scheduled=new Map();let id=0,finish,currentCheck,runs=0;
  const loop=createSequentialLoop(isCurrent=>{runs++;currentCheck=isCurrent;return new Promise(resolve=>{finish=resolve;});},{
    schedule:fn=>{scheduled.set(++id,fn);return id;},cancel:key=>scheduled.delete(key)
  });
  const fire=()=>{const [key,fn]=scheduled.entries().next().value;scheduled.delete(key);return fn();};
  loop.start();assert.equal(scheduled.size,1);
  const pending=fire();assert.equal(runs,1);assert.equal(currentCheck(),true);
  loop.pause();assert.equal(currentCheck(),false);loop.start();
  assert.equal(scheduled.size,0);assert.equal(runs,1);
  finish();await pending;assert.equal(scheduled.size,1);
  loop.pause();assert.equal(scheduled.size,0);
});
test('an analysis error stops the loop and reaches the handler once',async()=>{
  let callback,errorCount=0;
  const loop=createSequentialLoop(async()=>{throw Error('device ended');},{schedule:fn=>{callback=fn;return 1;},cancel:()=>{},onError:()=>errorCount++});
  loop.start();await callback();assert.equal(loop.active,false);assert.equal(errorCount,1);
});

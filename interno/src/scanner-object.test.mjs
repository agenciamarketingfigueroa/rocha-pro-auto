import test from 'node:test';
import assert from 'node:assert/strict';
import {objectSample} from './scanner-object.mjs';
import {foregroundAnalysis} from './scanner-vision.mjs';

function part({n=216,left=72,top=54,width=72,height=108,background=245,alpha=255}={}) {
  const rgba=new Uint8ClampedArray(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const foreground=x>=left&&x<left+width&&y>=top&&y<top+height;
    const offset=(y*n+x)*4;
    // A hole and one red corner preserve internal structure and orientation.
    const hole=foreground&&x>left+width*.3&&x<left+width*.7&&y>top+height*.3&&y<top+height*.7;
    const color=foreground&&!hole?[x<left+width*.25&&y<top+height*.25?180:30,25,25]:[background,background,background];
    rgba.set([...color,foreground?255:alpha],offset);
  }
  return rgba;
}

test('the same geometry at different scales normalizes to the same visible framing',()=>{
  const large=objectSample(part()),small=objectSample(part({left:90,top:81,width:36,height:54}));
  assert(large&&small);
  assert.equal(large.length,224*224*4);
  const difference=large.reduce((sum,value,i)=>sum+Math.abs(value-small[i]),0)/large.length;
  assert(difference<3,'scale normalization must retain the hole and orientation, mean difference '+difference);
  const ready=foregroundAnalysis(objectSample(part(),{size:72}),72);
  assert.equal(ready.state,'ready');
  assert(Math.abs(ready.bounds[2]/ready.bounds[3]-2/3)<.04);
});

test('edge crops keep the object centered and pad beyond the frame with neutral opaque pixels',()=>{
  const output=objectSample(part({left:0,top:54,width:72,height:108}),{size:72});
  assert(output);
  assert.deepEqual([...output.slice(0,4)],[245,245,245,255]);
  // The left object edge stays near x=18, rather than shifting to x=0 after a clamp.
  const analysis=foregroundAnalysis(output,72);
  assert.equal(analysis.state,'ready');
  assert(analysis.bounds[0]>.2&&analysis.bounds[0]<.3);
  assert(Math.abs(analysis.bounds[0]+analysis.bounds[2]/2-.5)<.025);
});

test('background, transparency and source pixels remain well defined',()=>{
  const source=part({background:230}),original=source.slice();
  const output=objectSample(source,{size:72});
  assert(output);
  assert.deepEqual(source,original,'normalization must not mutate capture pixels');
  assert.deepEqual([...output.slice(0,4)],[230,230,230,255],'an in-frame background must retain its observed tone');
  const transparent=objectSample(part({background:0,alpha:0}),{size:72});
  assert(transparent);
  assert.deepEqual([...transparent.slice(0,4)],[245,245,245,255],'transparent canvas must not become a black background');
});

test('invalid or unreliable foregrounds return null for the raw embedding fallback',()=>{
  assert.equal(objectSample(new Uint8ClampedArray(8*8*4)),null);
  assert.equal(objectSample(new Uint8ClampedArray(23)),null);
  assert.equal(objectSample(part(),{size:0}),null);
  assert.equal(objectSample(part(),{margin:NaN}),null);
  assert.equal(objectSample(new Uint8ClampedArray(72*72*4).fill(255)),null);
});

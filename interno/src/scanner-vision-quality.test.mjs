import test from 'node:test';
import assert from 'node:assert/strict';
import {SAMPLE_SIZE,DESCRIPTOR_SIZE,foregroundAnalysis,visualDescriptor,visualMatches,visualDistance} from './scanner-vision.mjs';

const n=SAMPLE_SIZE;
function image(background=[240,240,240,255]){
  const pixels=new Uint8ClampedArray(n*n*4);
  for(let p=0;p<pixels.length;p+=4)pixels.set(background,p);
  return pixels;
}
function rectangle(pixels,left,top,width,height,color=[40,40,40,255]){
  for(let y=top;y<top+height;y++)for(let x=left;x<left+width;x++)pixels.set(color,(y*n+x)*4);
  return pixels;
}
const embedding=entries=>{
  const bytes=new Uint8Array(512);
  for(const [start,end,value] of entries)bytes.fill(value,start,end);
  return Buffer.from(bytes).toString('base64');
};

test('red PU remains foreground and has the same bounds as a dark part',()=>{
  const dark=rectangle(image(),18,20,34,29),red=rectangle(image(),18,20,34,29,[195,60,25,255]);
  const a=foregroundAnalysis(dark),b=foregroundAnalysis(red);
  assert.equal(a.state,'ready');assert.equal(b.state,'ready');assert.deepEqual(a.bounds,b.bounds);
  assert.equal(visualDescriptor(red).length,DESCRIPTOR_SIZE);
  assert(visualDistance(visualDescriptor(dark),visualDescriptor(red))>0,'color information still distinguishes materials');
});

test('a pale part on a uniform bench is retained and alpha is not mistaken for black rubber',()=>{
  const pale=rectangle(image([230,230,230,255]),18,20,34,29,[204,204,204,255]);
  assert.equal(foregroundAnalysis(pale).state,'ready');assert(visualDescriptor(pale));
  const transparent=image([0,0,0,0]);
  assert.equal(foregroundAnalysis(transparent).state,'empty');assert.equal(visualDescriptor(transparent),null);
  rectangle(transparent,18,20,34,29,[20,20,20,255]);
  assert.equal(foregroundAnalysis(transparent).state,'ready');assert(visualDescriptor(transparent));
});

test('similar separated objects and a cropped foreground return actionable quality states',()=>{
  const multiple=rectangle(rectangle(image(),7,20,20,30),44,20,20,30);
  assert.equal(foregroundAnalysis(multiple).state,'cluttered');assert.equal(visualDescriptor(multiple),null);
  const cropped=rectangle(image(),0,0,66,66);
  assert.equal(foregroundAnalysis(cropped).state,'too-close');assert.equal(visualDescriptor(cropped),null);
  const normal=foregroundAnalysis(rectangle(image(),18,20,34,29));
  assert.deepEqual(normal.bounds,[18/n,20/n,34/n,29/n]);
  assert(normal.sharpness>0);assert(normal.luminance>0&&normal.luminance<=255);
});

test('valid neural evidence can retrieve a candidate without forcing a bad foreground descriptor',()=>{
  const learned=embedding([[0,120,180]]),vector=Array(56).fill(.5);
  const result=visualMatches(null,[{code:'RED-PU',id:'a',vector,embedding:learned}],learned);
  assert.equal(result.state,'ambiguous','neural-only evidence requires confirmation');
  assert.equal(result.matches[0].code,'RED-PU');assert.equal(result.matches[0].evidence,'neural');
  assert.equal(visualMatches(null,[{code:'RED-PU',id:'a',vector,embedding:learned}],embedding([[250,400,180]])).state,'unknown');
  assert.equal(visualMatches(null,[{code:'EMPTY',embedding:embedding([])}],embedding([])).state,'unknown');
});

test('shared photos, identical alternatives and invalid metadata cannot become a definite identification',()=>{
  const vector=Array(56).fill(.5),learned=embedding([[0,120,180]]);
  const shared=visualMatches(vector,[{code:'0616PU',id:'same',vector,embedding:learned,sharedCodes:['0616PU','0616APU']}],learned);
  assert.equal(shared.state,'ambiguous');
  const pair=visualMatches(vector,['0616PU','0616APU'].map(code=>({code,id:code,vector,embedding:learned})),learned);
  assert.equal(pair.state,'ambiguous');assert.equal(pair.matches.length,2);
  assert.equal(visualMatches(vector,[{code:'CORRUPT',vector:[NaN]}]).state,'unknown');
});

test('distant shape-only matches are rejected rather than shown as plausible parts',()=>{
  const query=Array(56).fill(.5),distant=Array(56).fill(.5);
  distant[52]=1;distant[53]=1;
  assert(visualDistance(query,distant)>.14);
  assert.equal(visualMatches(query,[{code:'WRONG',id:'w',vector:distant}]).state,'unknown');
  const exact=visualMatches(query,[{code:'EXACT',id:'e',vector:query}]);
  assert.equal(exact.state,'suggested');assert.equal(exact.matches[0].code,'EXACT');
});

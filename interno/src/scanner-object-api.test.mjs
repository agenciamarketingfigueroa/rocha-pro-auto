import test from 'node:test';
import assert from 'node:assert/strict';
import {scannerApi} from './scanner-api.mjs';

const raw=Buffer.alloc(512,100).toString('base64'),normalized=Buffer.alloc(512,180).toString('base64');
const seed={id:'seed-'+'a'.repeat(24),code:'0012',vector:Array(56).fill(.5),embedding:raw,objectEmbedding:normalized};
function fixture(){
  const saved=[];
  const env={PRIVATE_ASSETS:{fetch:async request=>new URL(request.url).pathname==='/scanner-index.json'
    ?Response.json({references:[seed],neural:true,families:[]})
    :new Response('const KITS = '+JSON.stringify([{codigo:'KITTEST',composicao:'0012: 2 PC',imagens:[]}])+';')},
  SCANNER_REFERENCES:{idFromName:()=>1,get:()=>({fetch:async request=>{
    if(new URL(request.url).pathname==='/registry')return Response.json([]);
    saved.push(await request.json());return Response.json({revision:1});
  }})}};
  return {saved,call:(path,body)=>scannerApi(new Request('https://scanner.local/api/scanner/'+path,
    body?{method:'POST',headers:{Origin:'https://scanner.local','Content-Type':'application/json'},body:JSON.stringify(body)}:{}),env,
    {role:'admin',sub:'qa'},type=>({'Content-Type':type}),()=>true)};
}
test('catalog transfers normalized evidence alongside the untouched legacy embedding',async()=>{
  const {call}=fixture(),response=await call('catalogo'),data=await response.json();
  assert.equal(response.status,200);assert.equal(data.references[0].embedding,raw);assert.equal(data.references[0].objectEmbedding,normalized);
});
test('a new validated photograph can persist both representations and rejects invalid normalized data',async()=>{
  const {call,saved}=fixture();
  const base={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',code:'0012',active:true,revision:0,verified:true,proof:'Ficha conferida',vector:seed.vector,photo:'prepared-by-client',embedding:raw};
  assert.equal((await call('referencias',{...base,objectEmbedding:'not-a-vector'})).status,400);
  assert.equal(saved.length,0);
  assert.equal((await call('referencias',{...base,objectEmbedding:normalized})).status,200);
  assert.equal(saved[0].entry.objectEmbedding,normalized);assert.equal(saved[0].entry.embedding,raw);
});
test('an association correction preserves normalized evidence from the existing photo',async()=>{
  const {call,saved}=fixture();
  assert.equal((await call('referencias',{id:seed.id,code:'0012',active:false,revision:0,verified:true,proof:'Retirada conferida',objectEmbedding:raw})).status,200);
  assert.equal(saved[0].entry.objectEmbedding,normalized);assert.equal(saved[0].entry.active,false);
});

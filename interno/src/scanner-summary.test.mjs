import test from 'node:test';
import assert from 'node:assert/strict';
import {scannerApi} from './scanner-api.mjs';

function fixture(){
  const reads=[],unexpected=[];
  const kits=[
    {codigo:'KIT10001',descricao:'Kit da suspensão',composicao:'0304: 02 PC',imagens:[]},
    {codigo:'KIT10002',descricao:'Kit do amortecedor',composicao:'0304: 04 PC / 0304PU: 02 PC',imagens:[]},
    {codigo:'KIT10003',descricao:'Kit somente PU',composicao:'0304PU: 02 PC',imagens:[]}
  ];
  const assets={fetch:async request=>{
    const path=new URL(request.url).pathname;reads.push(path);
    if(path==='/expedicao.html')return new Response('const KITS = '+JSON.stringify(kits)+';');
    if(path==='/scanner-index.json')return Response.json({quotes:{'0199':{description:'Peça avulsa',unit:'PC'}},references:[]});
    throw Error('Asset inesperado: '+path);
  }};
  // Any request to a registry, stock source, authentication provider or order
  // history fails this fixture. A basic kit summary needs only the catalog.
  const env=new Proxy({PRIVATE_ASSETS:assets},{get(target,key){
    if(key==='PRIVATE_ASSETS')return target[key];
    unexpected.push(String(key));throw Error('Serviço inesperado: '+String(key));
  }});
  const request=(code,identity={role:'staff',sub:'qa'})=>scannerApi(
    new Request('https://scanner.local/api/scanner/kits?resumo=1&codigo='+encodeURIComponent(code)),
    env,identity,type=>({'Content-Type':type}),()=>true);
  return {request,reads,unexpected};
}

test('basic kit summaries return only SKU and name without contacting stock, orders or the reference registry',async()=>{
  const {request,reads,unexpected}=fixture();
  const response=await request('0304');
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{kits:[
    {sku:'KIT10001',name:'Kit da suspensão'},
    {sku:'KIT10002',name:'Kit do amortecedor'}
  ]});
  assert.deepEqual(reads.sort(),['/expedicao.html','/scanner-index.json']);
  assert.deepEqual(unexpected,[]);
});

test('summary lookup keeps PU and leading zero identities distinct and rejects an unknown code',async()=>{
  const {request,unexpected}=fixture();
  const pu=await request('0304PU');assert.equal(pu.status,200);
  assert.deepEqual((await pu.json()).kits.map(kit=>kit.sku),['KIT10002','KIT10003']);
  const invalid=await request('304');assert.equal(invalid.status,404);
  assert.match((await invalid.json()).error,/Código ausente/);
  const loose=await request('0199');assert.equal(loose.status,200);assert.deepEqual(await loose.json(),{kits:[]});
  assert.deepEqual(unexpected,[]);
});

test('summary requests require an identity before reading the catalog',async()=>{
  const {request,reads,unexpected}=fixture();
  const response=await request('0304',null);
  assert.equal(response.status,401);assert.deepEqual(reads,[]);assert.deepEqual(unexpected,[]);
});

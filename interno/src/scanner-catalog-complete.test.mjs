import test from 'node:test';
import assert from 'node:assert/strict';
import {scannerCatalog,catalogCoverage,totalsForCode} from './scanner-catalog.mjs';
import {scannerApi} from './scanner-api.mjs';
import {boundedScannerRead} from './scanner-read.mjs';
import {mergedReferences} from './scanner-store.mjs';
import {scannerStock} from './scanner-stock.mjs';

const kits=[{codigo:'KIT10001',descricao:'Kit completo',composicao:'0012: 2 PC / 0012: 1 PC / 0012PU: 1 PAR',
  pastas_fotos:['kit1'],imagens:['private/fotos/kit1-01.webp','private/fotos/kit1-02.webp','https://external.invalid/photo.webp']}];
const source='const KITS = '+JSON.stringify(kits)+';';
const data={neural:true,references:[{id:'seed-'+'a'.repeat(24),code:'0012',vector:Array(56).fill(.3)}],
  catalogParts:[{code:'0012',description:'Bucha',material:'BORRACHA',originalCode:'FÁBRICA-012'},{code:'0099A',description:'Avulsa',material:'PU',application:'Fiat'}],
  specs:{'0012':{dimensions:{outer:{value:37,tolerance:null}}}},families:[]};
const fixture=records=>({PRIVATE_ASSETS:{fetch:async req=>new URL(req.url).pathname==='/scanner-index.json'?Response.json(data):new Response(source)},
  SCANNER_REFERENCES:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json(records)})}});
const call=(path,env,body)=>scannerApi(new Request('https://scanner.local/api/scanner/'+path,body?{
  method:'POST',headers:{Origin:'https://scanner.local','Content-Type':'application/json'},body:JSON.stringify(body)}:{}),env,
  {role:'admin',sub:'qa'},type=>({'Content-Type':type}),()=>true);

test('all supplier parts remain searchable without photos or kit associations and expose only genuine gaps',async()=>{
  const response=await call('catalogo',fixture([])),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.parts.length,3);
  const p=body.parts.find(p=>p.code==='0099A');assert.equal(p.kitCount,0);assert.equal(p.referenceCount,0);
  assert.equal(p.gaps.photo,true);assert.equal(p.gaps.material,false);assert.deepEqual(p.gaps.dimensions,['inner','outer','length']);
  assert.match(p.searchText,/0099a avulsa pu fiat/);
  const known=body.parts.find(p=>p.code==='0012');assert.deepEqual(known.gaps.dimensions,['inner','length']);assert.equal(known.gaps.originalCode,false);
  assert.match(known.searchText,/fábrica-012/);assert.equal(body.coverage.withPhoto,1);assert.equal(body.coverage.withoutPhoto,2);
});

test('kits return complete composition, exact use quantities and protected gallery paths even without stock',async()=>{
  const response=await call('kits?codigo=0012',fixture([])),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.kits.length,1);
  assert.deepEqual(body.kits[0].used,[{unit:'PC',quantity:3}]);assert.equal(body.kits[0].lines.length,3);
  assert.deepEqual(body.kits[0].photos,['/fotos/kit1-01.webp','/fotos/kit1-02.webp']);assert.equal(body.kits[0].photo,'/fotos/kit1-01.webp');
  assert.equal(body.kits[0].quantity,null);assert.equal(body.mode,'disconnected');assert.equal(body.stockAsOf,null);
  assert.equal(body.historyAvailable,false);assert.match(body.stockMessage,/Aguardando/);
  assert.equal(totalsForCode(body.kits[0].lines,'12'),null);
});

test('confirmed metadata replaces gaps after a save without altering imported compositions',async()=>{
  const record={kind:'spec',code:'0099A',material:'PU conferido',description:'Descrição conferida',dimensions:{length:{value:21}},revision:2};
  const body=await (await call('catalogo',fixture([record]))).json();
  const p=body.parts.find(p=>p.code==='0099A');assert.equal(p.spec.revision,2);assert.equal(p.gaps.material,false);
  assert.deepEqual(p.gaps.dimensions,['inner','outer']);assert.match(p.searchText,/pu conferido/);assert.equal(p.kitCount,0);
});

test('bounded reads finalize hung and failed dependencies and ignore late completion',async()=>{
  assert.equal(await boundedScannerRead(()=>new Promise(()=>{}),8,'unavailable'),'unavailable');
  assert.equal(await boundedScannerRead(()=>Promise.reject(Error('private token')),8,null),null);
  assert.equal(await boundedScannerRead(()=>Promise.resolve('ok'),8),'ok');
  await assert.rejects(boundedScannerRead(()=>new Promise(()=>{}),8),/SCANNER_READ_TIMEOUT/);
});

test('a stalled optional sales read cannot discard a completed stock snapshot',async()=>{
  const snapshot={mode:'live',stock:[{sku:'KIT10001',quantity:3}],stockAsOf:'2026-12-26T12:00:00Z'};
  const [stock,sold]=await scannerStock({},null,{timeoutMs:8,stockRead:async()=>snapshot,turnoverRead:()=>new Promise(()=>{})});
  assert.equal(stock,snapshot);assert.equal(sold,null);
  const unavailable=await scannerStock({},null,{timeoutMs:8,stockRead:()=>new Promise(()=>{}),turnoverRead:async()=>null});
  assert.equal(unavailable[0].mode,'error');assert.equal(unavailable[0].stock,null);
});

test('a confirmed neural-only photograph is accepted only with valid neural evidence',async()=>{
  const writes=[],env=fixture([]);env.SCANNER_REFERENCES.get=()=>({fetch:async request=>{
    if(new URL(request.url).pathname==='/registry')return Response.json([]);
    writes.push(await request.json());return Response.json({revision:1});
  }});
  const body={id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',code:'0012',active:true,verified:true,revision:0,proof:'Etiqueta conferida',vector:null,photo:'prepared-jpeg'};
  assert.equal((await call('referencias',env,body)).status,400);
  assert.equal((await call('referencias',env,{...body,embedding:Buffer.alloc(512,120).toString('base64')})).status,200);
  assert.equal(writes[0].entry.vector,null);
});

test('reassigning outside a shared family drops unrelated candidate codes',()=>{
  const seed={id:'seed-'+'a'.repeat(24),code:'0012',sharedCodes:['0012','0012A']};
  const [corrected]=mergedReferences([seed],[{...seed,kind:'ref',code:'0099A',active:true}],new Set(['0012','0012A','0099A']));
  assert.equal(corrected.code,'0099A');assert.equal(corrected.sharedCodes,undefined);
});

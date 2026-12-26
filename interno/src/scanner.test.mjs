import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogLines,scannerCatalog,totalsForCode,planAssembly,prioritizeKits} from './scanner-catalog.mjs';
import {compareMeasures,visualMatches,visualDescriptor,SAMPLE_SIZE} from './scanner-vision.mjs';
import {sentSnapshot,PurchaseHistory} from './purchase-history.mjs';
import {ScannerReferences,mergedReferences,validSpecs} from './scanner-store.mjs';
import worker from './worker.mjs';
import {DatabaseSync} from 'node:sqlite';

const part=(code,quantity,unit='PC')=>({code,quantity,unit});
const sheet=kits=>'const KITS = '+JSON.stringify(kits)+';';
const code='0012PU',fixture=sheet([
  {codigo:'KIT10001',descricao:'Aplicação cadastrada',composicao:'0012 PU: 02 PC / 0012PU: 01 PC / PAUSE: PN 300: 2 PAR',imagens:[]},
  {codigo:'KIT10002',descricao:'Outro kit',composicao:'0012: 4 PC / 0012PU: 01 KIT',imagens:[]},
  {codigo:'KIT10003',composicao:'',anotacao_csv:'0012PU: 50 PC'}]);
test('consulta inversa mantém códigos, sufixos, unidades e anotações incertas',()=>{
  const {byPart,parts}=scannerCatalog(fixture);
  assert.deepEqual(byPart.get(code).map(k=>k.sku),['KIT10001','KIT10002']);
  assert.deepEqual(totalsForCode(byPart.get(code)[0].lines,code),[{unit:'PC',quantity:3}]);
  assert.deepEqual(parts.find(p=>p.code===code).units,['PC','KIT']);
  assert.equal(byPart.get('PN300')[0].lines.at(-1).supplier,'PAUSE');
  assert.equal(catalogLines('0012?: 2 PC')[0].code,'');
  assert.equal(totalsForCode(catalogLines('0012: 2'),'0012'),null);
});
test('paquímetro respeita valores nominais, tolerâncias documentadas e medidas ausentes',()=>{
  const dims={inner:{value:27,tolerance:.2},outer:{value:50,tolerance:null}};
  assert.equal(compareMeasures(dims,{inner:27.2}),'compatible');
  assert.equal(compareMeasures(dims,{inner:27.3}),'different');
  assert.equal(compareMeasures(dims,{outer:50.1}),'different');
  assert.equal(compareMeasures(dims,{inner:27,length:11}),'missing');
  assert.equal(validSpecs({dimensions:{inner:{value:1,tolerance:-1}}}),false);
});
test('prioriza saldo anunciado, giro e divergência com estoque ausente independente',()=>{
  const kits=['A','B','C','D','E'].map(c=>({sku:'KIT'+c,lines:[part(code,1)]}));
  const stock=[['A',0],['A',0],['B',4],['C',2],['C',7],['D',5],['E',9]].map(([c,quantity])=>({sku:'KIT'+c,status:'active',quantity}));
  const rows=prioritizeKits(kits,code,{stock},new Map([['KITD',60]]));
  assert.deepEqual(rows.map(x=>x.sku),['KITA','KITD','KITB','KITE','KITC']);
  assert.deepEqual(rows.map(x=>x.level),['zero','low','low','ok','unknown']);
  assert.equal(rows.at(-1).conflict,true);
  assert(prioritizeKits(kits,code,{stock:null},null).every(x=>x.quantity===null&&x.sold===null));
});
test('planeja quantidades por unidade e consome uma única reserva para todos os kits',()=>{
  const requests=[{sku:'A',wanted:2,lines:[part('01',2),part('01',1),part('02',1,'PAR')]},{sku:'B',wanted:2,lines:[part('01',2)]}];
  const stock=[part('01',7),part('02',2,'PAR')];
  const result=planAssembly(requests,stock);assert.deepEqual(result.map(x=>x.buildable),[2,0]);
  assert.equal(result[1].missing[0].quantity,3);assert.equal(stock[0].quantity,7);
  assert.equal(planAssembly(requests,[part('01',7),part('02',4)])[0].buildable,null);
  assert.equal(planAssembly([{sku:'C',wanted:1,lines:[part('01',null)]}],stock)[0].unverified,true);
});
test('quadro vazio é rejeitado e códigos visualmente idênticos exigem conferência',()=>{
  assert.equal(visualDescriptor(new Uint8Array(SAMPLE_SIZE*SAMPLE_SIZE*4)),null);
  const v=Array(56).fill(.5),refs=['A','B'].map(code=>({code,id:code,vector:v}));
  assert.equal(visualMatches(v,refs).state,'ambiguous');
  assert.deepEqual(visualMatches(null,refs).matches,[]);assert.equal(visualMatches(v,[]).state,'unknown');
});
test('histórico registra o rascunho enviado e trata avulsos e ajustes sem inferir kits',()=>{
  const rows=[part('0012',2),part('0300',3,'PAR')];
  const draft={version:2,date:'2026-12-26',order:rows,sources:[{kind:'kit',codigo:'KIT10001',descricao:'Teste',adjusted:false,quantity:1,parts:[rows[0]]},
    {kind:'part',quantity:1,parts:[rows[1]]}],untracked:false};
  const submit=()=>sentSnapshot({id:crypto.randomUUID(),confirmed:true,draft});
  assert.deepEqual(submit().links,[{code:'0012',kits:['KIT10001']},{code:'0300',kits:[]}]);
  draft.order=[part('0012',1)];assert.deepEqual(submit().links,[{code:'0012',kits:[]}]);
  assert.throws(()=>sentSnapshot({draft}));
});
test('SQLite persiste o histórico, repetições são idempotentes e associações são consultáveis por código exato',async()=>{
  const db=new DatabaseSync(':memory:'),storage={transactionSync:fn=>fn(),sql:{exec:(query,...args)=>({toArray:()=>db.prepare(query).all(...args)})}};
  storage.sql.exec=(query,...args)=>{const stmt=db.prepare(query);const rows=query.startsWith('SELECT')?stmt.all(...args):(stmt.run(...args),[]);return {toArray:()=>rows};};
  const history=new PurchaseHistory({storage}), id=crypto.randomUUID(),draft={order:[part(code,1)]};
  const post=d=>history.fetch(new Request('https://orders.internal/',{method:'POST',body:JSON.stringify({id,date:'2026-12-26',draft:d,links:[{code,kits:['KIT10001']}]})}));
  assert.equal((await post(draft)).status,201);assert.equal((await post(draft)).status,200);assert.equal((await post({order:[]})).status,409);
  const results=await history.fetch(new Request('https://orders.internal/?code='+code));assert.deepEqual((await results.json())[0].kits,['KIT10001']);
  assert.deepEqual(await (await history.fetch(new Request('https://orders.internal/?code=0012'))).json(),[]);db.close();
});
test('cookie obrigatório antes de qualquer leitura de foto, ficha, modelo, estoque ou pedido',async()=>{
  const env={ADMIN_PASSWORD:'admin',STAFF_PASSWORD:'staff',SESSION_SECRET:'s'.repeat(40),LOGIN_LIMITER:{limit:async()=>({success:true})},PRIVATE_ASSETS:{fetch:()=>{throw Error('Não deveria ler o acervo.');}}};
  for(const path of ['/api/scanner/catalogo','/api/scanner/kits?codigo=1','/api/scanner/fotos/abc','/api/compras/pedidos']){
    assert.equal((await worker.fetch(new Request('https://scanner.local'+path),env)).status,401);
  }
  for(const path of ['/scanner-de-pecas','/scanner-de-pecas/modelo-v1/weights.bin','/scanner-index.json'])assert.equal((await worker.fetch(new Request('https://scanner.local'+path),env)).status,303);
  const login=await worker.fetch(new Request('https://scanner.local/login',{method:'POST',headers:{Origin:'https://scanner.local'},body:new URLSearchParams({password:'staff'})}),env);
  const cookie=login.headers.get('set-cookie').split(';')[0];const req=new Request('https://scanner.local/api/scanner/referencias',{method:'POST',headers:{Cookie:cookie,Origin:'https://scanner.local'}});
  assert.equal((await worker.fetch(req,env)).status,403);
  assert.equal((await worker.fetch(new Request('https://scanner.local/api/compras/pedidos',{method:'POST',headers:{Cookie:cookie,Origin:'https://elsewhere.test'}}),env)).status,403);
});
test('revisão concorrente não ressuscita foto retirada nem corrige o código pela metade',async()=>{
  const mem=new Map(),tx={get:k=>mem.get(k),put:(k,v)=>mem.set(k,v),delete:k=>mem.delete(k)};
  const store=new ScannerReferences({storage:{transaction:async fn=>fn(tx),...tx}});
  const id='seed-'+'a'.repeat(24),seed={id,code,vector:Array(56).fill(.2)};
  const write=(base,active,newCode)=>store.fetch(new Request('https://scanner.internal/save',{method:'POST',body:JSON.stringify({key:'ref:'+id,base,entry:{...seed,kind:'ref',code:newCode,active}})}));
  assert.equal((await write(0,true,'0300')).status,200);assert.equal((await write(0,true,'0012')).status,409);
  assert.equal(mergedReferences([seed],[...mem.values()],new Set([code,'0300']))[0].code,'0300');
  assert.equal((await write(1,false,'0300')).status,200);assert.deepEqual(mergedReferences([seed],[...mem.values()],new Set([code,'0300'])),[]);
});
test('miniatura validada consulta somente o registro individual, sem ler os 786 kits',async()=>{
  const seed='seed-'+'b'.repeat(24),origin='https://scanner.local',paths=[];
  let withdrawn=false;
  const env={ADMIN_PASSWORD:'a',STAFF_PASSWORD:'e',SESSION_SECRET:'s'.repeat(40),LOGIN_LIMITER:{limit:async()=>({success:true})},
    PRIVATE_ASSETS:{fetch:async req=>{paths.push(new URL(req.url).pathname);return new Response(new Uint8Array([1,2]));}},
    SCANNER_REFERENCES:{idFromName:()=>1,get:()=>({fetch:async req=>{assert.equal(new URL(req.url).pathname,'/image');return new Response(null,{status:withdrawn?404:204});}})}};
  const login=await worker.fetch(new Request(origin+'/login',{method:'POST',body:new URLSearchParams({password:'e'})}),env);
  const req=()=>new Request(origin+'/api/scanner/fotos/'+seed,{headers:{Cookie:login.headers.get('Set-Cookie').split(';')[0]}});
  const photo=await worker.fetch(req(),env);assert.equal(photo.status,200);assert.equal(photo.headers.get('Cache-Control'),'private, no-store');
  assert.deepEqual(paths,['/scanner-fotos/'+seed+'.jpg']);withdrawn=true;assert.equal((await worker.fetch(req(),env)).status,404);assert.equal(paths.length,1);
});

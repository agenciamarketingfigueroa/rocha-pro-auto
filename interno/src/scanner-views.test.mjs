import test from 'node:test';
import assert from 'node:assert/strict';
import {ScannerReferences,photoBytes,mergedReferences} from './scanner-store.mjs';
import {scannerApi} from './scanner-api.mjs';
import {normalizeViewAngles,projectPhotoSet,viewProgress,emptyViewAngles} from './scanner-views.mjs';
import {limitedJson} from './scanner-api-body.mjs';
const uuid=n=>'11111111-1111-1111-1111-'+String(n).padStart(12,'0');
const embedding=Buffer.alloc(512,120).toString('base64'),vector=Array(56).fill(.3);
// Parser fixtures only, not photographs or evidence of visual accuracy.
function jpeg(tag=1,size=32){
  const bytes=Buffer.alloc(size);Buffer.from([255,216,255,192,0,11,8,0,40,0,40,1,1,17,0,255,218,0,8,1,1,0,0,63,0,tag]).copy(bytes);
  bytes[size-2]=255;bytes[size-1]=217;return bytes.toString('base64');
}
class MemoryStorage{
  constructor(){this.map=new Map();this.tail=Promise.resolve();this.failAfter=null;this.pages=[];this.sql={databaseSize:4096};}
  async get(key){return structuredClone(this.map.get(key));}
  async list(options){this.pages.push(options);return new Map([...this.map].filter(([key])=>key.startsWith(options.prefix)&&(!options.startAfter||key>options.startAfter)).sort(([a],[b])=>a.localeCompare(b)).slice(0,options.limit));}
  transaction(action){
    const work=this.tail.then(async()=>{
      const pending=new Map(this.map);let writes=0;
      const tx={get:async key=>structuredClone(pending.get(key)),put:async(key,value)=>{if(this.failAfter===++writes)throw Error('injected write failure');pending.set(key,structuredClone(value));},delete:async key=>pending.delete(key)};
      const result=await action(tx);this.map=pending;return result;
    });this.tail=work.catch(()=>{});return work;
  }
}
function fixture(auth={}){
  const storage=new MemoryStorage(),store=new ScannerReferences({storage}),seed={id:'seed-'+'a'.repeat(24),code:'0012',vector,embedding};
  const kits=[{codigo:'KIT10544',composicao:'0012: 2 PC',imagens:[]},{codigo:'KIT10116',composicao:'0012A: 2 PC',imagens:[]}];
  const env={...auth,PRIVATE_ASSETS:{fetch:async request=>new URL(request.url).pathname==='/scanner-index.json'?Response.json({references:[seed],neural:true}):new Response('const KITS = '+JSON.stringify(kits)+';')},
    SCANNER_REFERENCES:{idFromName:()=>1,get:()=>({fetch:request=>store.fetch(request)})}};
  const call=(path,body,role='admin',sub='reviewer-id')=>scannerApi(new Request('https://scanner.local/api/scanner/'+path,body?{method:'POST',headers:{Origin:'https://scanner.local','Content-Type':'application/json'},body:JSON.stringify(body)}:{}),env,{role,sub},type=>({'Content-Type':type}),()=>true);
  return {storage,store,seed,call};
}

test('os UUIDs pessoais podem salvar sem declarações e a conta operacional continua obrigada mesmo forjando o corpo',async()=>{
  const felipe=uuid(501),nathalia=uuid(502),operacional=uuid(503);
  const {call,storage}=fixture({AUTH_PROVIDER:'supabase',AUTH_USERS_JSON:JSON.stringify({[felipe]:'admin',[nathalia]:'admin',[operacional]:'admin'}),
    SCANNER_OWNER_IDS:JSON.stringify([felipe,nathalia])});
  for(const [i,sub] of [felipe,nathalia].entries()){
    const body={...batch(1+i*10,i?'0012A':'0012'),responsible:'',proof:'',confirmedBy:'',verified:false,physicalConfirmed:false,reviewer:'forged'};
    const open=await (await call('cadastro?codigo='+body.code,null,'admin',sub)).json();
    assert.equal(open.personalRegistration,true);
    assert.equal((await call('cadastro',{...body,personalRegistration:true},'admin',operacional)).status,400);
    assert.equal((await call('cadastro',body,'admin',sub)).status,200);
    const saved=storage.map.get('meta:views:'+body.code);
    assert.equal(saved.reviewer,sub);
    assert.equal(saved.physicalConfirmed,false);
    assert.equal(saved.confirmedBy,'');
    assert.ok(saved.updatedAt);
  }
  assert.equal((await (await call('cadastro?codigo=0012',null,'admin',operacional)).json()).personalRegistration,false);
  const team={...batch(20),revision:1,specRevision:1};
  assert.equal((await call('cadastro',team,'admin',operacional)).status,200);
  assert.equal(storage.map.get('meta:views:0012').physicalConfirmed,true);
});

test('reclassificar uma foto salva preserva seu ID, JPEG e hash e atualiza vetores e catálogo na mesma revisão',async()=>{
  const {call,storage}=fixture(),body=batch();
  body.photos[0].wholePiece=false;
  assert.equal((await call('cadastro',body)).status,200);
  const id=uuid(1),original=storage.map.get('image:'+id),old=storage.map.get('meta:ref:'+id);
  const data=await (await call('cadastro?codigo=0012')).json();
  const angles=data.views.angles;angles.front.wholePiece=true;
  const update={...body,photos:[],revision:1,specRevision:1,operationId:uuid(2000),angles};
  assert.equal((await call('cadastro',update)).status,400);
  const change={id,angle:'front',revision:1,wholePiece:true,vector,embedding,objectEmbedding:embedding};
  assert.equal((await call('cadastro',{...update,reclassifications:[{...change,revision:0}]})).status,409);
  assert.equal((await call('cadastro',{...update,reclassifications:[change]})).status,200);
  assert.deepEqual(storage.map.get('image:'+id),original);
  assert.equal(storage.map.get('meta:ref:'+id).photoSha256,old.photoSha256);
  assert.equal(storage.map.get('meta:ref:'+id).revision,2);
  const catalog=await (await call('catalogo?vistas=1')).json();
  const corrected=catalog.references.find(ref=>ref.id===id);
  assert.equal(catalog.version,2);
  assert.equal(corrected.scope,'full');
  assert.deepEqual(corrected.vector,vector);
  assert.equal(corrected.objectEmbedding,embedding);
  const detail=catalog.references.find(ref=>ref.angle==='detail');
  assert.equal(detail.scope,'detail');
  assert.equal(detail.revision,1);
  assert.equal((await (await call('cadastro',{...update,reclassifications:[change]})).json()).replayed,true);
});

test('corrigir só a classificação mantém a ficha, o autor e a conferência originais',async()=>{
  const {call,storage}=fixture(),body=batch();
  const id=uuid(5);
  body.angles.extra={status:'photo',id};
  body.photos.push({id,angle:'extra',photo:jpeg(5),wholePiece:false,vector:null,embedding});
  assert.equal((await call('cadastro',body)).status,200);
  const spec=storage.map.get('meta:spec:0012'),original=storage.map.get('meta:ref:'+id);
  const data=await (await call('cadastro?codigo=0012')).json(),angles=data.views.angles;
  angles.extra.wholePiece=true;
  const change={id,angle:'extra',revision:original.revision,wholePiece:true,vector,embedding};
  const update={code:body.code,operationId:uuid(2500),revision:1,specRevision:1,angles,photos:[],
    spec:{material:'Tentativa de trocar ficha',dimensions:{}},scopeOnly:true,reclassifications:[change]};
  assert.equal((await call('cadastro',update,'staff')).status,403);
  const removed={...angles,front:{status:'pending'}};
  assert.equal((await call('cadastro',{...update,angles:removed})).status,400);
  const response=await call('cadastro',update,'admin','scope-reviewer');
  assert.equal(response.status,200);
  assert.equal((await response.json()).specRevision,1);
  assert.deepEqual(storage.map.get('meta:spec:0012'),spec);
  const ref=storage.map.get('meta:ref:'+id);
  assert.equal(ref.scope,'full');
  assert.equal(ref.photoSha256,original.photoSha256);
  assert.equal(ref.proof,original.proof);
  assert.equal(ref.reviewer,original.reviewer);
  assert.equal(ref.confirmedBy,original.confirmedBy);
  assert.equal(ref.scopeReviewedBy,'scope-reviewer');
  assert.equal((await (await call('cadastro',update,'admin','scope-reviewer')).json()).replayed,true);
});
function batch(start=1,code='0012'){
  const angles=emptyViewAngles(),photos=[];
  for(const [i,angle]of ['front','side','oblique','detail'].entries()){
    const id=uuid(start+i);angles[angle]={status:'photo',id};photos.push({id,angle,photo:jpeg(start+i),vector,embedding,objectEmbedding:embedding,wholePiece:angle!=='detail'});
  }
  return {operationId:uuid(1000+start),code,revision:0,specRevision:0,spec:{description:'Bucha conferida',material:'Borracha',dimensions:{outer:{value:37}}},angles,photos,
    responsible:'Felipe',confirmedBy:'Nathalia',proof:'Etiqueta e conferência física',verified:true,physicalConfirmed:true};
}

test('four angles and optional detail preserve legacy unknowns and require explained NA',()=>{
  const angles=emptyViewAngles();angles.front={status:'na',reason:'Peça sem frente definida'};
  assert(normalizeViewAngles(angles));angles.side={status:'na',reason:''};assert.equal(normalizeViewAngles(angles),null);
  const same=emptyViewAngles();same.front={status:'photo',id:uuid(1)};same.side={status:'photo',id:uuid(1)};assert.equal(normalizeViewAngles(same),null);
  assert.equal(viewProgress(projectPhotoSet('0012',[],[{id:uuid(1),code:'0012',active:true}])).completed,0);
  const allNA={angles:Object.fromEntries(['front','side','oblique','detail','extra'].map(key=>[key,{status:'na',reason:'Não se aplica'}]))};assert.equal(viewProgress(allNA).complete,false);
});

test('guided registration atomically saves four photos and retries without duplication',async()=>{
  const {call,storage}=fixture(),body=batch();
  const first=await call('cadastro',body);assert.equal(first.status,200);const result=await first.json();assert.equal(result.complete,true);assert.equal(result.progress.photos,4);
  const detail=storage.map.get('meta:ref:'+uuid(4));assert.equal(detail.angle,'detail');assert.equal(detail.scope,'detail');assert.equal(detail.vector,null);assert.equal(detail.objectEmbedding,null);assert.equal(detail.confirmedBy,'Nathalia');assert.equal(detail.reviewer,'reviewer-id');assert.equal('photo'in detail,false);
  assert.equal(storage.map.get('meta:ref:'+uuid(1)).scope,'full');assert.equal(storage.map.get('meta:spec:0012').revision,1);
  const replay=await call('cadastro',body);assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
  assert.equal([...storage.map.keys()].filter(key=>key.startsWith('image:')).length,4);
  assert.equal((await call('cadastro',{...body,proof:'Outro documento'})).status,409);
  const reopened=await (await call('cadastro?codigo=0012')).json();assert.equal(reopened.views.revision,1);assert.equal(reopened.part.viewProgress.complete,true);assert.equal(reopened.references.length,5);
  const catalog=await (await call('catalogo?vistas=1')).json();assert.equal(catalog.version,1);assert.equal(catalog.references.find(ref=>ref.id===uuid(4)).scope,'detail');assert.equal(catalog.references.find(ref=>ref.id===uuid(4)).angle,'detail');
});

test('lost-response replay rejects later ficha, set, retirement and reassignment changes',async()=>{
  for(const mode of ['spec','views','retire','reassign','review']){
    const {call,storage}=fixture(),body=batch();assert.equal((await call('cadastro',body)).status,200);
    if(mode==='spec')assert.equal((await call('ficha',{code:'0012',revision:1,spec:{material:'Material corrigido',dimensions:{}},proof:'Ficha conferida depois',verified:true})).status,200);
    else if(mode==='views')assert.equal((await call('cadastro',{...batch(11),revision:1,specRevision:1})).status,200);
    else assert.equal((await call('referencias',{id:uuid(1),code:mode==='reassign'?'0012A':'0012',active:mode!=='retire',verified:true,proof:'Revisão posterior conferida',revision:1})).status,200);
    const before=structuredClone([...storage.map]);
    const replay=await call('cadastro',body);assert.equal(replay.status,409,mode);
    assert.match((await replay.json()).error,/já foi salva.*mudaram depois/);
    assert.deepEqual([...storage.map],before,'stale receipt never overwrites a later review');
  }
});

test('receipt only retains selected IDs/revisions and unrelated code changes do not block a safe retry',async()=>{
  const {call,storage}=fixture(),body=batch();assert.equal((await call('cadastro',body)).status,200);
  const receipt=storage.map.get('receipt:'+body.operationId);
  assert.deepEqual(receipt.references,body.photos.map(photo=>({id:photo.id,revision:1})));
  assert.equal(JSON.stringify(receipt).includes(body.photos[0].photo),false);
  assert.equal(JSON.stringify(receipt).includes(embedding),false);
  assert.equal((await call('cadastro',batch(21,'0012A'))).status,200);
  const replay=await call('cadastro',body);assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
});

test('invalid final image, duplicated photo and missing confirmation cannot partially save',async()=>{
  const {call,storage}=fixture();
  const bad=batch();bad.photos[3].photo='invalid';assert.equal((await call('cadastro',bad)).status,400);assert.equal(storage.map.size,0);
  const duplicate=batch();duplicate.photos[3].photo=duplicate.photos[0].photo;assert.equal((await call('cadastro',duplicate)).status,409);assert.equal(storage.map.size,0);
  assert.equal((await call('cadastro',{...batch(),physicalConfirmed:false})).status,400);assert.equal(storage.map.size,0);
  storage.failAfter=3;assert.equal((await call('cadastro',batch())).status,503);assert.equal(storage.map.size,0,'a storage failure rolls the transaction back');
});

test('concurrent saves and duplicates across codes keep one verified association',async()=>{
  const {call,storage}=fixture();const replies=await Promise.all([call('cadastro',batch(1)),call('cadastro',batch(11))]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);assert.equal([...storage.map.keys()].filter(key=>key.startsWith('image:')).length,4);
  const other=batch(21,'0012A');other.photos[0].photo=jpeg(1);assert.equal((await call('cadastro',other)).status,409);assert.equal(storage.map.has('meta:spec:0012A'),false);
});

test('partial fronts retain the angle but become neural-only detail evidence',async()=>{
  const {call,storage}=fixture(),body=batch();body.photos[0].wholePiece=false;
  assert.equal((await call('cadastro',body)).status,200);
  const front=storage.map.get('meta:ref:'+uuid(1));assert.equal(front.angle,'front');assert.equal(front.scope,'detail');assert.equal(front.wholePiece,false);assert.equal(front.vector,null);
  const reopened=await (await call('cadastro?codigo=0012')).json();assert.equal(reopened.views.angles.front.status,'photo');assert.equal(reopened.part.viewProgress.complete,true);
});

test('retired photos stop completing their angle and replacement preserves other views',async()=>{
  const {call,storage}=fixture(),body=batch();assert.equal((await call('cadastro',body)).status,200);
  assert.equal((await call('referencias',{id:uuid(1),code:'0012',active:false,verified:true,proof:'Retirada física conferida',revision:1})).status,200);
  const reopened=await (await call('cadastro?codigo=0012')).json();assert.equal(reopened.views.angles.front.status,'pending');assert.equal(reopened.part.viewProgress.complete,false);
  const update={...batch(11),operationId:uuid(1011),revision:1,specRevision:1,angles:reopened.views.angles,photos:[batch(11).photos[0]]};update.angles.front={status:'photo',id:uuid(11)};
  assert.equal((await call('cadastro',update)).status,200);assert.equal(storage.map.has('image:'+uuid(1)),false);assert.equal(storage.map.has('image:'+uuid(2)),true);
  assert.equal((await (await call('cadastro?codigo=0012')).json()).part.viewProgress.complete,true);
});

test('administration gates protect registration and storage management',async()=>{
  const {call}=fixture();
  for(const route of ['cadastro?codigo=0012','gestao'])assert.equal((await call(route,null,'staff')).status,403);
  assert.equal((await call('cadastro',batch(),'staff')).status,403);
});

test('registry and usage paginate beyond 1000 rows without accumulating all image blobs',async()=>{
  const {store,storage}=fixture();
  for(let i=0;i<1205;i++)storage.map.set('meta:ref:'+uuid(i),{kind:'ref',active:true,id:uuid(i)});
  for(let i=0;i<78;i++)storage.map.set('image:'+uuid(i),new Uint8Array(64).buffer);
  const registry=await (await store.fetch(new Request('https://internal/registry'))).json();assert.equal(registry.length,1205);
  const usage=await (await store.fetch(new Request('https://internal/usage'))).json();assert.equal(usage.imageBytes,78*64);assert.equal(usage.imageCount,78);assert.equal(usage.databaseBytes,4096);
  assert(storage.pages.filter(page=>page.prefix==='image:').every(page=>page.limit===25));
});

test('batch body accepts five maximum-size compressed photos; legacy body limit stays unchanged',async()=>{
  const body=batch(),id=uuid(5);body.angles.extra={status:'photo',id};body.photos.push({id,angle:'extra',wholePiece:false,embedding,vector:null,photo:jpeg(5,102400)});
  for(const [i,photo]of body.photos.entries())photo.photo=jpeg(i+1,102400);
  const request=()=>new Request('https://internal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal(await limitedJson(request()),null);assert.equal((await limitedJson(request(),760000)).photos.length,5);
  const {call}=fixture();assert.equal((await call('cadastro',body)).status,200);
});

test('all application metadata and comments are refused while optimized JPEGs remain accepted',()=>{
  const raw=Buffer.from(jpeg(1),'base64');assert(photoBytes(raw.toString('base64')));
  for(const marker of [225,226,237,254]){
    const metadata=Buffer.from([255,marker,0,4,12,13]),withMetadata=Buffer.concat([raw.subarray(0,2),metadata,raw.subarray(2)]);
    assert.equal(photoBytes(withMetadata.toString('base64')),null);
  }
});

test('reindexed seed vectors cannot turn a classified detail back into full-piece geometry',()=>{
  const seed={id:'seed-'+'a'.repeat(24),code:'0012',vector,embedding,objectEmbedding:embedding};
  const [ref]=mergedReferences([seed],[{id:seed.id,kind:'ref',code:'0012',scope:'detail',angle:'detail',active:true}],new Set(['0012']));
  assert.equal(ref.vector,null);assert.equal(ref.objectEmbedding,null);assert.equal(ref.embedding,embedding);
});

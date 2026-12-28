import {validEmbedding} from './scanner-vision.mjs';
import {limitedJson} from './scanner-api-body.mjs';
import {purchasesForPart} from './purchase-history.mjs';
import {scannerCatalog,prioritizeKits,catalogCoverage} from './scanner-catalog.mjs';
import {scannerStock} from './scanner-stock.mjs';
import {boundedScannerRead} from './scanner-read.mjs';
import {referenceId,validVector,validSpecs,mergedReferences} from './scanner-store.mjs';
import {validatePhotoSet} from './scanner-photo-set.mjs';
import {projectPhotoSet,viewProgress,viewKeys,isDetailReference} from './scanner-views.mjs';
import {scannerManagement} from './scanner-storage.mjs';
import {allowedUser} from './supabase-server.mjs';
import {scannerAi,retrieveAiCandidates} from './scanner-ai.mjs';
import {visualMatches} from './scanner-vision.mjs';

// The Worker authenticates the subject and refreshes its role from AUTH_USERS_JSON.
// A second, scanner-only allowlist grants the shorter form to personal accounts.
function personalRegistration(env,identity){
  if(env.AUTH_PROVIDER!=='supabase'||identity.role!=='admin'||allowedUser(env,identity.sub)!=='admin')return false;
  try {
    const ids=JSON.parse(env.SCANNER_OWNER_IDS||'[]');
    return Array.isArray(ids)&&ids.length<=2&&ids.includes(identity.sub);
  }catch{return false;}
}

const asset=(env,path)=>env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/'+path));
const publicReference=({id,code,vector,embedding,objectEmbedding,proof,revision,sharedCodes,angle,scope,wholePiece,photoBytes,photoSha256,responsible,confirmedBy,provenance})=>
  ({id,code,vector,embedding,objectEmbedding:objectEmbedding||null,proof,revision,angle:angle||'unclassified',scope:scope||'full',
    wholePiece:wholePiece??null,photoBytes:photoBytes??null,photoSha256:photoSha256||null,responsible:responsible||'',confirmedBy:confirmedBy||'',
    ...(sharedCodes?.length?{sharedCodes}:{}),...(provenance?{provenance}:{})});
const store=env=>{
  if (!env.SCANNER_REFERENCES) return null;
  return env.SCANNER_REFERENCES.get(env.SCANNER_REFERENCES.idFromName('catalogo'));
};
async function registry(stub) {
  if (!stub) return null;
  try {
    return await boundedScannerRead(async()=>{
      const response=await stub.fetch(new Request('https://scanner.internal/registry'));
      return response.ok?await response.json():null;
    });
  } catch {}
  return null;
}
async function readCatalog(env) {
  return boundedScannerRead(async()=>{
    const [source,index]=await Promise.all([asset(env,'expedicao.html'),asset(env,'scanner-index.json')]);
    if (!source.ok || !index.ok) throw Error('CATALOG_UNAVAILABLE');
    const [data,html]=await Promise.all([index.json(),source.text()]);
    return {data,...scannerCatalog(html,data)};
  });
}
export async function scannerApi(request,env,identity,headers,sameOrigin) {
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:headers('application/json; charset=utf-8')});
  if (!identity) return json({error:'Sessão expirada. Entre novamente.'},401);
  const url=new URL(request.url), path=url.pathname.slice('/api/scanner/'.length);
  if(path==='ia-consumo'){
    if(identity.role!=='admin')return json({error:'Acesso restrito.'},403);
    if(request.method!=='GET')return json({error:'Método não permitido.'},405);
    try{const response=await boundedScannerRead(()=>store(env).fetch(new Request('https://scanner.internal/ai/status',{method:'POST',body:'{}'})));return json(await response.json());}
    catch{return json({error:'Consumo indisponível.'},503);}
  }
  if(path==='analisar'||path==='avaliar'){
    if(request.method!=='POST')return json({error:'Método não permitido.'},405);
    if(path==='avaliar'&&identity.role!=='admin')return json({error:'Acesso restrito.'},403);
    if(request.headers.get('Origin')!==url.origin||!sameOrigin(request))return json({error:'Abra o scanner pela área interna.'},403);
    const body=await limitedJson(request,155000);
    if(!body)return json({error:'Envie uma foto pequena preparada pelo scanner.'},400);
    try{
      const stub=store(env),[{data,parts,byPart},records]=await Promise.all([readCatalog(env),registry(stub)]);
      if(!records)return json({state:'unavailable',candidates:[],localSearchAvailable:true});
      const codes=new Set(parts.map(part=>part.code)),references=mergedReferences(data.references||[],records,codes);
      const specs=new Map(Object.entries(data.specs||{}));
      for(const row of records)if(row.kind==='spec')specs.set(row.code,row);
      const loadImage=async id=>{
        const response=await stub.fetch(new Request('https://scanner.internal/image?id='+id));
        return response.status===204&&id.startsWith('seed-')?asset(env,'scanner-fotos/'+id+'.jpg'):response;
      };
      const loadContextImage=id=>/^kit-[a-f0-9]{24}$/.test(id)?asset(env,'scanner-kit-fotos/'+id+'.jpg'):new Response(null,{status:404});
      const context={env,identity,stub,data,byPart,references,parts:parts.map(part=>({...part,spec:specs.get(part.code)||{}})),loadImage,loadContextImage};
      if(path==='avaliar'){
        if(body.physicalConfirmed!==true||body.newPhotoConfirmed!==true)return json({error:'Confirme fisicamente a peça e use uma tomada nova.'},400);
        const known=body.knownReferenceId?references.find(ref=>ref.id===body.knownReferenceId):null;
        if(body.knownReferenceId&&!known)return json({error:'Referência de diagnóstico ausente.'},400);
        const currentStarted=Date.now(),current=visualMatches(body.vector,references,body.embedding,body.objectEmbedding,{scope:body.scope||'full',showComparisons:true}),currentLatencyMs=Date.now()-currentStarted;
        const retrieved=retrieveAiCandidates(body,references),hybrid=await scannerAi(body,context);
        const diagnostic=known?await scannerAi(body,{...context,diagnosticReference:known}):null;
        return json({current:{state:current.state,codes:current.matches.map(row=>row.code),latencyMs:currentLatencyMs},retrieved:retrieved.matches.map(row=>row.code),hybrid,diagnostic});
      }
      return json(await scannerAi(body,context));
    }catch{return json({state:'unavailable',candidates:[],localSearchAvailable:true});}
  }
  const edit=path==='referencias' || path==='ficha'||path==='cadastro'&&request.method==='POST';
  if(path==='cadastro'&&!['GET','POST'].includes(request.method)||path!=='cadastro'&&request.method!==(edit?'POST':'GET'))return json({error:'Método não permitido.'},405);
  if(['cadastro','gestao'].includes(path)&&identity.role!=='admin')return json({error:'Acesso restrito à administração do acervo.'},403);
  if (edit && (identity.role!=='admin' || request.headers.get('Origin')!==url.origin || !sameOrigin(request)))
    return json({error:'A validação requer acesso de administrador pela área interna.'},403);
  try {
    if (path.startsWith('fotos/')) {
      const id=path.slice(6),stub=store(env);
      if(!referenceId.test(id))return json({error:'Foto indisponível.'},404);
      if(!stub)return json({error:'Base de referências indisponível.'},503);
      let image=await boundedScannerRead(()=>stub.fetch(new Request('https://scanner.internal/image?id='+id)));
      if(image.status===204 && id.startsWith('seed-'))image=await boundedScannerRead(()=>asset(env,'scanner-fotos/'+id+'.jpg'));
      if(!image.ok)return json({error:'Foto indisponível.'},image.status===404?404:503);
      return new Response(image.body,{headers:headers('image/jpeg')});
    }
    const {data,parts,byPart}=await readCatalog(env);
    const codes=new Set(parts.map(part=>part.code));
    if(path==='origens'){
      if(identity.role!=='admin')return json({error:'Acesso restrito.'},403);
      const code=url.searchParams.get('codigo');
      return json({kits:(byPart.get(code)||[]).filter(k=>k.photos.length).map(({sku,photos})=>({sku,photos}))});
    }
    if (path==='kits') {
      const code=url.searchParams.get('codigo');
      if (!codes.has(code)) return json({error:'Código ausente no catálogo.'},404);
      if(url.searchParams.get('resumo')==='1')
        return json({kits:(byPart.get(code)||[]).map(({sku,name})=>({sku,name}))});
      const [[stock,sold],history]=await Promise.all([scannerStock(env,identity),
        boundedScannerRead(()=>purchasesForPart(env,code),10000,{purchases:[],historyAvailable:false})]);
      return json({...history,kits:prioritizeKits(byPart.get(code)||[],code,stock,sold),mode:stock.mode,stockAsOf:stock.stockAsOf,stockMessage:stock.message||'',
        stale:!!stock.stockAsOf && Date.now()-Date.parse(stock.stockAsOf)>30*60*1000});
    }
    const stub=store(env), records=await registry(stub);
    const refs=records?mergedReferences(data.references||[],records,codes):[];
    if (['catalogo','cadastro','gestao'].includes(path)) {
      const specs=new Map(Object.entries(data.specs||{}));
      for (const row of records||[]) if (row.kind==='spec') {
        const {reviewer,kind,...spec}=row;specs.set(row.code,spec);
      }
      const enriched=catalogCoverage(parts.map(part=>({...part,spec:specs.get(part.code)||{},
        variants:(data.families||[]).find(f=>f.includes(part.code))?.filter(c=>c!==part.code&&codes.has(c))||[]})),refs,byPart);
      const refGroups=new Map(),viewGroups=new Map((records||[]).filter(row=>row.kind==='views').map(row=>[row.code,row]));
      for(const ref of refs){if(!refGroups.has(ref.code))refGroups.set(ref.code,[]);refGroups.get(ref.code).push(ref);}
      enriched.parts=enriched.parts.map(part=>{const ownRefs=refGroups.get(part.code)||[],views=projectPhotoSet(part.code,viewGroups.has(part.code)?[viewGroups.get(part.code)]:[],ownRefs),progress=viewProgress(views);
        progress.unclassified=ownRefs.filter(ref=>!viewKeys.includes(ref.angle)).length;
        const quarantineWarnings=[...new Set((data.quarantine||[]).filter(row=>row.codes?.includes(part.code)).map(row=>row.reason||'Associação documental em conflito; confirme fisicamente o código.'))];
        return {...part,views,viewProgress:progress,quarantineWarnings};});
      const version=records?.find(row=>row.kind==='index')?.version||0;
      if(path==='gestao'){
        const [usage,[stock,sold]]=await Promise.all([stub?boundedScannerRead(async()=>{const response=await stub.fetch(new Request('https://scanner.internal/usage'));return response.ok?response.json():null;},8000,null):null,scannerStock(env,identity)]);
        return json(scannerManagement({parts:enriched.parts,references:refs,records:records||[],byPart,data,usage,stock,sold,env}));
      }
      if(path==='catalogo'){
        // Older open clients cannot distinguish a detail from a whole piece.
        // Detail evidence requires an explicit versioned client capability.
        const views=url.searchParams.get('vistas')==='1';
        const visible=views?refs:refs.filter(ref=>!isDetailReference(ref));
        return json({available:records!==null,aiAvailable:env.SCANNER_AI_ENABLED==='true'&&!!env.OPENAI_API_KEY,neural:data.neural===true,version,referenceSchema:views?'views-v1':'full-v1',...enriched,references:visible.map(publicReference)});
      }
      if(request.method==='GET'){
        const code=url.searchParams.get('codigo');
        if(!codes.has(code))return json({error:'Código ausente no catálogo.'},404);
        const part=enriched.parts.find(part=>part.code===code);
        return json({available:records!==null,version,part,views:part.views,specRevision:part.spec.revision||0,quarantineWarnings:part.quarantineWarnings,
          personalRegistration:personalRegistration(env,identity),
          references:refs.filter(ref=>ref.code===code).map(publicReference),kits:(byPart.get(code)||[]).map(({sku,name})=>({sku,name}))});
      }
      if(!records)return json({error:'Base de referências indisponível.'},503);
      const submitted=await limitedJson(request,760000);
      const body=submitted&&{...submitted,personalRegistration:personalRegistration(env,identity),reviewer:identity.sub||'admin'};
      const angles=validatePhotoSet(body,{validSpecs,validVector});
      if(!angles||!codes.has(body.code))return json({error:'Confira código, ângulos, medidas, responsável, origem e confirmação física.'},400);
      const uploaded=new Set(body.photos.map(photo=>photo.id)),expectedRefs=[];
      for(const angle of viewKeys)if(angles[angle].status==='photo'&&!uploaded.has(angles[angle].id)){
        const ref=refs.find(ref=>ref.id===angles[angle].id&&ref.code===body.code);
        if(!ref)return json({error:'Associe apenas fotos ativas deste código. Reabra a ficha para conferir.'},409);
        expectedRefs.push(ref);
      }
      const response=await stub.fetch(new Request('https://scanner.internal/save-set',{method:'POST',body:JSON.stringify({...body,angles,expectedRefs})}));
      return json(await response.json(),response.status);
    }
    if (!records) return json({error:'Base de referências indisponível.'},503);
    if (!edit) return json({error:'Não encontrado.'},404);
    const body=await limitedJson(request);
    if (!body || !codes.has(body.code) || body.verified!==true || !Number.isSafeInteger(body.revision)||body.revision<0 ||
      typeof body.proof!=='string'||body.proof.trim().length<3||body.proof.length>200)
      return json({error:'Confira o código, a origem da validação e a revisão.'},400);
    const common={code:body.code,proof:body.proof.trim(),reviewer:identity.sub||'admin'};
    let key,entry,photo=null;
    if (path==='ficha') {
      if (!validSpecs(body.spec)) return json({error:'Confira as medidas e tolerâncias em milímetros.'},400);
      const {description='',supplier='',material='',features='',dimensions}=body.spec;
      key='spec:'+body.code;
      entry={kind:'spec',...common,description,supplier,material,features,dimensions};
    } else {
      const old=refs.find(ref=>ref.id===body.id);
      if (!referenceId.test(body.id)||typeof body.active!=='boolean' || (!old && (body.id.startsWith('seed-')||!body.active)) ||
          (!old && (!(validVector(body.vector)||body.vector==null&&validEmbedding(body.embedding))||typeof body.photo!=='string'||(body.embedding!=null&&!validEmbedding(body.embedding))||(body.objectEmbedding!=null&&!validEmbedding(body.objectEmbedding)))) || (old && body.photo!=null))
        return json({error:'Referência inválida. Selecione a foto e confira a associação.'},400);
      if (!old) photo=body.photo;
      key='ref:'+body.id;
      entry={...old,kind:'ref',...common,id:body.id,active:body.active,vector:old?old.vector??null:body.vector??null,embedding:old?.embedding??body.embedding??null,
        objectEmbedding:old?(old.objectEmbedding??null):(body.objectEmbedding??null)};
    }
    const result=await stub.fetch(new Request('https://scanner.internal/save',{method:'POST',body:JSON.stringify({key,entry,base:body.revision,photo})}));
    return json(await result.json(),result.status);
  } catch { return json({error:'Não foi possível carregar os dados do scanner. Tente novamente.'},503); }
}

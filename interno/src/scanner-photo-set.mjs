import {validEmbedding} from './scanner-vision.mjs';
import {normalizeViewAngles,viewKeys,canShowWholePiece,scopeForAngle,viewProgress} from './scanner-views.mjs';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const revision=n=>Number.isSafeInteger(n)&&n>=0;
const identityText=(value,max=100)=>typeof value==='string'&&value.trim().length>=2&&value.length<=max;
const optionalText=(value,max)=>value==null||value===''||identityText(value,max);
const validFeatures=(photo,detail,validVector)=>
  (photo.embedding==null||validEmbedding(photo.embedding))&&(photo.objectEmbedding==null||validEmbedding(photo.objectEmbedding))&&
  (detail?validEmbedding(photo.embedding):validVector(photo.vector)||photo.vector==null&&validEmbedding(photo.embedding));
const encoded=value=>new TextEncoder().encode(JSON.stringify(value));
export const photoDigest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');

export function validatePhotoSet(body,{validSpecs,validVector}){
  if(!body||!uuid.test(body.operationId)||!revision(body.revision)||!revision(body.specRevision)||!validSpecs(body.spec)||
    !optionalText(body.responsible,100)||!optionalText(body.confirmedBy,100)||!optionalText(body.proof,200)||
    (body.proof&&body.proof.trim().length<3)||!Array.isArray(body.photos)||body.photos.length>5)return null;
  if(body.scopeOnly!==true&&body.personalRegistration!==true&&(body.verified!==true||body.physicalConfirmed!==true||
    !body.responsible||!body.confirmedBy||!body.proof))return null;
  const angles=normalizeViewAngles(body.angles),ids=new Set();
  if(!angles)return null;
  for(const photo of body.photos){
    if(!photo||!uuid.test(photo.id)||ids.has(photo.id)||!viewKeys.includes(photo.angle)||
      angles[photo.angle]?.status!=='photo'||angles[photo.angle].id!==photo.id||typeof photo.photo!=='string'||
      typeof photo.wholePiece!=='boolean'||angles[photo.angle].wholePiece!=null&&angles[photo.angle].wholePiece!==photo.wholePiece||
      scopeForAngle(photo.angle)==='detail'&&photo.wholePiece||
      !validFeatures(photo,scopeForAngle(photo.angle,photo.wholePiece)==='detail',validVector))return null;
    ids.add(photo.id);
  }
  const changes=body.reclassifications??[];
  if(!Array.isArray(changes)||changes.length>viewKeys.filter(canShowWholePiece).length)return null;
  if(body.scopeOnly===true&&(body.photos.length||!changes.length))return null;
  for(const change of changes){
    if(!change||!uuid.test(change.id)||ids.has(change.id)||!canShowWholePiece(change.angle)||
      angles[change.angle]?.id!==change.id||typeof change.wholePiece!=='boolean'||angles[change.angle].wholePiece!==change.wholePiece||
      !revision(change.revision)||change.photo!=null||!validFeatures(change,!change.wholePiece,validVector))return null;
    ids.add(change.id);
  }
  return angles;
}

export async function allScannerEntries(storage,prefix){
  const result=new Map();let after;
  for(;;){
    const page=await storage.list({prefix,limit:500,...(after?{startAfter:after}:{})});
    for(const [key,value]of page)result.set(key,value);
    if(page.size<500)break;
    const next=[...page.keys()].at(-1);if(next===after)throw Error('SCANNER_LIST_PROGRESS');after=next;
  }
  return result;
}

// Do not retain an entire image collection in a Worker: five 100-KiB photos
// per catalog code can exceed its memory limit. Sum one small page at a time.
export async function scannerImageUsage(storage){
  let after,imageBytes=0,imageCount=0;
  for(;;){
    const page=await storage.list({prefix:'image:',limit:25,...(after?{startAfter:after}:{})});
    for(const value of page.values()){imageBytes+=value?.byteLength||0;imageCount++;}
    if(page.size<25)break;
    const next=[...page.keys()].at(-1);if(next===after)throw Error('SCANNER_LIST_PROGRESS');after=next;
  }
  return {imageBytes,imageCount};
}

export async function advanceScannerVersion(tx){
  const current=await tx.get('meta:index')||{kind:'index',version:0};
  const version=current.version+1;
  await tx.put('meta:index',{kind:'index',version,updatedAt:new Date().toISOString()});return version;
}

export async function saveScannerPhotoSet(storage,body,validators){
  const angles=validatePhotoSet(body,validators);
  if(!angles||typeof body.code!=='string'||!body.code||!Array.isArray(body.expectedRefs)||body.expectedRefs.length>5)
    return Response.json({error:'Confira os ângulos, a ficha e a confirmação física.'},{status:400});
  const photos=new Map(),hashes=new Set();
  for(const photo of body.photos){
    const bytes=validators.photoBytes(photo.photo);
    if(!bytes)return Response.json({error:'Use JPEGs sem metadados, de até 100 KiB e 800 px.'},{status:400});
    const hash=await photoDigest(bytes);
    if(hashes.has(hash))return Response.json({error:'A mesma fotografia foi usada em mais de um ângulo. Faça tomadas diferentes.'},{status:409});
    hashes.add(hash);photos.set(photo.id,{...photo,bytes,hash});
  }
  const reclassifications=new Map((body.reclassifications||[]).map(change=>[change.id,change]));
  const scopeOnly=body.scopeOnly===true;
  const fingerprint=await photoDigest(encoded({code:body.code,revision:body.revision,specRevision:body.specRevision,spec:body.spec,
    angles,proof:body.proof,responsible:body.responsible,confirmedBy:body.confirmedBy,reviewer:body.reviewer,
    photos:[...photos.values()].map(({bytes,photo,hash,...item})=>({...item,hash})),
    ...(scopeOnly?{scopeOnly}:{}),
    ...(body.personalRegistration||reclassifications.size?{physicalConfirmed:body.physicalConfirmed===true,verified:body.verified===true,reclassifications:[...reclassifications.values()]}:{})}));
  return storage.transaction(async tx=>{
    const receipt=await tx.get('receipt:'+body.operationId);
    if(receipt){
      if(receipt.fingerprint!==fingerprint)return Response.json({error:'Esta tentativa já foi usada com outros dados. Recarregue antes de salvar.'},{status:409});
      const savedViews=await tx.get('meta:views:'+body.code),savedSpec=await tx.get('meta:spec:'+body.code);
      const changed=()=>Response.json({error:'Esta operação já foi salva, mas a ficha ou as fotos mudaram depois. Reabra o código para conferir a versão atual; seu rascunho continua na tela.'},{status:409});
      if(savedViews?.revision!==receipt.result.revision||(savedSpec?.revision||0)!==receipt.result.specRevision)return changed();
      if(Array.isArray(receipt.references)){
        for(const expected of receipt.references){
          const current=await tx.get('meta:ref:'+expected.id);
          if(!current?.active||current.code!==body.code||current.revision!==expected.revision)return changed();
        }
      }else if((await tx.get('meta:index'))?.version!==receipt.result.version)return changed();
      return Response.json({...receipt.result,replayed:true});
    }
    const current=await tx.get('meta:views:'+body.code),oldSpec=await tx.get('meta:spec:'+body.code);
    if((current?.revision||0)!==body.revision||(oldSpec?.revision||0)!==body.specRevision)
      return Response.json({error:'A ficha ou as fotografias foram alteradas. Reabra o código antes de salvar; seu rascunho continua na tela.'},{status:409});
    if(scopeOnly&&(!current||viewKeys.some(angle=>{
      const saved=current.angles[angle]||{status:'pending'},submitted=angles[angle];
      return saved.status!==submitted.status||saved.id!==submitted.id||saved.reason!==submitted.reason;
    })))return Response.json({error:'A correção de classificação exige manter as fotos e os ângulos já cadastrados.'},{status:400});
    const expected=new Map(body.expectedRefs.map(ref=>[ref.id,ref])),selected=new Map();
    for(const angle of viewKeys)if(angles[angle].status==='photo'){
      const id=angles[angle].id,photo=photos.get(id),old=await tx.get('meta:ref:'+id);
      if(photo){
        if(old)return Response.json({error:'O identificador desta foto já existe. Reabra o código antes de salvar.'},{status:409});
        if(await tx.get('hash:'+photo.hash))return Response.json({error:'Esta fotografia já foi cadastrada. Use uma tomada diferente.'},{status:409});
        selected.set(id,{photo,old:null,source:{}});
      }else{
        const source=expected.get(id);
        if(!source||source.code!==body.code||old&&(old.active===false||old.code!==body.code||(old.revision||0)!==(source.revision||0))||!old&&!id.startsWith('seed-'))
          return Response.json({error:'Uma referência mudou de código ou foi retirada. Reabra a ficha para conferir.'},{status:409});
        const change=reclassifications.get(id);
        if(change){
          if(!old||old.revision!==change.revision||old.angle!==angle||current?.angles?.[angle]?.id!==id||
            !await tx.get('image:'+id))return Response.json({error:'A foto salva mudou ou está indisponível. Reabra a ficha antes de corrigir a vista.'},{status:409});
        }else if(angles[angle].wholePiece!=null&&scopeForAngle(angle,angles[angle].wholePiece)!==scopeForAngle(angle,source.wholePiece)){
          return Response.json({error:'Confirme a nova classificação e gere os vetores da foto existente.'},{status:400});
        }
        const input=change||source;
        if(scopeForAngle(angle,input.wholePiece)==='detail'&&!validEmbedding(input.embedding))return Response.json({error:'A foto de detalhe precisa de uma representação neural válida.'},{status:400});
        selected.set(id,{old,source,input,change});
      }
    }
    // Validation finishes before the first write. SQLite commits the ficha,
    // slots, images and retry receipt together or rolls the entire set back.
    const at=new Date().toISOString(),physicalConfirmed=body.physicalConfirmed===true,common={code:body.code,proof:body.proof?.trim()||'',responsible:body.responsible?.trim()||'',
      confirmedBy:physicalConfirmed?body.confirmedBy?.trim()||'':'',physicalConfirmed,verified:body.verified===true,reviewer:body.reviewer,updatedAt:at};
    const review={scopeReviewedBy:body.reviewer,scopeReviewedAt:at,updatedAt:at};
    const receiptReferences=[];
    for(const [id,{photo,old,source,input=photo,change}]of selected){
      const angle=viewKeys.find(key=>angles[key].status==='photo'&&angles[key].id===id),scope=scopeForAngle(angle,input.wholePiece);
      angles[angle].wholePiece=scope==='full';
      if(reclassifications.size&&old&&!photo&&!change&&old.angle===angle){
        receiptReferences.push({id,revision:old.revision});
        continue;
      }
      const record={...(old||source),...(scopeOnly?review:common),id,kind:'ref',active:true,angle,scope,wholePiece:scope==='full',
        vector:scope==='detail'?null:input.vector??null,embedding:input.embedding??null,objectEmbedding:scope==='detail'?null:input.objectEmbedding??null,
        ...(photo?{photoBytes:photo.bytes.byteLength,photoSha256:photo.hash}:{}),revision:(old?.revision||0)+1};
      delete record.photo;delete record.bytes;delete record.hash;
      await tx.put('meta:ref:'+id,record);
      receiptReferences.push({id,revision:record.revision});
      if(photo){await tx.put('image:'+id,photo.bytes.buffer);await tx.put('hash:'+photo.hash,{id,code:body.code});}
    }
    for(const row of Object.values(current?.angles||{}))if(row.status==='photo'&&!selected.has(row.id)){
      const old=await tx.get('meta:ref:'+row.id);
      if(old?.active&&old.code===body.code){await tx.put('meta:ref:'+row.id,{...old,active:false,revision:old.revision+1,updatedAt:at});await tx.delete('image:'+row.id);if(old.photoSha256)await tx.delete('hash:'+old.photoSha256);}
    }
    const {description='',supplier='',material='',features='',dimensions}=body.spec;
    const cleanDimensions=Object.fromEntries(Object.entries(dimensions).map(([key,measure])=>[key,{value:measure.value,...(measure.tolerance!=null?{tolerance:measure.tolerance}:{})}]));
    const spec={description,supplier,material,features,dimensions:cleanDimensions,...common,kind:'spec',revision:(oldSpec?.revision||0)+1};
    const views={...(scopeOnly?{...current,...review}:common),kind:'views',angles,revision:(current?.revision||0)+1,operationId:body.operationId};
    if(!scopeOnly)await tx.put('meta:spec:'+body.code,spec);
    await tx.put('meta:views:'+body.code,views);
    const version=await advanceScannerVersion(tx),progress=viewProgress(views);
    const result={operationId:body.operationId,revision:views.revision,specRevision:scopeOnly?(oldSpec?.revision||0):spec.revision,version,complete:progress.complete,progress};
    await tx.put('receipt:'+body.operationId,{fingerprint,result,references:receiptReferences});
    return Response.json(result);
  });
}

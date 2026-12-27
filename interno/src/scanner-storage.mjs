import {prioritizeKits} from './scanner-catalog.mjs';
import {projectPhotoSet} from './scanner-views.mjs';

export const PHOTO_LIMIT_BYTES=100*1024;
export const REFERENCE_ALLOWANCE_BYTES=8*1024;
export const CODE_ALLOWANCE_BYTES=2*1024;
export const CONSERVATIVE_OBJECT_BUDGET=1000000000;
const requiredAngles=['front','side','oblique','detail'];
const allAngles=[...requiredAngles,'extra'];
const bytes=value=>Number.isSafeInteger(value)&&value>=0?value:null;

// Decimal GB follows Cloudflare billing; KiB follows the JPEG validator.
export function estimatePhotoCatalog(codes,photosPerCode){
  if(!Number.isSafeInteger(codes)||codes<0||![4,5].includes(photosPerCode))throw Error('Estimativa de acervo inválida.');
  const photos=codes*photosPerCode,imageBytes=photos*PHOTO_LIMIT_BYTES,
    descriptorMetadataBytes=photos*REFERENCE_ALLOWANCE_BYTES+codes*CODE_ALLOWANCE_BYTES;
  const subtotalBytes=imageBytes+descriptorMetadataBytes;
  if(!Number.isSafeInteger(subtotalBytes)||!Number.isSafeInteger(Math.ceil(subtotalBytes*1.2)))throw Error('Estimativa fora de alcance.');
  return {codes,photosPerCode,photos,imageBytes,descriptorMetadataBytes,subtotalBytes,
    reserveBytes:Math.ceil(subtotalBytes*.2),estimatedBytes:Math.ceil(subtotalBytes*1.2),
    method:'100 KiB/foto + 8 KiB/foto para vetores/metadados + 2 KiB/código + reserva SQLite de 20%'};
}

export function storageIndicator(usage=null,env={}){
  const configuredPlan=['free','paid'].includes(env.SCANNER_STORAGE_PLAN)?env.SCANNER_STORAGE_PLAN:null;
  const verified=!!configuredPlan&&Number.isFinite(Date.parse(env.SCANNER_STORAGE_PLAN_VERIFIED_AT||''));
  const plan=verified?configuredPlan:null;
  const configuredBudget=Number(env.SCANNER_STORAGE_BUDGET_BYTES),hasBudget=Number.isSafeInteger(configuredBudget)&&configuredBudget>0;
  const limitBytes=hasBudget?configuredBudget:plan==='paid'?10000000000:CONSERVATIVE_OBJECT_BUDGET;
  const databaseBytes=bytes(usage?.databaseBytes),imageBytes=bytes(usage?.imageBytes),ratio=databaseBytes===null?null:databaseBytes/limitBytes;
  return {databaseBytes,imageBytes,metadataBytes:bytes(usage?.metadataBytes),imageCount:bytes(usage?.imageCount),
    measuredAt:usage?.measuredAt||usage?.asOf||null,plan:plan||'unknown',planVerifiedAt:verified?env.SCANNER_STORAGE_PLAN_VERIFIED_AT:null,
    limitBytes,limitKind:hasBudget?'configured':plan?'documented-plan':'conservative-budget',
    limitLabel:hasBudget?'Orçamento operacional configurado':plan==='paid'?'Limite documentado por objeto, plano Paid':plan==='free'?'Limite conservador por objeto, plano Free':'Orçamento conservador por objeto; plano não confirmado',
    accountLimitBytes:plan==='free'?5000000000:null,accountUsageBytes:null,ratio,
    level:ratio===null?'unknown':ratio>=.9?'critical':ratio>=.8?'warning':'ok',
    accountNote:'O uso dos outros objetos e da conta inteira não foi consultado. Este indicador não representa saldo disponível da conta.',
    sources:{limits:'https://developers.cloudflare.com/durable-objects/platform/limits/',pricing:'https://developers.cloudflare.com/durable-objects/platform/pricing/'}};
}

export function scannerManagement({parts=[],references=[],records=[],byPart=new Map(),data={},usage=null,stock=null,sold=null,env={}}={}){
  const codeRefs=new Map();
  for(const ref of references){if(!codeRefs.has(ref.code))codeRefs.set(ref.code,[]);codeRefs.get(ref.code).push(ref);}
  const conflicts=new Map();
  for(const row of data.quarantine||[])for(const code of row.codes||[])if(parts.some(part=>part.code===code)){
    if(!conflicts.has(code))conflicts.set(code,new Set());conflicts.get(code).add(row.reason||'Associação documental requer conferência física.');
  }
  const uniqueKits=new Map();for(const kits of byPart.values())for(const kit of kits)uniqueKits.set(kit.sku,kit);
  const ranked=prioritizeKits([...uniqueKits.values()],'',stock||{stock:null},sold),levels=new Map(ranked.map(kit=>[kit.sku,kit]));
  const rows=parts.map(part=>{
    const set=projectPhotoSet(part.code,records,references),refs=codeRefs.get(part.code)||[],angles={};let completed=0,photos=0,notApplicable=0;
    for(const angle of allAngles){
      const entry=set.angles[angle],status=entry.status;
      angles[angle]={...entry};
      if(requiredAngles.includes(angle)&&status!=='pending')completed++;
      if(status==='photo')photos++;
      if(requiredAngles.includes(angle)&&status==='na')notApplicable++;
    }
    const related=[...new Set((byPart.get(part.code)||[]).map(kit=>kit.sku))].map(sku=>levels.get(sku)).filter(Boolean);
    const restock=related.filter(kit=>kit.level==='zero'||kit.level==='low').map(({sku,level,quantity})=>({sku,level,quantity}));
    const missingMeasures=['inner','outer','length'].filter(key=>!Number.isFinite(part.spec?.dimensions?.[key]?.value));
    const reasons=[...(conflicts.get(part.code)||[])];
    return {code:part.code,description:part.spec?.description||part.description||'',material:part.spec?.material||part.material||'',
      referenceCount:refs.length,legacyReferences:refs.filter(ref=>!allAngles.includes(ref.angle)).length,
      angles,completed,required:4,photoCount:photos,notApplicable,complete:completed===4&&photos>0,
      withoutPhotos:refs.length===0,missingMeasures,conflict:reasons.length>0,conflictReasons:reasons,
      sharedAppearance:refs.some(ref=>ref.sharedCodes?.length>1),restock,
      restockLevel:restock.some(kit=>kit.level==='zero')?'zero':restock.length?'low':'none',kitCount:related.length};
  });
  return {summary:{codes:rows.length,withReferences:rows.filter(row=>!row.withoutPhotos).length,
    withoutPhotos:rows.filter(row=>row.withoutPhotos).length,complete:rows.filter(row=>row.complete).length,
    incomplete:rows.filter(row=>!row.complete&&!row.withoutPhotos).length,
    pendingMeasures:rows.filter(row=>row.missingMeasures.length>0).length,
    withoutMeasures:rows.filter(row=>row.missingMeasures.length===3).length,
    conflicts:rows.filter(row=>row.conflict).length,restock:rows.filter(row=>row.restock.length).length},rows,
    storage:{...storageIndicator(usage,env),estimates:[estimatePhotoCatalog(rows.length,4),estimatePhotoCatalog(rows.length,5)],seedAssets:data.storage||null},
    stock:{mode:stock?.mode||'unavailable',stockAsOf:stock?.stockAsOf||null,available:stock?.mode==='live',
      stale:!!stock?.stockAsOf&&Date.now()-Date.parse(stock.stockAsOf)>30*60*1000}};
}

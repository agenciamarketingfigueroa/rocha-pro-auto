import {compareMeasures,dimensionKeys} from './scanner-vision.mjs';

export const fold=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export const partMaterial=part=>part?.spec?.material||part?.material||'';

// Ask one documented measurement at a time. A missing nominal never becomes
// evidence that a candidate differs, and no tolerance is inferred from a photo.
export function differentiatingMeasure(candidates,measured={}) {
  let best=null,score=0;
  for(const key of dimensionKeys){
    if(measured[key]!=null)continue;
    let pairs=0;
    for(let a=0;a<candidates.length;a++)for(let b=a+1;b<candidates.length;b++){
      const left=candidates[a].spec?.dimensions?.[key],right=candidates[b].spec?.dimensions?.[key];
      if(left&&right&&Number.isFinite(left.value)&&Number.isFinite(right.value)&&
        Math.abs(left.value-right.value)>(left.tolerance??0)+(right.tolerance??0)+1e-8)pairs++;
    }
    if(pairs>score){score=pairs;best=key;}
  }
  return best;
}

export function refineCandidates(candidates,{measured={},material=''}={}){
  return candidates.map(part=>({part,measures:compareMeasures(part.spec?.dimensions,measured),
    materialMissing:!!material&&!partMaterial(part)})).filter(row=>row.measures!=='different'&&
      (!material||!partMaterial(row.part)||fold(partMaterial(row.part))===fold(material)));
}

export function searchCatalog(candidates,{text='',material='',measured={},includeMissing=false}={}){
  const words=fold(text).split(/\s+/).filter(Boolean),wanted=fold(material);
  return candidates.filter(part=>{
    const haystack=fold([part.code,part.description,part.spec?.description,part.spec?.features,
      part.originalCode,part.application,part.brand,partMaterial(part),...(part.suppliers||[])].join(' '));
    if(!words.every(word=>haystack.includes(word)))return false;
    if(wanted&&!fold(partMaterial(part)).includes(wanted)&&!(includeMissing&&!partMaterial(part)))return false;
    const match=compareMeasures(part.spec?.dimensions,measured);
    return match==='compatible'||includeMissing&&match==='missing';
  });
}

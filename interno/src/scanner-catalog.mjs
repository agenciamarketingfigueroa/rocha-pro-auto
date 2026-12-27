import {compositionParts, parsePart, validCode, validItem} from './purchase-core.mjs';
export {planAssembly} from './scanner-planning.mjs';
import {kitPhotoIndex} from './kit-photos.mjs';
import {dispatchInventory} from './dispatch-tv.mjs';

export function catalogLines(composition) {
  // Split compact input only at the boundary of two explicit coded lines.
  const lines=compositionParts(composition).flatMap(line=>line.split(/\s*[/+]\s*(?=(?:PAUSE\s*:\s*)?(?:PN\s*)?[A-Z0-9._-]+(?:\s+PU)?\s*(?:\([^)]*\))?\s*:)/i));
  return lines.map(raw=>{
    const uncertain={raw,code:'',quantity:null,unit:'',supplier:''};
    if (/\bou\b/i.test(raw.replace(/\([^)]*\)/g,'')) || raw.includes('?')) return uncertain;
    const source=raw.match(/\b(PAUSE|BORRACHAS ROCHA|ROCHA|JOÃO|JOAO|ALFA)\b/i)?.[0].toUpperCase();
    const supplier=source==='ROCHA'?'BORRACHAS ROCHA':source||'';
    const normalized=raw.replace(/^PAUSE\s*:\s*/i,'').replace(/^PN\s+(?=\d)/i,'PN')
      .replace(/^(\w[\w.-]*)\s+(PU|[A-Z])(?=\s*[:(])/i,'$1$2')
      .replace(/\s+(?:-\s*)?(?:PAUSE|ROCHA)$/i,'').replace(/;\s*(?=\d+\s*(?:PAR|PC)\b)/i,': ');
    const parsed=parsePart(normalized);
    if (!parsed.code || !/\d/.test(parsed.code) || /^0+$/.test(parsed.code)) return uncertain;
    return {raw,code:parsed.code,quantity:parsed.quantity,unit:parsed.unit,supplier};
  });
}

export function readKits(html) {
  const match=html.match(/const KITS = (\[[^\n]*\]);/);
  if (!match) throw new Error('A ficha de consulta está indisponível.');
  return JSON.parse(match[1]);
}

export function scannerCatalog(html, productData={}) {
  const photos=kitPhotoIndex(html), parts=new Map(), byPart=new Map();
  const kits=readKits(html);
  for (const kit of kits) {
    const lines=catalogLines(kit.composicao);
    const record={sku:kit.codigo,name:kit.descricao || '',application:kit.aplicacao || '',
      photo:photos[kit.codigo] || null,photos:(kit.imagens||[]).filter(p=>/^private\/fotos\/[a-z0-9][a-z0-9._-]*\.webp$/i.test(p)).map(p=>'/'+p.slice(8)),lines};
    for (const code of new Set(lines.map(line=>line.code).filter(Boolean))) {
      if (!parts.has(code)) parts.set(code,{code,units:new Set(),suppliers:new Set()});
      const part=parts.get(code);
      for (const line of lines.filter(line=>line.code===code)) {
        if (line.unit) part.units.add(line.unit);
        if (line.supplier) part.suppliers.add(line.supplier);
      }
      if (!byPart.has(code)) byPart.set(code,[]);
      byPart.get(code).push(record);
    }
  }
  // Supplier descriptions are indexed by the full reference. Never pad or drop a suffix.
  for (const [code,quote] of Object.entries(productData.quotes||{})) {
    if (!validCode(code)) continue;
    if (!parts.has(code)) parts.set(code,{code,units:new Set(),suppliers:new Set()});
    const part=parts.get(code);
    part.suppliers.add('BORRACHAS ROCHA');
    part.description=quote.description;
    part.saleUnit=quote.unit;
  }
  // Full supplier references remain searchable even before a local kit uses
  // them. Importing the catalog never creates or guesses kit compositions.
  for(const item of productData.catalogParts||[]){
    const code=item.code;
    if(!validCode(code))continue;
    if(!parts.has(code))parts.set(code,{code,units:new Set(),suppliers:new Set()});
    const part=parts.get(code);
    part.suppliers.add('BORRACHAS ROCHA');
    part.description=item.description||part.description||'';
    part.application=item.application||'';
    part.material=item.material||'';
    part.brand=item.brand||'';
    part.originalCode=item.originalCode||'';
  }
  return {byPart, parts:[...parts.values()].map(p=>({...p,units:[...p.units],suppliers:[...p.suppliers]}))};
}

export function totalsForCode(lines,code) {
  const totals=new Map();
  const selected=lines.filter(p=>p.code===code);
  if(!selected.length)return null;
  for (const line of selected) {
    if (!validItem(line)) return null;
    totals.set(line.unit,(totals.get(line.unit)||0)+line.quantity);
  }
  return [...totals].map(([unit,quantity])=>({unit,quantity}));
}

export function prioritizeKits(kits,code,snapshot,turnover) {
  const balances=new Map(dispatchInventory(snapshot.stock).map(row=>[row.sku,row]));
  const ranked=kits.map(kit=>{
    const row=balances.get(kit.sku), quantity=row?.quantity??null;
    const sold=turnover?turnover.get(kit.sku)||0:null;
    const coverage=sold && quantity!==null?quantity*30/sold:null;
    let level='unknown';
    if (quantity!==null) level=quantity===0?'zero':row.state!=='ok'||(coverage!==null&&coverage<=7)?'low':'ok';
    return {...kit,used:totalsForCode(kit.lines,code),quantity,conflict:row?.conflict||false,level,sold,coverage};
  });
  const order={zero:0,low:1,ok:2,unknown:3};
  return ranked.sort((a,b)=>order[a.level]-order[b.level] || (a.coverage??Infinity)-(b.coverage??Infinity)
    || (a.quantity??Infinity)-(b.quantity??Infinity) || (b.sold??0)-(a.sold??0) || a.sku.localeCompare(b.sku));
}


// Missing dimensions are unknown fields, not assertions that every part needs
// all three measurements. The queue is a review aid, never generated evidence.
export function catalogCoverage(parts,references,byPart=new Map()) {
  const counts=new Map();
  for(const ref of references)counts.set(ref.code,(counts.get(ref.code)||0)+1);
  const rows=parts.map(part=>{
    const spec=part.spec||{},dimensions=spec.dimensions||{};
    const gaps={photo:!counts.has(part.code),dimensions:['inner','outer','length'].filter(key=>!Number.isFinite(dimensions[key]?.value)),
      material:!(spec.material||part.material),description:!(spec.description||part.description),originalCode:!part.originalCode};
    const searchText=[part.code,spec.description,part.description,spec.material,part.material,part.application,part.brand,part.originalCode,
      spec.features,spec.supplier,...(part.suppliers||[]),...Object.values(dimensions).map(d=>d.value)].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR');
    return {...part,referenceCount:counts.get(part.code)||0,kitCount:(byPart.get(part.code)||[]).length,gaps,searchText};
  });
  return {parts:rows,coverage:{codes:rows.length,references:references.length,withPhoto:rows.filter(p=>!p.gaps.photo).length,
    withoutPhoto:rows.filter(p=>p.gaps.photo).length,withoutMeasures:rows.filter(p=>p.gaps.dimensions.length===3).length,
    withoutMaterial:rows.filter(p=>p.gaps.material).length,withoutDescription:rows.filter(p=>p.gaps.description).length,
    withoutOriginalCode:rows.filter(p=>p.gaps.originalCode).length}};
}

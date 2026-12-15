// Extract only photo paths from the existing authenticated kit catalog.
// Never infer a match from a title or partial SKU, and avoid ambiguous folders.
export function kitPhotoIndex(html) {
  const match=typeof html==='string'&&html.match(/const KITS = (.*);/);
  if(!match)return {};
  try {
    const kits=JSON.parse(match[1]);if(!Array.isArray(kits))return {};
    const result=Object.create(null),seen=new Set(),duplicates=new Set();
    for(const kit of kits) {
      const sku=typeof kit.codigo==='string'?kit.codigo.trim().toUpperCase():'';
      if(!/^KIT[0-9A-Z-]+$/.test(sku))continue;
      if(seen.has(sku)){delete result[sku];duplicates.add(sku);continue;}
      seen.add(sku);
      if(!Array.isArray(kit.pastas_fotos)||kit.pastas_fotos.length!==1||!Array.isArray(kit.imagens))continue;
      const image=kit.imagens.find(path=>typeof path==='string'&&/^private\/fotos\/[a-z0-9][a-z0-9._-]*\.webp$/i.test(path));
      if(image)result[sku]='/fotos/'+image.slice('private/fotos/'.length);
    }
    return result;
  }catch{return {};}
}

export async function selectedKitPhotos(env,data) {
  try {
    const response=await env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/expedicao.html'));
    if(!response.ok)return {};
    const all=kitPhotoIndex(await response.text());
    const skus=new Set([...(data.orders||[]).flatMap(order=>(order.items||[]).map(item=>item.sku)),...(data.stock||[]).map(item=>item.sku)].filter(s=>typeof s==='string').map(s=>s.trim().toUpperCase()));
    return Object.fromEntries([...skus].filter(sku=>Object.hasOwn(all,sku)).map(sku=>[sku,all[sku]]));
  }catch{return {};}
}

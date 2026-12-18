export function normalizeStockBatch(records,observedAt) {
  if(!Array.isArray(records)||!records.length||records.length>5000||typeof observedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(observedAt)||!Number.isFinite(Date.parse(observedAt))||new Date(observedAt).toISOString()!==observedAt.replace(/Z$/,observedAt.includes('.')?'Z':'.000Z'))throw new Error('INVALID_BATCH');
  const seen=new Set();
  const rows=records.map(r=>{
    const expected='components,listing_id,product,quantity,sku,status,variation_id';
    const keys=r&&Object.keys(r).filter(k=>k!=='user_product_id').sort().join(',');
    if(!r||keys!==expected||typeof r.listing_id!=='string'||!/^MLB\d+$/.test(r.listing_id)||!(r.variation_id===null||typeof r.variation_id==='string'&&/^\d{1,40}$/.test(r.variation_id))||typeof r.sku!=='string'||!r.sku.trim()||r.sku.length>120||typeof r.product!=='string'||!r.product.trim()||r.product.length>300||!(r.quantity===null||Number.isSafeInteger(r.quantity)&&r.quantity>=0&&r.quantity<=999999999)||!['active','paused','closed','unknown'].includes(r.status))throw new Error('INVALID_STOCK');
    if(Object.hasOwn(r,'user_product_id')&&r.user_product_id!==null&&!(typeof r.user_product_id==='string'&&/^MLBU\d{1,10}$/.test(r.user_product_id)))throw new Error('INVALID_USER_PRODUCT');
    const key=JSON.stringify([r.listing_id,r.variation_id]);if(seen.has(key))throw new Error('DUPLICATE_LISTING');seen.add(key);
    if(r.components!==null && (!Array.isArray(r.components)||r.components.length>100||r.components.some(p=>!p||Object.keys(p).sort().join(',')!=='code,name,quantity'||typeof p.code!=='string'||!p.code.trim()||p.code.length>120||typeof p.name!=='string'||!p.name.trim()||p.name.length>300||!Number.isSafeInteger(p.quantity)||p.quantity<1||p.quantity>999999)))throw new Error('INVALID_COMPONENT');
    return {listing_id:r.listing_id,variation_id:r.variation_id,sku:r.sku.trim(),product:r.product.trim(),quantity:r.quantity,status:r.status,components:r.components,...(Object.hasOwn(r,'user_product_id')?{user_product_id:r.user_product_id}:{})};
  }).sort((a,b)=>JSON.stringify([a.listing_id,a.variation_id]).localeCompare(JSON.stringify([b.listing_id,b.variation_id]),'en'));
  return {version:1,source:'mercado_livre',observed_at:new Date(observedAt).toISOString(),rows};
}

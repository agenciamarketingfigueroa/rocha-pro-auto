import {supabaseRpc} from './supabase-server.mjs';

// Read stock independently: the dispatch display never queries sales or amounts.
export async function supabaseStockData(env, fetcher=fetch) {
  if(!env.SUPABASE_URL||!env.SUPABASE_API_KEY||!env.SUPABASE_READER_TOKEN)
    return {mode:'disconnected',stock:null,stockAsOf:null,message:'Aguardando configuração do estoque.'};
  try {
    const snapshot=await supabaseRpc(env,env.AUTH_SESSION_STORE==='durable'?'rocha_authenticated_stock_snapshot':'rocha_stock_snapshot',{},env.SUPABASE_READER_TOKEN,fetcher);
    if(snapshot.as_of===null&&snapshot.rows===null)return {mode:'disconnected',stock:null,stockAsOf:null,message:'Estoque ainda não sincronizado.'};
    if(!Array.isArray(snapshot.rows)||!snapshot.as_of||!Number.isFinite(Date.parse(snapshot.as_of)))throw new Error('INVALID_STOCK');
    const stock=snapshot.rows.map(r=>{
      if(!/^MLB\d+$/.test(r.listing_id)||!(r.variation_id===null||typeof r.variation_id==='string'&&/^\d+$/.test(r.variation_id))||typeof r.sku!=='string'||!r.sku||typeof r.product!=='string'||!r.product||!(r.quantity===null||Number.isSafeInteger(r.quantity)&&r.quantity>=0)||!['active','paused','closed','unknown'].includes(r.status)||!(r.components===null||Array.isArray(r.components)&&r.components.every(p=>typeof p.code==='string'&&typeof p.name==='string'&&Number.isSafeInteger(p.quantity)&&p.quantity>0)))throw new Error('INVALID_STOCK');
      if(r.user_product_id!==undefined&&r.user_product_id!==null&&!(typeof r.user_product_id==='string'&&/^MLBU\d{1,10}$/.test(r.user_product_id)))throw new Error('INVALID_STOCK');
      return {key:`${r.listing_id}:${r.variation_id??''}`,id:r.listing_id,variation:r.variation_id,userProduct:r.user_product_id??null,sku:r.sku,title:r.product,quantity:r.quantity,status:r.status,components:r.components};
    });
    return {mode:'live',stock,stockAsOf:snapshot.as_of};
  }catch{return {mode:'error',stock:null,stockAsOf:null,message:'Estoque temporariamente indisponível.'};}
}

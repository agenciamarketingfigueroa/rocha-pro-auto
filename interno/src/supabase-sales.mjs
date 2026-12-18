import {dayInSaoPaulo} from './sales-core.mjs';
import {supabaseRpc} from './supabase-server.mjs';
import {destinationState} from './sales-import.mjs';

export async function supabaseSalesData(env, fetcher = fetch) {
  if (!env.SUPABASE_URL || !env.SUPABASE_API_KEY || !env.SUPABASE_READER_TOKEN) return {mode:'disconnected',message:'A fonte privada de vendas ainda não foi configurada.',orders:null,stock:null,asOf:null};
  try {
    const end = dayInSaoPaulo();
    const result = await supabaseRpc(env,env.AUTH_SESSION_STORE==='durable'?'rocha_authenticated_sales_snapshot':'rocha_sales_snapshot',{p_start:null,p_end:end},env.SUPABASE_READER_TOKEN,fetcher);
    // An empty database is distinct from an empty period: the former has no
    // observation timestamp and must not be presented as zero sales or as a
    // temporary failure. A timestamped snapshot with no rows is a valid period.
    if (result && result.as_of === null && Array.isArray(result.rows) && result.rows.length === 0) return {mode:'disconnected',message:'A fonte de vendas está conectada, mas ainda não recebeu uma carga de dados. Importe uma base de vendas validada para preencher o painel.',orders:null,stock:null,asOf:null};
    if (!result || !Array.isArray(result.rows) || !result.as_of || !Number.isFinite(Date.parse(result.as_of))) throw new Error('INVALID');
    const orders = result.rows.map(row => {
      if (typeof row.order_id !== 'string' || typeof row.line_id !== 'string' || typeof row.sku !== 'string' || typeof row.product !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.sale_day) || !Number.isFinite(Date.parse(row.sale_day)) || new Date(row.sale_day).toISOString().slice(0,10)!==row.sale_day || row.sale_day > end || !Number.isSafeInteger(row.quantity) || row.quantity < 1 || !['paid','cancelled','returned','refunded','pending'].includes(row.status)) throw new Error('INVALID');
      const amounts = {};
      for (const field of ['gross','fee','seller_shipping','net']) {
        const value = row[field];
        if (value !== null && (typeof value !== 'string' || !/^-?\d{1,12}\.\d{2}$/.test(value))) throw new Error('INVALID');
        amounts[field] = value;
      }
      // One order may contain several lines. Shared calculators deduplicate orders
      // and aggregate exact decimal strings with integer cents.
      const uf=destinationState(row.destination_state);
      return {id:row.order_id,day:row.sale_day,status:row.status,currency:'BRL',destinationState:uf,gross:amounts.gross,fee:amounts.fee,sellerShipping:amounts.seller_shipping,net:amounts.net,
        items:[{id:row.sku,sku:row.sku,title:row.product,quantity:row.quantity,gross:amounts.gross}]};
    });
    const operationStart=orders.reduce((first,row)=>row.day<first?row.day:first,end);
    const start=operationStart;
    let stock=null,stockAsOf=null,stockError='';
    try {
      const snapshot=await supabaseRpc(env,env.AUTH_SESSION_STORE==='durable'?'rocha_authenticated_stock_snapshot':'rocha_stock_snapshot',{},env.SUPABASE_READER_TOKEN,fetcher);
      if(snapshot.as_of===null && snapshot.rows===null) stockError='Estoque ainda não sincronizado.';
      else {
        if(!Array.isArray(snapshot.rows)||!snapshot.as_of||!Number.isFinite(Date.parse(snapshot.as_of)))throw new Error('INVALID_STOCK');
        stock=snapshot.rows.map(r=>{
          if(!/^MLB\d+$/.test(r.listing_id)||!(r.variation_id===null||typeof r.variation_id==='string'&&/^\d+$/.test(r.variation_id))||typeof r.sku!=='string'||!r.sku||typeof r.product!=='string'||!r.product||!(r.quantity===null||Number.isSafeInteger(r.quantity)&&r.quantity>=0)||!['active','paused','closed','unknown'].includes(r.status)||!(r.components===null||Array.isArray(r.components)&&r.components.every(p=>typeof p.code==='string'&&typeof p.name==='string'&&Number.isSafeInteger(p.quantity)&&p.quantity>0)))throw new Error('INVALID_STOCK');
          if(r.user_product_id!==undefined&&r.user_product_id!==null&&!(typeof r.user_product_id==='string'&&/^MLBU\d{1,10}$/.test(r.user_product_id)))throw new Error('INVALID_STOCK');
          return {key:`${r.listing_id}:${r.variation_id??''}`,id:r.listing_id,variation:r.variation_id,userProduct:r.user_product_id??null,sku:r.sku,title:r.product,quantity:r.quantity,status:r.status,components:r.components};
        });
        stockAsOf=snapshot.as_of;
      }
    }catch {stock=null;stockError='Estoque temporariamente indisponível.';}
    return {mode:'live',source:'supabase',account:'RochaPro · fonte privada',asOf:result.as_of,queriedAt:new Date().toISOString(),start,operationStart,end,orders,stock,stockAsOf,stockError,financial:true};
  } catch {
    return {mode:'error',message:'Não foi possível atualizar a fonte privada. Os últimos dados válidos permanecem na tela.',orders:null,stock:null,asOf:null};
  }
}

import {supabaseRpc} from './supabase-server.mjs';
import {getSupabaseToken} from './supabase-session.mjs';
import {dayInSaoPaulo,shiftDay} from './sales-core.mjs';
import {supabaseStockData} from './stock-data.mjs';
import {boundedScannerRead} from './scanner-read.mjs';

async function turnover(env) {
  if (env.SALES_SOURCE!=='supabase' || !env.SUPABASE_READER_TOKEN) return null;
  try {
    const end=dayInSaoPaulo(), start=shiftDay(end,-29);
    const snapshot=await supabaseRpc(env,env.AUTH_SESSION_STORE==='durable'?'rocha_authenticated_sales_snapshot':'rocha_sales_snapshot',
      {p_start:start,p_end:end},env.SUPABASE_READER_TOKEN);
    if (!Number.isFinite(Date.parse(snapshot.as_of)) || !Array.isArray(snapshot.rows)) return null;
    const sold=new Map();
    for (const row of snapshot.rows) {
      if (row.status!=='paid' || row.sale_day<start || row.sale_day>end) continue;
      if (typeof row.sku!=='string' || !Number.isSafeInteger(row.quantity) || row.quantity<1) return null;
      const code=row.sku.trim().toUpperCase();
      sold.set(code,(sold.get(code)||0)+row.quantity);
    }
    return sold;
  } catch { return null; }
}

export async function scannerStock(env,identity,{timeoutMs=10000,stockRead=supabaseStockData,turnoverRead=turnover}={}) {
  let stock={mode:'error',stock:null,stockAsOf:null,message:'Estoque temporariamente indisponível. Atualize o saldo para tentar novamente.'},sold=null;
  await boundedScannerRead(async()=>{
    if (env.SALES_SOURCE==='supabase' && env.AUTH_SESSION_STORE==='durable') {
      env={...env,SUPABASE_READER_TOKEN:await getSupabaseToken(env,identity.sid,identity.sub)};
    }
    await Promise.all([stockRead(env).then(value=>{stock=value;}),turnoverRead(env).then(value=>{sold=value;})]);
  },timeoutMs,null);
  // Turnover is optional. A slow sales read must not discard a stock snapshot
  // that completed in time. No reply object is mutated after this return.
  return [stock,sold];
}

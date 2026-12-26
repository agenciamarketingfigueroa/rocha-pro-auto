import {supabaseRpc} from './supabase-server.mjs';
import {getSupabaseToken} from './supabase-session.mjs';
import {dayInSaoPaulo,shiftDay} from './sales-core.mjs';
import {supabaseStockData} from './stock-data.mjs';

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

export async function scannerStock(env,identity) {
  if (env.SALES_SOURCE==='supabase' && env.AUTH_SESSION_STORE==='durable') {
    try { env={...env,SUPABASE_READER_TOKEN:await getSupabaseToken(env,identity.sid,identity.sub)}; }
    catch { return [{mode:'error',stock:null,stockAsOf:null},null]; }
  }
  return Promise.all([supabaseStockData(env),turnover(env)]);
}

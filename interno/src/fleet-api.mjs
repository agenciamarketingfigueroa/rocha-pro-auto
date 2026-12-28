import {supabaseRpc} from './supabase-server.mjs';
import {fleetUfs} from './fleet-domain.mjs';

// Only aggregates from a published import reach the browser. Sales and stock
// retain their own endpoint, availability and update times.
export async function fleetResponse(env, params, headers, fetcher = fetch) {
  const json = (value, status = 200) => Response.json(value, {status, headers});
  const model = params.get('model') || null;
  const uf = params.get('uf') || null;
  if ((model && (model.length > 180 || model.trim() !== model)) || (uf && !fleetUfs.includes(uf))) {
    return json({error:'Filtro de frota inválido.'}, 400);
  }
  if (env.SALES_SOURCE !== 'supabase' || !env.SUPABASE_READER_TOKEN) return json({state:'pending'});
  const rpc = env.AUTH_SESSION_STORE === 'durable' ? 'rocha_authenticated_fleet_snapshot' : 'rocha_fleet_snapshot';
  try {
    const snapshot = await supabaseRpc(env, rpc, {p_model:model, p_uf:uf}, env.SUPABASE_READER_TOKEN, fetcher);
    if (snapshot?.version === null) return json({state:'pending'});
    if (!snapshot?.version || !/^\d{4}-(0[1-9]|1[0-2])$/.test(snapshot.reference_month) ||
        !Number.isFinite(Date.parse(snapshot.as_of)) || typeof snapshot.source !== 'string' ||
        !['models','states','cities','available_models','available_ufs'].every(key => Array.isArray(snapshot[key]))) {
      throw new Error('INVALID_FLEET_SNAPSHOT');
    }
    return json({state:'ready', snapshot});
  } catch {
    return json({state:'error', message:'Não foi possível consultar a frota.'}, 503);
  }
}

import {dayInSaoPaulo,shiftDay} from './sales-core.mjs';
import {rochaOnly} from './sales-scope.mjs';
import {connectedAccessToken} from './meli-oauth.mjs';
import {supabaseSalesData} from './supabase-sales.mjs';
import {supabaseStockData} from './stock-data.mjs';

// Read-only first connection. No credentials or buyer data are returned to the browser.
const snapshots = new Map();
const pending = new Map();
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

async function getMeli(path, token, fetcher) {
  const response = await fetcher(`https://api.mercadolibre.com${path}`,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'MELI_AUTH' : 'MELI_UNAVAILABLE');
  return response.json();
}

async function readOrders(seller, token, end, fetcher) {
  const orders = new Map();
  let total = Infinity;
  for (let offset=0;offset<total;offset+=50) {
    // Refuse truncated reports rather than displaying a partial total as complete.
    if (offset >= 10000) throw new Error('MELI_VOLUME');
    const params = new URLSearchParams({seller:String(seller),limit:'50',offset:String(offset),'order.date_created.from':`${shiftDay(end,-59)}T00:00:00.000-03:00`,'order.date_created.to':`${shiftDay(end,1)}T00:00:00.000-03:00`});
    const page = await getMeli(`/orders/search?${params}`,token,fetcher);
    if (!Array.isArray(page.results) || !Number.isSafeInteger(page.paging?.total)) throw new Error('MELI_INVALID_DATA');
    total = page.paging.total;
    if (!page.results.length && offset<total) throw new Error('MELI_INVALID_DATA');
    for(const row of page.results) {
      if (String(row.seller?.id) !== String(seller) || !row.id || !Array.isArray(row.order_items) || !row.date_created || !Number.isFinite(Date.parse(row.date_created))) throw new Error('MELI_INVALID_DATA');
      if (number(row.total_amount)===null || !row.currency_id) throw new Error('MELI_INVALID_DATA');
      const items = row.order_items.map(item => {
        if (!item.item?.id || number(item.quantity)===null || number(item.unit_price)===null) throw new Error('MELI_INVALID_DATA');
        return {id:item.item.id,variation:item.item.variation_id ?? null,sku:item.item.seller_sku || item.item.seller_custom_field || '',title:item.item.title || item.item.id,quantity:item.quantity,unitPrice:item.unit_price};
      });
      orders.set(String(row.id),{id:String(row.id),day:dayInSaoPaulo(row.date_created),status:row.status,currency:row.currency_id,gross:row.total_amount,items});
    }
  }
  if (orders.size !== total) throw new Error('MELI_INVALID_DATA');
  return [...orders.values()];
}

async function readStock(seller, token, fetcher) {
  const ids = new Set();
  let scroll;
  let expectedTotal;
  for (let index=0;index<100;index++) {
    const params = new URLSearchParams({search_type:'scan',limit:'100'});
    if (scroll) params.set('scroll_id',scroll);
    const page = await getMeli(`/users/${seller}/items/search?${params}`,token,fetcher);
    if (!Array.isArray(page.results)) throw new Error('MELI_INVALID_DATA');
    if (Number.isSafeInteger(page.paging?.total)) expectedTotal=page.paging.total;
    if (!page.results.length) break;
    const before=ids.size;
    for (const id of page.results) {if(!/^MLB\d+$/.test(id)) throw new Error('MELI_INVALID_DATA');ids.add(id);}
    if (ids.size===before) throw new Error('MELI_INVALID_DATA');
    scroll = page.scroll_id;
    if (!scroll && ids.size < page.paging?.total) throw new Error('MELI_INVALID_DATA');
    if (!scroll) break;
    if (index===99) throw new Error('MELI_VOLUME');
  }
  if (expectedTotal !== undefined && ids.size !== expectedTotal) throw new Error('MELI_INVALID_DATA');
  const stock=[];
  const list=[...ids];
  for(let index=0;index<list.length;index+=20) {
    const batch=list.slice(index,index+20);
    const response=await getMeli(`/items/bulk?${new URLSearchParams({ids:batch.join(',')})}`,token,fetcher);
    if(!Array.isArray(response) || response.length!==batch.length) throw new Error('MELI_INVALID_DATA');
    const found=new Set();
    for(const result of response) {
      const item=result.body;
      if(result.status_code!==200 || !item || !batch.includes(item.id) || String(item.seller_id)!==String(seller) || found.has(item.id)) throw new Error('MELI_INVALID_DATA');
      found.add(item.id);
      const brand=item.attributes?.find(attribute=>attribute.id==='BRAND')?.value_name || '';
      if(item.variations?.length) {
        for(const variation of item.variations) stock.push({key:`${item.id}:${variation.id}`,id:item.id,variation:variation.id,brand,baseTitle:item.title,sku:variation.seller_custom_field || variation.attributes?.find(a=>a.id==='SELLER_SKU')?.value_name || '',title:[item.title,...(variation.attribute_combinations||[]).map(a=>a.value_name)].filter(Boolean).join(' · '),quantity:number(variation.available_quantity),status:item.status});
      } else {
        stock.push({key:`${item.id}:`,id:item.id,brand,sku:item.seller_custom_field || item.attributes?.find(a=>a.id==='SELLER_SKU')?.value_name || '',title:item.title || item.id,quantity:number(item.available_quantity),status:item.status});
      }
    }
  }
  return stock;
}

export async function stockData(env, fetcher = fetch) {
  if(env.SALES_SOURCE==='supabase')return supabaseStockData(env,fetcher);
  try {
    const token=await connectedAccessToken(env);
    if(!token)return {mode:'disconnected',stock:null,stockAsOf:null,message:'Aguardando conexão do estoque.'};
    const user=await getMeli('/users/me',token,fetcher);
    if(!Number.isSafeInteger(user.id)||user.site_id!=='MLB')throw new Error('MELI_ACCOUNT');
    const {stock}=rochaOnly([],await readStock(user.id,token,fetcher));
    return {mode:'live',stock,stockAsOf:new Date().toISOString()};
  }catch{return {mode:'error',stock:null,stockAsOf:null,message:'Estoque temporariamente indisponível.'};}
}

export async function salesData(env, fetcher = fetch) {
  if (env.SALES_SOURCE === 'supabase') return supabaseSalesData(env,fetcher);
  let token;
  try {token=await connectedAccessToken(env);}
  catch(error) {return {mode:'error',message:error.message==='MELI_AUTH'?'A conta precisa ser autorizada novamente. Abra a página de conexão do Mercado Livre.':'Não foi possível verificar a conexão. Tente novamente.',orders:null,stock:null,financial:null,asOf:null};}
  if (!token) return {mode:'disconnected',message:'Autorize a conta vendedora para acompanhar os dados reais.',orders:null,stock:null,financial:null,asOf:null};
  const end=dayInSaoPaulo();
  const key=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
  const cacheKey=Array.from(new Uint8Array(key),n=>n.toString(16).padStart(2,'0')).join('');
  const cached=snapshots.get(cacheKey);
  if(cached && Date.now()-cached.saved<60000 && cached.data.end===end) return cached.data;
  if(pending.has(cacheKey)) return pending.get(cacheKey);
  const work=(async()=>{
    try {
      const user=await getMeli('/users/me',token,fetcher);
      if(!Number.isSafeInteger(user.id) || user.site_id!=='MLB') throw new Error('MELI_ACCOUNT');
      const [orders,stock]=await Promise.all([readOrders(user.id,token,end,fetcher),readStock(user.id,token,fetcher)]);
      const scoped=rochaOnly(orders,stock);
      if(!scoped.stock.length && !scoped.orders.length && (stock.length || orders.length)) throw new Error('MELI_SCOPE');
      const data={mode:'live',account:user.nickname || 'Conta Mercado Livre',asOf:new Date().toISOString(),start:shiftDay(end,-59),end,...scoped,financial:null};
      // Bound per-isolate memory when credentials are rotated.
      snapshots.clear();snapshots.set(cacheKey,{data,saved:Date.now()});
      return data;
    } catch(error) {
      const code=error.message;
      return {mode:'error',message:code==='MELI_AUTH'?'A autorização expirou ou não permite esta consulta. Reconecte a conta.':code==='MELI_ACCOUNT'?'Conecte uma conta vendedora do Mercado Livre Brasil.':code==='MELI_SCOPE'?'Nenhum produto da linha RochaPro foi identificado. Confira os vínculos dos anúncios com o catálogo antes de exibir os totais.':code==='MELI_VOLUME'?'O volume exige sincronização em lotes. Nenhum total parcial foi publicado.':'Não foi possível concluir a atualização. Tente novamente.',orders:null,stock:null,financial:null,asOf:null};
    } finally { pending.delete(cacheKey); }
  })();
  pending.set(cacheKey,work);
  return work;
}

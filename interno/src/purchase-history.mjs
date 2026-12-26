import {restorePurchaseDraft,validItem,purchaseAdjustments} from './purchase-core.mjs';
import {limitedJson} from './scanner-api-body.mjs';

const supplier='Borrachas Rocha'; // The existing WhatsApp action has a single fixed recipient.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function sentSnapshot(body) {
  if (body?.confirmed!==true || !uuid.test(body.id)) throw Error('Confirme o envio.');
  const draft=restorePurchaseDraft(body.draft);
  if (!draft.order.length || !draft.order.every(validItem)) throw Error('Pedido incompleto.');
  const adjusted=new Set(purchaseAdjustments(draft.order,draft.sources).map(p=>p.code+':'+p.unit));
  const links=new Map(draft.order.map(p=>[p.code,new Set()]));
  for (const s of draft.sources) {
    if (s.kind!=='kit'||s.adjusted||draft.untracked||s.parts.some(p=>adjusted.has(p.code+':'+p.unit)))continue;
    for (const p of s.parts) {
      links.get(p.code)?.add(s.codigo);
    }
  }
  return {id:body.id,date:draft.date,supplier,draft,links:[...links].map(([code,kits])=>({code,kits:[...kits]}))};
}

export class PurchaseHistory {
  constructor(ctx) {
    this.storage=ctx.storage;this.sql=ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS sent_orders (id TEXT PRIMARY KEY, day TEXT NOT NULL, confirmed_at TEXT NOT NULL, snapshot TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS order_parts (code TEXT NOT NULL, order_id TEXT NOT NULL, kits TEXT NOT NULL, PRIMARY KEY(code,order_id))');
  }
  async fetch(request) {
    const url=new URL(request.url);
    if(request.method==='POST') {
      const value=await request.json(), snapshot=JSON.stringify(value.draft);
      return this.storage.transactionSync(()=>{
        const [old]=this.sql.exec('SELECT snapshot FROM sent_orders WHERE id=?',value.id).toArray();
        if(old)return Response.json({ok:old.snapshot===snapshot},{status:old.snapshot===snapshot?200:409});
        this.sql.exec('INSERT INTO sent_orders VALUES(?,?,?,?)',value.id,value.date,new Date().toISOString(),snapshot);
        for(const row of value.links)this.sql.exec('INSERT INTO order_parts VALUES(?,?,?)',row.code,value.id,JSON.stringify(row.kits));
        return Response.json({ok:true},{status:201});
      });
    }
    if(url.searchParams.has('code')){
      const rows=this.sql.exec('SELECT o.id,o.day AS date,p.kits FROM order_parts p JOIN sent_orders o ON p.order_id=o.id WHERE p.code=? ORDER BY o.day DESC,o.confirmed_at DESC',url.searchParams.get('code')).toArray();
      return Response.json(rows.map(row=>({...row,kits:JSON.parse(row.kits),supplier})));
    }
    const offset=Number(url.searchParams.get('offset')||0);
    const rows=this.sql.exec('SELECT id,day AS date,confirmed_at,snapshot FROM sent_orders ORDER BY confirmed_at DESC,id LIMIT 21 OFFSET ?',offset).toArray();
    return Response.json({more:rows.length>20,orders:rows.slice(0,20).map(row=>({id:row.id,date:row.date,confirmedAt:row.confirmed_at,draft:JSON.parse(row.snapshot),supplier}))});
  }
}
const object=env=>env.PURCHASE_HISTORY.get(env.PURCHASE_HISTORY.idFromName('pedidos-enviados'));
export async function purchasesForPart(env,code) {
  try{
    const response=await object(env).fetch(new Request('https://orders.internal/?code='+encodeURIComponent(code)));
    if(!response.ok)throw Error();
    return {purchases:await response.json(),historyAvailable:true};
  }catch{return {purchases:[],historyAvailable:false};}
}
export async function purchaseHistoryApi(request,env,identity,headers,sameOrigin) {
  const reply=(data,status)=>new Response(JSON.stringify(data),{status,headers:headers('application/json; charset=utf-8')});
  if(!identity)return reply({error:'Entre novamente.'},401);
  let internal;
  if(request.method==='POST'){
    if(request.headers.get('Origin')!==new URL(request.url).origin||!sameOrigin(request))return reply({error:'Origem inválida.'},403);
    try{const snap=sentSnapshot(await limitedJson(request));internal=new Request('https://orders.internal/',{method:'POST',body:JSON.stringify(snap)});}
    catch{return reply({error:'Confira os dados e confirme o envio ao fornecedor.'},400);}
  }else if(request.method==='GET'){
    const offset=Number(new URL(request.url).searchParams.get('offset')||0);
    if(!Number.isSafeInteger(offset)||offset<0)return reply({error:'Página inválida.'},400);
    internal=new Request('https://orders.internal/?offset='+offset);
  }else return reply({error:'Método não permitido.'},405);
  try{
    const response=await object(env).fetch(internal);
    return reply(await response.json(),response.status);
  }catch{return reply({error:'Histórico indisponível. Tente novamente com o mesmo pedido.'},503);}
}

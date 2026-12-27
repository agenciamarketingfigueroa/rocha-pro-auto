import {validEmbedding} from './scanner-vision.mjs';
import {limitedJson} from './scanner-api-body.mjs';
import {purchasesForPart} from './purchase-history.mjs';
import {scannerCatalog,prioritizeKits,catalogCoverage} from './scanner-catalog.mjs';
import {scannerStock} from './scanner-stock.mjs';
import {boundedScannerRead} from './scanner-read.mjs';
import {referenceId,validVector,validSpecs,mergedReferences} from './scanner-store.mjs';

const asset=(env,path)=>env.PRIVATE_ASSETS.fetch(new Request('https://assets.internal/'+path));
const store=env=>{
  if (!env.SCANNER_REFERENCES) return null;
  return env.SCANNER_REFERENCES.get(env.SCANNER_REFERENCES.idFromName('catalogo'));
};
async function registry(stub) {
  if (!stub) return null;
  try {
    return await boundedScannerRead(async()=>{
      const response=await stub.fetch(new Request('https://scanner.internal/registry'));
      return response.ok?await response.json():null;
    });
  } catch {}
  return null;
}
async function readCatalog(env) {
  return boundedScannerRead(async()=>{
    const [source,index]=await Promise.all([asset(env,'expedicao.html'),asset(env,'scanner-index.json')]);
    if (!source.ok || !index.ok) throw Error('CATALOG_UNAVAILABLE');
    const [data,html]=await Promise.all([index.json(),source.text()]);
    return {data,...scannerCatalog(html,data)};
  });
}
export async function scannerApi(request,env,identity,headers,sameOrigin) {
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:headers('application/json; charset=utf-8')});
  if (!identity) return json({error:'Sessão expirada. Entre novamente.'},401);
  const url=new URL(request.url), path=url.pathname.slice('/api/scanner/'.length);
  const edit=path==='referencias' || path==='ficha';
  if (request.method!==(edit?'POST':'GET')) return json({error:'Método não permitido.'},405);
  if (edit && (identity.role!=='admin' || request.headers.get('Origin')!==url.origin || !sameOrigin(request)))
    return json({error:'A validação requer acesso de administrador pela área interna.'},403);
  try {
    if (path.startsWith('fotos/')) {
      const id=path.slice(6),stub=store(env);
      if(!referenceId.test(id))return json({error:'Foto indisponível.'},404);
      if(!stub)return json({error:'Base de referências indisponível.'},503);
      let image=await boundedScannerRead(()=>stub.fetch(new Request('https://scanner.internal/image?id='+id)));
      if(image.status===204 && id.startsWith('seed-'))image=await boundedScannerRead(()=>asset(env,'scanner-fotos/'+id+'.jpg'));
      if(!image.ok)return json({error:'Foto indisponível.'},image.status===404?404:503);
      return new Response(image.body,{headers:headers('image/jpeg')});
    }
    const {data,parts,byPart}=await readCatalog(env);
    const codes=new Set(parts.map(part=>part.code));
    if(path==='origens'){
      if(identity.role!=='admin')return json({error:'Acesso restrito.'},403);
      const code=url.searchParams.get('codigo');
      return json({kits:(byPart.get(code)||[]).filter(k=>k.photos.length).map(({sku,photos})=>({sku,photos}))});
    }
    if (path==='kits') {
      const code=url.searchParams.get('codigo');
      if (!codes.has(code)) return json({error:'Código ausente no catálogo.'},404);
      if(url.searchParams.get('resumo')==='1')
        return json({kits:(byPart.get(code)||[]).map(({sku,name})=>({sku,name}))});
      const [[stock,sold],history]=await Promise.all([scannerStock(env,identity),
        boundedScannerRead(()=>purchasesForPart(env,code),10000,{purchases:[],historyAvailable:false})]);
      return json({...history,kits:prioritizeKits(byPart.get(code)||[],code,stock,sold),mode:stock.mode,stockAsOf:stock.stockAsOf,stockMessage:stock.message||'',
        stale:!!stock.stockAsOf && Date.now()-Date.parse(stock.stockAsOf)>30*60*1000});
    }
    const stub=store(env), records=await registry(stub);
    const refs=records?mergedReferences(data.references||[],records,codes):[];
    if (path==='catalogo') {
      const specs=new Map(Object.entries(data.specs||{}));
      for (const row of records||[]) if (row.kind==='spec') {
        const {reviewer,kind,...spec}=row;specs.set(row.code,spec);
      }
      const enriched=catalogCoverage(parts.map(part=>({...part,spec:specs.get(part.code)||{},
        variants:(data.families||[]).find(f=>f.includes(part.code))?.filter(c=>c!==part.code&&codes.has(c))||[]})),refs,byPart);
      return json({available:records!==null,neural:data.neural===true,...enriched,
        references:refs.map(({id,code,vector,embedding,objectEmbedding,proof,revision,sharedCodes})=>({id,code,vector,embedding,objectEmbedding:objectEmbedding||null,proof,revision,...(sharedCodes?.length?{sharedCodes}:{})}))});
    }
    if (!records) return json({error:'Base de referências indisponível.'},503);
    if (!edit) return json({error:'Não encontrado.'},404);
    const body=await limitedJson(request);
    if (!body || !codes.has(body.code) || body.verified!==true || !Number.isSafeInteger(body.revision)||body.revision<0 ||
      typeof body.proof!=='string'||body.proof.trim().length<3||body.proof.length>200)
      return json({error:'Confira o código, a origem da validação e a revisão.'},400);
    const common={code:body.code,proof:body.proof.trim(),reviewer:identity.sub||'admin'};
    let key,entry,photo=null;
    if (path==='ficha') {
      if (!validSpecs(body.spec)) return json({error:'Confira as medidas e tolerâncias em milímetros.'},400);
      const {description='',supplier='',material='',features='',dimensions}=body.spec;
      key='spec:'+body.code;
      entry={kind:'spec',...common,description,supplier,material,features,dimensions};
    } else {
      const old=refs.find(ref=>ref.id===body.id);
      if (!referenceId.test(body.id)||typeof body.active!=='boolean' || (!old && (body.id.startsWith('seed-')||!body.active)) ||
          (!old && (!(validVector(body.vector)||body.vector==null&&validEmbedding(body.embedding))||typeof body.photo!=='string'||(body.embedding!=null&&!validEmbedding(body.embedding))||(body.objectEmbedding!=null&&!validEmbedding(body.objectEmbedding)))) || (old && body.photo!=null))
        return json({error:'Referência inválida. Selecione a foto e confira a associação.'},400);
      if (!old) photo=body.photo;
      key='ref:'+body.id;
      entry={kind:'ref',...common,id:body.id,active:body.active,vector:old?old.vector??null:body.vector??null,embedding:old?.embedding??body.embedding??null,
        objectEmbedding:old?(old.objectEmbedding??null):(body.objectEmbedding??null)};
    }
    const result=await stub.fetch(new Request('https://scanner.internal/save',{method:'POST',body:JSON.stringify({key,entry,base:body.revision,photo})}));
    return json(await result.json(),result.status);
  } catch { return json({error:'Não foi possível carregar os dados do scanner. Tente novamente.'},503); }
}

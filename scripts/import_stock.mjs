import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {normalizeStockBatch} from '../interno/src/stock-import.mjs';
import {supabaseRpc} from '../interno/src/supabase-server.mjs';

export async function importStock(input,{observedAt,apply=false},env={},fetcher=fetch) {
  const batch=normalizeStockBatch(JSON.parse(input),observedAt);
  if(!apply)return {mode:'dry-run',rows:batch.rows.length};
  const result=await supabaseRpc(env,'rocha_import_stock',{p_batch:batch},env.SUPABASE_IMPORTER_TOKEN,fetcher);
  if(!result||!Number.isSafeInteger(result.applied)||typeof result.replayed!=='boolean')throw new Error('INVALID_RESULT');
  return {mode:'applied',applied:result.applied,replayed:result.replayed};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {const a=process.argv.slice(2),i=a.indexOf('--observed-at');if(!a[0]||i<1||!a[i+1]||a.some((v,n)=>n>0&&n!==i&&n!==i+1&&v!=='--apply'))throw new Error('USAGE');
    console.log(JSON.stringify(await importStock(await readFile(a[0],'utf8'),{observedAt:a[i+1],apply:a.includes('--apply')},process.env)));
  }catch{console.error('Importação interrompida. Revise arquivo privado, data UTC e configuração. Nenhum conteúdo privado foi registrado.');process.exitCode=1;}
}

// Dry-run by default. No private data or upstream error bodies are printed.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseCsv,normalizeBatch} from '../interno/src/sales-import.mjs';
import {supabaseRpc} from '../interno/src/supabase-server.mjs';

export async function importSales(csv, options, env={}, fetcher=fetch) {
  const batch=normalizeBatch(parseCsv(csv),options);
  if(!options.apply)return {mode:'dry-run',rows:batch.rows.length};
  // The importer credential is never installed in the Worker.
  const result=await supabaseRpc(env,'rocha_import_sales',{p_batch:batch},env.SUPABASE_IMPORTER_TOKEN,fetcher);
  if(!result || !Number.isSafeInteger(result.applied) || typeof result.replayed!=='boolean')throw new Error('IMPORT_RESULT');
  return {mode:'applied',applied:result.applied,replayed:result.replayed};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const args=process.argv.slice(2);
    if(args.some((arg,i)=>i>0 && !['--observed-at','--source','--apply'].includes(arg) && args[i-1]!=='--observed-at' && args[i-1]!=='--source') || !args[0] || !args.includes('--observed-at'))throw new Error('USAGE');
    const value=name=>args.includes(name)?args[args.indexOf(name)+1]:undefined;
    const result=await importSales(await readFile(args[0],'utf8'),{observedAt:value('--observed-at'),source:value('--source')||'spreadsheet',apply:args.includes('--apply')},process.env);
    console.log(JSON.stringify(result));
  } catch {
    console.error('Importação interrompida. Verifique o CSV canônico, a data UTC do lote e a configuração privada. Nenhum detalhe privado foi registrado. Uso: node scripts/import_sales.mjs CAMINHO --observed-at AAAA-MM-DDTHH:mm:ssZ [--source spreadsheet] [--apply]');
    process.exitCode=1;
  }
}

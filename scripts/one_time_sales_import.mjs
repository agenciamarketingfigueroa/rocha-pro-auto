// A short-lived, single-batch bridge. Never print the batch, capability or JWT.
import {createHash, randomBytes} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {supabaseRpc} from '../interno/src/supabase-server.mjs';

const digest = text => createHash('sha256').update(text,'utf8').digest('hex');
export function prepareOneTimeImport(batchText, userId, capability=randomBytes(32).toString('hex')) {
  if(typeof batchText!=='string' || Buffer.byteLength(batchText,'utf8')>10000000 ||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) ||
     !/^[0-9a-f]{64}$/.test(capability)) throw new Error('INVALID_PREPARATION');
  const batch=JSON.parse(batchText);
  if(!batch || batch.version!==1 || !Array.isArray(batch.rows) || !batch.rows.length || batch.rows.length>5000)throw new Error('INVALID_BATCH');
  const sql=`insert into rocha_private.one_time_sales_imports (capability_hash,batch_hash,user_id,expires_at) values ('${digest(capability)}','${digest(batchText)}','${userId.toLowerCase()}',clock_timestamp()+interval '15 minutes');\n`;
  return {capability,batchText,sql};
}

export async function applyOneTimeImport(prepared,env,fetcher=fetch) {
  const result=await supabaseRpc(env,'rocha_import_sales_once',{
    p_capability:prepared.capability,p_batch_text:prepared.batchText,
  },env.ROCHA_IMPORT_USER_TOKEN,fetcher);
  if(!result || !Number.isSafeInteger(result.applied) || typeof result.replayed!=='boolean')throw new Error('IMPORT_RESULT');
  return {applied:result.applied,replayed:result.replayed};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const action=process.argv[2];
    if(action==='--prepare' && process.argv.length===4) {
      const prepared=prepareOneTimeImport(await readFile(process.argv[3],'utf8'),process.env.ROCHA_IMPORT_USER_ID||'');
      // Exclusive creation avoids clobbering an earlier pending authorization.
      await writeFile('private/one-time-import.json',JSON.stringify({capability:prepared.capability,batchText:prepared.batchText}),{flag:'wx',mode:0o600});
      try {await writeFile('private/one-time-import-register.sql',prepared.sql,{flag:'wx',mode:0o600});}
      catch(error) {throw new Error('REGISTRATION_FILE_NOT_CREATED');}
      console.log('Preparação privada criada. Aplique o SQL privado somente após conferir o UUID e mantenha o arquivo de capacidade restrito.');
    } else if(action==='--apply' && process.argv.length===3) {
      const prepared=JSON.parse(await readFile('private/one-time-import.json','utf8'));
      const result=await applyOneTimeImport(prepared,process.env);
      console.log(JSON.stringify(result));
    } else throw new Error('USAGE');
  } catch {
    console.error('Operação interrompida; confira arquivos privados, autorização, prazo e configuração. Nenhum detalhe privado foi registrado.');
    process.exitCode=1;
  }
}

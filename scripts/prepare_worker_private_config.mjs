// Prepares four server-only values without displaying them. The publishable
// gateway key is configured separately; this script never changes Cloudflare.
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export function makeWorkerSecrets({url,userId,readerKey,importKey}) {
  const origin=new URL(url);
  if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('URL');
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(userId))throw new Error('USER');
  if(!/^[a-f0-9]{64}$/.test(readerKey)||!/^[a-f0-9]{64}$/.test(importKey)||readerKey===importKey)throw new Error('KEYS');
  return {SUPABASE_URL:origin.origin,SUPABASE_WORKER_KEY:readerKey,SUPABASE_IMPORT_KEY:importKey,AUTH_USERS_JSON:JSON.stringify({[userId.toLowerCase()]:'admin'})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    const readerKey=(await readFile('private/reader-capability.txt','utf8')).trim();
    const {capability:importKey}=JSON.parse(await readFile('private/one-time-import.json','utf8'));
    const config=makeWorkerSecrets({url:process.env.SUPABASE_URL||'',userId:process.env.ROCHA_AUTH_USER_ID||'',readerKey,importKey});
    await writeFile('private/worker-config.json',JSON.stringify(config),{flag:'wx',mode:0o600});
    console.log('Configuração privada preparada. Nada foi publicado.');
  } catch {console.error('Não foi possível preparar a configuração privada.');process.exitCode=1;}
}

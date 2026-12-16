// Creates a private Worker capability and a SQL registration containing only
// its hash and the allowlisted Auth UUID. Does not deploy or contact a service.
import {randomBytes,createHash} from 'node:crypto';
import {writeFile,unlink} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export function makeReaderAuthorization(userId,capability=randomBytes(32).toString('hex')) {
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(userId)||!/^[a-f0-9]{64}$/.test(capability))throw new Error('INVALID');
  const hash=createHash('sha256').update(capability,'utf8').digest('hex');
  return {capability,sql:`insert into rocha_private.reader_authorizations(user_id,capability_sha256) values ('${userId.toLowerCase()}','${hash}') on conflict(user_id) do update set capability_sha256=excluded.capability_sha256;\n`};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    const prepared=makeReaderAuthorization(process.env.ROCHA_AUTH_USER_ID||'');
    await writeFile('private/reader-capability.txt',prepared.capability,{flag:'wx',mode:0o600});
    try {await writeFile('private/reader-authorization.sql',prepared.sql,{flag:'wx',mode:0o600});}
    catch {await unlink('private/reader-capability.txt');throw new Error('NOT_CREATED');}
    console.log('Autorização preparada em arquivos privados; ainda não foi ativada.');
  } catch { console.error('Não foi possível preparar; confira o identificador e os arquivos privados existentes.');process.exitCode=1; }
}

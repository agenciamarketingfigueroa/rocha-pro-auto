// Local Worker + local Durable Objects. Never load production config, .dev.vars or .env.
import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const qa=process.argv.includes('--qa'), port=qa?4197:4196;
const root=fileURLToPath(new URL('../',import.meta.url)), folder=path.join(root,qa?'.tmp/scanner-test-preview':'.tmp/scanner-preview');
const config=JSON.parse(await readFile(path.join(root,'interno/wrangler.jsonc'),'utf8'));
await access(path.join(root,'.tmp/interno-assets/scanner-index.json'));
await mkdir(folder,{recursive:true});
const configFile=path.join(folder,'wrangler.json');
await writeFile(configFile,JSON.stringify({name:'rocha-scanner-local',main:'../../interno/src/worker.mjs',compatibility_date:config.compatibility_date,
  assets:{...config.assets,directory:'../interno-assets'},durable_objects:config.durable_objects,migrations:config.migrations,ratelimits:config.ratelimits}));
const admin=randomBytes(5).toString('hex'),staff=randomBytes(5).toString('hex');
await writeFile(path.join(folder,'.dev.vars'),['ADMIN_PASSWORD='+admin,'STAFF_PASSWORD='+staff,'SESSION_SECRET='+randomBytes(32).toString('hex')].join('\n'),{mode:0o600});
console.log('Prévia local · '+(qa?'https':'http')+'://127.0.0.1:'+port+'/scanner-de-pecas\nAdministrador local · '+admin+'\nEquipe local · '+staff);
const wrangler=process.env.ROCHA_WRANGLER||path.join(root,'.tmp/cloudflare-tools/node_modules/wrangler/bin/wrangler.js');
const child=spawn(process.execPath,[wrangler,'dev','--local','--local-protocol',qa?'https':'http','--ip','127.0.0.1','--port',String(port),'--inspector-port',qa?'9231':'9230','--config',configFile,'--persist-to',path.join(folder,'state'),'--show-interactive-dev-session=false'],{
  cwd:folder,stdio:'inherit',env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR||'/tmp',
  WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_PATH:path.join(folder,'wrangler.log'),WRANGLER_CHECK_FOR_UPDATES:'false'}});
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>child.kill(signal));
child.on('exit',code=>{process.exitCode=code||0;});

import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createServer as createSecureServer} from 'node:https';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const require = createRequire(import.meta.url);
const modulePath = process.env.ROCHA_PLAYWRIGHT_PATH ||
  (existsSync('.tmp/refund-browser-tools/node_modules/playwright') ? '../.tmp/refund-browser-tools/node_modules/playwright' : 'playwright');
const {chromium,webkit,devices} = require(modulePath);
const useWebKit = process.argv.includes('--webkit');
const chrome = process.env.ROCHA_CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const wrangler = resolve(process.env.ROCHA_WRANGLER_PATH || '.tmp/cloudflare-tools/node_modules/wrangler/bin/wrangler.js');
const bundlePath = process.env.ROCHA_BUNDLED_WORKER || await buildBundle();
const {default:worker} = await import(pathToFileURL(resolve(bundlePath)).href);

async function buildBundle() {
  await import('./build_scanner_worker.mjs');
  const directory = await mkdtemp(join(tmpdir(),'rochapro-prospecting-'));
  const config = join(directory,'wrangler.json');
  await writeFile(config,JSON.stringify({
    name:'rochapro-prospecting-test',main:resolve('.tmp/worker.mjs'),compatibility_date:'2026-11-18',
  }));
  execFileSync(process.execPath,[wrangler,'deploy','--dry-run','--config',config,'--outdir',directory],{
    cwd:directory,stdio:'pipe',
    env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_PATH:join(directory,'wrangler.log')},
  });
  return join(directory,'worker.js');
}

async function createWebKitFixture(handler) {
  // WebKit needs HTTPS for the production __Host- session cookie.
  const directory = await mkdtemp(join(tmpdir(),'rochapro-prospecting-tls-'));
  const key = join(directory,'key.pem');
  const cert = join(directory,'cert.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',key,'-out',cert],{stdio:'pipe'});
  return createSecureServer({key:await readFile(key),cert:await readFile(cert)},handler);
}

const owner = '019bf9ce-1111-7000-9000-415b11561e66';
const otherOwner = '019bf9ce-2222-7000-9000-415b11561e66';
const first = '019bf9ce-3333-7000-9000-415b11561e66';
const second = '019bf9ce-4444-7000-9000-415b11561e66';
const third = '019bf9ce-5555-7000-9000-415b11561e66';
const leads = [
  {id:first,version:1,company:'Oficina São José',priority:'P1',city:'Betim',segment:'Oficina',
    brands:'Mitsubishi, Toyota',phone:'(31) 99999-4321',social:'Instagram da oficina\nhttps://www.instagram.com/oficinasaojose/',address:'Rua A',
    owner_id:owner,stage:'new',next_action:'Ligação inicial',next_action_at:'2026-12-28T04:00:00.000Z',
    source_notes:'=Texto de teste'},
  {id:second,version:1,company:'Autopeças Minas',priority:'P2',city:'Contagem',segment:'Revenda',
    brands:'Ford',owner_id:otherOwner,stage:'waiting',next_action_at:'2026-12-29T04:00:00.000Z'},
  {id:third,version:1,company:'Peças Ltda.',priority:'P3',city:'Betim',segment:'Revenda',
    owner_id:owner,stage:'converted'},
  {id:'019bf9ce-7777-7000-9000-415b11561e66',version:1,company:'Peças Perdidas',stage:'lost',was_contacted:true},
];
const ownerList = [{id:owner,name:'comercial@example.com'},{id:otherOwner,name:'equipe@example.com'}];
const history = [];
const importCalls = [];
const sends = [];
let rejectUpdate = false;
const sessions = new Map();
const backend = 'https://crm-fixture.example.test';
const routeLeads=Array.from({length:6},(_,index)=>({id:`68888888-3333-4000-8000-00000000000${index}`,company:`Visita exemplo ${index+1}`,
  address:`Rua de teste, ${index+10}`,city:'Contagem',priority:'P1',stage:'visit',location:{lat:-19.91-index/100,lon:-44.1,source:'manual'}}));
const routes=new Map();
const env = {
  AUTH_PROVIDER:'supabase',AUTH_SESSION_STORE:'durable',SUPABASE_URL:backend,
  SUPABASE_API_KEY:'fixture-public',SUPABASE_WORKER_KEY:'a'.repeat(64),
  SESSION_SECRET:'fixture-only-prospecting-browser-session-secret',
  AUTH_USERS_JSON:JSON.stringify({[owner]:'admin',[otherOwner]:'staff'}),
  VISIT_GEOAPIFY_KEY:'synthetic-routing-token',VISIT_BASE_COORDINATES:'-19.89,-44.1',
  LOGIN_LIMITER:{limit:async () => ({success:true})},
  PRIVATE_ASSETS:{fetch:async () => new Response(null,{status:404})},
  SUPABASE_SESSIONS:{
    idFromName:id => id,
    get:id => ({
      async fetch(url,options) {
        const {sub} = JSON.parse(options.body);
        if (new URL(url).pathname === '/init') {
          sessions.set(id,sub);
          return Response.json({ok:true});
        }
        if(new URL(url).pathname==='/token'&&sessions.get(id)===sub)return Response.json({access_token:'synthetic-access'});
        return Response.json({ok:sessions.get(id) === sub});
      },
    }),
  },
};
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url,options) => {
  if(url===backend+'/rest/v1/rpc/rocha_prospecting_visits') {
    assert.equal(options.headers.Authorization,'Bearer synthetic-access');
    const {p_action:action,p_payload:payload}=JSON.parse(options.body);
    if(action==='list')return Response.json({leads:routeLeads,routes:[...routes.values()]});
    if(action==='save'){
      const route={id:payload.id,version:payload.version+1,plan:payload.plan,history:routes.get(payload.id)?.history||[]};
      routes.set(route.id,route);return Response.json(route);
    }
    const route=routes.get(payload.id);
    if(action==='detail')return Response.json(route);
    if(action==='record'){
      const {lead_id,outcome,notes}=payload;
      assert.equal(lead_id,route.plan.stops[0].id);
      const history=[...route.history,{lead_id,outcome,notes,occurred_at:'2026-12-28T22:45:30Z'}];
      const updated={...route,version:route.version+1,history,plan:{...route.plan,stops:route.plan.stops.slice(1)}};
      routes.set(route.id,updated);return Response.json(updated);
    }
    throw Error('Unexpected visits action');
  }
  if(url.startsWith('https://api.geoapify.com/')) {
    const path=new URL(url);
    if(path.pathname==='/v1/routematrix'){
      const {sources,targets}=JSON.parse(options.body);
      return Response.json({sources_to_targets:sources.map((_,i)=>targets.map((_,j)=>({time:i===j?0:120+Math.abs(i-j),distance:i===j?0:1400})))});
    }
    if(path.pathname==='/v1/routing')return Response.json({features:[{properties:{polyline5:'abcdEF',legs:
      path.searchParams.get('waypoints').split('|').slice(1).map(()=>({time:120,distance:1400}))}}]});
    if(path.pathname==='/v1/staticmap')return new Response(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a4q8AAAAASUVORK5CYII=','base64'),{headers:{'Content-Type':'image/png'}});
    throw Error('Unexpected maps provider route');
  }
  assert.equal(url,backend + '/auth/v1/token?grant_type=password');
  const {email,password} = JSON.parse(options.body);
  assert.equal(password,'synthetic-crm-password');
  const id = {'admin@example.test':owner,'staff@example.test':otherOwner}[email];
  assert.ok(id);
  return Response.json({
    access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,
    user:{id,email_confirmed_at:'2026-01-01'},
  });
};

function json(response,body,status = 200) {
  response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'});
  response.end(JSON.stringify(body));
}

const handleRequest = async (request,response) => {
  const url = new URL(request.url,origin);
  const role = url.searchParams.get('role') || (request.headers.referer?.endsWith('role=staff') ? 'staff' : 'admin');
  if (['/','/login','/prospeccao','/api/prospeccao/visitas'].includes(url.pathname) || url.pathname.startsWith('/prospeccao/')) {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const result = await worker.fetch(new Request(url,{
      method:request.method,headers:request.headers,
      ...(!['GET','HEAD'].includes(request.method) ? {body:Buffer.concat(chunks)} : {}),
    }),env);
    response.writeHead(result.status,Object.fromEntries(result.headers));
    response.end(Buffer.from(await result.arrayBuffer()));
    return;
  }
  if (url.pathname === '/brand/logo-horizontal-claro.svg') {
    response.writeHead(204); response.end();
    return;
  }
  if (request.method === 'GET' && url.pathname === '/api/prospeccao/leads') {
    return json(response,{leads,owners:ownerList,viewer:{id:owner,role}});
  }
  let body;
  if (request.method !== 'GET') {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    body = JSON.parse(Buffer.concat(chunks));
    sends.push({path:url.pathname,body});
  }
  if (url.pathname === '/api/prospeccao/importacao') {
    importCalls.push(body);
    return json(response,{total:1,priorities:{P1:1,P2:0,P3:0,unassigned:0},duplicates:0,eligible:1,existing:0,inserted:body.preview ? 0 : 1});
  }
  if (url.pathname === '/api/prospeccao/leads' && request.method === 'POST') {
    const lead = {id:'019bf9ce-6666-7000-9000-415b11561e66',version:1,...body};
    leads.push(lead);
    return json(response,{lead},201);
  }
  const id = url.pathname.split('/')[4];
  const lead = leads.find(item => item.id === id);
  if (!lead) return json(response,{error:'Ficha indisponível.'},404);
  if (request.method === 'GET') return json(response,{lead,history:history.filter(event => event.lead_id === id)});
  if (body.version !== lead.version || rejectUpdate) {
    rejectUpdate = false;
    ++lead.version;
    return json(response,{error:'A ficha foi atualizada. Abra a versão atual antes de salvar novamente.'},409);
  }
  if (url.pathname.endsWith('/interacoes')) {
    const {version,occurred_at,summary,channel,...changes} = body;
    Object.assign(lead,changes,{version:version+1,first_contact_at:occurred_at,last_contact_at:occurred_at,last_contact_channel:channel});
    history.unshift({id:'event-1',lead_id:id,kind:'interaction',summary,channel,actor_id:owner,
      occurred_at,created_at:'2026-12-28T22:45:30Z',changes:{}});
  } else {
    Object.assign(lead,body,{version:lead.version+1});
  }
  return json(response,{lead});
};

const waitReady = page => page.locator('#crm-new:not([disabled])').waitFor();
const checkGeometry = async page => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
const linkForLead = (page,name) => page.locator('#crm-results button[data-open]').filter({hasText:name});
const server = useWebKit ? await createWebKitFixture(handleRequest) : createServer(handleRequest);
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = `${useWebKit ? 'https' : 'http'}://127.0.0.1:${server.address().port}`;
const url = origin + '/prospeccao';
async function login(page,role) {
  await page.goto(origin + '/login');
  await page.locator('#email').fill(role + '@example.test');
  await page.locator('#password').fill('synthetic-crm-password');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.waitForURL(origin + '/');
}

let browser;
try {
  browser = await (useWebKit ? webkit : chromium).launch({
    headless:true,...(!useWebKit && existsSync(chrome) ? {executablePath:chrome} : {}),
  });
  const desktop = await browser.newPage({viewport:{width:1366,height:900},timezoneId:'America/Los_Angeles',acceptDownloads:true,ignoreHTTPSErrors:useWebKit});
  const errors = [];
  desktop.on('pageerror',error => errors.push(error.message));
  await desktop.clock.setFixedTime(new Date('2026-12-28T22:45:30Z'));
  const privateModule = url + '/prospecting-client.mjs';
  const forbidden = await desktop.request.get(privateModule,{maxRedirects:0});
  assert.equal(forbidden.status(),303);
  assert.equal(forbidden.headers().location,'/login');
  await login(desktop,'admin');
  const loadedModule = desktop.waitForResponse(response => response.url() === privateModule && response.status() === 200);
  await desktop.goto(url);
  await waitReady(desktop);
  const moduleResponse = await loadedModule;
  assert.match(moduleResponse.headers()['content-type'],/^text\/javascript/);
  assert.equal(moduleResponse.headers()['cache-control'],'private, no-store');
  await checkGeometry(desktop);
  assert.equal(await desktop.locator('.crm-lane').count(),9);
  assert.equal(await desktop.locator('[data-crm-metric=contacted]').innerText(),'3');
  assert.match(await desktop.locator('#crm-agenda-today').locator('..').innerText(),/Oficina São José/);
  assert.doesNotMatch(await desktop.locator('#crm-agenda').innerText(),/Autopeças Minas/);
  await desktop.getByRole('button',{name:'Lista',exact:true}).click();
  await desktop.getByRole('searchbox').fill('31999994321');
  assert.equal(await desktop.locator('#crm-count').innerText(),'1 lead');
  await desktop.getByRole('searchbox').fill('betim');
  await desktop.locator('.crm-filters summary').click();
  await desktop.locator('select[name=brand]').selectOption('Toyota');
  await desktop.locator('input[name=from]').fill('2026-12-28');
  await desktop.locator('input[name=through]').fill('2026-12-28');
  assert.equal(await desktop.locator('#crm-count').innerText(),'1 lead');
  const [download] = await Promise.all([desktop.waitForEvent('download'),desktop.getByRole('button',{name:'Exportar CSV'}).click()]);
  const csv = await (await download.createReadStream()).toArray();
  assert.match(Buffer.concat(csv).toString(),/Oficina São José.*'=Texto de teste/s);
  assert.doesNotMatch(Buffer.concat(csv).toString(),/Autopeças Minas/);

  await linkForLead(desktop,/Oficina São José/).click();
  const modal = desktop.getByRole('dialog');
  await modal.getByRole('link',{name:'WhatsApp'}).waitFor();
  assert.equal(await modal.getByRole('link',{name:'WhatsApp'}).getAttribute('href'),'https://wa.me/5531999994321');
  assert.equal(await modal.getByRole('link',{name:'Ligar'}).getAttribute('href'),'tel:+5531999994321');
  assert.equal(await modal.getByRole('link',{name:'Instagram'}).getAttribute('href'),'https://www.instagram.com/oficinasaojose/');
  assert.match(await modal.getByRole('link',{name:'Google Maps'}).getAttribute('href'),/^https:\/\/www\.google\.com\/maps\/search/);
  await modal.getByRole('button',{name:'Editar ficha'}).click();
  await modal.locator('select[name=priority]').selectOption('P2');
  rejectUpdate = true;
  await modal.getByRole('button',{name:'Salvar alterações'}).click();
  await modal.getByRole('button',{name:'Abrir ficha atual'}).click();
  await modal.locator('select[name=priority]').selectOption('P2');
  await modal.getByRole('button',{name:'Salvar alterações'}).click();
  await modal.getByText('Ficha atualizada.',{exact:true}).waitFor();
  assert.equal(leads[0].priority,'P2');
  assert.equal(leads[0].social,'Instagram da oficina\nhttps://www.instagram.com/oficinasaojose/');
  assert.equal(await modal.getByRole('link',{name:'Instagram'}).getAttribute('href'),'https://www.instagram.com/oficinasaojose/');
  assert(sends.filter(({path}) => path.endsWith(first)).every(({body}) => !Object.hasOwn(body,'social')));
  await modal.getByRole('button',{name:'Registrar contato',exact:true}).click();
  assert.equal(await modal.locator('input[name=occurred_at]').inputValue(),'2026-12-28T19:45');
  await modal.getByLabel('Resultado do contato').fill('Pediu orçamento para a próxima semana.');
  await modal.locator('select[name=stage]').selectOption('interested');
  await modal.locator('input[name=next_action_at]').fill('2026-12-30T15:00');
  await modal.getByRole('button',{name:'Salvar contato'}).click();
  await modal.getByText('Pediu orçamento para a próxima semana.').waitFor();
  assert.equal(leads[0].next_action_at,'2026-12-30T18:00:00.000Z');
  assert.equal(leads[0].first_contact_at,'2026-12-28T22:45:00.000Z');
  await modal.getByRole('button',{name:'Fechar',exact:true}).click();

  await desktop.getByRole('button',{name:'Limpar filtros'}).click();
  await desktop.getByRole('searchbox').fill('');
  await desktop.getByRole('button',{name:'Kanban',exact:true}).click();
  const card = desktop.locator('[data-card="'+first+'"]');
  const target = desktop.locator('[data-lane=visit]');
  await card.dragTo(target);
  await target.locator('[data-card="'+first+'"]').waitFor();
  assert.equal(leads[0].stage,'visit');

  await desktop.getByRole('button',{name:'Novo lead',exact:true}).click();
  await modal.getByLabel('Loja/oficina').fill('Contato <teste>');
  await modal.getByRole('button',{name:'Cadastrar lead'}).click();
  await modal.getByRole('heading',{name:'Contato <teste>'}).waitFor();
  await modal.getByRole('button',{name:'Fechar',exact:true}).click();
  await desktop.getByRole('button',{name:'Importar CSV'}).click();
  await modal.getByLabel('Arquivo CSV').setInputFiles({name:'invalido.csv',mimeType:'text/csv',buffer:Buffer.from([0xff])});
  await modal.getByRole('button',{name:'Conferir arquivo'}).click();
  await modal.getByText('Use um CSV codificado em UTF-8.').waitFor();
  await modal.getByLabel('Arquivo CSV').setInputFiles({name:'prospecção.csv',mimeType:'text/csv',buffer:Buffer.from('CSV de teste')});
  await modal.getByRole('button',{name:'Conferir arquivo'}).click();
  await modal.getByRole('button',{name:'Confirmar importação'}).click();
  await modal.getByRole('heading',{name:'Importação concluída'}).waitFor();
  assert.deepEqual(importCalls,[{csv:'CSV de teste',preview:true},{csv:'CSV de teste',preview:false}]);
  assert.deepEqual(errors,[]);

  for (const device of ['iPhone 13','iPad Mini']) {
    const page = await browser.newPage({...devices[device],timezoneId:'America/Los_Angeles',ignoreHTTPSErrors:useWebKit});
    await login(page,'staff');
    await page.goto(url + '?role=staff');
    await waitReady(page);
    await checkGeometry(page);
    assert.equal(await page.getByRole('button',{name:'Importar CSV'}).count(),0);
    await page.getByRole('button',{name:'Lista',exact:true}).click();
    await linkForLead(page,/Oficina São José/).click();
    await page.getByRole('button',{name:'Editar ficha'}).click();
    assert(await page.locator('#crm-dialog :is(input,select,textarea)').evaluateAll(elements =>
      elements.every(element => parseFloat(getComputedStyle(element).fontSize) >= 16)));
    await checkGeometry(page);
    await page.close();
  }
  assert(sends.some(event => event.path.endsWith('/interacoes')));
  await desktop.goto(url+'/visitas');
  await desktop.locator('#visit-editor').waitFor();
  for(let index=1;index<=6;index++)await desktop.getByRole('checkbox',{name:new RegExp(`Visita exemplo ${index}`)}).check();
  assert.match(await desktop.locator('#visit-count').innerText(),/6 de 8/);
  await desktop.getByRole('button',{name:'Sugerir sequência'}).click();
  await desktop.getByText('Sequência calculada. Confira e salve o roteiro.').waitFor();
  assert.match(await desktop.locator('#visit-estimate').innerText(),/9,8 km/);
  await desktop.getByRole('button',{name:'Descer parada 1'}).click();
  assert.equal(await desktop.locator('#visit-estimate').innerText(),'');
  await desktop.getByRole('button',{name:'Salvar roteiro'}).click();
  await desktop.getByText('Roteiro salvo.').waitFor();
  const waze=new URL(await desktop.getByRole('link',{name:'Navegar no Waze'}).getAttribute('href'));
  assert.equal(waze.origin,'https://waze.com');assert.equal(waze.searchParams.get('navigate'),'yes');
  await desktop.getByRole('button',{name:'Pular parada'}).click();
  await desktop.getByText('Visita registrada. Próxima parada disponível.').waitFor();
  assert.match(await desktop.locator('#visit-history').innerText(),/Parada pulada/);
  const phone=await browser.newPage({...devices[useWebKit?'iPhone 13':'Pixel 7'],ignoreHTTPSErrors:useWebKit});
  await phone.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_success,error){error({code:1});}}}));
  await login(phone,'admin');await phone.goto(url+'/visitas');
  await phone.locator('#visit-editor').waitFor();
  await phone.locator('#visit-routes').selectOption([...routes.keys()][0]);
  await phone.getByText('Roteiro retomado.').waitFor();
  assert.match(await phone.locator('#visit-count').innerText(),/5 de 8/);
  assert.match(await phone.locator('#visit-history').innerText(),/Parada pulada/);
  await phone.context().route('https://waze.com/ul?**',route=>{
    assert.equal(new URL(route.request().url()).searchParams.get('navigate'),'yes');
    return route.fulfill({contentType:'text/plain',body:'Fallback HTTPS do Waze'});
  });
  const webFallback=phone.waitForEvent('popup');
  await phone.getByRole('link',{name:'Navegar no Waze'}).click();
  const wazePage=await webFallback;
  await wazePage.getByText('Fallback HTTPS do Waze').waitFor();await wazePage.close();
  await phone.locator('form[data-result] select[name=outcome]').selectOption('contacted');
  await phone.locator('form[data-result] textarea[name=notes]').fill('Visita de integração com dados fictícios.');
  await phone.getByRole('button',{name:'Registrar visita'}).click();
  await phone.getByText('Visita registrada. Próxima parada disponível.').waitFor();
  assert.match(await phone.locator('#visit-history').innerText(),/Contato realizado/);
  assert.match(await phone.locator('#visit-count').innerText(),/4 de 8/);
  await phone.locator('#visit-form [name=origin]').selectOption('current');
  await phone.getByRole('button',{name:'Usar minha localização'}).click();
  await phone.getByText(/Sem acesso à localização/).waitFor();
  await checkGeometry(phone);await phone.close();
  assert.deepEqual(errors,[]);
  console.log('Bundle Wrangler no navegador: CRM, roteiro de seis paradas, Waze HTTPS, geolocalização negada, retomada e registro em duas sessões.');
} finally {
  globalThis.fetch = originalFetch;
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

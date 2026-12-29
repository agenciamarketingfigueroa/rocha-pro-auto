import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {prospectingPage} from '../interno/src/prospecting-page.mjs';

const require = createRequire(import.meta.url);
const modulePath = process.env.ROCHA_PLAYWRIGHT_PATH ||
  (existsSync('.tmp/refund-browser-tools/node_modules/playwright') ? '../.tmp/refund-browser-tools/node_modules/playwright' : 'playwright');
const {chromium,webkit,devices} = require(modulePath);
const useWebKit = process.argv.includes('--webkit');
const chrome = process.env.ROCHA_CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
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
function json(response,body,status = 200) {
  response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'private, no-store'});
  response.end(JSON.stringify(body));
}

const server = createServer(async (request,response) => {
  const url = new URL(request.url,'http://localhost');
  const role = url.searchParams.get('role') || (request.headers.referer?.endsWith('role=staff') ? 'staff' : 'admin');
  if (url.pathname === '/prospeccao') {
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':
      "default-src 'none'; script-src 'nonce-crm-browser'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self'"});
    response.end(prospectingPage('','crm-browser',role));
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
});

const waitReady = page => page.locator('#crm-new:not([disabled])').waitFor();
const checkGeometry = async page => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
const linkForLead = (page,name) => page.locator('#crm-results button[data-open]').filter({hasText:name});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const url = 'http://127.0.0.1:' + server.address().port + '/prospeccao';
let browser;
try {
  browser = await (useWebKit ? webkit : chromium).launch({
    headless:true,...(!useWebKit && existsSync(chrome) ? {executablePath:chrome} : {}),
  });
  const desktop = await browser.newPage({viewport:{width:1366,height:900},timezoneId:'America/Los_Angeles',acceptDownloads:true});
  const errors = [];
  desktop.on('pageerror',error => errors.push(error.message));
  await desktop.clock.setFixedTime(new Date('2026-12-28T22:45:30Z'));
  await desktop.goto(url);
  await waitReady(desktop);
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
    const page = await browser.newPage({...devices[device],timezoneId:'America/Los_Angeles'});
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
  console.log('Prospecção no navegador: Kanban, filtros, ficha, conflito, cadastro, interação, CSV e controles móveis.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

// npm install --prefix .tmp/sales-test-tools --no-save playwright
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createSalesPreview} from './preview_sales_private.mjs';
import {dayInSaoPaulo,shiftDay} from '../interno/src/sales-core.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
// Optional real Wrangler output verifies the exact serialized browser scripts
// in the deployed bundle, including esbuild symbol renaming and helpers.
const worker=process.env.ROCHA_BUNDLED_WORKER?(await import(pathToFileURL(resolve(process.env.ROCHA_BUNDLED_WORKER)).href)).default:undefined;
const {server,state,restore}=await createSalesPreview(worker);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.ROCHA_CHROME_PATH?{executablePath:process.env.ROCHA_CHROME_PATH}:{})});
try {
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage();const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const requests=[];page.on('request',request=>requests.push(request.url()));
  await page.goto(base+'/painel-vendas');assert.match(page.url(),/\/login$/);
  assert.equal((await context.request.get(base+'/api/vendas')).status(),401);
  assert.equal((await context.request.get(base+'/fotos/demo.webp',{maxRedirects:0})).status(),303);
  await page.locator('#email').fill('preview@example.test');await page.locator('#password').fill('preview-only');await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(base+'/');
  await page.goto(base+'/painel-vendas');await page.waitForFunction(()=>document.getElementById('gross-value').textContent.includes('100,10'));
  for(const [id,value] of [['received','85,07'],['fee','10,01'],['shipping','5,02'],['refund','999,99']])assert.match(await page.locator('#'+id+'-value').innerText(),new RegExp(value));
  assert.equal(await page.locator('#orders-value').innerText(),'1');assert.equal(await page.locator('#estoque').isVisible(),true);assert.equal(await page.locator('#export').isVisible(),false);
  assert.match(await page.locator('#stock-body').innerText(),/KITDEMOA/);assert.doesNotMatch(await page.locator('#stock-body').innerText(),/Kit fictício A/);assert.match(await page.locator('#stock-count').innerText(),/atualizado em/);
  await page.getByRole('button',{name:'30 dias',exact:true}).click();assert.match(await page.locator('#gross-value').innerText(),/300,30/);
  await page.getByRole('button',{name:'Desde o início',exact:true}).click();assert.match(await page.locator('#gross-value').innerText(),/350,35/);assert.match(await page.locator('#ranking').innerText(),/Kit histórico campeão/);assert.match(await page.locator('#range-label').innerText(),/primeira venda registrada/);
  await page.getByRole('button',{name:'Ontem',exact:true}).click();assert.match(await page.locator('#gross-value').innerText(),/0,00/);assert.match(await page.locator('#range-label').innerText(),/Ontem/);
  const originalRows=state.rows;
  state.rows=[...originalRows,{...originalRows[0],order_id:'DEMO-YESTERDAY',sale_day:shiftDay(dayInSaoPaulo(),-1),gross:'11.11',fee:'1.11',seller_shipping:'0.00',net:'10.00'}];
  await page.locator('#refresh').click();await page.waitForFunction(()=>document.getElementById('gross-value').textContent.includes('11,11'));
  state.rows=originalRows;await page.locator('#refresh').click();await page.waitForFunction(()=>document.getElementById('gross-value').textContent.includes('0,00'));
  await page.getByRole('button',{name:'Hoje',exact:true}).click();assert.match(await page.locator('#gross-value').innerText(),/100,10/);
  state.fail=true;await page.locator('#refresh').click();await page.waitForFunction(()=>document.getElementById('connection-title').textContent.includes('falhou'));
  assert.match(await page.locator('#gross-value').innerText(),/100,10/);assert.match(await page.locator('#last-update').innerText(),/Brasília/);state.fail=false;
  await mkdir('.tmp/sales-private-qa',{recursive:true});await page.screenshot({path:'.tmp/sales-private-qa/dashboard-desktop.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.tmp/sales-private-qa/dashboard-mobile.png',fullPage:true});
  await page.setViewportSize({width:1920,height:1080});await page.goto(base+'/painel-vendas/tv');
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('CONECTADA'));
  assert.equal(await page.locator('#dispatch-time').inputValue(),'15:15');
  assert.ok(await page.locator('#dispatch-time').evaluate(el=>el.readOnly));
  assert.match(await page.locator('#dispatch-status').innerText(),/Faltam|Prazo de hoje encerrado/);
  await page.evaluate(()=>{const key='rochapro.tv.v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)||'{}'),dispatchTime:'14:30'}));});
  const confirmed=state.dispatch;
  state.dispatch={...confirmed,day:shiftDay(confirmed.day,-1)};
  await page.reload();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('CONECTADA'));
  assert.equal(await page.locator('#dispatch-time').inputValue(),'');
  assert.match(await page.locator('#dispatch-status').innerText(),/Aguardando horário/);
  state.dispatch={...confirmed,time:'16:00'};
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(()=>document.getElementById('dispatch-time').value==='16:00');
  assert.match(await page.locator('#board').innerText(),/85,07/);assert.doesNotMatch(await page.locator('#board').innerText(),/Estoque|Reposição|Receita recebida/);
  assert.match(await page.locator('.command-finance .metric').filter({hasText:'Reembolsos'}).innerText(),/999,99/);
  assert.match(await page.locator('.finance-champion').innerText(),/KITDEMOA/);
  await page.locator('#period').selectOption('0');assert.match(await page.locator('#ticker-gross').innerText(),/350,35/);assert.match(await page.locator('.finance-champion').innerText(),/KITOLD/);assert.match(await page.locator('.finance-champion').innerText(),/10 un/);
  await page.reload();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('CONECTADA'));assert.equal(await page.locator('#period').inputValue(),'0');
  await page.locator('#period').selectOption('-1');assert.match(await page.locator('#ticker-gross').innerText(),/0,00/);assert.match(await page.locator('.finance-champion').innerText(),/Sem vendas pagas/);
  await page.locator('#period').selectOption('7');
  // Missing gross is unavailable, never charted as a zero-value sale.
  const completeRows=state.rows;state.rows=state.rows.map((row,i)=>i===0?{...row,gross:null}:row);
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('.chart-unavailable');
  assert.match(await page.locator('.chart-unavailable').innerText(),/valores não informados/);
  state.rows=completeRows;await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForSelector('.command-chart svg');
  const tvScreen=label=>page.locator('#tabs button').filter({hasText:label}).first().click();
  assert.equal(await page.locator('#tabs button').count(),5);
  await tvScreen('Mapa');assert.equal(await page.locator('.tv-map-visual [data-uf]').count(),27);
  assert.match(await page.locator('.tv-state-list').innerText(),/Minas Gerais/);assert.doesNotMatch(await page.locator('.tv-state-list').innerText(),/Rio de Janeiro/);
  assert.match(await page.locator('.tv-geo-coverage').innerText(),/Todos os pedidos/);
  assert.notEqual(await page.locator('.tv-map-visual [data-uf="MG"]').evaluate(el=>el.style.fill),await page.locator('.tv-map-visual [data-uf="RJ"]').evaluate(el=>el.style.fill));
  await page.screenshot({path:'.tmp/sales-private-qa/tv-map.png'});
  await tvScreen('Anúncios');assert.match(await page.locator('#board').innerText(),/DADOS INDISPONÍVEIS/);
  assert.equal(await page.locator('.audience-grid .metric strong').count(),6);
  for(const cell of await page.locator('.audience-grid .metric strong').all())assert.equal(await cell.innerText(),'—');
  await page.screenshot({path:'.tmp/sales-private-qa/tv-audience.png'});
  await tvScreen('Produtos');assert.match(await page.locator('#board').innerText(),/Kit fictício A/);assert.match(await page.locator('#board').innerText(),/85,07/);assert.match(await page.locator('#board').innerText(),/ESTOQUE/);assert.doesNotMatch(await page.locator('#board').innerText(),/DEMO-RETURNED|999,99/);assert.equal(await page.locator('.champion-photo img').getAttribute('src'),'/fotos/demo.webp');await page.waitForFunction(()=>document.querySelector('.champion-photo img')?.naturalWidth>0);await page.screenshot({path:'.tmp/sales-private-qa/tv-ranking.png'});
  await tvScreen('Estoque');assert.match(await page.locator('#board').innerText(),/Reposição por kit/);assert.match(await page.locator('#board').innerText(),/CAMPEÃO · REPOR/);assert.doesNotMatch(await page.locator('.kit-stock-row').innerText(),/Kit fictício A/);assert.equal(await page.locator('.kit-stock-row').count(),1);assert.equal(await page.locator('.kit-stock-quantity>strong').innerText(),'1');await page.screenshot({path:'.tmp/sales-private-qa/tv-inventory.png'});
  await tvScreen('Panorama');await page.screenshot({path:'.tmp/sales-private-qa/tv-1920.png',fullPage:true});
  // Trigger the same refresh path used by the minute timer, then prove retention.
  state.fail=true;await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await page.waitForFunction(()=>document.getElementById('status').textContent.includes('FALHOU'));
  assert.match(await page.locator('#board').innerText(),/85,07/);
  state.fail=false;state.stockFail=true;await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await page.waitForFunction(()=>document.getElementById('update').textContent.includes('Falha no estoque'));await tvScreen('Produtos');assert.match(await page.locator('#board').innerText(),/Kit fictício A/);await tvScreen('Estoque');assert.match(await page.locator('#board').innerText(),/KITDEMOA/);
  // A fresh load has no previous stock to retain. Keep the page, without zeros.
  await page.reload();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('CONECTADA'));
  await tvScreen('Estoque');assert.match(await page.locator('#board').innerText(),/Saldo ainda indisponível/);
  for(const cell of await page.locator('.stock-awaiting-side .metric strong').all())assert.equal(await cell.innerText(),'—');
  for(const viewport of [{width:1920,height:1080},{width:1280,height:720},{width:2560,height:953}]) {
    await page.setViewportSize(viewport);
    const fit=await page.locator('.stock-awaiting').evaluate(el=>el.scrollHeight<=el.clientHeight+1&&el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollHeight<=innerHeight+1);
    assert.ok(fit,'unavailable inventory page must fit the TV');
    await page.screenshot({path:`.tmp/sales-private-qa/tv-stock-unavailable-${viewport.width}.png`});
  }
  state.stockFail=false;
  const baseRow=state.rows[0], baseStock=state.stock[0];
  const stateUfs='AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
  state.rows=stateUfs.map((uf,i)=>({...baseRow,order_id:'DEMO-'+i,sku:i===0?'KITDEMOA':'KITTEST'+i,product:'Kit fictício '+i,destination_state:uf}));
  state.stock=Array.from({length:17},(_,i)=>Array.from({length:5},(_,j)=>({...baseStock,listing_id:'MLB'+(100000000+i*5+j),sku:i===0?'KITDEMOA':'KITTEST'+i,product:'Kit fictício '+i,quantity:i<12?1:0}))).flat();
  await page.goto(base+'/painel-vendas');await page.waitForFunction(()=>document.getElementById('stock-count').textContent.includes('17 kits'));
  await page.locator('#stock-filter').selectOption('all');assert.equal(await page.locator('#stock-body tr').count(),17);
  assert.match(await page.locator('#stock-count').innerText(),/17 de 17 kits/);
  for(const viewport of [{width:1920,height:1080},{width:1280,height:720},{width:2560,height:953}]) {
    await page.setViewportSize(viewport);await page.goto(base+'/painel-vendas/tv');await page.waitForFunction(()=>document.getElementById('status').textContent.includes('CONECTADA'));
    await page.screenshot({path:`.tmp/sales-private-qa/tv-dispatch-${viewport.width}.png`});
    const tabs=await page.locator('#tabs button').count();assert.ok(tabs>5);
    let inventoryRows=0,mapRows=0,mapSlides=0;
    for(let i=0;i<tabs;i++) {
      const result=await page.evaluate(()=>{const board=document.querySelector('#board'),card=board.querySelector('.list-card'),list=board.querySelector('.product-list'),tabs=document.querySelector('#tabs').getBoundingClientRect(),active=document.querySelector('#tabs [aria-current=page]').getBoundingClientRect();return {height:document.documentElement.scrollHeight,viewport:innerHeight,width:document.documentElement.scrollWidth,viewportWidth:innerWidth,activeVisible:active.left>=tabs.left-1&&active.right<=tabs.right+1,cardOverflow:card?card.scrollHeight-card.clientHeight:0,listOverflow:list?list.scrollHeight-list.clientHeight:0,count:board.querySelectorAll('.inventory-row').length};});
      assert.ok(result.height<=result.viewport+1,`page scroll at ${viewport.width}x${viewport.height}`);
      assert.ok(result.width<=result.viewportWidth+1,`horizontal page scroll at ${viewport.width}x${viewport.height}: ${JSON.stringify(result)}`);
      assert.ok(result.activeVisible,`active TV tab must remain visible: ${JSON.stringify(result)}`);
      assert.ok(result.cardOverflow<=1&&result.listOverflow<=1,`clipped content at ${viewport.width}x${viewport.height}: ${JSON.stringify(result)}`);
      const geography=await page.locator('.tv-geography').count();
      const audience=await page.locator('.audience-layout').count();
      if(geography||audience) {
        const overflow=await page.locator('.tv-map-card,.tv-state-card,.audience-grid,.audience-grid .metric').evaluateAll(nodes=>nodes.some(node=>node.scrollHeight>node.clientHeight+1||node.scrollWidth>node.clientWidth+1));
        assert.equal(overflow,false,`map/announcement content must fit at ${viewport.width}x${viewport.height}`);
        await page.screenshot({path:`.tmp/sales-private-qa/tv-${geography?'map':'audience'}-${viewport.width}-${i}.png`});
      }
      if(await page.locator('.kit-stock-grid').count()) {
        await page.screenshot({path:`.tmp/sales-private-qa/tv-kits-${viewport.width}-${i}.png`});
        const clipped=await page.locator('.kit-stock-card,.kit-stock-grid,.kit-stock-row').evaluateAll(nodes=>nodes.filter(n=>n.scrollHeight>n.clientHeight+1||n.scrollWidth>n.clientWidth+1).map(n=>({className:n.className,height:n.clientHeight,contentHeight:n.scrollHeight,width:n.clientWidth,contentWidth:n.scrollWidth})));
        assert.deepEqual(clipped,[],`compact KIT inventory must fit at ${viewport.width}x${viewport.height}`);
      }
      if(geography){mapSlides++;mapRows+=await page.locator('.tv-state-list li').count();}
      inventoryRows+=result.count;await page.locator('#next').click();
    }
    assert.equal(inventoryRows,17,'shared advertisements must collapse to one row per KIT');
    assert.equal(mapRows,27,'every state must appear once in the map ranking');
    assert.equal(mapSlides,viewport.height<850?2:1,'map needs at most two pages in 720p and one in 1080p');
  }
  assert.deepEqual(errors,[]);assert.ok(requests.every(url=>url.startsWith(base+'/')));
  await context.clearCookies();await page.goto(base+'/painel-vendas/tv');assert.match(page.url(),/\/login$/);
  console.log('Browser OK: login, 401, exact totals, returns excluded, periods, dashboard/mobile, TV totals/rankings, failure retention, same-origin requests, expired session.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));restore();}

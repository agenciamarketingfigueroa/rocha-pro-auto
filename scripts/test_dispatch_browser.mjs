import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createSalesPreview} from './preview_sales_private.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
const worker=process.env.ROCHA_BUNDLED_WORKER?(await import(pathToFileURL(resolve(process.env.ROCHA_BUNDLED_WORKER)).href)).default:undefined;
const {server,state,restore}=await createSalesPreview(worker);
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.ROCHA_CHROME_PATH?{executablePath:process.env.ROCHA_CHROME_PATH}:{})});
try {
  const context=await browser.newContext();const page=await context.newPage(),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>requests.push(request.url()));
  await page.goto(base+'/painel-expedicao');assert.match(page.url(),/\/login$/);
  await page.goto(base+'/painel-expedicao/tv');assert.match(page.url(),/\/login$/);
  assert.equal((await context.request.get(base+'/api/expedicao/estoque')).status(),401);
  await page.locator('#email').fill('preview@example.test');await page.locator('#password').fill('preview-only');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(base+'/');
  assert.equal(await page.getByRole('link',{name:'Abrir Expedição',exact:true}).count(),1);
  assert.equal(await page.evaluate(async()=> (await fetch('/painel-expedicao/', {method:'HEAD',redirect:'manual'})).status),200);
  assert.equal(await page.evaluate(async()=> (await fetch('/api/expedicao/estoque', {method:'POST'})).status),405);
  state.rows=[]; // Stock must work without any sales history.
  state.stock=Array.from({length:133},(_,i)=>({listing_id:'MLB'+(1000000+i),variation_id:null,sku:'KIT'+(10001+i),product:'Kit fictício '+i,quantity:i%7===0?null:i%11,status:i%2?'active':'paused',components:null}));
  state.stock.push({...state.stock[1],listing_id:'MLB2000000'});
  state.calls.length=0;
  await mkdir('.tmp/dispatch-qa',{recursive:true});
  await page.goto(base+'/painel-expedicao');
  await page.waitForSelector('.stock-row');
  assert.equal(await page.locator('#play').count(),0);
  await page.locator('#priority').click();
  assert.equal(await page.locator('#priority').getAttribute('aria-pressed'),'true');
  assert((await page.locator('.balance').allTextContents()).every(value=>value==='0'));
  await page.locator('[data-group="all"]').click();
  await page.locator('#search').fill(' kit 10002 ');
  assert.deepEqual(await page.locator('.kit-code').allTextContents(),['KIT10002']);
  await page.locator('#search').fill('ausente');
  await page.getByRole('button',{name:'Limpar filtros'}).click();
  assert.equal(await page.locator('#search').inputValue(),'');
  await page.locator('[data-group="unknown"]').click();
  assert((await page.locator('.balance').allTextContents()).every(value=>value==='—'));
  await page.locator('[data-group="all"]').click();
  await page.getByRole('link',{name:'Modo TV',exact:true}).click();
  await page.waitForURL(base+'/painel-expedicao/tv');
  for(const viewport of [{width:1920,height:1080},{width:1366,height:768},{width:3840,height:2160},{width:900,height:640},{width:390,height:844}]) {
    await page.setViewportSize(viewport);await page.goto(base+'/painel-expedicao/tv');
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Estoque conectado');
    const {cache,payload}=await page.evaluate(async()=>{
      const response=await fetch('/api/expedicao/estoque');
      return {cache:response.headers.get('cache-control'),payload:await response.json()};
    });
    assert.equal(cache,'private, no-store');
    assert.equal(payload.kits.length,133,'only sheet SKUs');assert.equal(payload.kits.filter(row=>row.sku==='KIT10002').length,1);
    assert.equal(payload.kits.find(row=>row.sku==='KIT10002').quantity,1);
    assert.deepEqual(Object.keys(payload).sort(),['kits','message','mode','stockAsOf']);
    const quantities=payload.kits.map(row=>row.quantity??Infinity);
    assert.deepEqual(quantities,[...quantities].sort((a,b)=>a-b),'stock must always start at zero');
    assert.equal(await page.locator('.band h2').first().innerText(),'Zerados');
    assert.equal(await page.locator('.urgent-band table').count(), viewport.width>=1200?3:viewport.width>=720?2:1);
    const firstRows=await page.locator('.stock-row').evaluateAll(rows=>rows.map(row=>({
      columns:row.cells.length, amount:row.cells[1].textContent, color:getComputedStyle(row.cells[1]).color
    })));
    assert(firstRows.every(row=>row.columns===2 && /^(?:[0-9.]+|—)$/.test(row.amount)));
    for(const row of firstRows) {
      const expected=row.amount==='—'?'rgb(194, 195, 202)':row.amount==='0'?'rgb(255, 116, 123)':Number(row.amount)<=2?'rgb(255, 149, 153)':Number(row.amount)<=4?'rgb(255, 211, 104)':'rgb(113, 226, 166)';
      assert.equal(row.color,expected);
    }
    if(viewport.width===1920) assert(firstRows.length>=54,'at least 18 rows in each Full HD column');
    if(viewport.width===1366) assert(firstRows.length>=36,'at least 12 rows in each HD column');
    if(await page.locator('#play').innerText()==='Pausar')await page.locator('#play').click();
    const count=Number((await page.locator('#page-count').innerText()).split('/')[1]);
    const all=[];
    for(let i=0;i<count;i++) {
      const result=await page.evaluate(()=>{
        const board=document.getElementById('board').getBoundingClientRect();
        const rows=[...document.querySelectorAll('.stock-row')];
        return {codes:rows.map(row=>row.querySelector('.kit-code').textContent),overflow:document.documentElement.scrollWidth>innerWidth||document.documentElement.scrollHeight>innerHeight,clipped:rows.some(row=>{const r=row.getBoundingClientRect();return r.bottom>board.bottom+1||r.right>innerWidth;}),truncated:rows.some(row=>{const c=row.querySelector('.kit-code');return c.scrollWidth>c.clientWidth;})};
      });
      assert.equal(result.overflow,false,JSON.stringify(viewport)+' overflow');assert.equal(result.clipped,false,JSON.stringify(viewport)+' clipped');assert.equal(result.truncated,false,JSON.stringify(viewport)+' truncated code');
      all.push(...result.codes);
      if(i===0)await page.screenshot({path:'.tmp/dispatch-qa/dispatch-'+viewport.width+'x'+viewport.height+'.png'});
      await page.locator('#next').click();
    }
    assert.deepEqual(all,payload.kits.map(row=>row.sku),'all kits must appear once, in order');
    assert.doesNotMatch(await page.locator('body').innerText(),/R\$|Faturamento|Ticket médio|LÍQUIDO|BRUTO/);
  }
  await page.setViewportSize({width:1920,height:1080});await page.goto(base+'/painel-expedicao/tv');
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Estoque conectado');
  await page.locator('#fullscreen').click();await page.waitForFunction(()=>Boolean(document.fullscreenElement));
  await page.locator('#fullscreen').click();await page.waitForFunction(()=>!document.fullscreenElement);
  await page.locator('#interval').selectOption('10');await page.locator('#play').click();
  await page.waitForFunction(()=>document.getElementById('page-count').textContent.startsWith('02'),{},{timeout:13000});
  await page.locator('#play').click();await page.reload();
  assert.equal(await page.locator('#play').innerText(),'Continuar');assert.equal(await page.locator('#interval').inputValue(),'10');
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Estoque conectado');
  const before=await page.locator('#board').innerText();state.stockFail=true;
  await page.locator('#refresh').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('dados anteriores'));
  assert.equal(await page.locator('#board').innerText(),before);state.stockFail=false;
  await page.locator('#refresh').click();await page.waitForFunction(()=>document.getElementById('status').textContent==='Estoque conectado');
  // Advance the clock deterministically to verify the 15-minute read cycle.
  await page.clock.install();
  await page.reload();
  await page.waitForFunction(()=>document.getElementById('status').textContent==='Estoque conectado');
  const stockReads=()=>requests.filter(url=>url.endsWith('/api/expedicao/estoque')).length;
  const initialReads=stockReads();
  await page.clock.fastForward(14*60*1000);
  assert.equal(stockReads(),initialReads);
  const refreshed=page.waitForResponse(response=>response.url().endsWith('/api/expedicao/estoque'));
  await page.clock.fastForward(60*1000);
  await refreshed;
  assert.equal(stockReads(),initialReads+1);

  // Match the distribution observed on the picking floor, using synthetic kit codes.
  const quantities=[13,70,28,10,6,4,1,1].flatMap((kits,quantity)=>Array(kits).fill(quantity));
  state.stock=quantities.map((quantity,i)=>({listing_id:'MLB'+(2000000+i),variation_id:null,sku:'KIT'+(10322-i),product:'Kit de teste',quantity,status:'active',components:null}));
  for(const mode of ['painel-expedicao','painel-expedicao/tv']) {
    await page.goto(base+'/'+mode);
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Estoque conectado');
    assert.equal(await page.locator('#zero-count').innerText(),'13');
    assert.deepEqual(await page.locator('.urgent-band .balance').allTextContents(),Array(13).fill('0'));
    assert.equal(await page.locator('.band:not(.urgent-band) .balance').first().innerText(),'1');
    assert.equal(await page.locator('[data-group="critical"] [data-count]').innerText(),'70');
    assert.equal(await page.locator('[data-group="two"] [data-count]').innerText(),'28');
    await page.screenshot({path:'.tmp/dispatch-qa/reposicao-'+(mode.endsWith('/tv')?'tv':'painel')+'.png'});
  }
  // A newly depleted kit should appear on screen during automatic playback.
  await page.locator('#play').click();
  await page.locator('#next').click();
  assert.match(await page.locator('#page-count').innerText(),/^02/);
  state.stock.at(-1).quantity=0;
  await page.locator('#refresh').click();
  await page.waitForFunction(()=>document.getElementById('zero-count').textContent==='14');
  assert.match(await page.locator('#page-count').innerText(),/^01/);
  state.stock.forEach(row=>{row.quantity=null});
  await page.locator('#refresh').click();
  await page.waitForFunction(()=>document.getElementById('zero-count').textContent==='0');
  assert.equal(await page.locator('.urgent-band').count(),0);
  assert.equal(await page.locator('.band h2').first().innerText(),'A conferir');
  await page.locator('#play').click();
  state.stock.forEach((row,index)=>{row.quantity=index<85?0:1});
  await page.locator('#refresh').click();
  await page.waitForFunction(()=>document.getElementById('zero-count').textContent==='85');
  const slideCount=Number((await page.locator('#page-count').innerText()).split('/')[1]);
  const balances=[];
  for(let slide=0;slide<slideCount;slide++) {
    balances.push(...await page.locator('.balance').allTextContents());
    await page.locator('#next').click();
  }
  assert.deepEqual(balances,[...Array(85).fill('0'),...Array(48).fill('1')]);
  assert.equal(requests.filter(url=>url.endsWith('/api/vendas')).length,0);
  assert(state.calls.every(path=>path.endsWith('/rocha_stock_snapshot')),'dispatch must never query financial snapshots');
  assert.deepEqual(errors,[]);
  await context.clearCookies();await page.locator('#refresh').click();await page.waitForURL(base+'/login');
  console.log('Expedição validada: estoque da planilha, faixas por cor, 5 tamanhos de tela, modo TV, consulta a cada 15 minutos e sessão privada.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));restore();}

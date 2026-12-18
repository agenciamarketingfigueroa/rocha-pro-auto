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
  assert.equal((await context.request.get(base+'/api/expedicao/estoque')).status(),401);
  await page.locator('#email').fill('preview@example.test');await page.locator('#password').fill('preview-only');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(base+'/');
  assert.equal(await page.getByRole('link',{name:'Abrir Expedição',exact:true}).count(),1);
  assert.equal((await context.request.head(base+'/painel-expedicao/')).status(),200);
  assert.equal((await context.request.post(base+'/api/expedicao/estoque')).status(),405);
  state.rows=[]; // Stock must work without any sales history.
  state.stock=Array.from({length:48},(_,i)=>({listing_id:'MLB'+(1000000+i),variation_id:null,sku:'KIT'+(10001+i),product:'Kit fictício '+i,quantity:i%7===0?null:i%11,status:i%2?'active':'paused',components:null}));
  state.stock.push({...state.stock[1],listing_id:'MLB2000000'});
  state.calls.length=0;
  await mkdir('.tmp/dispatch-qa',{recursive:true});
  for(const viewport of [{width:1920,height:1080},{width:1366,height:768},{width:3840,height:2160},{width:390,height:844}]) {
    await page.setViewportSize(viewport);await page.goto(base+'/painel-expedicao');
    await page.waitForFunction(()=>document.getElementById('status').textContent==='ESTOQUE CONECTADO');
    const response=await context.request.get(base+'/api/expedicao/estoque');assert.equal(response.headers()['cache-control'],'private, no-store');
    const payload=await response.json();assert.equal(payload.kits.filter(row=>row.sku==='KIT10002').length,1);
    assert.equal(payload.kits.find(row=>row.sku==='KIT10002').quantity,1);
    assert.deepEqual(Object.keys(payload).sort(),['kits','message','mode','stockAsOf']);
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
  await page.setViewportSize({width:1920,height:1080});await page.goto(base+'/painel-expedicao');
  await page.waitForFunction(()=>document.getElementById('status').textContent==='ESTOQUE CONECTADO');
  await page.locator('#fullscreen').click();await page.waitForFunction(()=>Boolean(document.fullscreenElement));
  await page.locator('#fullscreen').click();await page.waitForFunction(()=>!document.fullscreenElement);
  await page.locator('#interval').selectOption('10');await page.locator('#play').click();
  await page.waitForFunction(()=>document.getElementById('page-count').textContent.startsWith('02'),{},{timeout:13000});
  await page.locator('#play').click();await page.reload();
  assert.equal(await page.locator('#play').innerText(),'Continuar');assert.equal(await page.locator('#interval').inputValue(),'10');
  await page.waitForFunction(()=>document.getElementById('status').textContent==='ESTOQUE CONECTADO');
  const before=await page.locator('#board').innerText();state.stockFail=true;
  await page.locator('#refresh').click();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('DADOS ANTERIORES'));
  assert.equal(await page.locator('#board').innerText(),before);state.stockFail=false;
  await page.locator('#refresh').click();await page.waitForFunction(()=>document.getElementById('status').textContent==='ESTOQUE CONECTADO');
  assert.equal(requests.filter(url=>url.endsWith('/api/vendas')).length,0);
  assert(state.calls.every(path=>path.endsWith('/rocha_stock_snapshot')),'dispatch must never query financial snapshots');
  assert.deepEqual(errors,[]);
  await context.clearCookies();await page.locator('#refresh').click();await page.waitForURL(base+'/login');
  console.log('Expedição validada: estoque completo, 4 tamanhos de tela, paginação automática, atualização, sessão e ausência de dados financeiros.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));restore();}

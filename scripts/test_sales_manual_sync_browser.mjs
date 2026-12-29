import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSalesPreview} from './preview_sales_private.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/refund-browser-tools/node_modules/playwright');
const worker=process.env.ROCHA_BUNDLED_WORKER?(await import(pathToFileURL(resolve(process.env.ROCHA_BUNDLED_WORKER)).href)).default:undefined;
const {server,state,restore}=await createSalesPreview(worker,{manualSync:true});
const before=new Date(Date.now()-30*60000).toISOString();
const after=new Date().toISOString();
const sheetOrder={...state.rows[0],order_id:'SYNTHETIC-NEW-LINE',gross:'50.00',fee:'5.00',seller_shipping:'0.00',net:'45.00'};
const external=[];
state.salesAsOf=state.stockAsOf=before;
let failed=false;
let snapshotLag=0;
state.appScript=request=>{
  external.push(request);
  if(failed)return Response.json({id:request.id,state:'failed',errors:{sales:'STATUS_REVIEW'}});
  if(request.action==='start')return Response.json({id:request.id,state:'running'});
  assert.equal(request.id,external[0].id);
  return Response.json({id:request.id,state:'succeeded',salesAsOf:after,stockAsOf:after,completedAt:after});
};
state.snapshot=()=>{
  if(!external.some(call=>call.action==='status')||failed)return null;
  if(snapshotLag++===0)return null;
  if(!state.rows.some(row=>row.order_id===sheetOrder.order_id)) {
    state.rows=[...state.rows,sheetOrder];state.stock=[{...state.stock[0],quantity:4}];state.salesAsOf=state.stockAsOf=after;
  }
  return null;
};

await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/painel-vendas');
  await page.locator('#email').fill('preview@example.test');await page.locator('#password').fill('preview-only');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(origin+'/');
  await page.goto(origin+'/painel-vendas');
  await page.waitForFunction(()=>document.querySelector('#gross-value').textContent.includes('100,10'));
  assert.equal(external.length,0);
  await page.getByRole('button',{name:'Hoje',exact:true}).click();
  await page.locator('#stock-filter').selectOption('all');
  await page.locator('#stock-search').fill('KITDEMOA');
  await page.locator('#refresh').evaluate(button=>{button.click();button.click();});
  await page.getByRole('button',{name:'Sincronizando dados…'}).waitFor();
  assert.equal(await page.locator('#refresh').isDisabled(),true);
  await page.getByText('Sincronização concluída. Conferindo os dados do painel…').waitFor();
  assert.match(await page.locator('#gross-value').innerText(),/100,10/);
  await page.getByText('Dados sincronizados e conferidos.').waitFor();
  assert.match(await page.locator('#gross-value').innerText(),/150,10/);
  assert.equal(await page.locator('#orders-value').innerText(),'2');
  assert.match(await page.locator('#stock-body').innerText(),/\b4\b/);
  assert.equal(await page.getByRole('button',{name:'Hoje',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#stock-search').inputValue(),'KITDEMOA');
  assert.equal(await page.locator('#stock-filter').inputValue(),'all');
  assert.match(await page.locator('#last-update').innerText(),/Última sincronização bem-sucedida/);
  assert.match(await page.locator('#last-query').innerText(),/Última consulta/);
  assert.deepEqual(external.map(item=>item.action),['start','status']);

  failed=true;
  await page.locator('#refresh').click();
  await page.getByText(/situação de pedido que exige conferência/).waitFor();
  assert.match(await page.locator('#gross-value').innerText(),/150,10/);
  await page.goto(origin+'/painel-vendas/tv');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('CONECTADA'));
  assert.equal(external.length,3);
  await page.goto(origin+'/painel-vendas');await page.waitForFunction(()=>document.querySelector('#gross-value').textContent.includes('150,10'));
  await page.context().clearCookies();await page.locator('#refresh').click();await page.waitForURL(origin+'/login');
  assert.equal(external.length,3);
  assert.deepEqual(errors,[]);
  console.log('Painel: um clique importou a planilha fictícia, confirmou leitura, manteve período e filtros e preservou os dados em falha.');
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));restore();}

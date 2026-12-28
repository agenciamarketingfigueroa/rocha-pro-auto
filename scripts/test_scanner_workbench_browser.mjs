// Behavioral fixtures only: these are not evidence of visual accuracy.
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {scannerPage} from '../interno/src/scanner-page.mjs';
import {SAMPLE_SIZE,visualDescriptor} from '../interno/src/scanner-vision.mjs';
const require=createRequire(import.meta.url),{chromium}=require('../.tmp/sales-test-tools/node_modules/playwright');
const pixels=new Uint8ClampedArray(SAMPLE_SIZE*SAMPLE_SIZE*4);
for(let y=0;y<SAMPLE_SIZE;y++)for(let x=0;x<SAMPLE_SIZE;x++){
  const r=Math.hypot(x-SAMPLE_SIZE/2,y-SAMPLE_SIZE/2),v=r<22&&r>10?24:246;pixels.set([v,v,v,255],(y*SAMPLE_SIZE+x)*4);
}
const parts=[{code:'0001',description:'Bucha de teste',material:'Borracha',spec:{dimensions:{outer:{value:37},inner:{value:14.2}}},variants:['0001A']},
  {code:'0001A',description:'Bucha de teste maior',material:'Borracha',spec:{dimensions:{outer:{value:41.5},inner:{value:14.2}}},variants:['0001']},
  {code:'0009PU',description:'Suporte sem imagem',material:'Poliuretano',spec:{features:'Fixação triangular verificada',dimensions:{length:{value:19}}},variants:[]}]
  .map(p=>({...p,units:['PC'],suppliers:['BORRACHAS ROCHA']}));
const fixture={available:true,neural:false,parts,references:[{id:'fixture',code:'0001',vector:visualDescriptor(pixels),sharedCodes:['0001','0001A']}]};
const line=(code,quantity)=>({code,quantity,unit:'PC',supplier:'BORRACHAS ROCHA',raw:code+': '+quantity+' PC'});
const kits=[{sku:'KIT0001',name:'Kit zerado',quantity:0,level:'zero',used:[{quantity:2,unit:'PC'}],lines:[line('0001A',2)],photos:['/fixture-kit.webp']},
  {sku:'KIT0002',name:'Kit com saldo baixo',quantity:2,level:'low',used:[{quantity:2,unit:'PC'}],lines:[line('0001A',2)],photos:[]}]
  .map(k=>({...k,sold:null,photo:null,conflict:false}));
const ring='<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#f6f6f6"/><circle cx="100" cy="100" r="58" fill="#181818"/><circle cx="100" cy="100" r="26" fill="#f6f6f6"/></svg>';
const modules=new Set(['scanner-client.mjs','scanner-live.mjs','scanner-vision.mjs','scanner-views.mjs','scanner-embedding.mjs','scanner-object.mjs','scanner-runtime.mjs','scanner-hybrid.mjs','scanner-workbench.mjs','scanner-planning.mjs','scanner.css']);
const writes=[];
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');
    if(req.method!=='GET'){writes.push(url.pathname);res.writeHead(405);res.end();return;}
    let body,type='text/html; charset=utf-8';
    if(url.pathname==='/scanner-de-pecas')body=scannerPage('','qa','admin');
    else if(url.pathname==='/api/scanner/catalogo'){type='application/json';body=JSON.stringify(fixture);}
    else if(url.pathname==='/api/scanner/kits'){type='application/json';body=JSON.stringify(url.searchParams.has('resumo')?{kits:kits.map(({sku,name})=>({sku,name}))}:{kits,purchases:[],mode:'live',stockAsOf:new Date().toISOString(),historyAvailable:true});}
    else if(url.pathname.startsWith('/api/scanner/fotos/')||url.pathname==='/fixture-kit.webp'){type='image/svg+xml';body=ring;}
    else if(url.pathname==='/brand/logo-horizontal-claro.svg'){type='image/svg+xml';body=await readFile('assets/identidade-visual/01-marca/logo-horizontal-claro.svg');}
    else if(url.pathname.startsWith('/scanner-de-pecas/')&&modules.has(url.pathname.split('/').at(-1))){const file=url.pathname.split('/').at(-1);type=file.endsWith('css')?'text/css':'text/javascript';body=await readFile(resolve('interno/src',file));}
    else {res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',type);res.end(body);
  }catch(e){res.writeHead(500);res.end(e.message);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,folder=resolve('.tmp/scanner-workbench-qa');await mkdir(folder,{recursive:true});
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.print=()=>{window.scannerPrinted=true;};});
  await context.route(/^https?:\/\//,r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/scanner-de-pecas');await page.waitForFunction(()=>document.querySelector('#ref-count').textContent.includes('códigos'));
  const png=await page.evaluate(async svg=>{const img=new Image();img.src='data:image/svg+xml;base64,'+btoa(svg);await img.decode();const c=document.createElement('canvas');c.width=200;c.height=200;c.getContext('2d').drawImage(img,0,0);return c.toDataURL('image/png').split(',')[1];},ring);
  await page.locator('#upload').setInputFiles({name:'piece.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('#analyze-shot').waitFor({state:'visible'});
  assert.equal(await page.locator('#candidates').isVisible(),false,'photo must be reviewable before analysis');
  await page.locator('#analyze-shot').click();await page.locator('#decisive-measure').waitFor();
  assert.equal(await page.locator('#decisive-measure').getAttribute('type'),'number');
  assert.match(await page.locator('.measure-prompt').innerText(),/diâmetro externo/);
  assert.equal(await page.locator('.candidate').count(),2);
  assert.match(await page.locator('.candidate').first().innerText(),/0001/);
  await page.locator('#decisive-measure').fill('41.5');await page.locator('#decisive-measure').press('Tab');
  await page.waitForFunction(()=>document.querySelectorAll('.candidate').length===1);
  await page.locator('.confirm-part').click();await page.locator('#assembly details').waitFor();
  assert.match(await page.locator('#kit-note').innerText(),/Mercado Livre/);
  assert.match(await page.locator('#kits').innerText(),/Uso de 0001A por kit · 2 PC/);
  await page.locator('#confirmed-part>details>summary').click();
  await page.getByRole('button',{name:'Gerar etiqueta de 0001A',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.scannerPrinted),true);
  assert.equal(await page.locator('#scanner-print-label h1').textContent(),'0001A');
  const planner=page.locator('#assembly');await planner.locator('summary').click();
  await planner.getByLabel('Quantidade desejada de KIT0001',{exact:true}).fill('1');
  await planner.getByLabel('Quantidade desejada de KIT0002',{exact:true}).fill('1');
  await planner.getByRole('button',{name:'Calcular montagem'}).click();
  assert.match(await planner.locator('.planner-output').innerText(),/Confirme a contagem/);
  await planner.getByRole('checkbox').check();await planner.getByRole('button',{name:'Calcular montagem'}).click();
  assert.match(await planner.locator('.planner-output').innerText(),/contagem pendente/);
  await planner.getByLabel('Contagem física 0001A PC BORRACHAS ROCHA',{exact:true}).fill('2');
  assert.equal(await planner.getByRole('checkbox').isChecked(),false,'a changed physical count must be confirmed again');
  await planner.getByRole('checkbox').check();
  await planner.getByRole('button',{name:'Calcular montagem'}).click();
  assert.match(await planner.locator('.planner-output').innerText(),/KIT0001 · 1 kit/);
  assert.match(await planner.locator('.planner-output').innerText(),/KIT0002 · 0 kit/);
  await planner.getByLabel('Quantidade desejada de KIT0002',{exact:true}).fill('2');
  assert.equal(await planner.locator('.planner-output').innerText(),'','editing a request invalidates the old allocation result');
  await planner.getByRole('button',{name:'Calcular montagem'}).click();
  await page.screenshot({path:resolve(folder,'confirmed-planning-mobile.png'),fullPage:true});
  await page.locator('#scanner-tools>summary').click();await page.getByRole('button',{name:'Acervo',exact:true}).click();
  await page.locator('#library-search').fill('triangular');
  assert.match(await page.locator('#library').innerText(),/0009PU/);
  assert.match(await page.locator('#library').innerText(),/foto/);
  await page.locator('#library-search').fill('');await page.locator('[data-coverage=missing]').click();
  assert.match(await page.locator('#library-count').innerText(),/2 de 3/);
  await page.locator('.catalog-filters>summary').click();await page.locator('#library-material').fill('Poliuretano');
  assert.match(await page.locator('#library-count').innerText(),/1 de 3/);
  await page.screenshot({path:resolve(folder,'missing-reference-queue-mobile.png'),fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log(JSON.stringify({manualReview:true,minimalMeasure:true,exactCode:true,confirmedLabel:true,stockComposition:true,sharedCountsNotDuplicated:true,unknownCountsBlocked:true,fullCatalogSearch:true,writes:0,screenshots:folder}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}

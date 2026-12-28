// Mock inference exercises UI and data minimization, NOT model accuracy.
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {scannerPage} from '../interno/src/scanner-page.mjs';
import {scannerCatalog} from '../interno/src/scanner-catalog.mjs';
import {photoBytes} from '../interno/src/scanner-store.mjs';
const require=createRequire(import.meta.url),{chromium,webkit,devices}=require('../.tmp/sales-test-tools/node_modules/playwright');
const source=JSON.parse(await readFile('.tmp/interno-assets/scanner-index.json','utf8'));
const catalog=scannerCatalog(await readFile('private/expedicao.html','utf8'),source);
const reference=source.references.find(ref=>ref.code==='1023');assert(reference);
const parts=catalog.parts.map(part=>({...part,spec:source.specs?.[part.code]||{},variants:[]}));
let aiRequests=0,reply='similar';
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');let body,type='text/html; charset=utf-8';
    if(url.pathname==='/')body=scannerPage('','qa','admin');
    else if(url.pathname==='/brand/logo-horizontal-claro.svg'){type='image/svg+xml';body=await readFile('assets/identidade-visual/01-marca/logo-horizontal-claro.svg');}
    else if(url.pathname==='/api/scanner/catalogo'){type='application/json';body=JSON.stringify({...source,parts,available:true,aiAvailable:true});}
    else if(url.pathname==='/api/scanner/kits'){type='application/json';body=JSON.stringify({kits:[]});}
    else if(url.pathname==='/api/scanner/analisar'){
      aiRequests++;let input='';for await(const chunk of req)input+=chunk;
      const query=JSON.parse(input);assert(photoBytes(query.photo));assert.equal(query.code,undefined);assert.equal(query.candidates,undefined);assert.equal(query.scope,'full');
      type='application/json';body=JSON.stringify(reply==='similar'?{state:'similar',candidates:[{code:'1023',reason:'Curvatura da base semelhante. <script>window.injected=true</script>',differences:['Encaixe parcialmente oculto.'],confidence:'medium',measurements:['length']}]}:{state:reply,candidates:[]});
    }else if(url.pathname.startsWith('/scanner-de-pecas/modelo-v1/')){type=url.pathname.endsWith('.js')?'text/javascript':'application/octet-stream';body=await readFile(resolve('.tmp/scanner-model',url.pathname.split('/').at(-1)));}
    else if(/^\/scanner-de-pecas\/scanner(?:-[a-z-]+)?\.(?:mjs|css)$/.test(url.pathname)){const file=url.pathname.split('/').at(-1);type=file.endsWith('.mjs')?'text/javascript':'text/css';body=await readFile(resolve('interno/src',file));}
    else if(url.pathname.startsWith('/api/scanner/fotos/')){type='image/jpeg';body=await readFile(resolve('.tmp/interno-assets/scanner-fotos',url.pathname.split('/').at(-1)+'.jpg'));}
    else {res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',type);res.end(body);
  }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const folder=resolve('.tmp/scanner-ai-qa');await mkdir(folder,{recursive:true});let browser;
try{
  const safari=process.argv.includes('--webkit');
  browser=await (safari?webkit:chromium).launch({headless:true,...(safari?{}:{executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'})});
  const context=await browser.newContext(safari?devices['iPhone 13']:{viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];
  await context.route(/^https?:\/\//,r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);await page.waitForFunction(()=>document.querySelector('#ref-count').textContent.includes('códigos'));
  await page.locator('#upload').setInputFiles(resolve('.tmp/interno-assets/scanner-fotos',reference.id+'.jpg'));
  await page.locator('#analyze-shot').click();await page.locator('#ai-review').waitFor({state:'visible',timeout:90000});
  assert.equal(aiRequests,0,'never upload automatically');
  await page.locator('#analyze-ai').click();await page.waitForFunction(()=>document.querySelector('#ai-status').textContent.includes('concluída'));
  assert.equal(await page.locator('#results-title').innerText(),'Peças semelhantes');
  assert.match(await page.locator('#matches').innerText(),/Encaixe parcialmente oculto/);assert.match(await page.locator('#matches').innerText(),/milímetros/);
  assert.equal(await page.evaluate(()=>window.injected),undefined);
  assert.equal(await page.locator('#kit-panel').isVisible(),false,'human confirmation precedes operational kit view');
  reply='budget_limit';await page.locator('#analyze-ai').click();await page.waitForFunction(()=>document.querySelector('#ai-status').textContent.includes('mensal'));
  assert.equal(await page.locator('#matches .candidate').count(),1,'budget failures preserve visible results');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),JSON.stringify(await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(n=>n.getBoundingClientRect().right>innerWidth+1).slice(0,8).map(n=>({tag:n.tagName,id:n.id,cls:n.className,right:n.getBoundingClientRect().right})))));
  await page.screenshot({path:resolve(folder,'mobile-ai.png'),fullPage:true});
  await page.locator('#result-again').click();assert.equal(await page.locator('#ai-review').isVisible(),false);assert.equal(await page.locator('#analyze-ai').isDisabled(),false);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({manualOptIn:true,smallMetadataFreePhoto:true,structuredCandidates:true,safeText:true,humanConfirmation:true,budgetFallback:true,mobileLayout:true,errors}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}

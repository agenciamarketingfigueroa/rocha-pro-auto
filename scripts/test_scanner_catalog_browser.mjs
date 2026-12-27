// Real local Worker/catalog integration. Reusing an enrolled image is not an
// accuracy benchmark. The only write is login to the ephemeral local preview.
import {readFile,mkdir,access} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {scannerCatalog} from '../interno/src/scanner-catalog.mjs';
import {visualMatches,validEmbedding} from '../interno/src/scanner-vision.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
const origin=process.env.ROCHA_SCANNER_ORIGIN||'http://127.0.0.1:4196';
assert(['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname),'Use only a loopback preview');
const folder=resolve('.tmp/scanner-catalog-qa');await mkdir(folder,{recursive:true});
try{const response=await fetch(origin+'/login',{signal:AbortSignal.timeout(5000)});assert.equal(response.ok,true);}
catch{throw Error('Prévia local indisponível em '+origin+'. Inicie scripts/preview_scanner.mjs antes deste teste.');}
const secrets=await readFile(resolve(process.env.ROCHA_SCANNER_VARS||'.tmp/scanner-preview/.dev.vars'),'utf8');
const password=secrets.match(/^STAFF_PASSWORD=(.+)$/m)?.[1];assert(password,'Ephemeral staff preview credential is required');
const index=JSON.parse(await readFile('.tmp/interno-assets/scanner-index.json','utf8'));
const sourceHtml=await readFile('private/expedicao.html','utf8');
const {byPart}=scannerCatalog(sourceHtml,index);
const source=index.references.find(ref=>ref.vector&&validEmbedding(ref.embedding)&&!ref.sharedCodes?.length&&byPart.has(ref.code)&&
  visualMatches(ref.vector,index.references,ref.embedding).matches[0]?.code===ref.code);
assert(source,'A unique enrolled image linked to a kit is required for integration');
const image=resolve('.tmp/interno-assets/scanner-fotos',source.id+'.jpg');await access(image);
let browser,page;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route(/^https?:\/\//,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  assert.equal((await context.request.get(origin+'/api/scanner/catalogo')).status(),401);
  assert.equal((await context.request.get(origin+'/api/scanner/fotos/'+source.id)).status(),401);
  const privateModule=await context.request.get(origin+'/scanner-de-pecas/scanner-client.mjs',{maxRedirects:0});
  assert([302,303,401].includes(privateModule.status()),'client module must require a session');
  page=await context.newPage();const errors=[],writes=[],modelFiles=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{
    const url=new URL(request.url());
    if(!['GET','HEAD'].includes(request.method())&&url.pathname!=='/login')writes.push(url.pathname);
    if(url.pathname.startsWith('/scanner-de-pecas/modelo-v1/'))modelFiles.push(url.pathname);
  });
  await page.goto(origin+'/scanner-de-pecas');await page.waitForURL(origin+'/login');
  await page.locator('#password').fill(password);await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.waitForURL(origin+'/');await page.goto(origin+'/scanner-de-pecas');
  await page.waitForFunction(()=>document.getElementById('ref-count')?.textContent.includes('códigos'));
  const catalogResponse=await context.request.get(origin+'/api/scanner/catalogo');assert.equal(catalogResponse.status(),200);
  const catalog=await catalogResponse.json();assert.equal(catalog.available,true);assert.equal(catalog.neural,true);
  assert.equal(catalog.references.length,index.references.length);
  const normalized=index.references.filter(ref=>validEmbedding(ref.objectEmbedding));
  assert(normalized.length>0,'prepared references must include normalized object evidence');
  for(const ref of normalized)assert.equal(catalog.references.find(row=>row.id===ref.id)?.objectEmbedding,ref.objectEmbedding);
  const expectedShared=index.references.filter(ref=>ref.sharedCodes?.length>1);
  assert(expectedShared.length>0,'the imported catalog should contain documented shared images');
  for(const ref of expectedShared){
    const apiRef=catalog.references.find(row=>row.id===ref.id);assert(apiRef);assert.deepEqual(apiRef.sharedCodes,ref.sharedCodes);
  }
  const neuralOnly=catalog.references.filter(ref=>!ref.vector&&validEmbedding(ref.embedding));
  assert.equal(neuralOnly.length,index.references.filter(ref=>!ref.vector&&validEmbedding(ref.embedding)).length);
  assert(neuralOnly.length>0,'neural-only catalog photos should remain readable');
  // Read/decode every neural-only JPEG. They must not vanish because shape
  // segmentation is unavailable; this does not measure recognition accuracy.
  for(let offset=0;offset<neuralOnly.length;offset+=6){
    for(const response of await Promise.all(neuralOnly.slice(offset,offset+6).map(ref=>context.request.get(origin+'/api/scanner/fotos/'+ref.id)))){
      assert.equal(response.status(),200);assert.match(response.headers()['content-type'],/image\/jpeg/);assert.match(response.headers()['cache-control'],/no-store/);
    }
  }
  await page.evaluate(async ids=>{
    for(const id of ids){const img=new Image();img.src='/api/scanner/fotos/'+id;await img.decode();if(!img.naturalWidth)throw Error('Invalid catalog JPEG');}
  },neuralOnly.map(ref=>ref.id));
  await page.screenshot({path:resolve(folder,'desktop-idle.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:resolve(folder,'mobile-idle.png'),fullPage:true});
  await page.locator('#scanner-tools>summary').click();await page.locator('#upload').setInputFiles(image);
  await page.locator('#analyze-shot').waitFor({state:'visible'});await page.locator('#analyze-shot').click();
  await page.waitForFunction(()=>!document.getElementById('candidates').hidden&&document.getElementById('matches').children.length>0,null,{timeout:90000});
  const codes=await page.locator('#matches .candidate-details .code').allTextContents();assert(codes.includes(source.code),'enrolled image code must appear among the possibilities');
  assert.equal(await page.locator('#capture-status').innerText(),'','neural embedding must be available in the local browser');
  assert(modelFiles.some(path=>path.endsWith('tf.min.js')));assert(modelFiles.some(path=>path.endsWith('model.json')));assert(modelFiles.some(path=>path.endsWith('weights.bin')));
  assert.equal(await page.locator('.candidate-more').first().evaluate(node=>node.open),false);
  await page.waitForFunction(()=>!document.querySelector('.candidate-kits')?.textContent.includes('Buscando'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // Hide the secondary upload tools again, as the basic result appears in use.
  if(await page.locator('#scanner-tools').evaluate(node=>node.open))await page.locator('#scanner-tools>summary').click();
  await page.screenshot({path:resolve(folder,'mobile-result.png'),fullPage:true});
  const result=page.locator('.candidate').filter({has:page.locator('.candidate-details .code').filter({hasText:new RegExp('^'+source.code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')})}).first();
  await result.locator('.candidate-more>summary').click();
  assert.equal(await result.locator('.candidate-details img').evaluate(img=>img.decode().then(()=>img.naturalWidth>0)),true);
  await page.screenshot({path:resolve(folder,'mobile-details.png'),fullPage:true});
  const summary=await context.request.get(origin+'/api/scanner/kits?codigo='+encodeURIComponent(source.code)+'&resumo=1');
  assert.equal(summary.status(),200);const basic=await summary.json();assert(basic.kits.length>0);assert.deepEqual(Object.keys(basic),['kits']);
  assert(basic.kits.every(kit=>Object.keys(kit).every(key=>['sku','name'].includes(key))));
  await result.locator('.confirm-part').click();await page.waitForFunction(()=>!document.getElementById('kit-panel').hidden&&!document.getElementById('kit-note').textContent.includes('Consultando'));
  assert.match(await page.locator('#kit-title').innerText(),new RegExp(source.code));
  const complete=await context.request.get(origin+'/api/scanner/kits?codigo='+encodeURIComponent(source.code));
  assert.equal(complete.status(),200);const kitDetail=await complete.json();assert.equal(kitDetail.kits.length,basic.kits.length);
  assert(kitDetail.kits.every(kit=>Array.isArray(kit.lines)&&Array.isArray(kit.photos)&&kit.used?.length));
  assert(['live','unavailable','error','empty','not-configured'].includes(kitDetail.mode)||typeof kitDetail.mode==='string');
  assert.equal(await page.locator('#assembly>details').count(),1);
  await page.screenshot({path:resolve(folder,'mobile-confirmed-kits.png'),fullPage:true});
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[],'recognition and catalog views must not save photos or registry records');
  console.log(JSON.stringify({references:catalog.references.length,codes:catalog.parts.length,sharedReferences:expectedShared.length,neuralOnly:neuralOnly.length,
    allNeuralOnlyPhotosDecoded:true,normalizedReferences:normalized.length,localEmbedding:true,sourceCode:source.code,basicKits:basic.kits.length,privateEndpoints:true,writes:0,screenshots:folder},null,2));
}catch(error){
  if(page){await page.screenshot({path:resolve(folder,'failure.png'),fullPage:true}).catch(()=>{});}
  throw error;
}finally{await browser?.close();}

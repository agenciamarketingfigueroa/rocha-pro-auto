// Isolated UI/lifecycle integration. Synthetic ring and catalog are not accuracy evidence.
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {scannerPage} from '../interno/src/scanner-page.mjs';
import {SAMPLE_SIZE,visualDescriptor} from '../interno/src/scanner-vision.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
const rgba=new Uint8ClampedArray(SAMPLE_SIZE*SAMPLE_SIZE*4);
for(let y=0;y<SAMPLE_SIZE;y++)for(let x=0;x<SAMPLE_SIZE;x++){
  const radius=Math.hypot(x-SAMPLE_SIZE/2,y-SAMPLE_SIZE/2),value=radius<22&&radius>10?24:246;
  rgba.set([value,value,value,255],(y*SAMPLE_SIZE+x)*4);
}
const fixture={available:true,neural:false,references:[{id:'synthetic-ring',code:'QA0304',vector:visualDescriptor(rgba),proof:'Peça sintética de teste'}],
  parts:[{code:'QA0304',description:'Anel sintético de teste',spec:{material:'Fixture',dimensions:{}},units:['PC'],suppliers:['Teste'],variants:[]}]};
const ring='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#f6f6f6"/><circle cx="100" cy="100" r="58" fill="#181818"/><circle cx="100" cy="100" r="26" fill="#f6f6f6"/></svg>';
const modules=new Set(['scanner-client.mjs','scanner-live.mjs','scanner-vision.mjs','scanner-embedding.mjs','scanner.css']);
const requests=[];
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');requests.push({url:url.pathname,method:req.method});
    if(req.method!=='GET'){res.writeHead(405);res.end();return;}
    if(url.pathname==='/scanner-de-pecas'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(scannerPage('','synthetic','admin'));return;}
    if(url.pathname==='/api/scanner/catalogo'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(fixture));return;}
    if(url.pathname==='/api/scanner/kits'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({kits:[{sku:'KITQA001',name:'Kit de teste da bancada',application:'',lines:[],used:[{quantity:2,unit:'PC'}],quantity:null,level:'unknown',sold:null}],purchases:[],historyAvailable:true,mode:'unavailable'}));return;}
    if(url.pathname.startsWith('/api/scanner/fotos/')){res.setHeader('Content-Type','image/svg+xml');res.end(ring);return;}
    if(url.pathname==='/brand/logo-horizontal-claro.svg'){res.setHeader('Content-Type','image/svg+xml');res.end(await readFile(resolve('assets/identidade-visual/01-marca/logo-horizontal-claro.svg')));return;}
    const file=url.pathname.split('/').at(-1);
    if(url.pathname.startsWith('/scanner-de-pecas/')&&modules.has(file)){
      res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(resolve('interno/src',file)));return;
    }
    res.writeHead(404);res.end();
  }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,folder=resolve('.tmp/scanner-live-qa');
await mkdir(folder,{recursive:true});
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route(/^https?:\/\//,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await context.addInitScript(()=>{
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
      const canvas=document.createElement('canvas');canvas.width=600;canvas.height=600;
      const ctx=canvas.getContext('2d');
      const draw=()=>{
        ctx.fillStyle='#f6f6f6';ctx.fillRect(0,0,600,600);
        ctx.fillStyle='#181818';ctx.beginPath();ctx.arc(300,300,85,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#f6f6f6';ctx.beginPath();ctx.arc(300,300,38,0,Math.PI*2);ctx.fill();
      };
      draw();const timer=setInterval(draw,120),stream=canvas.captureStream(8);
      window.scannerQATrack=stream.getVideoTracks()[0];
      const stop=window.scannerQATrack.stop.bind(window.scannerQATrack);
      window.scannerQATrack.stop=()=>{clearInterval(timer);stop();};
      return stream;
    }});
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/scanner-de-pecas');await page.waitForFunction(()=>document.getElementById('ref-count')?.textContent.includes('códigos'));
  await page.screenshot({path:resolve(folder,'desktop-idle.png'),fullPage:true});
  for(const width of [390,360]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile layout must not overflow at '+width);
    await page.screenshot({path:resolve(folder,'mobile-idle-'+width+'.png'),fullPage:true});
  }
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('#open-camera').click();
  await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  await page.locator('.camera-options summary').click();await page.locator('#live-toggle').click();
  assert.equal(await page.locator('#live-mode').innerText(),'PAUSADO');
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'live');
  await page.screenshot({path:resolve(folder,'desktop-live.png'),fullPage:true});
  await page.locator('#live-toggle').click();
  await page.waitForFunction(()=>!document.getElementById('candidates').hidden,null,{timeout:25000}).catch(async error=>{
    console.log(await page.evaluate(()=>({status:document.getElementById('live-status').textContent,detail:document.getElementById('live-detail').textContent,capture:document.getElementById('capture-status').textContent})));
    await page.screenshot({path:resolve(folder,'failed-live.png'),fullPage:true});throw error;
  });
  assert.equal(await page.locator('#matches .candidate-name').first().innerText(),'Anel sintético de teste');
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended','a stable reading freezes itself without a photo button');
  await page.getByText('Kit de teste da bancada',{exact:true}).waitFor();
  assert.equal(await page.locator('.candidate-more').first().evaluate(node=>node.open),false);
  await page.screenshot({path:resolve(folder,'desktop-result.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:resolve(folder,'mobile-result-390.png'),fullPage:true});
  await page.locator('.candidate-more summary').first().click();
  assert.equal(await page.locator('.candidate-details .code').first().innerText(),'QA0304');
  await page.locator('#matches button').first().click();
  await page.waitForFunction(()=>document.getElementById('kit-note').textContent.includes('kits'));
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  await page.locator('#next-kit').click();
  await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  if(!await page.locator('.camera-options').evaluate(node=>node.open))await page.locator('.camera-options summary').click();
  await page.locator('#snap').click();await page.waitForFunction(()=>!document.getElementById('shot').hidden);
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  await page.waitForFunction(()=>document.getElementById('live-mode').textContent==='CONGELADO');
  await page.locator('.result-options>summary').click();
  assert.equal(await page.locator('#bench').isVisible(),true,'bench evaluation is tied to a defined frozen image');
  await page.locator('#scanner-tools>summary').click();
  await page.locator('#crop').click();
  assert.equal(await page.locator('#main').getAttribute('data-view'),'review');
  assert.equal(await page.locator('#shot').isVisible(),true,'crop must reveal the frozen frame');
  await page.locator('#crop').click();assert.equal(await page.locator('#main').getAttribute('data-view'),'result');
  await page.locator('#upload').setInputFiles({name:'invalid.jpg',mimeType:'image/jpeg',buffer:Buffer.from('not-an-image')});
  await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('formato'));
  assert.equal(await page.locator('#main').getAttribute('data-view'),'idle');
  assert.equal(await page.locator('#open-camera').isVisible(),true,'a failed upload must restore the main action');
  await page.locator('#open-camera').click();
  await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  await page.locator('#scanner-tools>summary').click();await page.locator('[data-tab=library]').click();
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  await page.locator('[data-tab=scan]').click();
  fixture.references[0].vector=Array(56).fill(1);
  await page.locator('#open-camera').click();
  await page.waitForFunction(()=>document.getElementById('results-title').textContent==='Não encontramos resultado.');
  assert.equal(await page.locator('#matches .candidate').count(),0);assert.equal(await page.locator('#result-again').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  await page.screenshot({path:resolve(folder,'mobile-no-result-390.png'),fullPage:true});
  await page.evaluate(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{throw new DOMException('Denied','NotAllowedError');}}));
  await page.locator('#result-again').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('galeria'));
  assert.deepEqual(errors,[]);assert.equal(requests.some(req=>req.method!=='GET'),false,'recognition must not upload the image');
  console.log('Scanner live: automatic reading, basic name/kits, collapsed details, no-result retry, pause/resume, manual freeze, crop, invalid upload recovery, track teardown, denied permission, mobile layout and no uploads passed.');
}finally{
  await browser?.close();await new Promise(resolve=>server.close(resolve));
}

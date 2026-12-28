// Lifecycle and resilience integration. Synthetic images are NOT accuracy evidence.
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
  const r=Math.hypot(x-SAMPLE_SIZE/2,y-SAMPLE_SIZE/2),v=r<22&&r>10?24:246;rgba.set([v,v,v,255],(y*SAMPLE_SIZE+x)*4);
}
const fixture={available:true,neural:false,references:[{id:'synthetic-ring',code:'QA0304',vector:visualDescriptor(rgba),proof:'Peça sintética'}],parts:[{code:'QA0304',description:'Anel sintético de teste',spec:{material:'Fixture',dimensions:{}},units:['PC'],suppliers:['Teste'],variants:[]}]};
const originalVector=fixture.references[0].vector;
const ring='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#f6f6f6"/><circle cx="100" cy="100" r="58" fill="#181818"/><circle cx="100" cy="100" r="26" fill="#f6f6f6"/></svg>';
const modules=new Set(['scanner-client.mjs','scanner-live.mjs','scanner-vision.mjs','scanner-views.mjs','scanner-embedding.mjs','scanner-object.mjs','scanner-runtime.mjs','scanner-planning.mjs','scanner-hybrid.mjs','scanner-workbench.mjs','scanner.css']);
const requests=[];let catalogMode='ok';
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');requests.push({url:url.pathname,method:req.method});
    if(req.method!=='GET'){res.writeHead(405);res.end();return;}
    if(url.pathname==='/scanner-de-pecas'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(scannerPage('','synthetic','admin'));return;}
    if(url.pathname==='/api/scanner/catalogo'){
      res.setHeader('Content-Type','application/json');if(catalogMode==='hang')return;
      if(catalogMode==='session'){res.writeHead(401);res.end('{}');return;}
      res.end(catalogMode==='malformed'?'{':JSON.stringify(fixture));return;
    }
    if(url.pathname==='/api/scanner/kits'){
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({kits:[{sku:'KITQA001',name:'Kit de teste da bancada',application:'',lines:[{code:'QA0304',quantity:2,unit:'PC',supplier:'Teste',raw:'QA0304: 2 PC'}],used:[{quantity:2,unit:'PC'}],quantity:0,level:'zero',sold:null}],purchases:[],historyAvailable:true,mode:'live',stockAsOf:new Date().toISOString()}));return;
    }
    if(url.pathname.startsWith('/api/scanner/fotos/')){res.setHeader('Content-Type','image/svg+xml');res.end(ring);return;}
    if(url.pathname==='/brand/logo-horizontal-claro.svg'){res.setHeader('Content-Type','image/svg+xml');res.end(await readFile(resolve('assets/identidade-visual/01-marca/logo-horizontal-claro.svg')));return;}
    const file=url.pathname.split('/').at(-1);
    if(url.pathname.startsWith('/scanner-de-pecas/')&&modules.has(file)){res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(resolve('interno/src',file)));return;}
    res.writeHead(404);res.end();
  }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,folder=resolve('.tmp/scanner-live-qa');await mkdir(folder,{recursive:true});
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route(/^https?:\/\//,r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await context.addInitScript(()=>{
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
      window.scannerQACameraRequests=(window.scannerQACameraRequests||0)+1;
      const c=document.createElement('canvas');c.width=1200;c.height=800;const ctx=c.getContext('2d');
      const draw=()=>{ctx.fillStyle='#f6f6f6';ctx.fillRect(0,0,1200,800);ctx.fillStyle='#181818';ctx.beginPath();ctx.arc(600,400,115,0,Math.PI*2);ctx.fill();ctx.fillStyle='#f6f6f6';ctx.beginPath();ctx.arc(600,400,51,0,Math.PI*2);ctx.fill();ctx.fillStyle='#ef3040';ctx.fillRect(20,20,30,30);};
      draw();const timer=setInterval(draw,120),stream=c.captureStream(8);window.scannerQATrack=stream.getVideoTracks()[0];
      const stop=window.scannerQATrack.stop.bind(window.scannerQATrack);window.scannerQATrack.stop=()=>{clearInterval(timer);stop();};return stream;
    }});
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/scanner-de-pecas');await page.waitForFunction(()=>document.getElementById('ref-count')?.textContent.includes('códigos'));
  const upload=page.locator('[data-import-photo]');assert.equal(await upload.count(),1);assert.equal(await upload.isVisible(),true);
  assert.equal(await page.locator('#upload').getAttribute('capture'),null);assert.equal(await page.locator('#native-photo').getAttribute('capture'),'environment');
  const galleryFile={name:'iphone-gallery-photo.jpg',mimeType:'image/jpeg',buffer:Buffer.from(await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=400;c.height=400;const x=c.getContext('2d');x.fillStyle='#f6f6f6';x.fillRect(0,0,400,400);x.fillStyle='#181818';x.beginPath();x.arc(200,200,116,0,Math.PI*2);x.fill();x.fillStyle='#f6f6f6';x.beginPath();x.arc(200,200,52,0,Math.PI*2);x.fill();return c.toDataURL('image/jpeg',.98).split(',')[1];
  }),'base64')};
  const analyze=async()=>{await page.locator('#analyze-shot').click();await page.waitForFunction(()=>!document.getElementById('candidates').hidden);};
  const send=async(file=galleryFile,input='#upload')=>{await page.locator(input).setInputFiles(file);await page.waitForFunction(()=>document.getElementById('main').dataset.view==='review');};
  for(const width of [1440,390,360]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:resolve(folder,'idle-'+width+'.png'),fullPage:true});}
  await page.locator('#open-camera').click();await page.waitForFunction(()=>document.getElementById('camera').videoWidth===1200);
  await page.locator('#snap').waitFor();assert.equal(await page.locator('#live-toggle').textContent(),'Ativar leitura automática');await page.waitForTimeout(700);assert.equal(await page.locator('#candidates').isVisible(),false);
  await page.locator('#snap').click();assert.equal(await page.locator('#main').getAttribute('data-view'),'review');assert.equal(await page.locator('#candidates').isVisible(),false);
  const manual=await page.locator('#shot').evaluate(c=>({w:c.width,h:c.height,corner:[...c.getContext('2d').getImageData(30,30,1,1).data]}));
  assert.equal(manual.w/manual.h,1.5);assert(manual.w>=1200);assert(manual.corner[0]>180&&manual.corner[1]<100);assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  assert.equal(await page.locator('#crop').isVisible(),true);await page.screenshot({path:resolve(folder,'preview-before-analysis.png'),fullPage:true});await analyze();
  await page.locator('#result-again').click();await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  await page.locator('.camera-options summary').click();await page.locator('#live-toggle').click();await page.waitForFunction(()=>!document.getElementById('candidates').hidden,null,{timeout:25000});
  assert.equal(await page.locator('#matches .candidate-name').first().innerText(),'Anel sintético de teste');assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  await page.getByText('Kit de teste da bancada',{exact:true}).waitFor();assert.equal(await page.locator('.candidate-more').first().evaluate(n=>n.open),false);
  await page.screenshot({path:resolve(folder,'result.png'),fullPage:true});
  await page.locator('.confirm-part').first().click();await page.waitForFunction(()=>document.getElementById('kit-note').textContent.includes('kits'));
  assert.match(await page.locator('#kits').innerText(),/2 PC/);assert.match(await page.locator('#kits').innerText(),/zerado/);
  await page.locator('#next-kit').click();await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);await page.locator('#snap').click();
  await page.locator('#crop').click();const box=await page.locator('#shot').boundingBox();await page.mouse.move(box.x+box.width*.2,box.y+box.height*.2);await page.mouse.down();await page.mouse.move(box.x+box.width*.8,box.y+box.height*.8);await page.mouse.up();
  assert.equal(await page.locator('#candidates').isVisible(),false);assert.equal(await page.locator('#analyze-shot').isEnabled(),true);
  await send(galleryFile,'#native-photo');await analyze();
  const formatSamples=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=400;c.height=400;const x=c.getContext('2d');x.fillStyle='#f6f6f6';x.fillRect(0,0,400,400);x.fillStyle='#181818';x.fillRect(90,90,220,220);
    const png=c.toDataURL('image/png'),webp=c.toDataURL('image/webp');
    c.width=6000;c.height=4000;x.fillStyle='#f6f6f6';x.fillRect(0,0,6000,4000);x.fillStyle='#181818';x.fillRect(1500,1000,3000,2000);
    return {png,webp,large:c.toDataURL('image/jpeg',.8)};
  });
  for(const [key,mime] of [['png','image/png'],['webp','image/webp'],['large','image/jpeg']]){
    await send({name:key+(key==='large'?'.jpg':'.'+key),mimeType:mime,buffer:Buffer.from(formatSamples[key].split(',')[1],'base64')});
    assert.equal(await page.locator('#shot').evaluate(c=>Math.max(c.width,c.height)<=1600),true,'decoded photo must be resized before inference');
  }
  await page.locator('#upload').setInputFiles({name:'invalid.jpg',mimeType:'image/jpeg',buffer:Buffer.from('not-an-image')});await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('formato'));assert.equal(await upload.isVisible(),true);
  await page.locator('#upload').setInputFiles({name:'huge.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(28*1024*1024+1)});await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('28 MB'));
  await page.locator('#open-camera').click();await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  const chooserPromise=page.waitForEvent('filechooser');await upload.click();const chooser=await chooserPromise,camerasBefore=await page.evaluate(()=>window.scannerQACameraRequests);
  await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});await page.waitForTimeout(450);assert.equal(await page.evaluate(()=>window.scannerQACameraRequests),camerasBefore);
  await chooser.setFiles(galleryFile);await page.waitForFunction(()=>document.getElementById('main').dataset.view==='review');assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');await analyze();
  await send();
  const queryShape=visualDescriptor(Uint8ClampedArray.from(await page.locator('#shot').evaluate((shot,size)=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d');ctx.drawImage(shot,0,0,size,size);
    return [...ctx.getImageData(0,0,size,size).data];
  },SAMPLE_SIZE)));
  fixture.references[0].vector=queryShape.map(value=>value+(value<.5?.06:-.06));
  await analyze();
  assert.equal(await page.locator('#results-title').innerText(),'Fotos parecidas para comparar');
  assert.equal(await page.locator('#matches .candidate').count(),1);
  assert.match(await page.locator('#result-note').innerText(),/semelhança é baixa/);
  fixture.references[0].vector=Array(56).fill(1);await send();await analyze();assert.equal(await page.locator('#results-title').innerText(),'Não encontramos resultado.');assert.equal(await page.locator('#matches .candidate').count(),0);assert.equal(await upload.isVisible(),true);
  await page.locator('.result-options>summary').click();assert.equal(await page.locator('#bench').isVisible(),true);
  await page.locator('#result-again').click();await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  await page.locator('.camera-options>summary').click();await page.locator('#live-toggle').click();
  await page.evaluate(()=>{const clock=Date.now;window.scannerQARestoreClock=()=>{Date.now=clock;};Date.now=()=>clock()+20000;});
  await page.waitForFunction(()=>document.getElementById('live-toggle').getAttribute('aria-pressed')==='true');
  await page.evaluate(()=>window.scannerQARestoreClock());
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'live');assert.equal(await page.locator('#snap').isVisible(),true);
  await page.locator('#snap').click();fixture.references[0].vector=originalVector;
  // Accelerate only deadlines in these fault-injection checks.
  await page.evaluate(()=>{const original=window.setTimeout;window.setTimeout=(fn,ms,...args)=>original(fn,ms>=8000?100:ms,...args);});
  catalogMode='hang';await send();await page.locator('#analyze-shot').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('catálogo'));await page.waitForFunction(()=>!document.getElementById('analyze-shot').disabled);assert.equal(await page.locator('#main').getAttribute('data-view'),'review');
  catalogMode='session';await page.locator('#analyze-shot').click();await page.waitForFunction(()=>document.getElementById('load-status').textContent.includes('Sessão expirada'));assert.equal(await page.locator('#retry-catalog').isVisible(),true);
  catalogMode='malformed';await page.locator('#retry-catalog').click();await page.waitForFunction(()=>document.getElementById('load-status').textContent.includes('resposta incompleta'));
  catalogMode='ok';await page.locator('#retry-catalog').click();await page.waitForFunction(()=>document.getElementById('retry-catalog').hidden);
  await page.evaluate(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{throw new DOMException('Denied','NotAllowedError');}}));await page.locator('#shot-actions>details>summary').click();await page.locator('#next').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('permissão'));
  await page.evaluate(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:()=>new Promise(r=>{window.scannerQALateCamera=r;})}));await page.locator('#open-camera').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('não respondeu'));
  await page.evaluate(()=>{window.scannerQALateStops=0;window.scannerQALateCamera({getTracks:()=>[{stop(){window.scannerQALateStops++;}}]});});
  await page.waitForFunction(()=>window.scannerQALateStops===1);
  fixture.neural=true;fixture.references[0].embedding=Buffer.alloc(512,255).toString('base64');
  await page.evaluate(()=>{
    window.scannerQACount=0;window.scannerQAActive=0;window.scannerQAMax=0;
    window.tf={setBackend:async()=>true,ready:async()=>{},tidy:fn=>fn(),tensor4d:()=>({div(){return this;},sub(){return this;}}),loadLayersModel:async()=>({predict:()=>{
      window.scannerQACount++;window.scannerQAActive++;window.scannerQAMax=Math.max(window.scannerQAMax,window.scannerQAActive);
      return {data:()=>new Promise(r=>{window.scannerQARelease=()=>r(new Float32Array(512).fill(1));}),dispose(){window.scannerQAActive--;}};
    },dispose(){}})};
  });
  await send();await page.locator('#analyze-shot').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('demorou demais'));assert.equal(await page.locator('#analyze-shot').isEnabled(),true);
  await page.locator('#analyze-shot').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('ainda está encerrando'));assert.equal(await page.evaluate(()=>window.scannerQACount),1);
  await send();await page.evaluate(()=>window.scannerQARelease());await page.waitForTimeout(30);assert.equal(await page.locator('#main').getAttribute('data-view'),'review');assert.equal(await page.evaluate(()=>window.scannerQAMax),1);
  assert.deepEqual(errors,[]);assert.equal(requests.some(r=>r.method!=='GET'),false);
  console.log('Scanner flow passed: manual/native/gallery preview, crop before analysis, opt-in automatic, kits after confirmation, large/invalid images, delayed picker, unknown bench, network/session/malformed replies, camera denial/timeout, GPU timeout/no queue/stale suppression, 360/390/1440 layout and no uploads.');
}finally{await browser?.close();server.closeAllConnections?.();await new Promise(r=>server.close(r));}

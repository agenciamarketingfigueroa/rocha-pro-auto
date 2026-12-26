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
const originalVector=fixture.references[0].vector;
const ring='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#f6f6f6"/><circle cx="100" cy="100" r="58" fill="#181818"/><circle cx="100" cy="100" r="26" fill="#f6f6f6"/></svg>';
const modules=new Set(['scanner-client.mjs','scanner-live.mjs','scanner-vision.mjs','scanner-embedding.mjs','scanner-object.mjs','scanner.css']);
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
      window.scannerQACameraRequests=(window.scannerQACameraRequests||0)+1;
      const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=800;
      const ctx=canvas.getContext('2d');
      const draw=()=>{
        ctx.fillStyle='#f6f6f6';ctx.fillRect(0,0,1200,800);
        ctx.fillStyle='#181818';ctx.beginPath();ctx.arc(600,400,115,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#f6f6f6';ctx.beginPath();ctx.arc(600,400,51,0,Math.PI*2);ctx.fill();
        // Small corner marks prove a manual shot preserves the complete camera
        // frame rather than silently clipping it to the automatic guide.
        ctx.fillStyle='#ef3040';ctx.fillRect(20,20,30,30);
        ctx.fillStyle='#3040ef';ctx.fillRect(1150,750,30,30);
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
  const uploadButton=page.locator('[data-import-photo]');
  assert.equal(await uploadButton.count(),1,'one upload action must remain available in every view');
  assert.equal(await uploadButton.isVisible(),true,'gallery upload must be visible before opening the camera');
  assert.equal(await page.locator('#upload').getAttribute('accept'),'image/*');
  assert.equal(await page.locator('#upload').getAttribute('capture'),null,'the native camera must not be forced instead of the iPhone gallery');
  const galleryPhoto=Buffer.from(await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=400;canvas.height=400;
    const c=canvas.getContext('2d');c.fillStyle='#f6f6f6';c.fillRect(0,0,400,400);
    c.fillStyle='#181818';c.beginPath();c.arc(200,200,116,0,Math.PI*2);c.fill();
    c.fillStyle='#f6f6f6';c.beginPath();c.arc(200,200,52,0,Math.PI*2);c.fill();
    return canvas.toDataURL('image/jpeg',.98).split(',')[1];
  }),'base64');
  const galleryFile={name:'iphone-gallery-photo.jpg',mimeType:'image/jpeg',buffer:galleryPhoto};
  await page.screenshot({path:resolve(folder,'desktop-idle.png'),fullPage:true});
  for(const width of [390,360]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile layout must not overflow at '+width);
    await page.screenshot({path:resolve(folder,'mobile-idle-'+width+'.png'),fullPage:true});
  }
  // Capture immediately, before the automatic quality/consensus gate has time
  // to accept three readings. The visible action must work without a submenu.
  await page.locator('#open-camera').click();
  await page.waitForFunction(()=>document.getElementById('camera').videoWidth===1200);
  assert.equal(await page.locator('#snap').isVisible(),true);
  assert.equal(await page.locator('.camera-options').evaluate(node=>node.open),false);
  assert.equal(await uploadButton.isVisible(),true,'gallery upload must also be available during automatic scanning');
  await page.screenshot({path:resolve(folder,'mobile-camera-actions-360.png'),fullPage:true});
  await page.locator('#snap').click();
  await page.waitForFunction(()=>!document.getElementById('candidates').hidden);
  const manualFrame=await page.locator('#shot').evaluate(canvas=>({width:canvas.width,height:canvas.height,corner:[...canvas.getContext('2d').getImageData(30,30,1,1).data]}));
  assert.equal(manualFrame.width/manualFrame.height,1.5,'manual capture must retain the camera aspect ratio');
  assert(manualFrame.width>=1200,'manual capture must preserve the available camera detail');
  assert(manualFrame.corner[0]>180&&manualFrame.corner[1]<100,'manual capture must include pixels outside the automatic guide');
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  assert.equal(await uploadButton.isVisible(),true,'gallery upload must remain visible on a result');
  await page.setViewportSize({width:1440,height:1000});
  await page.locator('#result-again').click();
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
  const invalidChooser=page.waitForEvent('filechooser');await uploadButton.click();
  await (await invalidChooser).setFiles({name:'invalid.jpg',mimeType:'image/jpeg',buffer:Buffer.from('not-an-image')});
  await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('formato'));
  assert.equal(await page.locator('#main').getAttribute('data-view'),'idle');
  assert.equal(await page.locator('#open-camera').isVisible(),true,'a failed upload must restore the main action');
  assert.equal(await uploadButton.isVisible(),true,'a failed upload must not hide the gallery action');
  await page.locator('#open-camera').click();
  await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  // Cancel the native chooser and verify the existing camera survives. A real
  // file chooser is intercepted by Playwright; dispatch cancel mirrors its
  // standard input event without opening an OS dialog in the QA run.
  const canceledChooser=page.waitForEvent('filechooser');await uploadButton.click();await canceledChooser;
  assert.equal(await page.locator('#live-toggle').getAttribute('aria-pressed'),'true','opening the picker must pause automatic recognition');
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'live');
  await page.locator('#upload').dispatchEvent('cancel');
  await page.waitForFunction(()=>document.getElementById('live-toggle').getAttribute('aria-pressed')==='false');
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'live','canceling gallery selection must preserve the camera');
  const cameraRequestsBeforeGallery=await page.evaluate(()=>window.scannerQACameraRequests);
  const galleryChooser=page.waitForEvent('filechooser');await uploadButton.click();
  const slowGalleryChooser=await galleryChooser;
  await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});
  // iPhone can regain focus before the native picker finishes delivering or
  // transcoding its image. Waiting beyond the 300ms focus fallback reproduces
  // that ordering and must not reopen the camera or clear the selected input.
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(()=>window.scannerQACameraRequests),cameraRequestsBeforeGallery,'focus before a delayed gallery change must not reopen the camera');
  assert.equal(await page.locator('#live-toggle').getAttribute('aria-pressed'),'true');
  await slowGalleryChooser.setFiles(galleryFile);
  await page.waitForFunction(()=>!document.getElementById('candidates').hidden&&document.querySelector('.candidate-name')?.textContent==='Anel sintético de teste');
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended','choosing a gallery photo must release the camera');
  assert.equal(await page.locator('#main').getAttribute('data-view'),'result');
  await page.locator('#result-again').click();await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  await page.locator('#scanner-tools>summary').click();await page.locator('[data-tab=library]').click();
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  await page.locator('[data-tab=scan]').click();
  fixture.references[0].vector=Array(56).fill(1);
  await page.locator('#open-camera').click();
  await page.waitForFunction(()=>document.getElementById('camera').videoWidth>0);
  await page.evaluate(()=>{const original=Date.now;window.scannerQARestoreClock=()=>{Date.now=original;};Date.now=()=>original()+20000;});
  await page.waitForFunction(()=>document.getElementById('live-toggle').getAttribute('aria-pressed')==='true');
  await page.evaluate(()=>window.scannerQARestoreClock());
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'live','slow automatic recognition must leave the camera available for a manual shot');
  assert.equal(await page.locator('#snap').isVisible(),true);assert.equal(await uploadButton.isVisible(),true);
  await page.screenshot({path:resolve(folder,'mobile-slow-scanner-390.png'),fullPage:true});
  await page.locator('#snap').click();
  await page.waitForFunction(()=>document.getElementById('results-title').textContent==='Não encontramos resultado.');
  assert.equal(await page.locator('#matches .candidate').count(),0);assert.equal(await page.locator('#result-again').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  assert.equal(await uploadButton.isVisible(),true,'a failed identification must offer gallery upload directly');
  await page.screenshot({path:resolve(folder,'mobile-no-result-390.png'),fullPage:true});
  // Hold a neural inference in flight, then take a manual shot. The second
  // inference resolves immediately; releasing the old one must not overwrite
  // its result or replace the full-frame capture with the automatic crop.
  fixture.references[0].vector=originalVector;fixture.references[0].embedding=Buffer.alloc(512,255).toString('base64');fixture.neural=true;
  await page.evaluate(()=>{
    const features=new Float32Array(512).fill(1);
    window.scannerQAEmbeddingHeld=false;
    window.scannerQAInferenceCount=0;window.scannerQAActiveInferences=0;window.scannerQAMaxActiveInferences=0;window.scannerQADarkPixels=[];
    window.tf={setBackend:async()=>true,ready:async()=>{},tidy:fn=>fn(),tensor4d:rgb=>{
      let dark=0;for(let i=0;i<rgb.length;i+=3)if(rgb[i]<80&&rgb[i+1]<80&&rgb[i+2]<80)dark++;
      window.scannerQADarkPixels.push(dark);return {div(){return this;},sub(){return this;}};
    },loadLayersModel:async()=>({predict:()=>{
      window.scannerQAInferenceCount++;window.scannerQAActiveInferences++;
      window.scannerQAMaxActiveInferences=Math.max(window.scannerQAMaxActiveInferences,window.scannerQAActiveInferences);
      return {data:()=>{
        if(window.scannerQAEmbeddingHeld)return Promise.resolve(features);
        window.scannerQAEmbeddingHeld=true;
        return new Promise(resolve=>{window.scannerQAReleaseEmbedding=()=>resolve(features);});
      },dispose(){window.scannerQAActiveInferences--;}};
    }})};
  });
  await page.locator('#result-again').click();
  await page.waitForFunction(()=>typeof window.scannerQAReleaseEmbedding==='function');
  assert.equal(await page.locator('#snap').isEnabled(),true,'pending automatic inference must not block manual capture');
  await page.locator('#snap').click();
  const finalShot=await page.locator('#shot').evaluate(canvas=>({width:canvas.width,height:canvas.height}));
  assert.equal(finalShot.width/finalShot.height,1.5);
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended','capture must release the camera even while the previous inference finishes');
  await page.evaluate(()=>window.scannerQAReleaseEmbedding());
  await page.waitForFunction(()=>!document.getElementById('candidates').hidden&&document.querySelector('.candidate-name')?.textContent==='Anel sintético de teste');
  assert.deepEqual(await page.locator('#shot').evaluate(canvas=>({width:canvas.width,height:canvas.height})),finalShot);
  assert.equal(await page.locator('#main').getAttribute('data-view'),'result');
  assert.equal(await page.evaluate(()=>window.scannerQATrack.readyState),'ended');
  assert.equal(await page.locator('#matches .candidate-name').first().innerText(),'Anel sintético de teste');
  const inference=await page.evaluate(()=>({count:window.scannerQAInferenceCount,maxActive:window.scannerQAMaxActiveInferences,dark:window.scannerQADarkPixels}));
  assert.equal(inference.count,3,'a cancelled reading must skip its object prediction; the current reading runs raw and object once each');
  assert.equal(inference.maxActive,1,'raw and normalized model predictions must share the same serial queue');
  assert(inference.dark[2]>inference.dark[1]*3,'the second current prediction must use the larger centered object, not a repeated raw frame');
  // The specific photographed family must remain visible even when its second
  // member would otherwise fall behind three generic visual lookalikes.
  fixture.references[0].sharedCodes=['QA0304','QA0307'];
  for(const code of ['QA0305','QA0306','QA0307']){
    fixture.parts.push({...fixture.parts[0],code,description:code==='QA0307'?'Variante da mesma foto':'Outra peça '+code});
    fixture.references.push({...fixture.references[0],id:'synthetic-'+code,code,sharedCodes:[]});
  }
  await page.locator('[data-import-photo]').click();
  await page.locator('#upload').setInputFiles(galleryFile);
  await page.waitForFunction(()=>document.querySelectorAll('#matches .candidate-name').length===3);
  assert.deepEqual(await page.locator('#matches .candidate-name').allTextContents(),['Anel sintético de teste','Variante da mesma foto','Outra peça QA0305']);
  assert.equal(await page.locator('#results-title').innerText(),'Possíveis peças');
  await page.evaluate(()=>Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{throw new DOMException('Denied','NotAllowedError');}}));
  await page.locator('#result-again').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('galeria'));
  assert.deepEqual(errors,[]);assert.equal(requests.some(req=>req.method!=='GET'),false,'recognition must not upload the image');
  console.log('Scanner live: automatic reading, visible full-frame capture, gallery upload/cancel in all views, slow-scan fallback, serial raw/object inference and cancellation, shared-photo family priority, basic name/kits, details, crop, invalid upload recovery, track teardown, denied permission, mobile layout and no uploads passed.');
}finally{
  await browser?.close();await new Promise(resolve=>server.close(resolve));
}

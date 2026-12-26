// Uses only loopback QA storage. Never opens WhatsApp or a production account.
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
process.env.PLAYWRIGHT_BROWSERS_PATH=resolve('.tmp/scanner-browsers');
const {chromium,webkit,devices}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/refund-browser-tools/node_modules/playwright');
const origin='https://127.0.0.1:4197',folder='.tmp/scanner-qa';
const localSecrets=await readFile('.tmp/scanner-test-preview/.dev.vars','utf8');
const password=localSecrets.match(/^ADMIN_PASSWORD=(.+)$/m)[1];
const enrolled=JSON.parse(await readFile('.tmp/interno-assets/scanner-index.json','utf8')).references;
const privateManifest=JSON.parse(await readFile('private/scanner-referencias.json','utf8'));
const sourceKit=privateManifest.references[0].kit,first=enrolled[0],seed=resolve('.tmp/interno-assets/scanner-fotos',first.id+'.jpg');
await mkdir(folder,{recursive:true});
const family=privateManifest.families.find(group=>group.length>=3&&group.every(c=>privateManifest.specs[c]?.dimensions?.inner));
const variant=family[1],measure=privateManifest.specs[variant].dimensions.inner.value;
const profiles=[['android',chromium,devices['Pixel 7'],{executablePath:process.env.ROCHA_CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'}],
  ['iphone',webkit,devices['iPhone 13'],{}]];
for(const [name,engine,device,launch] of profiles){
  const browser=await engine.launch({headless:true,...launch});
  try{
    const context=await browser.newContext({...device,ignoreHTTPSErrors:true}),page=await context.newPage();
    await context.route(/^https?:\/\//,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!['GET','HEAD'].includes(r.method()))writes.push(r.url());});
    await page.goto(origin+'/scanner-de-pecas');await page.waitForURL(origin+'/login');
    assert.equal((await context.request.get(origin+'/api/scanner/fotos/'+first.id)).status(),401);
    await page.locator('#password').fill(password);await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.waitForURL(origin+'/');await page.getByRole('link',{name:'Abrir scanner'}).click();
    await page.waitForFunction(()=>document.querySelector('#ref-count')?.textContent.includes('códigos'));
    assert.equal(await page.locator('#sample-img').evaluate(img=>img.decode().then(()=>img.naturalWidth>0)),true);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:folder+'/'+name+'-scanner.png',fullPage:true});
    await page.evaluate(()=>{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async constraints=>{
      if(constraints.audio!==false)throw Error('microphone');throw new DOMException('Denied','NotAllowedError');
    }});});
    await page.locator('#open-camera').click();await page.waitForFunction(()=>document.getElementById('capture-status').textContent.includes('galeria'));
    writes.length=0;
    await page.locator('#upload').setInputFiles(seed);await page.locator('#matches .candidate').first().waitFor({timeout:90000});
    assert.equal(await page.locator('#matches .candidate h3').first().innerText(),first.code);
    assert.equal(await page.locator('#capture-status').innerText(),'','model must run locally');
    assert.equal(await page.locator('#matches .candidate button').first().isDisabled(),true);
    await page.locator('#bench summary').click();await page.locator('#truth').fill(first.code);await page.locator('#record-test').click();
    assert.match(await page.locator('#test-totals').innerText(),/primeira sugestão 1\/1/);
    await page.locator('#matches .candidate .check input').first().check();await page.locator('#matches .candidate button').first().click();
    await page.locator('#kits .kit-card').first().waitFor();assert.match(await page.locator('#kit-note').innerText(),/Estoque físico/);
    await page.screenshot({path:folder+'/'+name+'-kits.png',fullPage:true});
    assert.equal(writes.length,0,'consultation and bench test must not upload anything');
    await page.locator('[data-level=zero]').click();assert.equal(await page.locator('#kits .kit-card').count(),0);
    await page.locator('#next-kit').click();assert.equal(await page.locator('#shot').evaluate(c=>c.width),1);
    await page.locator('[data-tab=library]').click();await page.locator('[data-coverage=missing]').click();
    assert((await page.locator('#library').innerText()).includes('Foto pendente'));
    await page.locator('[data-tab=scan]').click();await page.locator('#code').fill(family[0]);await page.locator('#lookup button').click();
    assert.deepEqual((await page.locator('#matches h3').allTextContents()).sort(),[...family].sort());
    await page.locator('#caliper summary').click();await page.locator('#filter-inner').fill(String(measure));assert.deepEqual(await page.locator('#matches h3').allTextContents(),[variant]);
    await page.goto(origin+'/pedido-de-compra');await page.locator('#purchase-code').fill(sourceKit);await page.locator('#purchase-search button').click();await page.locator('#add-purchase').click();
    await page.locator('#send-order').evaluate(a=>{a.href='about:blank';});await page.locator('#send-order').click();
    await page.getByRole('button',{name:'Confirmar envio ao fornecedor'}).click();await page.waitForFunction(()=>document.getElementById('history-msg').textContent.includes('Envio registrado'));
    await page.locator('#history-details summary').click();await page.locator('#sent-list button').first().click();assert((await page.locator('#history-dialog').innerText()).includes(sourceKit));
    await page.locator('#close-history').click();await page.goto(origin+'/scanner-de-pecas');await page.locator('#code').fill(first.code);
    await page.waitForFunction(()=>document.querySelector('#ref-count')?.textContent.includes('códigos'));await page.locator('#lookup button').click();await page.locator('#matches button').first().click();
    await page.locator('.purchase-note').first().waitFor();assert.match(await page.locator('.purchase-note').first().innerText(),/Borrachas Rocha/);
    await page.locator('[data-tab=admin]').click();await page.locator('#admin-code').fill(first.code);
    await page.locator('#proof').fill('Conferência em base isolada de teste');await page.locator('#verified').check();
    await page.locator('#new-ref').setInputFiles(seed);await page.locator('#ref-preview:not([hidden])').waitFor();
    const saved=page.waitForResponse(r=>r.url().endsWith('/api/scanner/referencias')&&r.request().method()==='POST');
    await page.locator('#save-ref').click();const response=await saved;assert.equal(response.status(),200,await response.text());
    await page.waitForFunction(()=>document.querySelector('#admin-status').textContent.includes('Validação salva'));
    const added=page.locator('#admin-refs .ref-row').filter({hasText:'Conferência em base isolada de teste'}).last();
    await added.locator('summary').click();await page.locator('#proof').fill('Retirada do registro de teste');await page.locator('#verified').check();
    const retired=page.waitForResponse(r=>r.url().endsWith('/api/scanner/referencias')&&r.request().method()==='POST');
    await added.getByRole('button',{name:'Retirar esta referência'}).click();assert.equal((await retired).status(),200);
    await page.locator('[data-tab=scan]').click();
    await page.evaluate(()=>{
      const original=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){return this.id==='camera'?Promise.resolve():original.call(this);};
      const track={stop:()=>{window.releasedTracks++;}};window.releasedTracks=0;
      Object.defineProperty(document.getElementById('camera'),'srcObject',{configurable:true,writable:true,value:null});
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async constraints=>{
        if(constraints.audio!==false||constraints.video.facingMode.ideal!=='environment')throw Error('constraints');
        return {getTracks:()=>[track]};
      }});
    });
    await page.locator('#open-camera').click();await page.locator('#snap').waitFor();await page.locator('[data-tab=library]').click();
    assert.equal(await page.evaluate(()=>window.releasedTracks),1);
    assert.deepEqual(errors,[]);console.log(name+' · sessão, upload privado, modelo, revisão, paquímetro, kits e histórico confirmados');
    await context.close();
  }finally{await browser.close();}
}

// MacBook layout and a real browser MediaStream from Chrome's synthetic device.
// Exercise the same capture button, permissions and track teardown used with FaceTime.
const desktop=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try {
  const context=await desktop.newContext({viewport:{width:1440,height:900},ignoreHTTPSErrors:true,permissions:['camera']});
  const page=await context.newPage();await page.goto(origin+'/login');await page.locator('#password').fill(localSecrets.match(/^STAFF_PASSWORD=(.+)$/m)[1]);
  await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(origin+'/');
  await page.getByRole('link',{name:'Abrir scanner'}).click();await page.waitForFunction(()=>document.querySelector('#ref-count')?.textContent.includes('códigos'));
  assert.equal(await page.locator('[data-tab=admin]').count(),0);
  assert.equal((await context.request.post(origin+'/api/scanner/referencias',{data:{},headers:{Origin:origin}})).status(),403);
  const bounds=await page.evaluate(()=>{const stage=document.querySelector('#stage').getBoundingClientRect(),img=document.querySelector('#sample-img').getBoundingClientRect();return img.top>=stage.top&&img.bottom<stage.bottom;});
  assert(bounds,'Catalog photo must fit inside capture frame.');await page.screenshot({path:folder+'/mac-scanner.png'});
  await page.locator('#open-camera').click();await page.waitForFunction(()=>document.querySelector('#camera').videoWidth>0);
  await page.evaluate(()=>{window.scannerTestTrack=document.querySelector('#camera').srcObject.getVideoTracks()[0];});
  await page.locator('#snap').click();await page.locator('#shot:not([hidden])').waitFor();
  assert.equal(await page.evaluate(()=>window.scannerTestTrack.readyState),'ended');
  await page.locator('#next').click();assert.equal(await page.locator('#shot').evaluate(c=>c.width),1);
  console.log('Mac · perfil equipe, câmera simulada com captura, faixa de vídeo encerrada e foto descartada');
} finally {await desktop.close();}

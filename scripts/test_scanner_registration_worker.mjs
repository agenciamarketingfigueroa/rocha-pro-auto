// Isolated local SQLite Worker + full prepared catalog. Synthetic camera views
// exercise registration semantics, never real-world accuracy or physical truth.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
await import('./build_scanner_worker.mjs');
const require=createRequire(import.meta.url),{chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
const config=JSON.parse(await readFile('interno/wrangler.jsonc','utf8'));
const folder=resolve('.tmp/scanner-registration-worker-qa'),state=resolve(folder,'state-'+Date.now());await mkdir(folder,{recursive:true});
const availablePort=async()=>{const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;};
const port=await availablePort(),inspector=await availablePort(),origin='http://127.0.0.1:'+port;
const admin=randomBytes(12).toString('hex'),staff=randomBytes(12).toString('hex');
await writeFile(resolve(folder,'.dev.vars'),'ADMIN_PASSWORD='+admin+'\nSTAFF_PASSWORD='+staff+'\nSESSION_SECRET='+randomBytes(32).toString('hex'),{mode:0o600});
await writeFile(resolve(folder,'wrangler.json'),JSON.stringify({name:'scanner-registration-isolated',main:'../worker.mjs',compatibility_date:config.compatibility_date,
  assets:{...config.assets,directory:process.env.ROCHA_SCANNER_ASSETS?resolve(process.env.ROCHA_SCANNER_ASSETS):'../interno-assets'},durable_objects:config.durable_objects,migrations:config.migrations,ratelimits:config.ratelimits}));
const child=spawn(process.execPath,[resolve('.tmp/cloudflare-tools/node_modules/wrangler/bin/wrangler.js'),'dev','--local','--ip','127.0.0.1','--port',String(port),'--inspector-port',String(inspector),
  '--config',resolve(folder,'wrangler.json'),'--persist-to',state,'--show-interactive-dev-session=false'],{cwd:folder,stdio:['ignore','pipe','pipe'],
  env:{PATH:process.env.PATH,HOME:process.env.HOME,TEMP:process.env.TEMP,TMP:process.env.TMP,WRANGLER_SEND_METRICS:'false',WRANGLER_CHECK_FOR_UPDATES:'false',WRANGLER_LOG_PATH:resolve(folder,'wrangler.log')}});
let output='';child.stdout.on('data',b=>{output=(output+b).slice(-6000);});child.stderr.on('data',b=>{output=(output+b).slice(-6000);});
let browser,page;
try{
  const started=Date.now();
  while(true){try{if((await fetch(origin+'/login',{signal:AbortSignal.timeout(1000)})).ok)break;}catch{}if(Date.now()-started>45000)throw Error('Local worker did not start: '+output.replaceAll(admin,'[local]').replaceAll(staff,'[local]'));await new Promise(r=>setTimeout(r,200));}
  browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const context=await browser.newContext({viewport:{width:390,height:844}}),errors=[],writes=[];
  await context.route(/^https?:\/\//,r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await context.route('**/scanner-registration.mjs',async route=>{const response=await route.fetch();const source=await response.text();await new Promise(r=>setTimeout(r,200));await route.fulfill({response,body:source.replace('if(!root)return null;','window.registrationInitializationCount=(window.registrationInitializationCount||0)+1;if(!root)return null;')});});
  await context.addInitScript(()=>{
    window.registrationTestAngle=0;
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
      const c=document.createElement('canvas');c.width=1000;c.height=800;const x=c.getContext('2d');
      x.fillStyle='#f6f6f6';x.fillRect(0,0,1000,800);x.fillStyle='#242426';x.fillRect(230,200,500,370);
      x.fillStyle='#f6f6f6';x.beginPath();x.arc(480,380,80+window.registrationTestAngle*3,0,Math.PI*2);x.fill();
      x.fillStyle='#a43c46';x.fillRect(280+window.registrationTestAngle*37,240,24,40);
      const stream=c.captureStream(8);window.registrationTestTrack=stream.getVideoTracks()[0];return stream;
    }});
  });
  page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname!=='/login')writes.push({path:new URL(r.url()).pathname,body:r.postDataJSON()});});
  assert.equal((await context.request.get(origin+'/api/scanner/cadastro?codigo=1023')).status(),401);
  await page.goto(origin+'/login');await page.locator('#password').fill(admin);await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(origin+'/');
  await page.goto(origin+'/scanner-de-pecas');await page.waitForFunction(()=>document.querySelector('#ref-count').textContent.includes('códigos'));
  const before=await (await context.request.get(origin+'/api/scanner/catalogo?vistas=1')).json();assert.equal(before.parts.length,1073);
  await page.evaluate(()=>{const button=document.querySelector('#register-part');button.click();button.click();});await page.locator('#reg-code').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>window.registrationInitializationCount),1);
  await page.locator('#reg-code').fill('1023');await page.locator('#reg-load').click();await page.locator('#reg-editor').waitFor({state:'visible'});
  assert.match(await page.locator('#reg-kits').textContent(),/KIT10544/);assert.equal(await page.locator('#reg-views .reg-view').count(),5);
  const capture=async(angle,index,{whole=true,crop=false}={})=>{
    await page.evaluate(n=>{window.registrationTestAngle=n;},index);
    await page.locator('#reg-views [data-view="'+angle+'"] button').filter({hasText:/Fotografar|Refazer foto/}).first().click();
    await page.waitForFunction(()=>document.querySelector('#reg-video').videoWidth>0&&!document.querySelector('#reg-snap').hidden);
    await page.locator('#reg-snap').click();assert.equal(await page.evaluate(()=>window.registrationTestTrack.readyState),'ended');
    if(crop){await page.locator('#reg-crop').click();const box=await page.locator('#reg-preview').boundingBox();await page.mouse.move(box.x+box.width*.18,box.y+box.height*.16);await page.mouse.down();await page.mouse.move(box.x+box.width*.82,box.y+box.height*.84);await page.mouse.up();}
    if(await page.locator('#reg-whole').isVisible())await page.locator(whole?'#reg-whole':'#reg-partial').check();
    await page.locator('#reg-use').click();await page.waitForFunction(()=>document.querySelector('#reg-capture').hidden,null,{timeout:65000});
    assert.equal(await page.locator('#reg-views [data-view="'+angle+'"]').getAttribute('data-status'),'photo');
  };
  for(const [index,angle]of ['front','side','oblique','detail','extra'].entries())await capture(angle,index,{whole:index>0&&index<3,crop:index===0});
  assert.equal(writes.length,0,'previews and descriptors must not enroll photos');
  const confirm=async()=>{await page.locator('#reg-responsible').fill('Automação em banco local isolado');await page.locator('#reg-proof').fill('Fixture sintética; não é validação física');await page.locator('#reg-confirmed-by').fill('Teste automatizado local');await page.locator('#reg-physical').check();await page.locator('#reg-verified').check();};
  await confirm();await page.locator('#reg-save').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('Cadastro salvo'),null,{timeout:65000});
  assert.equal(writes.length,1);assert.equal(writes[0].body.photos.length,5);assert(writes[0].body.photos.every(p=>Buffer.from(p.photo,'base64').length<=102400));
  const enrolled=await (await context.request.get(origin+'/api/scanner/cadastro?codigo=1023')).json();
  assert.equal(enrolled.views.revision,1);assert.equal(enrolled.part.viewProgress.complete,true);
  for(const key of ['front','side','oblique','detail','extra'])assert.equal(enrolled.views.angles[key].status,'photo');
  const newRefs=enrolled.references.filter(ref=>writes[0].body.photos.some(p=>p.id===ref.id));assert.equal(newRefs.length,5);
  assert.equal(newRefs.find(r=>r.angle==='front').scope,'detail');
  assert(newRefs.filter(r=>['detail','extra'].includes(r.angle)).every(r=>r.scope==='detail'&&r.vector===null&&r.objectEmbedding===null));
  const after=await (await context.request.get(origin+'/api/scanner/catalogo?vistas=1')).json();assert.equal(after.references.length,before.references.length+5);assert(after.version>before.version);
  await page.locator('#reg-code').fill('1023');await page.locator('#reg-load').click();await page.waitForFunction(()=>document.querySelector('[data-view="front"]').dataset.status==='photo'&&document.querySelector('#reg-status').textContent.includes('Ficha aberta'));
  const front=newRefs.find(r=>r.angle==='front'),frontUrl=origin+'/api/scanner/fotos/'+front.id;
  const originalFront=await (await context.request.get(frontUrl)).body();
  await page.locator('[data-view=front]').getByRole('button',{name:'Corrigir classificação'}).click();
  await page.locator('#reg-capture[data-preview=true] #reg-whole').check();
  await page.getByRole('button',{name:'Aplicar classificação'}).click();
  await page.locator('#reg-capture').waitFor({state:'hidden',timeout:65000});
  const extra=newRefs.find(r=>r.angle==='extra'),extraUrl=origin+'/api/scanner/fotos/'+extra.id;
  const originalExtra=await (await context.request.get(extraUrl)).body();
  await page.locator('[data-view=extra]').getByRole('button',{name:'Corrigir classificação'}).click();
  await page.locator('#reg-capture[data-preview=true] #reg-whole').check();
  await page.getByRole('button',{name:'Aplicar classificação'}).click();
  await page.locator('#reg-capture').waitFor({state:'hidden',timeout:65000});
  await page.locator('#reg-save').click();
  await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('Classificação salva'),null,{timeout:65000});
  assert.equal(writes.at(-1).body.photos.length,0);
  assert.equal(writes.at(-1).body.scopeOnly,true);
  const reviewed=await (await context.request.get(origin+'/api/scanner/catalogo?vistas=1')).json();
  assert.equal(reviewed.version,after.version+1);
  assert.equal(reviewed.references.find(r=>r.id===front.id).scope,'full');
  assert.equal(reviewed.references.find(r=>r.id===extra.id).scope,'full');
  assert.deepEqual(await (await context.request.get(frontUrl)).body(),originalFront);
  assert.deepEqual(await (await context.request.get(extraUrl)).body(),originalExtra);
  assert.equal((await (await context.request.get(origin+'/api/scanner/cadastro?codigo=1023')).json()).specRevision,enrolled.specRevision);
  await page.screenshot({path:resolve(folder,'saved-four-views-plus-optional.png'),fullPage:true});
  const side=page.locator('#reg-views [data-view=side]');await side.getByRole('checkbox').check();await side.getByRole('checkbox').uncheck();assert.equal(await side.getAttribute('data-status'),'photo','unchecking NA restores the saved photo');
  await side.getByRole('checkbox').check();await side.locator('.reg-na-reason').fill('Exemplo de justificativa de teste local');
  await page.locator('#reg-views [data-view=extra]').getByRole('button',{name:'Remover',exact:true}).click();
  let loseReply=true;
  await context.route('**/api/scanner/cadastro',async route=>{if(route.request().method()==='POST'&&loseReply){loseReply=false;await route.fetch();await route.abort('failed');}else await route.continue();});
  await confirm();await page.locator('#reg-save').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('rascunho foi preservado'),null,{timeout:65000});
  const savedOperation=writes.at(-1).body.operationId;
  await page.locator('#reg-save').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('Cadastro salvo'),null,{timeout:65000});
  assert.equal(writes.at(-1).body.operationId,savedOperation,'network retry must keep the same operation');
  const resumed=await (await context.request.get(origin+'/api/scanner/cadastro?codigo=1023')).json();
  assert.equal(resumed.views.revision,3,'replayed operation must not increment the revision again');assert.equal(resumed.views.angles.side.status,'na');assert.equal(resumed.views.angles.extra.status,'pending');
  const visibleReferenceUrls=await page.locator('#reg-existing img').evaluateAll(images=>images.map(img=>img.src));assert(!visibleReferenceUrls.some(url=>url.endsWith(enrolled.views.angles.side.id)||url.endsWith(enrolled.views.angles.extra.id)),'retired photos must leave the existing-photo gallery');
  await page.locator('#reg-close').click();assert.equal(await page.locator('#main').getAttribute('data-view'),'idle');
  await page.locator('#manage-scanner').click();await page.waitForFunction(()=>document.querySelector('#management-count').textContent.includes('1.073'));
  await page.locator('#management-search').fill('1023');assert.match(await page.locator('#management-rows').textContent(),/4\/4/);
  const management=await (await context.request.get(origin+'/api/scanner/gestao')).json();assert.equal(management.rows.length,1073);assert.equal(management.storage.imageCount,3);assert(management.storage.databaseBytes>0);
  await page.locator('#management-storage>summary').click();await page.screenshot({path:resolve(folder,'actual-sqlite-management.png'),fullPage:true});
  await page.locator('#management-back').click();await page.locator('#register-part').click();await page.locator('#reg-code').fill('0912');await page.locator('#reg-load').click();
  await page.waitForFunction(()=>document.querySelector('#reg-part-code').textContent==='0912');assert.equal(await page.locator('#reg-physical').isChecked(),false);assert.equal(await page.locator('#reg-verified').isChecked(),false);
  assert.match(await page.locator('#reg-kits').textContent(),/KIT10116/);await page.locator('#reg-close').click();
  const query=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1000;c.height=800;const x=c.getContext('2d');x.fillStyle='#f6f6f6';x.fillRect(0,0,1000,800);x.fillStyle='#242426';x.fillRect(230,200,500,370);x.fillStyle='#f6f6f6';x.beginPath();x.arc(480,380,89,0,Math.PI*2);x.fill();x.fillStyle='#a43c46';x.fillRect(510,240,24,40);return c.toDataURL('image/jpeg',.92).split(',')[1];});
  assert(!writes[0].body.photos.some(p=>p.photo===query),'query is a different generated image from enrollment');
  await page.locator('#upload').setInputFiles({name:'new-local-query.jpg',mimeType:'image/jpeg',buffer:Buffer.from(query,'base64')});await page.locator('#analyze-shot').click();
  await page.waitForFunction(()=>!document.querySelector('#candidates').hidden,null,{timeout:65000});
  const match=page.locator('.candidate').filter({has:page.locator('.confirm-part').filter({hasText:'Confirmar código 1023 e ver kits'})});assert.equal(await match.count(),1);
  await match.locator('.confirm-part').click();await page.waitForFunction(()=>document.querySelector('#kit-note').textContent.includes('kits')&&!document.querySelector('#kit-note').textContent.includes('Consultando'));
  assert.match(await page.locator('#kits').textContent(),/KIT10544/);
  const staffContext=await browser.newContext();await staffContext.request.post(origin+'/login',{form:{password:staff},headers:{Origin:origin}});
  assert.equal((await staffContext.request.get(origin+'/api/scanner/cadastro?codigo=1023')).status(),403);assert.equal((await staffContext.request.get(origin+'/api/scanner/gestao')).status(),403);await staffContext.close();
  assert.deepEqual(errors,[]);assert(writes.every(row=>row.path==='/api/scanner/cadastro'),'only explicit registration may write');
  console.log(JSON.stringify({catalogCodes:before.parts.length,sqliteAtomic:true,fiveViews:true,compressed:true,cropBeforeSave:true,detailSeparated:true,reopen:true,notApplicable:true,networkRetryIdempotent:true,liveIndexRefresh:true,newSyntheticQuery:true,kits:'KIT10544',realPhysicalTruth:false,case116NeedsPhysicalConfirmation:true,actualLocalDatabaseBytes:management.storage.databaseBytes,activeImages:management.storage.imageCount,staffWriteRestricted:true,screenshots:folder}));
}catch(error){if(page)await page.screenshot({path:resolve(folder,'failure.png'),fullPage:true}).catch(()=>{});throw error;}
finally{await browser?.close();child.kill();}

// Guided capture behavior only. Synthetic images are not accuracy evidence.
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {registrationPanel} from '../interno/src/scanner-registration-page.mjs';
const require=createRequire(import.meta.url),{chromium,webkit,devices}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
const modules=new Set(['scanner-registration.mjs','scanner-registration.css','scanner-views.mjs','scanner-vision.mjs','scanner-runtime.mjs','scanner.css']);
const server=createServer(async(req,res)=>{
  try{const url=new URL(req.url,'http://localhost');let body,type='text/html; charset=utf-8';
    if(url.pathname==='/')body='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/scanner-de-pecas/scanner.css"><link rel="stylesheet" href="/scanner-de-pecas/scanner-registration.css"><main class="scanner">'+registrationPanel()+'<datalist id="codes"><option>1023</option><option>0012PU</option></datalist><datalist id="scanner-materials"></datalist></main><script type="module" src="/bootstrap.mjs"></script>';
    else if(url.pathname==='/bootstrap.mjs'){body=await readFile('scripts/scanner-registration-fixture.mjs');type='text/javascript';}
    else if(url.pathname.startsWith('/scanner-de-pecas/')&&modules.has(url.pathname.split('/').at(-1))){const file=url.pathname.split('/').at(-1);body=await readFile(resolve('interno/src',file));type=file.endsWith('.css')?'text/css':'text/javascript';}
    else if(url.pathname.startsWith('/api/scanner/fotos/')){type='image/webp';body=await readFile('assets/site/frontier-hero-800.webp');}
    else{res.writeHead(404);res.end();return;}res.setHeader('Content-Type',type);res.end(body);
  }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,folder=resolve('.tmp/scanner-registration-qa');await mkdir(folder,{recursive:true});
let browser;
try{
  const safari=process.argv.includes('--webkit');
  browser=await (safari?webkit:chromium).launch({headless:true,...(safari?{}:{executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'})});
  const context=await browser.newContext(safari?devices['iPhone 13']:{viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await context.route(/^https?:\/\//,r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/'+(safari?'?personal=1':''));await page.locator('#registration-panel').waitFor({state:'visible'});
  await page.locator('#reg-code').fill('1023');await page.locator('#reg-load').click();await page.locator('[data-view=front]').waitFor();
  assert.equal(await page.locator('.reg-view').count(),5);assert.match(await page.locator('#reg-progress').innerText(),/0 \/ 4/);
  await page.screenshot({path:resolve(folder,'four-views-mobile.png'),fullPage:true});
  if(!safari){
  await page.locator('[data-view=front]').getByRole('button',{name:'Fotografar',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('#reg-video').videoWidth===1200);await page.locator('#reg-snap').click();
  assert.equal(await page.locator('#reg-whole').isChecked(),false);
  await page.locator('#reg-crop').click();const rect=await page.locator('#reg-preview').boundingBox();
  await page.mouse.move(rect.x+rect.width*.2,rect.y+rect.height*.2);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.8,rect.y+rect.height*.8);await page.mouse.up();
  await page.locator('#reg-whole').check();await page.screenshot({path:resolve(folder,'capture-front-mobile.png'),fullPage:true});
  await page.locator('#reg-use').click();await page.locator('#reg-capture').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.registrationQATrack.readyState),'ended');
  }
  await page.locator('[data-view=side]').getByRole('checkbox').check();
  await page.locator('[data-view=side] .reg-na-reason').fill('Peça sem lateral distinta, conferida fisicamente.');
  assert.match(await page.locator('#reg-progress').innerText(),safari?/1 \/ 4/:/2 \/ 4/);
  async function gallery(slot,variant,whole=false){
    const png=await page.evaluate(n=>{const c=document.createElement('canvas');c.width=1000;c.height=800;const x=c.getContext('2d');x.fillStyle='#f8f8f8';x.fillRect(0,0,1000,800);x.fillStyle='#161616';x.fillRect(200,150,600,500);x.fillStyle='#f8f8f8';x.beginPath();x.arc(500,400,100+n*3,0,Math.PI*2);x.fill();x.fillStyle='rgb('+(100+n*15)+',15,15)';x.fillRect(220,170,50+n*5,50);return c.toDataURL('image/png').split(',')[1];},variant);
    const choice=page.waitForEvent('filechooser');await page.locator('[data-view='+slot+']').getByRole('button',{name:'Galeria',exact:true}).click();
    await (await choice).setFiles({name:'fixture-'+slot+'.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await page.locator('#reg-use').waitFor({state:'visible'});
    if(['front','side','oblique','extra'].includes(slot)){
      assert.equal(await page.locator('#reg-whole').isVisible(),true);
      assert.equal(await page.locator('#reg-use').isDisabled(),true);
      const bounds=await page.locator('#reg-whole-label').boundingBox();
      assert(bounds.y>=0&&bounds.y+bounds.height<=844);
      await page.locator(whole?'#reg-whole':'#reg-partial').check();
    }else assert.equal(await page.locator('#reg-whole-label').isVisible(),false);
    await page.locator('#reg-use').click();await page.locator('#reg-capture').waitFor({state:'hidden'});
  }
  if(safari)await gallery('front',1,true);
  await gallery('oblique',2,true);await gallery('detail',3);await gallery('extra',4,true);
  assert.match(await page.locator('#reg-progress').innerText(),/4 \/ 4.*extra/);
  await page.locator('#reg-close').click();assert.equal(await page.locator('#registration-panel').isVisible(),false);
  await page.evaluate(()=>window.registrationController.open());assert.match(await page.locator('#reg-status').innerText(),/Rascunho preservado/);
  const confirm=async()=>{
    if(safari){assert.equal(await page.locator('#reg-audit-fields').getAttribute('open'),null);assert.equal(await page.locator('#reg-physical').getAttribute('required'),null);return;}
    await page.locator('#reg-responsible').fill('Operador de teste');await page.locator('#reg-proof').fill('Ficha de teste conferida');await page.locator('#reg-confirmed-by').fill('Conferente fixture');await page.locator('#reg-physical').check();await page.locator('#reg-verified').check();
  };
  await confirm();
  await page.locator('#reg-save').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('interrompida'));
  assert.equal(await page.locator('.reg-view-image').count(),4,'connection loss must preserve prepared photos');
  await page.locator('#reg-save').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('Cadastro salvo'));
  const first=await page.evaluate(()=>window.registrationQA);
  assert.equal(first.commits,1,'lost response retry must not create a second commit');assert.equal(first.payloads.length,2);assert.equal(first.payloads[0].operationId,first.payloads[1].operationId);
  assert.equal(first.payloads[0].photos.length,4);assert(first.payloads[0].photos.every(p=>Buffer.from(p.photo,'base64').length<=102400));
  const optional=first.payloads[0].photos.find(p=>p.angle==='extra');
  assert.equal(optional.scope,'full');
  assert.equal(optional.wholePiece,true);
  assert(first.payloads[0].photos.filter(p=>p.angle==='detail').every(p=>p.vector===null&&p.objectEmbedding===null&&p.scope==='detail'));
  assert(first.descriptors.every(p=>Math.max(p.w,p.h)>600),'descriptors must precede JPEG downsampling');
  assert.equal(first.payloads[0].angles.side.status,'na');assert(first.catalogRefreshes>0);
  await page.evaluate(()=>window.registrationController.open('1023'));await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('Ficha aberta'));
  assert.match(await page.locator('[data-view=side]').innerText(),/Não se aplica/);
  await gallery('side',5,false);
  assert.match(await page.locator('[data-view=side]').innerText(),/Recorte parcial/);
  await confirm();
  await page.locator('#reg-save').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('Cadastro salvo'));
  const second=await page.evaluate(()=>window.registrationQA);assert.equal(second.commits,2);assert.notEqual(second.payloads[2].operationId,second.payloads[1].operationId);
  assert.equal(second.payloads[2].photos.length,1);assert.equal(second.payloads[2].photos[0].angle,'side');assert.equal(second.payloads[2].photos[0].scope,'detail');assert.equal(second.payloads[2].photos[0].vector,null);assert.equal(second.payloads[2].photos[0].wholePiece,false);
  await page.locator('[data-view=side]').getByRole('button',{name:'Corrigir classificação'}).click();
  await page.locator('#reg-whole').check();
  await page.getByRole('button',{name:'Aplicar classificação'}).click();
  await page.locator('#reg-capture').waitFor({state:'hidden'});
  assert.equal(await page.locator('#reg-save').innerText(),'Salvar classificação das fotos');
  await page.locator('#reg-save').click();
  await page.waitForFunction(()=>window.registrationQA.commits===3);
  const added=await page.evaluate(()=>window.registrationQA.payloads.at(-1));
  assert.equal(added.photos.length,0);
  assert.equal(added.scopeOnly,true);
  assert.equal(added.reclassifications[0].id,second.payloads[2].photos[0].id);
  assert.equal(added.reclassifications[0].wholePiece,true);
  if(safari){
    assert.equal(added.verified,false);assert.equal(added.physicalConfirmed,false);
    assert.deepEqual(errors,[]);
    console.log('WebKit iPhone: classificação explícita na prévia, correção do JPEG salvo e auditoria pessoal recolhida.');
  }else{
  await page.screenshot({path:resolve(folder,'complete-five-views-mobile.png'),fullPage:true});
  await page.locator('#reg-next').click();assert.equal(await page.locator('#registration-panel').isVisible(),true);assert.equal(await page.locator('#reg-editor').isVisible(),false);
  await page.locator('#reg-code').fill('0012PU');await page.locator('#reg-load').click();await page.locator('[data-view=front]').waitFor();assert.equal(await page.locator('#reg-part-code').innerText(),'0012PU');
  await page.evaluate(()=>{window.registrationQADeny=true;});await page.locator('[data-view=front]').getByRole('button',{name:'Fotografar',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#reg-capture-status').textContent.includes('recusado'));
  assert.equal(await page.locator('#reg-gallery').isEnabled(),true);await page.locator('#reg-capture-close').click();
  await page.locator('.reg-specs>summary').first().click();await page.locator('#reg-material').fill('PU conferido de teste');await confirm();
  await page.evaluate(()=>{window.registrationQAConflict=true;});await page.locator('#reg-save').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('alterada'));
  assert.equal(await page.locator('#reg-material').inputValue(),'PU conferido de teste','concurrent-save rejection must preserve the draft');
  assert.equal(await page.locator('#reg-discard-switch').isVisible(),true);assert.equal(await page.evaluate(()=>window.registrationQA.commits),3);
  await page.locator('#reg-discard-switch').click();await page.waitForFunction(()=>document.querySelector('#reg-status').textContent.includes('Ficha aberta'));assert.equal(await page.locator('#reg-material').inputValue(),'Borracha');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await page.evaluate(()=>localStorage.length),0);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({fourViewsPlusOptional:true,manualCameraAndCrop:true,gallery:true,notApplicable:true,partialViewsDetailOnly:true,descriptorsBeforeCompression:true,under100KiB:true,physicalConfirmation:true,lostResponseRetryIdempotent:true,draftPreserved:true,nextPiece:true,exactCode:true,cameraDeniedGalleryAvailable:true,noPhotoPersistence:true,screenshots:folder}));
  }
}finally{await browser?.close();await new Promise(r=>server.close(r));}

// Real Worker documents/client modules; local read-only API/authentication fixtures.
// Chromium emulation cannot reproduce a physical Safari keyboard or focus zoom.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import worker from '../interno/src/worker.mjs';
import {createSalesPreview} from './preview_sales_private.mjs';
import {SAMPLE_SIZE,visualDescriptor} from '../interno/src/scanner-vision.mjs';
import {emptyViewAngles} from '../interno/src/scanner-views.mjs';
const require=createRequire(import.meta.url),{chromium}=require('../.tmp/sales-test-tools/node_modules/playwright');
const folder=resolve('.tmp/mobile-input-qa');await mkdir(folder,{recursive:true});
const pixels=new Uint8ClampedArray(SAMPLE_SIZE*SAMPLE_SIZE*4);
for(let y=0;y<SAMPLE_SIZE;y++)for(let x=0;x<SAMPLE_SIZE;x++){
  const r=Math.hypot(x-SAMPLE_SIZE/2,y-SAMPLE_SIZE/2),v=r<22&&r>10?24:246;pixels.set([v,v,v,255],(y*SAMPLE_SIZE+x)*4);
}
const parts=[{code:'0001',description:'Bucha fixture',spec:{material:'Borracha',dimensions:{outer:{value:37},inner:{value:14.2}}},variants:['0001A']},
  {code:'0001A',description:'Bucha fixture maior',spec:{material:'Borracha',dimensions:{outer:{value:41.5},inner:{value:14.2}}},variants:['0001']}]
  .map(p=>({...p,units:['PC'],suppliers:['BORRACHAS ROCHA']}));
const catalog={available:true,neural:false,parts,references:[{id:'fixture',code:'0001',vector:visualDescriptor(pixels),sharedCodes:['0001','0001A']}]};
const line={code:'0001A',quantity:2,unit:'PC',supplier:'BORRACHAS ROCHA',raw:'0001A: 2 PC'};
const kits=[{sku:'KIT0001',name:'Kit fixture',quantity:0,level:'zero',used:[{quantity:2,unit:'PC'}],lines:[line],photos:[],sold:null,photo:null,conflict:false}];
const ring='<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#f6f6f6"/><circle cx="100" cy="100" r="58" fill="#181818"/><circle cx="100" cy="100" r="26" fill="#f6f6f6"/></svg>';
const writes=[],assetTypes={'.css':'text/css','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const adapter={async fetch(request,env){
  const path=new URL(request.url).pathname;
  if(path.startsWith('/api/scanner/')){
    if(request.method!=='GET'){writes.push(path);return Response.json({error:'Fixture read only'},{status:405});}
    if(path==='/api/scanner/catalogo')return Response.json(catalog);
    if(path==='/api/scanner/kits')return Response.json({kits,purchases:[],mode:'live',stockAsOf:new Date().toISOString(),historyAvailable:true});
    if(path==='/api/scanner/cadastro')return Response.json({part:parts[0],references:[],views:{revision:0,angles:emptyViewAngles()},specRevision:0,kits});
    if(path.startsWith('/api/scanner/fotos/'))return new Response(ring,{headers:{'Content-Type':'image/svg+xml'}});
    if(path==='/api/scanner/gestao')return Response.json({rows:[],summary:{codes:2,withReferences:1,complete:0,withoutPhotos:1,incomplete:2,pendingMeasures:2,conflicts:0},stock:{available:false},storage:{databaseBytes:0,ratio:null,imageBytes:0,imageCount:0,accountNote:'Fixture',estimates:[],sources:{limits:'https://developers.cloudflare.com/durable-objects/platform/limits/'}}});
  }
  if(path==='/api/compras/pedidos')return Response.json({orders:[],mode:'local',message:'Fixture'});
  if(path.startsWith('/api/')&&request.method!=='GET'){writes.push(path);return Response.json({error:'Fixture read only'},{status:405});}
  const original=env.PRIVATE_ASSETS;
  return worker.fetch(request,{...env,AUTH_USERS_JSON:JSON.stringify({'00000000-0000-4000-8000-000000000001':'admin'}),PRIVATE_ASSETS:{async fetch(assetRequest){
    const pathname=new URL(assetRequest.url).pathname;
    const file=pathname.startsWith('/scanner-ui/')?'interno/src/'+pathname.slice('/scanner-ui/'.length):'.tmp/interno-assets'+pathname;
    if(!pathname.includes('..'))try{const body=await readFile(file),extension=file.slice(file.lastIndexOf('.'));return new Response(body,{headers:{'Content-Type':assetTypes[extension]||'text/html; charset=utf-8'}});}catch{}
    return original.fetch(assetRequest);
  }}});
}};
const {server,restore}=await createSalesPreview(adapter);await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const selector='input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]):not([type=button]):not([type=reset]):not([type=range]):not([type=color]):not([type=image]),textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox]';
const report={engine:'Chromium emulation; physical Safari not tested',generatedAt:new Date().toISOString(),checks:[],clipboardFallback:[],failures:[],errors:[],writes,coverage:[]};
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const profiles=[['iphone360',360,800,true,'iPhone'],['iphone390',390,844,true,'iPhone'],['iphone430',430,932,true,'iPhone'],['iphoneLandscape844',844,390,true,'iPhone'],['android412',412,915,true,'Android'],['desktop1440',1440,1000,false,'Desktop']];
  for(const [profile,width,height,mobile,platform]of profiles){
    const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1,
      ...(platform==='iPhone'?{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}:platform==='Android'?{userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'}:{})});
    await context.route(/^https?:\/\//,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>report.errors.push({profile,path:new URL(page.url()).pathname,error:e.message}));
    const snapshot=async state=>{
      const result=await page.evaluate(({selector,state})=>{
        const controls=[...document.querySelectorAll(selector)].map((node,index)=>{const css=getComputedStyle(node),rect=node.getBoundingClientRect();return {key:node.id?'#'+node.id:node.getAttribute('name')||node.getAttribute('aria-label')||node.tagName.toLowerCase()+'.'+String(node.className||'').trim().replace(/\s+/g,'.')+':'+index,tag:node.tagName,type:node.getAttribute('type')||'',font:parseFloat(css.fontSize),placeholderFont:node.hasAttribute('placeholder')?parseFloat(getComputedStyle(node,'::placeholder').fontSize):null,height:rect.height,visible:Boolean(node.getClientRects().length)&&css.visibility!=='hidden'};});
        const style=document.getElementById('mobile-inputs-style');if(style)style.disabled=true;
        const baseline=[...document.querySelectorAll(selector)].map((node,index)=>({key:controls[index].key,font:parseFloat(getComputedStyle(node).fontSize)}));if(style)style.disabled=false;
        return {state,path:location.pathname,contentType:document.contentType,viewport:document.querySelector('meta[name=viewport]')?.content||'',controls,baseline,sharedStyleCount:Number(Boolean(style)),overflow:document.documentElement.scrollWidth>innerWidth+1,scrollWidth:document.documentElement.scrollWidth,width:innerWidth,scale:visualViewport?.scale||1};
      },{selector,state});
      report.checks.push({profile,...result});
      if(result.contentType==='text/html'&&result.sharedStyleCount!==1)report.failures.push({profile,state,error:'missing shared mobile stylesheet'});
      if(result.contentType==='text/html'&&(!/width=device-width/.test(result.viewport)||!/initial-scale=1(?:\D|$)/.test(result.viewport)||/maximum-scale|user-scalable\s*=\s*(?:no|0)/i.test(result.viewport)))report.failures.push({profile,state,error:'viewport',value:result.viewport});
      for(const control of result.controls)if(mobile&&control.font<16)report.failures.push({profile,state,error:'font',...control});
      for(const control of result.controls)if(mobile&&control.placeholderFont!==null&&control.placeholderFont<16)report.failures.push({profile,state,error:'placeholder font',...control});
      if(result.overflow)report.failures.push({profile,state,error:'overflow',width:result.width,scrollWidth:result.scrollWidth});
      if(!mobile)for(const [index,control]of result.controls.entries())if(control.font!==result.baseline[index].font)report.failures.push({profile,state,error:'desktop typography changed',key:control.key});
      // Focus every currently reachable control. Focus itself must preserve data.
      for(const node of await page.locator(selector).all())if(await node.isVisible()&&await node.isEnabled()){
        const before=await node.evaluate(n=>'value'in n?n.value:n.textContent);await node.focus();
        assert.equal(await node.evaluate(n=>'value'in n?n.value:n.textContent),before);
      }
      return result;
    };
    const visit=async path=>{await page.goto(origin+path,{waitUntil:'networkidle'});await snapshot(path);};
    const details=async()=>page.locator('details').evaluateAll(nodes=>nodes.forEach(node=>node.open=true));
    await visit('/login');
    await page.locator('#email').fill('preview@example.test');await page.locator('#password').fill('incorrect-password');
    await Promise.all([page.waitForNavigation(),page.getByRole('button',{name:'Entrar',exact:true}).click()]);
    assert.equal(await page.locator('[role=alert]').isVisible(),true);await snapshot('login-error');
    for(const path of ['/nao-sei-a-senha','/convite#token_hash='+'a'.repeat(64),'/recuperar-senha#token_hash='+'b'.repeat(64)])await visit(path);
    await page.locator('#password').fill('fixture-password-1');await page.locator('#confirm').fill('fixture-password-2');await page.locator('button[type=submit]').click();
    assert.match(await page.locator('#message').textContent(),/coincidem/);await snapshot('password-mismatch');
    await page.goto(origin+'/login');await page.locator('#email').fill('preview@example.test');await page.locator('#password').fill('preview-only');
    await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(origin+'/');await snapshot('hub');
    for(const path of ['/consulta','/pedido-de-compra','/custos','/painel-vendas','/painel-vendas/tv','/painel-expedicao','/painel-expedicao/tv','/mercado-livre','/admin/importacao']){
      await visit(path);await details();await snapshot(path+' expanded');
      if(path==='/consulta'){
        await page.locator('#search').fill('10544');await page.locator('#quantity').fill('2');
        await page.locator('#find').click();await snapshot('consulta-kit-composition');
        await page.evaluate(()=>{
          Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async()=>{throw Error('Forced local clipboard fallback');}});
          document.execCommand=()=>{const node=document.querySelector('textarea');window.clipboardInputFont=parseFloat(getComputedStyle(node).fontSize);return true;};
        });
        await page.getByRole('button',{name:'Copiar ficha',exact:true}).click();
        const font=await page.evaluate(()=>window.clipboardInputFont);report.clipboardFallback.push({profile,font});
        if(mobile&&font<16)report.failures.push({profile,state:'clipboard-fallback',error:'font',font});
      }
      if(path==='/pedido-de-compra'){
        await page.locator('#purchase-code').fill('KIT10544');await page.locator('#purchase-search').evaluate(form=>form.requestSubmit());
        await page.locator('#candidate-code-0').waitFor();await snapshot('purchase-dynamic-candidates');
        await page.locator('#candidate-qty-0').fill('0');await snapshot('purchase-invalid-quantity');
        await page.locator('#candidate-qty-0').fill('2');
        if(await page.locator('#add-purchase').isEnabled())await page.locator('#add-purchase').click();
        await snapshot('purchase-draft-order-quantities');
        await page.locator('#history-dialog').evaluate(dialog=>dialog.showModal());await snapshot('purchase-history-dialog');
        await page.locator('#close-history').click();
      }
      const controls=page.locator(selector);for(let index=0;index<await controls.count();index++){
        const node=controls.nth(index);if(!await node.isVisible()||!await node.isEnabled()||!await node.isEditable())continue;
        const tag=await node.evaluate(n=>n.tagName),type=await node.getAttribute('type');
        if(tag==='SELECT'){const value=await node.locator('option:not([disabled])').last().getAttribute('value');if(value!==null)await node.selectOption(value);}
        else if(type==='number')await node.fill('2');
        else if(type==='date')await node.fill('2026-12-26');
        else if(type==='time')await node.fill('15:00');
        else await node.fill('fixture');
        const before=await node.inputValue();await node.focus();assert.equal(await node.inputValue(),before);
      }
      await snapshot(path+' filled');
      if(width===390)await page.screenshot({path:resolve(folder,path.replaceAll('/','_')+'.png'),fullPage:true});
    }
    await visit('/scanner-de-pecas');await page.waitForFunction(()=>document.querySelector('#ref-count').textContent.includes('códigos'));
    await page.locator('#scanner-tools>summary').click();await page.locator('[data-tab=library]').click();await details();await snapshot('scanner-library');
    await page.locator('[data-tab=admin]').click();await page.locator('#admin-code').fill('0001');await page.locator('#admin-code').press('Tab');
    await page.locator('#admin-editor').waitFor({state:'visible'});await details();await snapshot('scanner-admin');
    await page.locator('#register-part').click();await page.locator('#reg-code').fill('0001');await page.locator('#reg-load').click();
    await page.locator('#reg-editor').waitFor({state:'visible'});await details();
    await page.locator('#reg-views [data-view=side]').getByRole('checkbox').check();await page.locator('#reg-views [data-view=side] .reg-na-reason').fill('Sem vista distinta nesta fixture');
    await snapshot('scanner-registration-not-applicable');
    if(width===390)await page.screenshot({path:resolve(folder,'scanner-registration.png'),fullPage:true});
    await page.locator('#reg-close').click();await page.locator('#manage-scanner').click();await page.locator('#management-search').waitFor({state:'visible'});await snapshot('scanner-management');
    await page.locator('#management-back').click();
    const png=await page.evaluate(async svg=>{const img=new Image();img.src='data:image/svg+xml;base64,'+btoa(svg);await img.decode();const canvas=document.createElement('canvas');canvas.width=200;canvas.height=200;canvas.getContext('2d').drawImage(img,0,0);return canvas.toDataURL('image/png').split(',')[1];},ring);
    await page.locator('#upload').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});await page.locator('#analyze-shot').click();
    await page.locator('#decisive-measure').waitFor({state:'visible'});await details();await snapshot('scanner-results-measures-and-test');
    await page.locator('#decisive-measure').fill('41.5');await page.locator('#decisive-measure').press('Tab');await page.waitForFunction(()=>document.querySelectorAll('.candidate').length===1);
    await page.locator('.confirm-part').click();await page.locator('#assembly details').waitFor();await details();await snapshot('scanner-planning-dynamic');
    if(width===390)await page.screenshot({path:resolve(folder,'scanner-planning.png'),fullPage:true});
    report.coverage.push({profile,states:report.checks.filter(c=>c.profile===profile).length});
    await writeFile(resolve(folder,'computed-styles.json'),JSON.stringify(report,null,2));console.log(profile+' computed styles checked');
    await context.close();
  }
  assert.equal(writes.length,0,'No business write may be sent from a style audit');
  assert.deepEqual(report.errors,[],'Unexpected client errors during the style audit');
}catch(error){report.fatal=error.stack;throw error;}
finally{await writeFile(resolve(folder,'computed-styles.json'),JSON.stringify(report,null,2));await browser?.close();await new Promise(r=>server.close(r));restore();}
console.log(JSON.stringify({states:report.checks.length,editableObservations:report.checks.reduce((n,c)=>n+c.controls.length,0),failures:report.failures.length,errors:report.errors.length,coverage:report.coverage,artifacts:folder}));
if(report.failures.length){console.log(JSON.stringify(report.failures.slice(0,20)));process.exitCode=1;}

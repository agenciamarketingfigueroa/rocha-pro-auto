// Chromium geometry/scroll emulation only: this does not reproduce the Safari/iPhone keyboard.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {internalDocument} from '../interno/src/internal-ui.mjs';
import {registrationPanel} from '../interno/src/scanner-registration-page.mjs';
import {mobileInputHead} from '../interno/src/mobile-input-styles.mjs';

const require=createRequire(import.meta.url),{chromium}=require('../.tmp/sales-test-tools/node_modules/playwright');
const modules=new Set(['scanner-registration.mjs','scanner-registration.css','scanner-views.mjs','scanner-vision.mjs','scanner-runtime.mjs','scanner.css']);
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://localhost');let body,type='text/html; charset=utf-8';
    if(url.pathname==='/')body=internalDocument('Teste de geometria do teclado','<link rel="stylesheet" href="/scanner-de-pecas/scanner.css"><link rel="stylesheet" href="/scanner-de-pecas/scanner-registration.css">','<main id="main" class="scanner">'+registrationPanel()+'<datalist id="codes"><option>1023</option></datalist><datalist id="scanner-materials"></datalist></main>','<script type="module" src="/bootstrap.mjs"></script>').replace('</head>',mobileInputHead+'</head>');
    else if(url.pathname==='/bootstrap.mjs'){body=await readFile('scripts/scanner-registration-fixture.mjs');type='text/javascript';}
    else if(url.pathname.startsWith('/scanner-de-pecas/')&&modules.has(url.pathname.split('/').at(-1))){const file=url.pathname.split('/').at(-1);body=await readFile(resolve('interno/src',file));type=file.endsWith('.css')?'text/css':'text/javascript';}
    else if(url.pathname.startsWith('/brand/')){body='<svg xmlns="http://www.w3.org/2000/svg"/>';type='image/svg+xml';}
    else{res.writeHead(404);res.end();return;}
    res.setHeader('Content-Type',type);res.end(body);
  }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port,folder=resolve('.tmp/mobile-keyboard-qa');
await mkdir(folder,{recursive:true});
const scenarios=[
  {name:'iphone-width-360',width:360,height:780,mobile:true},
  {name:'iphone-width-390',width:390,height:844,mobile:true},
  {name:'iphone-width-430',width:430,height:932,mobile:true},
  {name:'android-width-412',width:412,height:915,mobile:true},
  {name:'desktop-1440',width:1440,height:900,mobile:false},
];
const results=[];let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  for(const scenario of scenarios){
    const context=await browser.newContext({viewport:{width:scenario.width,height:scenario.height},isMobile:scenario.mobile,hasTouch:scenario.mobile,deviceScaleFactor:scenario.mobile?3:1});
    await context.route(/^https?:\/\//,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin);await page.locator('#registration-panel').waitFor({state:'visible'});
    assert.equal(await page.locator('meta[name=viewport]').getAttribute('content'),'width=device-width,initial-scale=1');
    await page.locator('#reg-code').fill('1023');await page.locator('#reg-load').click();await page.locator('[data-view=front]').waitFor();
    await page.locator('[data-view=side] input[type=checkbox]').check();
    await page.locator('.reg-specs').evaluate(node=>node.open=true);
    const values={'#reg-responsible':'Operador de teste','#reg-proof':'Conferência física sem envio','#reg-inner':'12.5','[data-view=side] .reg-na-reason':'Sem lateral distinta'};
    const fields=[];
    for(const [selector,value] of Object.entries(values)){
      await page.locator(selector).fill(value);await page.locator(selector).focus();
      // A smaller layout viewport is an explicit stress test, not Safari visualViewport behavior.
      await page.setViewportSize({width:scenario.width,height:320});
      await page.locator(selector).scrollIntoViewIfNeeded();
      const geometry=await page.locator(selector).evaluate(node=>{const rect=node.getBoundingClientRect(),style=getComputedStyle(node);return {top:rect.top,bottom:rect.bottom,left:rect.left,right:rect.right,height:rect.height,focused:document.activeElement===node,value:node.value,overflow:getComputedStyle(document.body).overflowY,fontSize:parseFloat(style.fontSize),touchAction:style.touchAction,visualScale:visualViewport?.scale??1};});
      assert(geometry.focused,scenario.name+' retains focus '+selector);
      assert.equal(geometry.value,value,scenario.name+' preserves value '+selector);
      assert(geometry.top>=-1&&geometry.bottom<=321,scenario.name+' focused field can be reached '+selector+' '+JSON.stringify(geometry));
      assert(geometry.left>=-1&&geometry.right<=scenario.width+1,scenario.name+' no field overflow '+selector);
      assert(!['hidden','clip'].includes(geometry.overflow),scenario.name+' body scroll remains available');
      assert(!['none','pan-x','pan-y'].includes(geometry.touchAction),scenario.name+' field permits manual pinch');
      if(scenario.mobile)assert(geometry.fontSize>=16,scenario.name+' focused mobile font floor '+selector+' '+geometry.fontSize);
      else assert(Math.abs(geometry.fontSize-(selector.includes('reg-na-reason')?12:14.08))<.01,scenario.name+' desktop field typography is unchanged '+selector);
      fields.push({selector,...geometry});
      await page.setViewportSize({width:scenario.width,height:scenario.height});
    }
    await page.locator('[data-view=front]').getByRole('button',{name:'Fotografar',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#reg-video').videoWidth===1200);
    await page.locator('#reg-snap').click();
    const session=await context.newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:44,right:34,left:34,bottom:34}});
    await page.setViewportSize({width:scenario.width,height:320});
    const modal=page.locator('#reg-capture');
    await modal.evaluate(node=>{node.scrollTop=0;});
    const insets=await modal.evaluate(node=>{const s=getComputedStyle(node);return {top:parseFloat(s.paddingTop),left:parseFloat(s.paddingLeft),right:parseFloat(s.paddingRight),overflowY:s.overflowY,scrollHeight:node.scrollHeight,clientHeight:node.clientHeight,touchAction:s.touchAction};});
    assert(insets.top>=44&&insets.left>=34&&insets.right>=34,scenario.name+' modal safe area padding '+JSON.stringify(insets));
    assert.equal(insets.overflowY,'auto');assert(insets.scrollHeight>insets.clientHeight,scenario.name+' modal is independently scrollable');
    await page.locator('#reg-use').scrollIntoViewIfNeeded();
    const use=await page.locator('#reg-use').boundingBox();
    assert(use.y>=0&&use.y+use.height<=321,scenario.name+' photo action remains reachable');
    assert(await modal.evaluate(node=>node.scrollTop>0),scenario.name+' modal actually scrolled');
    await page.screenshot({path:resolve(folder,scenario.name+'-reduced-viewport.png')});
    await page.locator('#reg-capture-close').scrollIntoViewIfNeeded();await page.locator('#reg-capture-close').click();
    await page.locator('#reg-capture').waitFor({state:'hidden'});
    for(const [selector,value] of Object.entries(values))assert.equal(await page.locator(selector).inputValue(),value,scenario.name+' closing photo modal preserves form '+selector);
    await session.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,right:0,left:0,bottom:0}});
    await page.setViewportSize({width:scenario.width,height:scenario.height});
    // Explicit page-scale emulation checks that the page has no code which resets manual zoom.
    await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.5});
    await page.waitForFunction(()=>visualViewport.scale>1.4);
    const zoomScale=await page.evaluate(()=>visualViewport.scale);
    await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    await page.locator('#reg-responsible').fill('Operador após zoom');
    assert.equal(await page.locator('#reg-responsible').inputValue(),'Operador após zoom');
    const overflow=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
    assert(overflow.scrollWidth<=overflow.width,scenario.name+' no document overflow '+JSON.stringify(overflow));
    assert.deepEqual(errors,[]);results.push({scenario:scenario.name,emulation:'Chromium layout resize, safe-area and page-scale emulation; no physical keyboard',fields,insets,zoomScale,overflow});
    await context.close();
  }
  await writeFile(resolve(folder,'report.json'),JSON.stringify({physicalIPhoneTested:false,results},null,2)+'\n');
  console.log('PASS: '+results.length+' viewport scenarios; focused fields, values, scroll, safe areas and manual page scale retained. Chromium emulation only.');
}finally{await browser?.close();await new Promise(done=>server.close(done));}

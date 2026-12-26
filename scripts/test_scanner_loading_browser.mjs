// A slow stylesheet must never reveal the shared light layout of the scanner.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {scannerPage} from '../interno/src/scanner-page.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
const css=await readFile(resolve('interno/src/scanner.css'));
const logo=await readFile(resolve('assets/identidade-visual/01-marca/logo-horizontal-claro.svg'));
const folder=resolve('.tmp/scanner-loading-qa');
await mkdir(folder,{recursive:true});
let stylesheetGate=Promise.resolve(),stylesheetRequested=()=>{},releaseStylesheet=()=>{};
const server=createServer(async(req,res)=>{
  if(req.url==='/scanner-de-pecas'){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(scannerPage('','loading-qa','operator'));return;
  }
  if(req.url==='/scanner-de-pecas/scanner.css'){
    stylesheetRequested();await stylesheetGate;
    res.setHeader('Content-Type','text/css');res.end(css);return;
  }
  if(req.url==='/scanner-de-pecas/scanner-client.mjs'){
    // This test isolates first rendering from catalog and recognition loading.
    res.setHeader('Content-Type','text/javascript');res.end('export {};');return;
  }
  if(req.url==='/brand/logo-horizontal-claro.svg'){
    res.setHeader('Content-Type','image/svg+xml');res.end(logo);return;
  }
  res.writeHead(404);res.end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  for(const viewport of [{width:390,height:844},{width:1440,height:1000}]){
    stylesheetGate=new Promise(resolve=>{releaseStylesheet=resolve;});
    const requested=new Promise(resolve=>{stylesheetRequested=resolve;});
    const context=await browser.newContext({viewport});
    await context.route(/^https?:\/\//,route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await context.addInitScript(()=>{
      window.scannerLoadingPaints=[];
      new PerformanceObserver(list=>{
        for(const entry of list.getEntries()){
          window.scannerLoadingPaints.push({name:entry.name,startTime:entry.startTime,
            background:getComputedStyle(document.body).backgroundColor,
            colorScheme:getComputedStyle(document.documentElement).colorScheme,
            stagePosition:getComputedStyle(document.getElementById('stage')).position});
        }
      }).observe({type:'paint',buffered:true});
    });
    const page=await context.newPage();
    await page.goto(origin+'/scanner-de-pecas',{waitUntil:'commit'});
    await requested;
    await page.waitForTimeout(600);
    const pending=await page.evaluate(()=>({
      contentfulPaints:window.scannerLoadingPaints.filter(entry=>entry.name==='first-contentful-paint'),
      background:getComputedStyle(document.body).backgroundColor,
      rootBackground:getComputedStyle(document.documentElement).backgroundColor,
      colorScheme:getComputedStyle(document.documentElement).colorScheme
    }));
    assert.equal(pending.background,'rgb(9, 9, 11)','the critical body theme must already be dark while CSS is pending');
    assert.equal(pending.rootBackground,'rgb(9, 9, 11)','the page canvas must already have the dark background');
    assert.equal(pending.colorScheme,'dark','native controls must not inherit the shared light theme');
    assert.deepEqual(pending.contentfulPaints,[],'unstyled content must not paint before the scanner stylesheet arrives');
    const releaseTime=await page.evaluate(()=>performance.now());
    releaseStylesheet();
    await page.waitForLoadState('load');
    await page.waitForFunction(()=>window.scannerLoadingPaints.some(entry=>entry.name==='first-contentful-paint'));
    const firstPaint=await page.evaluate(()=>window.scannerLoadingPaints.find(entry=>entry.name==='first-contentful-paint'));
    assert(firstPaint.startTime>=releaseTime,'first content must wait for the complete scanner stylesheet');
    assert.equal(firstPaint.background,'rgb(9, 9, 11)');
    assert.equal(firstPaint.colorScheme,'dark');
    assert.equal(firstPaint.stagePosition,'relative','the first visible content must already have the scanner layout');
    assert.equal(await page.locator('.private-label').isVisible(),false,'the shared header must not flash before the clean scanner header');
    assert.equal(await page.locator('#open-camera').isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.screenshot({path:resolve(folder,'first-render-'+viewport.width+'.png'),fullPage:true});
    console.log('PASS delayed stylesheet / '+viewport.width+'px: first content painted dark and fully styled');
    await context.close();
  }
}finally{
  releaseStylesheet();
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}

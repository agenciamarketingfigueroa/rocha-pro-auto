// Browser regression with synthetic credentials only; no production services.
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createSalesPreview} from './preview_sales_private.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright');
const {server,restore}=await createSalesPreview();
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await chromium.launch({headless:true,...(process.env.ROCHA_CHROME_PATH?{executablePath:process.env.ROCHA_CHROME_PATH}:{})});
  await mkdir('.tmp/login-qa',{recursive:true});
  for(const [name,viewport] of [['desktop',{width:1440,height:1000}],['mobile',{width:320,height:740}]]) {
    const context=await browser.newContext({viewport});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(base+'/login');
    const password=page.getByLabel('Senha',{exact:true});
    const remember=page.getByLabel('Manter conectado',{exact:true});
    assert.equal(await remember.isChecked(),false);
    await password.fill('preview-only');
    assert.equal(await password.getAttribute('type'),'password');
    await page.getByRole('button',{name:'Mostrar senha',exact:true}).click();
    assert.equal(await password.getAttribute('type'),'text');
    assert.equal(await password.inputValue(),'preview-only');
    const hide=page.getByRole('button',{name:'Ocultar senha',exact:true});
    assert.equal(await hide.getAttribute('aria-pressed'),'true');
    await hide.press('Enter');
    assert.equal(await password.getAttribute('type'),'password');
    assert.equal(await password.inputValue(),'preview-only');
    await page.locator('label[for="remember"]').click();
    assert.equal(await remember.isChecked(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.screenshot({path:`.tmp/login-qa/${name}.png`,fullPage:true});

    // Error responses keep the selection, clear the password and allow a retry.
    await page.getByLabel('E-mail',{exact:true}).fill('preview@example.test');
    await password.fill('incorrect-password');
    await Promise.all([page.waitForNavigation(),page.getByRole('button',{name:'Entrar',exact:true}).click()]);
    assert.equal(await page.getByRole('alert').isVisible(),true);
    assert.equal(await remember.isChecked(),true);
    assert.equal(await password.inputValue(),'');
    assert.equal(await password.getAttribute('type'),'password');

    for(const persistent of [false,true]) {
      await page.getByLabel('E-mail',{exact:true}).fill('preview@example.test');
      await password.fill('preview-only');
      await remember.setChecked(persistent);
      await page.getByRole('button',{name:'Mostrar senha',exact:true}).click();
      await page.getByRole('button',{name:'Entrar',exact:true}).click();
      await page.waitForURL(base+'/');
      const cookie=(await context.cookies()).find(cookie=>cookie.name==='__Host-rochapro_session');
      assert.ok(cookie);
      assert.equal(cookie.httpOnly,true);
      assert.equal(cookie.secure,true);
      assert.equal(cookie.sameSite,'Strict');
      if(persistent) {
        assert.ok(Math.abs(cookie.expires-Date.now()/1000-30*24*60*60)<10);
        const reopened=await browser.newContext({storageState:await context.storageState()});
        const reopenedPage=await reopened.newPage();
        await reopenedPage.goto(base+'/');
        assert.equal(new URL(reopenedPage.url()).pathname,'/');
        await reopened.close();
      } else assert.equal(cookie.expires,-1);
      await page.goto(base+'/login');
    }
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('Login browser checks passed: desktop/mobile, password toggle, retry, session and persistent cookies.');
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
  restore();
}

// ROCHA_FLEET_VIEWS optionally points to reconciled output of the real SQL RPCs.
// Default data are synthetic and used only by the isolated preview server.
import assert from 'node:assert/strict';
import {readFile, mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSalesPreview} from './preview_sales_private.mjs';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.ROCHA_PLAYWRIGHT_PATH || '../.tmp/sales-test-tools/node_modules/playwright');
const frontier = 'Nissan Frontier', tr4 = 'Mitsubishi Pajero TR4';
const fmt = value => value == null ? '—' : value.toLocaleString('pt-BR');
const fixture = [[frontier,'SP','Cidade A',35],[frontier,'SP','Cidade B',10],[frontier,'MG','Cidade C',5],
  [tr4,'SP','Cidade A',15],[tr4,'MG','Cidade C',25],[tr4,'DF','Cidade D',5]];
function syntheticSnapshot(model,uf) {
  const country=fixture.filter(row=>!model || row[0]===model);
  const rows=country.filter(row=>!uf || row[1]===uf);
  function grouped(columns) {
    const totals=new Map();
    for(const row of rows) {
      const key=JSON.stringify(columns.map(col=>row[col]));
      totals.set(key,(totals.get(key)||0)+row[3]);
    }
    return [...totals].map(([key,quantity])=>[...JSON.parse(key),quantity]).sort((a,b)=>b.at(-1)-a.at(-1));
  }
  const cities=grouped([1,2]).map(([uf,city,quantity])=>({uf,city,quantity}));
  const states=grouped([1]).map(([uf,quantity])=>({uf,quantity}));
  return {version:'synthetic',reference_month:'2020-10',source:'https://www.gov.br/transportes/',as_of:'2020-12-01T12:00:00Z',
    available_models:[frontier,tr4],available_ufs:[...new Set(country.map(row=>row[1]))],cities,states,
    models:grouped([0]).map(([model,quantity])=>({model,quantity})),city_count:rows.length?cities.length:null,
    state_count:rows.length?states.length:null,total:rows.length?rows.reduce((sum,row)=>sum+row[3],0):null,
    national_total:country.reduce((sum,row)=>sum+row[3],0),unknown_uf_quantity:0,unknown_city_quantity:0};
}
const views=process.env.ROCHA_FLEET_VIEWS ? JSON.parse(await readFile(resolve(process.env.ROCHA_FLEET_VIEWS),'utf8')) : null;
function snapshot(model,uf) {
  if(!views)return syntheticSnapshot(model,uf);
  const found=views.find(item=>item.model===model && item.uf===uf);
  assert.ok(found,'Missing real SQL result for '+[model,uf].join('/'));
  return found.result;
}
const worker=process.env.ROCHA_BUNDLED_WORKER ? (await import(pathToFileURL(resolve(process.env.ROCHA_BUNDLED_WORKER)))).default : undefined;
const {server,state,restore}=await createSalesPreview(worker);
const browser=await chromium.launch({headless:true,...(process.env.ROCHA_CHROME_PATH?{executablePath:process.env.ROCHA_CHROME_PATH}:{})});
try {
  await new Promise((done,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',done);});
  const base='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const select=key=>page.locator('[data-fleet-filter="'+key+'"]');
  const tab=label=>page.locator('#tabs button').filter({hasText:label}).click();
  const geral=()=>tab('Potencial geral'),detail=()=>tab('Potencial detalhado');
  const panel=heading=>page.locator('.fleet-panel').filter({has:page.getByRole('heading',{name:heading,exact:true})});
  async function ready(result) {
    await page.waitForFunction(value=>document.querySelector('.fleet-kpi dd')?.textContent===value,fmt(result.total));
    assert.deepEqual((await page.locator('.fleet-kpi dd').allTextContents()).slice(0,3),
      [result.total,result.state_count,result.city_count].map(fmt));
  }
  async function checkView(model,uf,detailed) {
    const result=snapshot(model,uf);
    await ready(result);
    assert.equal(await select('yearBand').count(),0);
    assert.equal(await select('model').inputValue(),model||'');
    assert.equal(await select('uf').inputValue(),uf||'');
    const ranked=await panel(detailed?'Cidades para testar tráfego':'Top 15 cidades').locator('tbody tr').evaluateAll(nodes=>
      nodes.map(row=>({name:row.querySelector('.fleet-place>span:last-child').textContent,values:[...row.querySelectorAll('td')].map(td=>td.textContent)})));
    const percent=value=>value>0&&value<0.1?'<0,1%':value.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
    assert.equal(ranked.length,result.cities.length);
    for(const row of ranked) {
      const city=result.cities.find(item=>row.name===item.city+' · '+item.uf);
      assert.ok(city,'Unknown ranked city '+row.name);
      assert.equal(row.values[0],fmt(city.quantity));
      assert.equal(row.values.at(-1),percent(city.quantity*100/(detailed?result.national_total:result.total)));
    }
    if(!detailed) {
      const paths=page.locator('.fleet-map path[data-uf]');
      assert.equal(await paths.count(),27);
      for(const {uf,quantity} of result.states)assert.ok((await page.locator('.fleet-map [data-uf="'+uf+'"] title').textContent()).includes(fmt(quantity)+' veículos'));
      assert.equal(await panel('Modelos monitorados').locator('tbody tr').count(),result.models.length);
    }
    assert.equal(await panel('Top 10 UFs').locator('tbody tr').count(),Math.min(10,result.states.length));
  }
  await page.goto(base+'/painel-vendas/tv');
  assert.match(page.url(),/\/login$/);
  assert.equal((await page.request.get(base+'/api/vendas/frota')).status(),401);
  await page.locator('#email').fill('preview@example.test');await page.locator('#password').fill('preview-only');
  await page.getByRole('button',{name:'Entrar',exact:true}).click();
  await page.waitForURL(base+'/');await page.goto(base+'/painel-vendas/tv');
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('CONECTADA'));
  assert.deepEqual(await page.locator('#tabs button').allTextContents(),['Panorama','Mapa','Produtos','Estoque','Anúncios','Potencial geral','Potencial detalhado']);
  assert.equal(await page.locator('#interval').inputValue(),'20');
  let release;
  const firstImport=new Promise(done=>{release=done;});
  state.fleetSnapshot=async(model,uf)=>{await firstImport;return snapshot(model,uf);};
  await geral();
  await page.getByRole('heading',{name:'Carregando a frota'}).waitFor();
  release();state.fleetSnapshot=snapshot;
  await checkView(null,null,false);
  await page.clock.install();
  await select('model').selectOption(frontier);
  await checkView(frontier,null,false);
  assert.equal(await page.locator('#play').textContent(),'Continuar');
  await page.clock.fastForward(21000);
  assert.equal(await page.locator('#page-title').textContent(),'Potencial de mercado — Geral');
  await select('uf').selectOption('SP');await checkView(frontier,'SP',false);
  await detail();await checkView(frontier,null,true);
  await select('model').selectOption(tr4);await checkView(tr4,null,true);
  await select('uf').selectOption('MG');await checkView(tr4,'MG',true);
  await select('sort').selectOption('share');await checkView(tr4,'MG',true);
  assert.match(await panel('Kits relacionados').innerText(),/Aplicação a confirmar/);
  await geral();await checkView(frontier,'SP',false);
  await detail();await checkView(tr4,'MG',true);assert.equal(await select('sort').inputValue(),'share');
  await select('uf').selectOption('');await checkView(tr4,null,true);
  await select('sort').selectOption('quantity');
  await geral();await select('uf').selectOption('');await checkView(frontier,null,false);
  await select('model').selectOption('');await checkView(null,null,false);
  const dir='.tmp/fleet-browser-qa';
  await mkdir(dir,{recursive:true});
  for(const size of [{width:1920,height:1080},{width:1280,height:720},{width:390,height:844}]) {
    await page.setViewportSize(size);
    for(const [name,go,model,detailed] of [['geral',geral,null,false],['detalhado',detail,tr4,true]]) {
      await go();await checkView(model,null,detailed);
      const geometry=await page.evaluate(()=>{
        const root=document.documentElement;
        const areas=[...document.querySelectorAll('.fleet-panel,.fleet-kpi,.fleet-provenance,.fleet-filters')];
        return {width:root.scrollWidth,height:root.scrollHeight,overflow:areas.filter(node=>node.scrollWidth>node.clientWidth+1).map(node=>node.className),
          offscreen:areas.filter(node=>node.getBoundingClientRect().right>innerWidth+1 || node.getBoundingClientRect().left< -1).map(node=>node.className)};
      });
      assert.ok(geometry.width<=size.width+1,JSON.stringify({size,name,geometry}));
      assert.ok(size.width<=700 || geometry.height<=size.height+1,JSON.stringify({size,name,geometry}));
      assert.deepEqual(geometry.overflow,[],JSON.stringify({size,name,geometry}));
      assert.deepEqual(geometry.offscreen,[],JSON.stringify({size,name,geometry}));
      await page.screenshot({path:dir+'/'+name+'-'+size.width+'.png',fullPage:size.width<=700});
    }
  }
  await page.setViewportSize({width:1280,height:720});
  await select('uf').selectOption('AC');
  if(views)await checkView(tr4,'AC',true);
  else await ready(syntheticSnapshot(tr4,'AC'));
  state.fleetSnapshot=()=>syntheticSnapshot('missing','RJ');
  await select('uf').selectOption('RJ');await page.getByText('Sem registros de frota para os filtros selecionados.').waitFor();
  assert.deepEqual((await page.locator('.fleet-kpi dd').allTextContents()).slice(0,3),['—','—','—']);
  state.fleetSnapshot=()=>{throw Error('Simulação de indisponibilidade');};
  await select('uf').selectOption('ES');await page.getByRole('heading',{name:'Frota indisponível'}).waitFor();
  state.fleetSnapshot=()=>({version:null});
  await select('uf').selectOption('BA');await page.getByRole('heading',{name:'Aguardando a primeira importação'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('Carrossel, filtros, totais, mapa, rankings, estados de carga e telas 1920/1280/390 conferidos com '+(views?'agregados do SQL importado.':'dados sintéticos.'));
} finally {
  await browser.close();if(server.listening)await new Promise(done=>server.close(done));restore();
}

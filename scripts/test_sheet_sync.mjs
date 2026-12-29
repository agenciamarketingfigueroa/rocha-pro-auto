// Exercise a retry after a lost RPC response, plus independent stock processing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const script = await readFile(new URL('../interno/apps-script/Sync.gs', import.meta.url),'utf8');
test('repete a mesma observação após timeout e mantém estoque ativo com pedido pendente de revisão', () => {
  const props = {SPREADSHEET_ID:'demo',SUPABASE_URL:'https://demo.supabase.co',SUPABASE_API_KEY:'public',SUPABASE_SYNC_EMAIL:'sync@automation.invalid',SUPABASE_SYNC_PASSWORD:'fixture'};
  const received = [], triggers = [];
  let fail = true, review = false;
  const env = {
    console:{warn(){},log(){}},
    syncFleet_(){},
    LockService:{getScriptLock:()=>({tryLock:()=>true,waitLock(){},releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>({getProperties:()=>({...props}),getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;}})},
    Utilities:{DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>createHash('sha256').update(s).digest(),base64Encode:b=>b.toString('base64')},
    UrlFetchApp:{fetch(url,options){
      const response = body=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify(body)});
      if (url.endsWith('grant_type=password')) return response({access_token:'fixtureToken'});
      if (url.endsWith('/rest/v1/rpc/rocha_import_dispatch_deadlines')) {
        assert.deepEqual(JSON.parse(options.payload),{p_rows:[{quantity:1}]});
        return response({applied:1,replayed:false});
      }
      assert.ok(url.endsWith('/rest/v1/rpc/rocha_sheet_sync'));
      assert.equal(options.headers.Authorization,'Bearer fixtureToken');
      const {p_batch:batch,p_tab:tab}=JSON.parse(options.payload);
      received.push({tab,batch});
      if (tab==='Pedidos' && fail) throw Error('TIMEOUT');
      return response({applied:1,replayed:false});
    }},
    ScriptApp:{getProjectTriggers:()=>triggers,newTrigger:name=>({timeBased:()=>({everyMinutes:n=>({create:()=>triggers.push({getHandlerFunction:()=>name,interval:n})})})})}
  };
  vm.runInNewContext(script,env);
  env.readTab_=()=>[];
  env.prepareTab_=(tab,grid,time)=>{
    if (review && tab==='Pedidos') throw Error('STATUS_REVIEW');
    return {rows:[{quantity:1}],observed_at:tab==='Pedidos'?time:'2025-01-01T01:00:00.000Z'};
  };
  assert.throws(()=>env.importarPlanilha(),/TIMEOUT/);
  fail=false;
  env.ativarImportacao();
  assert.deepEqual(received[2],received[0]);
  assert.equal(received.length,3);
  env.ativarImportacao();
  assert.equal(received.length,3);
  review=true;
  delete props.SYNC_Estoque;
  env.ativarImportacao();
  assert.equal(received.length,4);
  assert.equal(received[3].tab,'Estoque');
  assert.equal(triggers.length,1);
  assert.equal(triggers[0].interval,15);
  env.syncFleet_=()=>{throw Error('FROTA_ABAS');};
  triggers.pop();
  env.ativarImportacao();
  assert.equal(triggers.length,1);
  assert.throws(()=>env.importarPlanilha(),/Frota — FROTA_ABAS/);
});

test('aba Despacho aceita o formato da planilha e conserva confirmações quando o limite vem vazio',()=>{
  const env={Utilities:{
    parseDate(value,zone,pattern){
      assert.equal(zone,'America/Sao_Paulo');
      const [date,time='00:00']=value.split(' ');
      const [d,m,y]=date.split('/');
      return new Date(y+'-'+m+'-'+d+'T'+time+(time.length===5?':00':'')+'-03:00');
    },
    formatDate(date,zone,pattern){
      const local=new Date(date.getTime()-3*3600000).toISOString();
      const day=local.slice(8,10)+'/'+local.slice(5,7)+'/'+local.slice(0,4);
      if(pattern==='yyyy-MM-dd')return local.slice(0,10);
      return pattern==='dd/MM/yyyy'?day:day+' '+local.slice(11,pattern.endsWith('ss')?19:16);
    }
  }};
  vm.runInNewContext(script,env);
  const cells=(...values)=>({values:values.map(formattedValue=>({formattedValue}))});
  const header=cells('Data de referência','Horário limite de despacho','Consultado em');
  const row=cells('23/12/2026','15:15','23/12/2026 19:31');
  const run=rows=>env.prepareTab_('Despacho',[header,...rows],'2026-12-24T00:00:00Z');
  const result=run([row,cells('24/12/2026','','24/12/2026 09:00')]);
  assert.deepEqual(JSON.parse(JSON.stringify(result.rows)),[{day:'2026-12-23',cutoff:'15:15',observed_at:'2026-12-23T22:31:00.000Z'}]);
  assert.throws(()=>run([row,row]),/HORARIO_DESPACHO/);
  assert.throws(()=>run([cells('23/12/2026','25:15','23/12/2026 19:31')]),/HORARIO_DESPACHO/);
});

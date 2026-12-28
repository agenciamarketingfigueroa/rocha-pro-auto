import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import vm from 'node:vm';

const script=await readFile(new URL('../interno/apps-script/Fleet.gs',import.meta.url),'utf8');
const month='2025-09',source='https://dados.transportes.gov.br/teste';
const general=[['Nissan Frontier','SP','SÃO PAULO',20,1,20,1,812,month,source,'']];
const fact=i=>['Nissan Frontier','SP','SÃO PAULO','Município '+i,1,i,i,20,1/20,month];

function environment() {
  const data={SPREADSHEET_ID:'sheet',SUPABASE_URL:'demo'};
  const props={
    getProperties:()=>({...data}),getProperty:k=>data[k]??null,
    setProperty:(k,v)=>{data[k]=v;},deleteProperty:k=>{delete data[k];}
  };
  const calls=[],staged=new Map(),pages=Array.from({length:20},(_,i)=>[fact(i)]);
  const context={
    console:{log(){}},
    Utilities:{DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest())},
    sheetRpc_:()=>(name,body)=>{
      calls.push(name);
      if (name==='rocha_stage_fleet_chunk') {
        const digest=createHash('sha256').update(body.p_payload).digest('hex');
        staged.set(digest,body.p_payload);
        return {chunk:digest};
      }
      assert.equal(name,'rocha_publish_fleet');
      assert.deepEqual(body.p_general,general);
      assert.equal(new Set(body.p_chunks).size,20);
      return {version:'v1',replayed:false};
    }
  };
  vm.runInNewContext(script,context);
  context.fleetSheet_=()=>({general,detailRows:40000,detailPage:i=>pages[i]});
  const run=(apply=true)=>context.syncFleet_(props,props.getProperties(),apply,Date.now()+10000);
  return {calls,pages,data,run};
}

test('simulação, retomada limitada e conferência de todas as páginas antes da publicação',()=>{
  const {run,pages,data,calls}=environment();
  run(false);
  assert.deepEqual(calls,[]);
  pages[1]=pages[0];
  assert.throws(()=>run(false),/DUPLICADO/);
  pages[1]=[fact(1)];
  pages[0][0][4]=0;
  assert.throws(()=>run(false),/CONTROLE_UF/);
  pages[0][0][4]=1;
  run();
  assert.equal(JSON.parse(data.SYNC_FROTA).page,18);
  run();
  assert.equal(JSON.parse(data.SYNC_FROTA).phase,'verify');
  pages[19][0][3]='Município corrigido';
  run();
  assert.throws(()=>run(),/ALTERADA_DURANTE_LEITURA/);
  assert.equal(calls.includes('rocha_publish_fleet'),false);
  for(let i=0;i<4;i++) run();
  assert.ok(JSON.parse(data.SYNC_FROTA).completed);
  assert.equal(calls.filter(c=>c==='rocha_publish_fleet').length,1);
  const length=calls.length;
  run();
  assert.equal(calls.length,length);
});

test('resolve as duas abas pelos IDs reais e rejeita a mudança de significado de um cabeçalho',()=>{
  const generalHeader=['Modelo','UF','Estado','Frota registrada UF','Rank UF','Frota nacional modelo (não somar)','Participação UF','Vendas diretas Brasil (não somar)','Mês frota','Fonte','Observações'];
  const detailHeader=['Modelo','UF','Estado','Município (fonte)','Frota registrada município','Rank Brasil modelo','Rank na UF','Frota UF modelo','Participação na UF','Mês frota'];
  const properties=(sheetId,title,rowCount)=>({properties:{sheetId,title,gridProperties:{rowCount}}});
  const ranges=[];
  const context={Sheets:{Spreadsheets:{
    get:()=>({sheets:[properties(977355716,'Uma aba',421),properties(653257242,"Aba d'água",68016)]}),
    Values:{get(_id,range,options){
      ranges.push(range);
      assert.equal(options.valueRenderOption,'UNFORMATTED_VALUE');
      if(range.endsWith('!1:1'))return {values:[range.startsWith("'Uma aba'")?generalHeader:detailHeader]};
      return {values:[]};
    }}
  }}};
  vm.runInNewContext(script,context);
  const result=context.fleetSheet_('sheet');
  assert.equal(result.detailRows,68015);
  result.detailPage(34);
  assert.equal(ranges.at(-1),"'Aba d''água'!A68002:J68016");
  detailHeader[4]='Ano-modelo';
  assert.throws(()=>context.fleetSheet_('sheet'),/FROTA_CABECALHO/);
});

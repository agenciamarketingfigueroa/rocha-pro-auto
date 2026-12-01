import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {searchManualPages,pageResultMarkup,createManualIndexLoader} from '../assets/tr4-page-search.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const resources=JSON.parse(read('content/tr4-technical.json'));
const summary=JSON.parse(read('content/tr4-technical-summary.json'));
const index=JSON.parse(read('data/tr4-page-index.json'));
const lookup=new Map(resources.map(r=>[r.id,r]));
assert.equal(resources.length,70);
assert.equal(summary.archiveFiles,93);
assert.equal(summary.duplicates,23);
assert.equal(summary.totalPages,2404);
assert.equal(index.pages.length,2370);
assert.equal(new Set(resources.map(r=>r.sha256)).size,70);
assert.equal(resources.reduce((sum,r)=>sum+r.sources.length,0),93);
for(const resource of resources){
  const data=fs.readFileSync(path.join(root,resource.url));
  assert.equal(data.subarray(0,5).toString(),'%PDF-');
  assert.equal(createHash('sha256').update(data).digest('hex'),resource.sha256);
  assert.equal(data.length,resource.fileSize);
}
const seen=new Set();
for(const [id,page,label,text] of index.pages){
  const resource=lookup.get(id);assert.ok(resource,id);
  assert.ok(Number.isInteger(page)&&page>0&&page<=resource.pageCount);
  assert.ok(!seen.has(id+':'+page));seen.add(id+':'+page);
  assert.ok(!label||/^[0-9A-EG]+-\d+$/.test(label));
  assert.ok(text.length>=25);
}
const stabilizer=searchManualPages('barra estabilizadora traseira',index,resources,{year:'2010'});
assert.ok(stabilizer.length>0);
assert.ok(stabilizer.every(hit=>hit.resource.archiveYears.includes(2010)));
assert.ok(stabilizer[0].url.endsWith('#page='+stabilizer[0].page));
assert.match(stabilizer[0].resource.title,/Suspensão traseira/);
assert.ok(stabilizer.some(hit=>hit.resource.filename==='pajero-tr4-08-09-34.pdf'&&hit.page===6),'Encontra o procedimento cujo componente está no título e a posição no nome do capítulo.');
assert.ok(searchManualPages('P0125',index,resources).length>0);
assert.equal(searchManualPages('P0125',index,resources)[0].page,28,'Prioriza o código no cabeçalho do procedimento acima das listas de códigos.');
assert.ok(searchManualPages('como encontro o sensor de temperatura',index,resources).length>0);
assert.equal(searchManualPages('xyzsemresultado',index,resources).length,0);
assert.equal(searchManualPages('sensor temperatura',index,resources,{year:'2014'}).length,0);
assert.equal(searchManualPages('sensor temperatura',index,resources,{category:'videos'}).length,0);
assert.ok(searchManualPages('sensor temperatura',index,resources,{system:'motor'}).every(hit=>hit.resource.system==='motor'));
assert.equal(searchManualPages('P0125 2010',index,resources).length,0,'Não atribui a 2010 um código encontrado apenas em outras identificações.');
assert.ok(searchManualPages('P0125 2008',index,resources).length>0);
const injection=pageResultMarkup({...stabilizer[0],snippet:'<img src=x onerror="alert(1)">'});
assert.ok(!injection.includes('<img'));assert.ok(injection.includes('&lt;img'));
const originalFetch=globalThis.fetch;
let calls=0;
globalThis.fetch=async()=>{calls++;return calls===1?{ok:false}:{ok:true,json:async()=>index};};
try{
  const load=createManualIndexLoader('/index.json');
  await assert.rejects(load());
  assert.equal(await load(),index);
  assert.equal(await load(),index);
  assert.equal(calls,2,'Reutiliza o índice e permite nova tentativa após falha.');
}finally{globalThis.fetch=originalFetch;}
console.log('Manuais OK: 93 originais, 70 PDFs íntegros, 2.404 páginas, 2.370 páginas pesquisáveis, citações, filtros, códigos de falha e recuperação de carregamento.');
console.log('Exemplo:',stabilizer[0].resource.filename,'página PDF',stabilizer[0].page,'impressa',stabilizer[0].printedPage);

// Real, physically labelled NEW photos only. No provider key is read here.
// Live calls go through the authenticated Worker and its shared cost ledger.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {SAMPLE_SIZE,visualDescriptor,cleanReferenceJpeg} from '../interno/src/scanner-vision.mjs';
import {offlineEmbedding} from './scanner-model.mjs';
import {objectSample} from '../interno/src/scanner-object.mjs';

const root=resolve('.'),output=resolve('private/scanner-diagnostics/ai-validation.json'),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const index=JSON.parse(await readFile(resolve(process.env.ROCHA_SCANNER_ASSETS||'.tmp/scanner-ai-assets','scanner-index.json'),'utf8'));
let cases=[];try{cases=JSON.parse(await readFile('private/scanner-ai-cases.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
const report={date:new Date().toISOString(),live:process.argv.includes('--live'),apiCalls:0,estimatedUsd:0,
  requiredCases:['BR-1023','BR-1016','similar-confusable','unknown'],rows:[],pending:[],warning:'Somente fotos novas com conferência física podem medir precisão. Emulação de iPhone e mocks não são testes de reconhecimento.'};
const usedHashes=new Set(),enrolledHashes=new Set();
if(cases.length)for(const ref of index.references){
  if(ref.photoSha256)enrolledHashes.add(ref.photoSha256);
  try{enrolledHashes.add(sha(await readFile(resolve(process.env.ROCHA_SCANNER_ASSETS||'.tmp/scanner-ai-assets','scanner-fotos',ref.id+'.jpg'))));}catch(error){if(error.code!=='ENOENT')throw error;}
}
for(const file of ['private/scanner-rocha.json','private/scanner-local-views.json','private/scanner-pdf.json']){
  try{const source=JSON.parse(await readFile(file,'utf8'));for(const ref of source.references||[])for(const value of [ref.source?.sha256,ref.source?.imageSha256])if(value)enrolledHashes.add(value);}catch(error){if(error.code!=='ENOENT')throw error;}
}
for(const contexts of Object.values(index.kitContexts||{}))for(const context of contexts)enrolledHashes.add(context.sourceSha256);
const require=createRequire(import.meta.url),{chromium}=require('../.tmp/sales-test-tools/node_modules/playwright');let browser;
if(cases.length){
  browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  try{
    const page=await browser.newPage();await page.setContent('<!doctype html><title>New-photo evaluation</title>');await page.route(/^https?:\/\//,route=>route.abort());
    for(const entry of cases){
      if(entry.physicalConfirmed!==true||entry.newPhotoConfirmed!==true||!entry.reviewer||!entry.file){report.pending.push(entry.id+': conferência ou foto nova pendente');continue;}
      const bytes=await readFile(resolve(root,entry.file)),hash=sha(bytes);
      if(usedHashes.has(hash)||enrolledHashes.has(hash))throw Error('A tomada se repete ou já pertence às referências/contextos: '+entry.id);usedHashes.add(hash);
      if(entry.code!==null&&!index.catalogParts.some(part=>part.code===entry.code))throw Error('Confirme o código individual no catálogo: '+entry.id);
      const sample=await page.evaluate(async({encoded,size,mime})=>{
        const image=new Image();image.src='data:'+mime+';base64,'+encoded;await image.decode();
        const c=document.createElement('canvas'),scale=Math.min(1,640/Math.max(image.width,image.height));c.width=Math.round(image.width*scale);c.height=Math.round(image.height*scale);const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);
        function pixels(n){const small=document.createElement('canvas');small.width=small.height=n;const x=small.getContext('2d'),p=ctx.getImageData(0,0,1,1).data;x.fillStyle='rgb('+[...p].slice(0,3).join(',')+')';x.fillRect(0,0,n,n);const s=n/Math.max(c.width,c.height),w=Math.round(c.width*s),h=Math.round(c.height*s);x.drawImage(c,Math.floor((n-w)/2),Math.floor((n-h)/2),w,h);return Array.from(x.getImageData(0,0,n,n).data);}
        let photo;for(const q of [.78,.6,.42]){photo=c.toDataURL('image/jpeg',q).split(',')[1];if(photo.length<=136536)break;}return {small:pixels(size),large:pixels(224),photo};
      },{encoded:bytes.toString('base64'),size:SAMPLE_SIZE,mime:entry.mime||'image/jpeg'});
      const vector=visualDescriptor(Uint8ClampedArray.from(sample.small)),large=Uint8ClampedArray.from(sample.large),object=objectSample(large);
      const embedding=await offlineEmbedding('eval-'+hash,large,1),objectEmbedding=object?await offlineEmbedding('eval-object-'+hash,object,1):null;
      const row={id:entry.id,code:entry.code,querySha256:hash,reviewer:entry.reviewer,status:'ready-for-live-evaluation'};
      if(report.live){
        const origin=new URL(process.env.SCANNER_EVALUATION_ORIGIN),cookie=process.env.SCANNER_EVALUATION_COOKIE;
        if(!cookie||!['127.0.0.1','localhost','interno.rochaproauto.com.br'].includes(origin.hostname))throw Error('Use a sessão administrativa do Worker autorizado, sem expor o cookie em logs.');
        const reference=entry.code?index.references.find(ref=>ref.code===entry.code):null;
        const started=Date.now(),response=await fetch(new URL('/api/scanner/avaliar',origin),{method:'POST',headers:{Origin:origin.origin,Cookie:cookie,'Content-Type':'application/json'},signal:AbortSignal.timeout(110000),
          body:JSON.stringify({photo:cleanReferenceJpeg(sample.photo),vector,embedding,objectEmbedding,scope:'full',physicalConfirmed:true,newPhotoConfirmed:true,...(reference?{knownReferenceId:reference.id}:{})})});
        if(!response.ok)throw Error('Avaliação do Worker falhou: HTTP '+response.status);
        row.result=await response.json();row.latencyMs=Date.now()-started;
        for(const analysis of [row.result.hybrid,row.result.diagnostic].filter(Boolean))for(const usage of analysis.analyses||[]){report.apiCalls++;report.estimatedUsd+=usage.estimatedUsd||0;}
        const score=codes=>({top1:entry.code!==null&&codes[0]===entry.code,top5:entry.code!==null&&codes.slice(0,5).includes(entry.code),incorrectFirst:entry.code!==null&&codes.length>0&&codes[0]!==entry.code,falsePositive:entry.code===null&&codes.length>0,abstained:codes.length===0});
        row.metrics={current:score(row.result.current.codes),hybrid:score(row.result.hybrid.candidates.map(c=>c.code)),diagnostic:row.result.diagnostic?score(row.result.diagnostic.candidates.map(c=>c.code)):null};row.status='evaluated';
      }
      report.rows.push(row);
    }
  }finally{await browser.close();}
}
for(const name of report.requiredCases)if(!cases.some(entry=>entry.id===name))report.pending.push(name+': enviar foto nova e conferir fisicamente o código');
if(!report.live)report.pending.push('Inferência real não executada; custos e precisão ainda não medidos.');
await mkdir(resolve('private/scanner-diagnostics'),{recursive:true});await writeFile(output,JSON.stringify(report,null,2));
console.log(JSON.stringify({output,realCasesEvaluated:report.rows.filter(row=>row.status==='evaluated').length,apiCalls:report.apiCalls,estimatedUsd:report.estimatedUsd,pending:report.pending}));

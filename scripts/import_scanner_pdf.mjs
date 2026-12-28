// Index the authorized PDF derivatives in the EXISTING scanner index. No writes
// to registered photos, catalog compositions, stock or production storage.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {SAMPLE_SIZE,visualDescriptor,foregroundAnalysis,cleanReferenceJpeg} from '../interno/src/scanner-vision.mjs';
import {offlineEmbedding} from './scanner-model.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function importScannerPdf(){
  const source=path.join(root,'private/scanner-pdf-extracted'),output=path.join(root,'private/scanner-pdf-fotos');
  const manifest=JSON.parse(await readFile(path.join(source,'extraction.json'),'utf8'));
  const prior=JSON.parse(await readFile(path.join(root,'private/scanner-rocha.json'),'utf8'));
  const codes=new Set(prior.catalogParts.map(part=>part.code));
  const require=createRequire(import.meta.url),{chromium}=require(path.join(root,'.tmp/sales-test-tools/node_modules/playwright'));
  const browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const references=[],contexts=[],review=[...manifest.review],seen=new Set();await mkdir(output,{recursive:true});
  try{
    const page=await browser.newPage();await page.setContent('<!doctype html><title>PDF scanner import</title>');
    await page.route(/^https?:\/\//,r=>r.abort());
    for(const [index,entry] of manifest.images.entries()){
      if(!codes.has(entry.code)||!/^\d+[A-Z]*-[a-f0-9]{16}\.jpg$/.test(entry.file))throw Error('Unverified PDF catalog association.');
      const bytes=await readFile(path.join(source,entry.file));if(sha(bytes)!==entry.imageSha256)throw Error('PDF image changed. Re-extract before indexing.');
      const sample=await page.evaluate(async({encoded,size})=>{
        const image=new Image();image.src='data:image/jpeg;base64,'+encoded;await image.decode();
        function pixels(n){const canvas=document.createElement('canvas');canvas.width=n;canvas.height=n;const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,n,n);const s=n/Math.max(image.width,image.height),w=Math.round(image.width*s),h=Math.round(image.height*s);ctx.drawImage(image,Math.floor((n-w)/2),Math.floor((n-h)/2),w,h);const bytes=ctx.getImageData(0,0,n,n).data;let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(raw);}
        return {small:pixels(size),large:pixels(224)};
      },{encoded:bytes.toString('base64'),size:SAMPLE_SIZE});
      const small=Uint8ClampedArray.from(Buffer.from(sample.small,'base64')),quality=foregroundAnalysis(small);
      const pixelSha=sha(Buffer.from(sample.large,'base64')),dedup=entry.code+':'+pixelSha;
      if(seen.has(dedup))continue;seen.add(dedup);
      const id='seed-'+sha('pdf-v1:'+dedup).slice(0,24),sourceInfo={...entry.source,imageSha256:entry.imageSha256,pixelSha256:pixelSha};
      const group=entry.kind!=='individual'||quality.state==='cluttered';
      await writeFile(path.join(output,id+'.jpg'),Buffer.from(cleanReferenceJpeg(bytes.toString('base64')),'base64'));
      if(group){contexts.push({id,code:entry.code,kind:'context-group',source:sourceInfo});continue;}
      const embedding=await offlineEmbedding(id,Buffer.from(sample.large,'base64'),1);
      if(!embedding){review.push({code:entry.code,page:entry.source.page,reason:'Sem vetor visual.'});continue;}
      references.push({id,code:entry.code,vector:visualDescriptor(small),embedding,proof:'Catálogo Borrachas Rocha 2021 · '+entry.source.label+' · página '+entry.source.page,
        // Documentary candidate, never a physically confirmed registration.
        source:sourceInfo,provenance:{catalog:'Borrachas Rocha 2021',page:entry.source.page,pdfSha256:entry.source.pdfSha256,association:'documentary',physicalConfirmed:false}});
      if((index+1)%100===0)console.log('PDF: '+(index+1)+'/'+manifest.images.length);
    }
  }finally{await browser.close();}
  const shared=new Map();for(const ref of references){const hash=ref.source.pixelSha256;if(!shared.has(hash))shared.set(hash,new Set());shared.get(hash).add(ref.code);}
  const families=[...shared.values()].filter(codes=>codes.size>1).map(codes=>[...codes].sort());
  for(const ref of references){const family=families.find(codes=>codes.includes(ref.code)&&shared.get(ref.source.pixelSha256).size>1);if(family)ref.sharedCodes=family;}
  const report={pages:manifest.pageCount,extracted:manifest.images.length,references:references.length,groupContexts:contexts.length,review:review.length,pdfSha256:manifest.pdfSha256};
  await writeFile(path.join(root,'private/scanner-pdf.json'),JSON.stringify({version:1,references,families,contexts,review,report}));
  console.log(JSON.stringify(report));return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await importScannerPdf();

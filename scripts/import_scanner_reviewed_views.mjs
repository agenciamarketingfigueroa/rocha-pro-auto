// Import explicitly reviewed local crops. Sources remain private and local.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {catalogLines,readKits} from '../interno/src/scanner-catalog.mjs';
import {validCode} from '../interno/src/purchase-core.mjs';
import {SAMPLE_SIZE,visualDescriptor} from '../interno/src/scanner-vision.mjs';
import {hasScannerModel,offlineEmbedding} from './scanner-model.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=value=>createHash('sha256').update(value).digest('hex');
const validBox=box=>Array.isArray(box)&&box.length===4&&box.every(Number.isFinite)&&
  box[0]>=0&&box[1]>=0&&box[0]<box[2]&&box[1]<box[3]&&box[2]<=1&&box[3]<=1;

export function validateReviewedEntry(entry,kits){
  const codes=entry.codes,kitsForEntry=entry.kits;
  if(!Array.isArray(codes)||!codes.length||codes.length>10||new Set(codes).size!==codes.length||!codes.every(validCode)||
    !Array.isArray(kitsForEntry)||!kitsForEntry.length||new Set(kitsForEntry).size!==kitsForEntry.length||
    !/^[a-z0-9][a-z0-9._-]*\.webp$/i.test(entry.file)||!/^[a-f0-9]{64}$/.test(entry.sha256)||
    !validBox(entry.box)||!String(entry.proof||'').trim())throw Error('Recorte conferido inválido.');
  const exclusions=entry.exclusions||[];
  if(!Array.isArray(exclusions)||exclusions.length>8||!exclusions.every(excluded=>validBox(excluded)&&
    excluded[0]>=entry.box[0]&&excluded[1]>=entry.box[1]&&excluded[2]<=entry.box[2]&&excluded[3]<=entry.box[3]))
    throw Error('Exclusão fora do recorte conferido.');
  const source='private/fotos/'+entry.file,foundCodes=new Set(),matchedKits=[];
  for(const kitCode of kitsForEntry){
    const kit=kits.find(item=>item.codigo===kitCode),lines=catalogLines(kit?.composicao);
    if(!kit||kit.pastas_fotos.length!==1||lines.length!==1||lines[0].unit!=='PC'||!lines[0].quantity||!codes.includes(lines[0].code))
      throw Error('Composição de kit sem associação individual inequívoca: '+kitCode);
    foundCodes.add(lines[0].code);matchedKits.push(kit);
  }
  if(foundCodes.size!==codes.length||!codes.every(code=>foundCodes.has(code))||!matchedKits.some(kit=>kit.imagens.includes(source)))
    throw Error('A foto ou os códigos não pertencem aos kits conferidos.');
  return {codes,kits:matchedKits,source,exclusions};
}

export async function reviewedJobs(entries,kits,{read=file=>readFile(path.join(root,file))}={}){
  // Check every kit using byte-identical originals, not just the kits named by
  // a proposed family. Reused commercial galleries are not component evidence.
  const hashes=new Map();
  for(const kit of kits)for(const file of kit.imagens||[]){
    if(typeof file!=='string'||!/^private\/fotos\/[a-z0-9][a-z0-9._-]*\.webp$/i.test(file))continue;
    if(!hashes.has(file))hashes.set(file,sha(await read(file)));
  }
  const jobs=[];
  for(const entry of entries){
    const checked=validateReviewedEntry(entry,kits),raw=await read(checked.source);
    if(sha(raw)!==entry.sha256)throw Error('A fotografia mudou; revise novamente: '+entry.file);
    // A shared family requires the same source bytes in every declared kit,
    // not merely similar codes or a matching textual description.
    for(const kit of checked.kits){
      let sameSource=false;
      for(const file of kit.imagens){
        if(sha(await read(file))===entry.sha256){sameSource=true;break;}
      }
      if(!sameSource)throw Error('A família não tem a mesma foto no kit: '+kit.codigo);
    }
    const id='seed-'+sha(JSON.stringify(['reviewed-crop-v1',entry.sha256,entry.box,checked.exclusions,entry.codes])).slice(0,24);
    if(jobs.some(job=>job.id===id))throw Error('Recorte conferido repetido.');
    const expectedSuppliers=new Set(checked.kits.map(kit=>catalogLines(kit.composicao)[0].supplier||'')),conflicts=[];
    for(const kit of kits){
      if(!(kit.imagens||[]).some(file=>hashes.get(file)===entry.sha256))continue;
      const lines=catalogLines(kit.composicao),line=lines[0];
      if(lines.length!==1||!line.code||line.unit!=='PC'||!line.quantity)
        conflicts.push({kit:kit.codigo,reason:'Composição sem associação individual inequívoca.'});
      else if(!entry.codes.includes(line.code)||!expectedSuppliers.has(line.supplier||''))
        conflicts.push({kit:kit.codigo,code:line.code,supplier:line.supplier||'',reason:'A mesma foto está associada a outra referência ou fornecedor.'});
    }
    const quarantined=entry.quarantined|| (conflicts.length?{
      reason:'Galeria idêntica em kits com códigos, fornecedores ou composição divergentes. Requer conferência física e nova foto individual.',conflicts}:null);
    jobs.push({id,entry,raw,source:checked.source,exclusions:checked.exclusions,quarantined});
  }
  return jobs;
}

export async function importReviewedViews(input=path.join(root,'private/scanner-reviewed-crops.json')){
  const manifest=JSON.parse(await readFile(input,'utf8'));
  if(manifest.version!==1||!Array.isArray(manifest.references)||!manifest.references.length)
    throw Error('Manifesto de recortes conferidos ausente ou inválido.');
  const kits=readKits(await readFile(path.join(root,'private/expedicao.html'),'utf8'));
  const jobs=await reviewedJobs(manifest.references,kits);
  if(!await hasScannerModel())throw Error('Prepare o modelo local antes de importar vistas conferidas.');
  const require=createRequire(import.meta.url);
  const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||path.join(root,'.tmp/sales-test-tools/node_modules/playwright'));
  const browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const references=[],out=path.join(root,'private/scanner-local-fotos');
  let previous=[];
  try{previous=JSON.parse(await readFile(path.join(root,'private/scanner-local-views.json'),'utf8')).references||[];}catch(error){if(error.code!=='ENOENT')throw error;}
  await mkdir(out,{recursive:true});
  try{
    const page=await browser.newPage();await page.setContent('<!doctype html><title>Reviewed local scanner views</title>');
    await page.route(/^https?:\/\//,route=>route.abort());
    for(const job of jobs){
      if(job.quarantined){
        const existing=previous.find(ref=>ref.id===job.id);
        references.push({...existing,id:job.id,code:job.entry.codes[0],proof:job.entry.proof,sharedCodes:job.entry.codes.length>1?job.entry.codes:[],quarantined:job.quarantined,
          source:{kits:job.entry.kits,file:job.source,sha256:job.entry.sha256,box:job.entry.box,exclusions:job.exclusions,preprocess:'reviewed-crop-v1'}});
        continue;
      }
      const sample=await page.evaluate(async({encoded,box,exclusions,size})=>{
        const image=new Image();image.src='data:image/webp;base64,'+encoded;await image.decode();
        const [left,top,right,bottom]=box.map((v,i)=>Math.round(v*(i%2?image.naturalHeight:image.naturalWidth)));
        if(right-left<24||bottom-top<24)throw Error('A peça recortada ficou pequena.');
        const original=document.createElement('canvas');original.width=right-left;original.height=bottom-top;
        const originalCtx=original.getContext('2d');originalCtx.drawImage(image,left,top,original.width,original.height,0,0,original.width,original.height);
        const background=originalCtx.getImageData(0,0,1,1).data;
        originalCtx.fillStyle='rgb('+[...background].slice(0,3).join(',')+')';
        for(const excluded of exclusions){
          const p=excluded.map((v,i)=>Math.round(v*(i%2?image.naturalHeight:image.naturalWidth)));
          originalCtx.fillRect(p[0]-left,p[1]-top,p[2]-p[0],p[3]-p[1]);
        }
        const scale=Math.min(1,640/Math.max(original.width,original.height));
        const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(original.width*scale));canvas.height=Math.max(1,Math.round(original.height*scale));
        const ctx=canvas.getContext('2d');ctx.drawImage(original,0,0,canvas.width,canvas.height);
        const bytes=array=>{let result='';for(let i=0;i<array.length;i+=8192)result+=String.fromCharCode(...array.subarray(i,i+8192));return btoa(result);};
        const pixels=n=>{const small=document.createElement('canvas');small.width=n;small.height=n;
          const c=small.getContext('2d'),p=ctx.getImageData(0,0,1,1).data;
          c.fillStyle='rgb('+[...p].slice(0,3).join(',')+')';c.fillRect(0,0,n,n);
          const s=n/Math.max(canvas.width,canvas.height),w=Math.round(canvas.width*s),h=Math.round(canvas.height*s);
          c.drawImage(canvas,Math.floor((n-w)/2),Math.floor((n-h)/2),w,h);return bytes(c.getImageData(0,0,n,n).data);};
        return {jpeg:canvas.toDataURL('image/jpeg',.87).split(',')[1],small:pixels(size),large:pixels(224),width:canvas.width,height:canvas.height};
      },{encoded:job.raw.toString('base64'),box:job.entry.box,exclusions:job.exclusions,size:SAMPLE_SIZE});
      const vector=visualDescriptor(Uint8ClampedArray.from(Buffer.from(sample.small,'base64')));
      const embedding=await offlineEmbedding(job.id,Buffer.from(sample.large,'base64'),1);
      if(!embedding)throw Error('A vista não produziu vetor neural: '+job.entry.file);
      await writeFile(path.join(out,job.id+'.jpg'),Buffer.from(sample.jpeg,'base64'));
      references.push({id:job.id,code:job.entry.codes[0],proof:job.entry.proof,vector,embedding,
        sharedCodes:job.entry.codes.length>1?job.entry.codes:[],
        source:{kits:job.entry.kits,file:job.source,sha256:job.entry.sha256,box:job.entry.box,exclusions:job.exclusions,preprocess:'reviewed-crop-v1'}});
    }
  }finally{await browser.close();}
  const active=references.filter(ref=>!ref.quarantined);
  const families=[...new Map(active.filter(ref=>ref.sharedCodes.length>1).map(ref=>[JSON.stringify([...ref.sharedCodes].sort()),ref.sharedCodes])).values()];
  const report={referenceCount:active.length,indexedCodes:new Set(active.flatMap(ref=>ref.sharedCodes.length?ref.sharedCodes:[ref.code])).size,
    shapeReferences:active.filter(ref=>ref.vector).length,neuralOnly:active.filter(ref=>!ref.vector).map(ref=>ref.id),sharedFamilies:families,
    quarantined:references.filter(ref=>ref.quarantined).map(({id,source,quarantined})=>({id,source,...quarantined})),
    reservedEvaluation:manifest.reservedEvaluation||[]};
  const result={version:1,source:'Vistas locais conferidas',families,references,report};
  await writeFile(path.join(root,'private/scanner-local-views.json'),JSON.stringify(result));
  await writeFile(path.join(root,'private/scanner-local-views-relatorio.json'),JSON.stringify(report,null,2)+'\n');
  await writeFile(path.join(root,'private/scanner-local-quarantine.json'),JSON.stringify(references.filter(ref=>ref.quarantined),null,2)+'\n');
  console.log(JSON.stringify(report));return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  await importReviewedViews(process.argv[2]?path.resolve(process.argv[2]):undefined);

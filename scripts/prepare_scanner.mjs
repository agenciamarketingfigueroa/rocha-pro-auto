import {readFile,writeFile,mkdir,copyFile,readdir,unlink,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {catalogLines} from '../interno/src/scanner-catalog.mjs';
import {supplierCode} from '../interno/src/purchase-core.mjs';
import {hasScannerModel,offlineEmbedding,modelDir,modelFiles} from './scanner-model.mjs';
import {SAMPLE_SIZE,visualDescriptor} from '../interno/src/scanner-vision.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
async function optional(file,fallback) {
  try { return JSON.parse(await readFile(path.join(root,'private',file),'utf8')); }
  catch (error) { if (error.code==='ENOENT') return fallback; throw error; }
}

export function mergeScannerFamilies(groups) {
  const merged=[];
  for(const group of groups){
    const codes=new Set(group);
    for(let i=merged.length-1;i>=0;i--)if(merged[i].some(code=>codes.has(code))){
      merged[i].forEach(code=>codes.add(code));merged.splice(i,1);
    }
    if(codes.size>1)merged.push([...codes]);
  }
  return merged;
}

export const activeScannerReferences=manifest=>(manifest.references||[]).filter(ref=>!ref.quarantined);

export async function reviewedVectors(entries,kits,output,{exposure=1}={}) {
  const neural=await hasScannerModel();
  const jobs=entries.map(entry=>{
    const kit=kits.find(k=>k.codigo===entry.kit);
    const lines=catalogLines(kit?.composicao);
    const file='private/fotos/'+entry.file;
    if (!/^[a-z0-9][a-z0-9._-]*\.webp$/i.test(entry.file) || !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      !kit?.imagens.includes(file) || kit.pastas_fotos.length!==1 || lines.length!==1 ||
      lines[0].code!==entry.code || lines[0].unit!=='PC'||!lines[0].quantity ||
      !Array.isArray(entry.box) || entry.box.length!==4 || !entry.box.every(Number.isFinite))
      throw Error('A ficha ou a foto do piloto requer nova conferência: '+entry.kit);
    const id='seed-'+createHash('sha256').update(JSON.stringify([entry.sha256,entry.box])).digest('hex').slice(0,24);
    return {id,path:path.join(root,file),box:entry.box,sha256:entry.sha256,size:SAMPLE_SIZE,neural,out:output?path.join(output,id+'.jpg'):null};
  });
  if (!jobs.length) return [];
  if (new Set(jobs.map(j=>j.id)).size!==jobs.length) throw Error('Recorte repetido no piloto.');
  const child=spawn(process.env.ROCHA_PYTHON||'python3',[path.join(root,'scripts/scanner_crop.py')],{stdio:['pipe','pipe','inherit']});
  const chunks=[];
  child.stdout.on('data',b=>chunks.push(b));
  const done=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?resolve():reject(Error('Confira a foto, a ficha e o Python com Pillow (ROCHA_PYTHON).')));
  });
  child.stdin.end(JSON.stringify(jobs));
  await done;
  const samples=JSON.parse(Buffer.concat(chunks));
  const refs=[];
  for(const [i,job] of jobs.entries()){
    const [thumb,large]=samples[i];
    refs.push({id:job.id,code:entries[i].code,proof:'Ficha '+entries[i].kit+' · '+entries[i].file,
      vector:visualDescriptor(Uint8ClampedArray.from(Buffer.from(thumb,'base64'),(v,j)=>j%4===3?v:v*exposure)),
      embedding:large?await offlineEmbedding(job.id,Buffer.from(large,'base64'),exposure):null});
  }
  return refs;
}

export async function prepareScanner(kits,destination) {
  const [pilot,quotes,rocha,local,objects,pdf,kitContexts]=await Promise.all([optional('scanner-referencias.json',{}),optional('orcamentos-borrachas-rocha.json',[]),optional('scanner-rocha.json',{}),optional('scanner-local-views.json',{}),optional('scanner-object-index.json',{}),optional('scanner-pdf.json',{}),optional('scanner-kit-contexts.json',{})]);
  const photoDir=path.join(destination,'scanner-fotos'),uiDir=path.join(destination,'scanner-ui');
  await Promise.all([mkdir(photoDir,{recursive:true}),mkdir(uiDir,{recursive:true})]);
  const neural=await hasScannerModel();
  if(neural){
    const dir=path.join(destination,'scanner-model');await mkdir(dir,{recursive:true});
    for(const f of modelFiles)await copyFile(path.join(modelDir,f),path.join(dir,f));
  }
  const references=await reviewedVectors(pilot.references||[],kits,photoDir);
  const contextDir=path.join(destination,'scanner-kit-fotos');await mkdir(contextDir,{recursive:true});
  for(const id of new Set(Object.values(kitContexts.contexts||{}).flatMap(rows=>rows.map(row=>row.id)))){
    if(!/^kit-[a-f0-9]{24}$/.test(id))throw Error('Reprepare as fotos de contexto dos kits.');
    await copyFile(path.join(root,'private/scanner-kit-fotos',id+'.jpg'),path.join(contextDir,id+'.jpg'));
  }
  if (references.some(r=>!r.vector)) throw Error('Uma referência não tem uma peça isolada suficiente para indexação.');
  // Supplier photographs have a documented individual-code association and do
  // not have to be cropped from a kit. Their original provenance stays private.
  for(const [manifest,folder] of [[rocha,'scanner-rocha-fotos'],[local,'scanner-local-fotos'],[pdf,'scanner-pdf-fotos']]){
    for(const ref of activeScannerReferences(manifest)){
      if(!/^seed-[a-f0-9]{24}$/.test(ref.id)||(!ref.vector&&!ref.embedding))throw Error('Reimporte a referência individual conferida.');
      if(references.some(item=>item.id===ref.id))continue;
      await copyFile(path.join(root,'private',folder,ref.id+'.jpg'),path.join(photoDir,ref.id+'.jpg'));
      const {source,...publicReference}=ref;
      references.push(publicReference);
    }
  }
  if(objects.version==='object-v1'&&objects.sampling==='client-rounded-v1')for(const ref of references){
    const object=objects.references?.[ref.id];
    if(!object)continue;
    const hash=createHash('sha256').update(await readFile(path.join(photoDir,ref.id+'.jpg'))).digest('hex');
    if(object.photoSha256===hash)ref.objectEmbedding=object.objectEmbedding||null;
  }
  const current=new Set(references.map(r=>r.id+'.jpg'));
  for(const file of await readdir(photoDir)) if(/^seed-[a-f0-9]{24}\.jpg$/.test(file)&&!current.has(file))await unlink(path.join(photoDir,file));
  const descriptive={};
  for (const q of [...quotes].sort((a,b)=>a.data.localeCompare(b.data))) {
    descriptive[supplierCode(q.codigo)]={description:q.descricao,unit:q.unidade};
  }
  const quarantine=[rocha,local,pilot].flatMap(manifest=>(manifest.references||[]).filter(ref=>ref.quarantined).map(ref=>({
    codes:ref.sharedCodes?.length?ref.sharedCodes:[ref.code],reason:ref.quarantined.reason||'Associação documental em quarentena; confirmar fisicamente.'
  })));
  const imageSizes=await Promise.all(references.map(ref=>stat(path.join(photoDir,ref.id+'.jpg')).then(file=>file.size)));
  const storage={imageCount:references.length,imageBytes:imageSizes.reduce((sum,size)=>sum+size,0),
    referenceMetadataBytes:Buffer.byteLength(JSON.stringify(references),'utf8'),measuredAt:new Date().toISOString(),
    location:'assets',note:'Acervo importado em assets privados; não faz parte do banco SQLite de fotos cadastradas.'};
  await writeFile(path.join(destination,'scanner-index.json'),JSON.stringify({neural,quotes:descriptive,quarantine,storage,
    kitContexts:kitContexts.contexts||{},pdfCoverage:pdf.report||null,
    catalogParts:rocha.catalogParts||[],catalogCoverage:rocha.report||null,
    specs:{...(rocha.specs||{}),...(pilot.specs||{}),...(local.specs||{})},families:mergeScannerFamilies([...(pilot.families||[]),...(rocha.families||[]),...(local.families||[]),...(pdf.families||[])]),references}));
  for (const file of ['scanner-client.mjs','scanner-live.mjs','scanner-object.mjs','scanner-vision.mjs','scanner-embedding.mjs','scanner-planning.mjs','scanner-runtime.mjs','scanner-hybrid.mjs','scanner-workbench.mjs','scanner-views.mjs','scanner-registration.mjs','scanner-registration.css','scanner-management.mjs','scanner-management.css','scanner.css','purchase-history-client.mjs'])
    await copyFile(path.join(root,'interno/src',file),path.join(uiDir,file));
}

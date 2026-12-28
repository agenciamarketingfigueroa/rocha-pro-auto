// Local, read-only evaluation of the COMPLETE prepared index. No enrollment,
// remote inference, stock writes, private upload or synthetic accuracy claim.
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {scannerCatalog,readKits,catalogLines} from '../interno/src/scanner-catalog.mjs';
import {visualDescriptor,visualMatches,foregroundAnalysis,validEmbedding} from '../interno/src/scanner-vision.mjs';
import {objectSample} from '../interno/src/scanner-object.mjs';
import {imageEmbedding} from '../interno/src/scanner-embedding.mjs';
import {assertIndependentSources,withoutFamily,shownCodes,scoreViews,distribution} from './scanner_evaluation_core.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const assetRoot=process.env.ROCHA_SCANNER_ASSETS?path.resolve(process.env.ROCHA_SCANNER_ASSETS):path.join(root,'.tmp/interno-assets');
const output=process.env.ROCHA_SCANNER_REPORT?path.resolve(process.env.ROCHA_SCANNER_REPORT):path.join(root,'private/scanner-diagnostics/full-catalog-validation.json');
const read=file=>readFile(path.join(root,file));
const json=async file=>JSON.parse(await read(file));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||path.join(root,'.tmp/sales-test-tools/node_modules/playwright'));
const [index,source,local,html]=await Promise.all([readFile(path.join(assetRoot,'scanner-index.json'),'utf8').then(JSON.parse),json('private/scanner-rocha.json'),
  json('private/scanner-local-views.json'),read('private/expedicao.html').then(bytes=>bytes.toString())]);
const refs=index.references,{parts,byPart}=scannerCatalog(html,index),kits=readKits(html);
const originRefs=[...source.references,...local.references];
const enrolledHashes=new Set(originRefs.map(ref=>ref.source?.sha256).filter(Boolean));

// Documentary labels come from single-code kit composition. They are NOT
// substitutes for Nathalia's physical truth. Reused 116/117 photos remain a
// family, never exact size/material truth. No photo below is added to the index.
const selected=[
  {file:'private/fotos/kit544-04.webp',expected:['1023'],kit:'KIT10544',condition:'Mão, vista oblíqua'},
  {file:'private/fotos/kit544-06.webp',expected:['1023'],kit:'KIT10544',condition:'Duas unidades; consulta inteira'},
  {file:'private/fotos/kit116-06.webp',expected:['0912','0912A'],kit:'KIT10116',condition:'Mão, frontal; foto também usada no kit 117'},
  ...['KIT10119','KIT10427'].flatMap(sku=>{
    const kit=kits.find(row=>row.codigo===sku),lines=catalogLines(kit?.composicao||'');
    if(lines.length!==1||lines[0].unit!=='PC'||lines[0].quantity!==1||!lines[0].code)throw Error('A avaliação requer uma única peça inequívoca na composição: '+sku);
    return kit.imagens.map(file=>({file,expected:[lines[0].code],kit:sku,condition:'Foto de kit de uma peça; fundo e ângulo originais'}));
  })
];
for(const view of selected){
  view.sha256=sha(await read(view.file));
  view.hasVisualReference=refs.some(ref=>view.expected.includes(ref.code)||(ref.sharedCodes||[]).some(code=>view.expected.includes(code)));
}
assertIndependentSources(selected,enrolledHashes);
// A repeated original under another kit must not create an exact-code label.
const labelsByHash=new Map();
for(const kit of kits){
  const codes=[...new Set(catalogLines(kit.composicao).map(line=>line.code).filter(Boolean))];
  for(const file of kit.imagens||[]){
    const hash=sha(await read(file));
    if(!labelsByHash.has(hash))labelsByHash.set(hash,new Set());
    for(const code of codes)labelsByHash.get(hash).add(code);
  }
}
for(const view of selected){
  const other=labelsByHash.get(view.sha256)||new Set();
  view.documentaryAssociatedCodes=[...other];
  view.scorable=![...other].some(code=>!view.expected.includes(code));
  if(!view.scorable)view.labelLimitation='Original reused by other code/supplier compositions. No exact physical truth; omitted from accuracy denominators.';
}

const browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
const report={generatedAt:new Date().toISOString(),scope:'Local full-index diagnostics; no physical bench or iPhone validation.',
  indexSha256:sha(await readFile(path.join(assetRoot,'scanner-index.json'))),independence:{enrolledOriginals:enrolledHashes.size,uniqueReservedOriginals:selected.length,shaDuplicateGuard:true,
    limitation:'SHA detects identical bytes, not near-duplicate photographs. Documentary kit labels need physical validation; 0912/0912A is family-level only.'}};
report.reviewedSourceAssociationAudit=local.references.map(ref=>({id:ref.id,declaredCodes:[ref.code,...(ref.sharedCodes||[])].filter((code,i,all)=>all.indexOf(code)===i),
  originalSha256:ref.source?.sha256,documentaryAssociatedCodes:[...(labelsByHash.get(ref.source?.sha256)||[])],
  activeInPreparedIndex:refs.some(row=>row.id===ref.id)}));
try{
  const context=await browser.newContext();await context.route(/^https?:\/\//,route=>route.abort());
  const page=await context.newPage();await page.setContent('<!doctype html><title>Local scanner evaluation</title>');
  // This is exactly the client's rounded contain sampling; crop variants are
  // explicitly recorded, with the same source SHA rather than independent N.
  async function pixels(file,rect=null,exposure=1){
    const bytes=await read(file),type=path.extname(file).slice(1).replace('jpg','jpeg');
    return page.evaluate(async({encoded,type,rect,exposure})=>{
      const img=new Image();img.src='data:image/'+type+';base64,'+encoded;await img.decode();
      const [a,b,c,d]=rect||[0,0,1,1],w=(c-a)*img.naturalWidth,h=(d-b)*img.naturalHeight;
      const canvas=document.createElement('canvas'),ratio=Math.min(1,1600/Math.max(w,h));
      canvas.width=Math.max(1,Math.round(w*ratio));canvas.height=Math.max(1,Math.round(h*ratio));
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,a*img.naturalWidth,b*img.naturalHeight,w,h,0,0,canvas.width,canvas.height);
      if(exposure!==1){const data=ctx.getImageData(0,0,canvas.width,canvas.height);for(let i=0;i<data.data.length;i+=4)for(let c=0;c<3;c++)data.data[i+c]*=exposure;ctx.putImageData(data,0,0);}
      const sample=n=>{const c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d',{willReadFrequently:true}),p=ctx.getImageData(0,0,1,1).data;
        x.fillStyle='rgb('+[...p].slice(0,3).join(',')+')';x.fillRect(0,0,n,n);const scale=n/Math.max(canvas.width,canvas.height),w=Math.round(canvas.width*scale),h=Math.round(canvas.height*scale);
        x.drawImage(canvas,Math.floor((n-w)/2),Math.floor((n-h)/2),w,h);return Array.from(x.getImageData(0,0,n,n).data);};
      return {small:sample(72),large:sample(224)};
    },{encoded:bytes.toString('base64'),type,rect,exposure});
  }
  const tfBytes=await stat(path.join(root,'.tmp/scanner-model/tf.min.js'));
  const modelJson=JSON.parse(await read('.tmp/scanner-model/model.json'));
  const modelWeights=await read('.tmp/scanner-model/weights.bin');
  const loadStart=performance.now();
  await page.addScriptTag({content:'var tf;'});await page.addScriptTag({path:path.join(root,'.tmp/scanner-model/tf.min.js')});
  const modelStatus=await page.evaluate(async({model,weights})=>{
    const started=performance.now();await tf.setBackend('webgl');await tf.ready();
    const bytes=Uint8Array.from(atob(weights),c=>c.charCodeAt(0));
    window.scannerEvaluationNet=await tf.loadLayersModel(tf.io.fromMemory({modelTopology:model.modelTopology,weightSpecs:model.weightsManifest[0].weights,weightData:bytes.buffer}));
    const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl'),ext=gl?.getExtension('WEBGL_debug_renderer_info');
    return {initMs:performance.now()-started,backend:tf.getBackend(),userAgent:navigator.userAgent,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null,memory:tf.memory()};
  },{model:modelJson,weights:modelWeights.toString('base64')});
  await page.addScriptTag({content:'const MODEL_SIZE=224;'+imageEmbedding.toString()});
  const modelLoadMs=performance.now()-loadStart;
  async function embed(rgba){return page.evaluate(async pixels=>{
    const rgb=new Uint8ClampedArray(pixels.length/4*3);for(let i=0,j=0;i<pixels.length;i+=4){rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2];}
    const started=performance.now(),embedding=await imageEmbedding(tf,scannerEvaluationNet,rgb);
    return {embedding,ms:performance.now()-started,memory:tf.memory()};
  },Array.from(rgba));}
  const times=[],inferTimes=[],rows=[];
  async function evaluate(view,{rect=null,exposure=1,kind='reserved-full'}={}){
    const start=performance.now(),sample=await pixels(view.file,rect,exposure),small=Uint8ClampedArray.from(sample.small),large=Uint8ClampedArray.from(sample.large);
    const vector=visualDescriptor(small),quality=foregroundAnalysis(small),raw=await embed(large),normalized=objectSample(large);
    let object=null;if(normalized)object=await embed(normalized);inferTimes.push(raw.ms+(object?.ms||0));
    const matchingStart=performance.now(),result=visualMatches(vector,refs,raw.embedding,object?.embedding||null),matchMs=performance.now()-matchingStart;times.push(matchMs);
    const originalOnly=visualMatches(vector,refs,raw.embedding);
    const row={...view,kind,rect,exposure,quality:quality.state,state:result.state,codes:shownCodes(result),rankedCodes:result.matches.map(m=>m.code),
      rawState:originalOnly.state,rawCodes:shownCodes(originalOnly),matchMs,inferenceMs:raw.ms+(object?.ms||0),totalMs:performance.now()-start};rows.push(row);return row;
  }
  for(const view of selected){await evaluate(view);console.log(JSON.stringify({stage:'reserved',done:rows.length,total:selected.length}));}
  const manualVariants=[
    {file:'private/fotos/kit544-04.webp',rect:[.04,.10,.89,.99]},
    {file:'private/fotos/kit544-06.webp',rect:[.475,.435,.77,.875]},
    {file:'private/fotos/kit116-06.webp',rect:[.35,.365,.645,.65]},
    {file:'private/fotos/kit119-01.webp',rect:[.32,.33,.61,.75]},
    {file:'private/fotos/kit119-02.webp',rect:[.28,.35,.66,.75]},
    {file:'private/fotos/kit119-03.webp',rect:[.38,.37,.73,.78]},
    {file:'private/fotos/kit119-04.webp',rect:[.24,.32,.67,.73]},
    {file:'private/fotos/kit119-05.webp',rect:[.32,.34,.66,.75]},
    {file:'private/fotos/kit119-06.webp',rect:[.30,.30,.63,.68]},
    {file:'private/fotos/kit427-01.webp',rect:[.32,.29,.67,.78]},
    {file:'private/fotos/kit427-02.webp',rect:[.30,.29,.74,.75]},
    {file:'private/fotos/kit427-03.webp',rect:[.29,.30,.72,.78]},
    {file:'private/fotos/kit427-04.webp',rect:[.27,.29,.75,.76]},
    {file:'private/fotos/kit427-05.webp',rect:[.27,.29,.75,.76]}
  ];
  for(const variant of manualVariants)await evaluate(selected.find(view=>view.file===variant.file),{rect:variant.rect,kind:'reserved-assisted-crop'});
  // Low-light transforms of reserved photos are robustness checks, not new
  // photographs. Report separately, keeping the original's source SHA.
  for(const view of selected.filter(v=>['private/fotos/kit544-04.webp','private/fotos/kit116-06.webp','private/fotos/kit427-04.webp'].includes(v.file)))
    await evaluate(view,{exposure:.60,kind:'synthetic-darkening'});

  // Full-index leave-family-out controls are intentionally reference-derived.
  // Their purpose is to reveal false positives across all enrolled families,
  // not to establish real-world rejection rates for unknown physical parts.
  const controlRows=[],identityRows=[];
  for(const ref of refs){
    if(!validEmbedding(ref.embedding))continue;
    let start=performance.now(),result=visualMatches(ref.vector,refs,ref.embedding,ref.objectEmbedding);times.push(performance.now()-start);
    identityRows.push({id:ref.id,expected:[ref.code,...(ref.sharedCodes||[])],state:result.state,codes:shownCodes(result)});
    const available=withoutFamily(ref.code,refs,index.families||[]);start=performance.now();result=visualMatches(ref.vector,available,ref.embedding,ref.objectEmbedding);times.push(performance.now()-start);
    controlRows.push({id:ref.id,code:ref.code,remainingReferences:available.length,state:result.state,codes:shownCodes(result)});
  }
  const noPhoto=parts.filter(part=>!refs.some(ref=>ref.code===part.code||(ref.sharedCodes||[]).includes(part.code)));
  const dimensions=part=>index.specs?.[part.code]?.dimensions||{};
  report.coverage={catalogCodes:parts.length,kits:kits.length,supplierCodes:source.catalogParts.length,references:refs.length,
    primaryCodesWithPhoto:new Set(refs.map(ref=>ref.code)).size,codesWithPhotoOrDocumentedSharedFamily:parts.length-noPhoto.length,
    codesWithoutPhoto:noPhoto.length,compositionCodes:byPart.size,compositionCodesWithPrimaryPhoto:[...byPart.keys()].filter(code=>refs.some(ref=>ref.code===code)).length,
    codesWithStructuredDimensions:parts.filter(part=>Object.keys(dimensions(part)).length).length,
    codesWithoutStructuredDimensions:parts.filter(part=>!Object.keys(dimensions(part)).length).length,
    codesWithoutKnownMaterial:parts.filter(part=>!(index.specs?.[part.code]?.material||part.material)).length,
    neuralOnly:refs.filter(ref=>!ref.vector&&validEmbedding(ref.embedding)).length,objectEmbeddings:refs.filter(ref=>validEmbedding(ref.objectEmbedding)).length,
    preparedCatalogBytes:(await stat(path.join(assetRoot,'scanner-index.json'))).size,
    vectorPayloadDecodedBytes:refs.reduce((sum,ref)=>sum+(validEmbedding(ref.embedding)?512:0)+(validEmbedding(ref.objectEmbedding)?512:0),0)};
  report.reservedOriginals={...scoreViews(rows.filter(row=>row.kind==='reserved-full'&&row.scorable&&row.hasVisualReference)),unscoredAmbiguous:rows.filter(row=>row.kind==='reserved-full'&&!row.scorable).length,rows:rows.filter(row=>row.kind==='reserved-full')};
  report.assistedCrops={...scoreViews(rows.filter(row=>row.kind==='reserved-assisted-crop'&&row.scorable&&row.hasVisualReference)),unscoredAmbiguous:rows.filter(row=>row.kind==='reserved-assisted-crop'&&!row.scorable).length,rows:rows.filter(row=>row.kind==='reserved-assisted-crop'),note:'Paired variants of the reserved originals, not additional independent photos.'};
  const noVisual=rows.filter(row=>row.scorable&&!row.hasVisualReference);
  report.catalogWithoutVisualReference=Object.fromEntries(['reserved-full','reserved-assisted-crop','synthetic-darkening'].map(kind=>{
    const subset=noVisual.filter(row=>row.kind===kind);
    return [kind,{queries:subset.length,independentSourcePhotos:new Set(subset.map(row=>row.sha256)).size,
      rejected:subset.filter(row=>row.state==='unknown').length,alternatives:subset.filter(row=>row.state==='ambiguous').length,
      singleSuggestion:subset.filter(row=>row.state==='suggested').length,rows:subset}];
  }));
  report.originalRepresentationOnly={reserved:scoreViews(rows.filter(row=>row.kind==='reserved-full'&&row.scorable&&row.hasVisualReference).map(row=>({...row,codes:row.rawCodes,state:row.rawState}))),
    assisted:scoreViews(rows.filter(row=>row.kind==='reserved-assisted-crop'&&row.scorable&&row.hasVisualReference).map(row=>({...row,codes:row.rawCodes,state:row.rawState}))),
    note:'Ablation without conservative foreground reranking; same photos, no additional independent observations.'};
  report.syntheticDarkening={...scoreViews(rows.filter(row=>row.kind==='synthetic-darkening'&&row.scorable&&row.hasVisualReference)),unscoredAmbiguous:rows.filter(row=>row.kind==='synthetic-darkening'&&!row.scorable).length,rows:rows.filter(row=>row.kind==='synthetic-darkening'),note:'Software darkening to 60%; no physical low-light camera test.'};
  report.enrolledIdentitySanity={...scoreViews(identityRows),note:'Reference descriptors queried against their own index; NOT an accuracy test.'};
  report.leaveFamilyOutControls={queries:controlRows.length,rejected:controlRows.filter(row=>row.state==='unknown').length,
    alternatives:controlRows.filter(row=>row.state==='ambiguous').length,singleSuggestion:controlRows.filter(row=>row.state==='suggested').length,
    note:'Every query is reference-derived; its code, transitive shared family and byte-identical embeddings are excluded. Diagnostic only, NOT unseen-part accuracy.',rows:controlRows};
  // Check inference tensor disposal without claiming complete Safari GPU use.
  const warm=await pixels(selected[0].file);await embed(warm.large);const before=await page.evaluate(()=>tf.memory());
  const repeated=[];for(let i=0;i<20;i++)repeated.push((await embed(warm.large)).ms);
  const after=await page.evaluate(()=>tf.memory());
  report.performance={environment:modelStatus,modelLocalLoadMs:modelLoadMs,
    modelSoftwareAndWeightsBytes:tfBytes.size+(await stat(path.join(root,'.tmp/scanner-model/model.json'))).size+modelWeights.length,
    inferencePerQuery:distribution(inferTimes),indexMatch:distribution(times),endToEndDesktop:distribution(rows.map(row=>row.totalMs)),
    twentyWarmSingleInferences:distribution(repeated),tensorMemoryBefore:before,tensorMemoryAfter:after,
    stableTensorCount:before.numTensors===after.numTensors,stableTensorBytes:before.numBytes===after.numBytes,
    warning:'Headless desktop Chrome/WebGL; local in-memory model loading excludes phone networking. This is not an iPhone latency or memory measurement.'};
  report.pendingPhysicalValidation=['Safari real no iPhone: permissões, câmera nativa, HEIC, foto grande, retorno da galeria, rede lenta e sessão expirada.',
    'Bancada com Nathalia: códigos e medidas físicos confirmados, vistas novas, peças desconhecidas e similares; registrar telefone/iOS, luz, tempo e resultado.',
    'Conferência do estoque real autenticado: horário, kits zerados/baixo saldo e falha da fonte sem alterar saldos.'];
  await mkdir(path.dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2)+'\n');
  const {reservedOriginals:r,assistedCrops:c,leaveFamilyOutControls:u,coverage:v,performance:p}=report;
  console.log(JSON.stringify({output,coverage:v,reserved:{n:r.queries,top1:r.top1,top3:r.top3,abstained:r.abstained},assistedCrops:{n:c.queries,top1:c.top1,top3:c.top3,abstained:c.abstained},
    controls:{n:u.queries,rejected:u.rejected,alternatives:u.alternatives,singleSuggestion:u.singleSuggestion},performance:{modelLocalLoadMs:p.modelLocalLoadMs,indexMatch:p.indexMatch,inference:p.inferencePerQuery,stableTensorCount:p.stableTensorCount,stableTensorBytes:p.stableTensorBytes}},null,2));
}finally{await browser.close();}

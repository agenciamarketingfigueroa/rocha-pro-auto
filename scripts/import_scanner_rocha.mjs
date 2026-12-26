// Import authorized local supplier photographs. Originals stay in the sibling
// project; this command writes only private scanner derivatives in this repo.
import {readFile,writeFile,mkdir,readdir,access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {SAMPLE_SIZE,visualDescriptor} from '../interno/src/scanner-vision.mjs';
import {hasScannerModel,offlineEmbedding} from './scanner-model.mjs';
import {catalogLines,readKits} from '../interno/src/scanner-catalog.mjs';
import {validCode} from '../interno/src/purchase-core.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=value=>createHash('sha256').update(value).digest('hex');
const exists=async file=>{try{await access(file);return true;}catch{return false;}};
const text=value=>String(value||'').trim();
export function rochaCode(value){return text(value).toUpperCase().replace(/^BR[\s_-]*/,'').replace(/\s+/g,'');}
export function sourceCatalog(source){
  const rubber=source.match(/const RUBBER_PAYLOAD\s*=\s*'([^']+)'/);
  const pu=source.match(/const PU_PRODUCTS\s*=\s*(\[[\s\S]*?\]);\s*const state\s*=/);
  if(!rubber||!pu)throw Error('Catálogo fonte incompatível: esperados RUBBER_PAYLOAD e PU_PRODUCTS.');
  return [...JSON.parse(gunzipSync(Buffer.from(rubber[1],'base64'))),...JSON.parse(pu[1])];
}
export function documentedDimensions(value){
  // Extract explicit, single nominal dimensions only. Years, vehicle models,
  // bare numbers, olhal, alternatives and dimensional sequences remain text.
  const result={},patterns={inner:/(?:di[aâ]metro\s+interno|interno\s+do\s+furo|interno\s*[øØ⌀]|furo(?:\s+interno)?)\s*[:=]?\s*[øØ⌀]?\s*(\d+(?:[.,]\d+)?)\s*mm\b/gi,
    outer:/(?:di[aâ]metro\s+externo|externo\s*[øØ⌀])\s*[:=]?\s*[øØ⌀]?\s*(\d+(?:[.,]\d+)?)\s*mm\b/gi,
    length:/(?:comprimento|altura)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*mm\b/gi};
  for(const [key,pattern] of Object.entries(patterns)){
    const clauses=String(value||'').split(/[|;\n]/).filter(clause=>!/(?:\bou\b|\bat[eé]\b|\d\s*[-–/]\s*\d)/i.test(clause));
    const values=clauses.flatMap(clause=>[...clause.matchAll(pattern)]).map(m=>Number(m[1].replace(',','.')));
    const unique=[...new Set(values)];
    if(unique.length===1&&unique[0]>0&&unique[0]<=10000)result[key]={value:unique[0]};
  }
  return result;
}
export function declaredPhotoFamilies(notes,codes){
  // Explicit supplier editorial statement, not a guess from similar code names.
  return /BR\s+0616\s+PU\s+usa exatamente a mesma imagem da BR\s+0616A\s+PU/i.test(notes)
    &&codes.has('0616PU')&&codes.has('0616APU')?[['0616PU','0616APU']]:[];
}
function safeSource(base,relative){
  const absolute=path.resolve(base,relative);
  if(!absolute.startsWith(path.resolve(base)+path.sep))throw Error('Caminho de imagem fora do acervo.');
  return absolute;
}
function mergeFamilies(groups){
  const families=[];
  for(const codes of groups){
    const joined=new Set(codes);
    for(let i=families.length-1;i>=0;i--)if(families[i].some(c=>joined.has(c))){families[i].forEach(c=>joined.add(c));families.splice(i,1);}
    if(joined.size>1)families.push([...joined].sort());
  }
  return families;
}

export async function importRocha(sourceRoot=path.resolve(root,'../Borrachas Rocha')){
  const sourceFile=path.join(sourceRoot,'catalog.js'),raw=await readFile(sourceFile,'utf8'),products=sourceCatalog(raw);
  const out=path.join(root,'private/scanner-rocha-fotos');await mkdir(out,{recursive:true});
  const puFolder='assets/img/Peças de PU',rubberFolder='assets/img/Peças de Borracha';
  const puFiles=await readdir(path.join(sourceRoot,puFolder));
  let edits={images:[]};try{edits=JSON.parse(await readFile(path.join(sourceRoot,'output/catalogo-pu-2026-por-montadora/final-2026/edicao-imagens.json'),'utf8'));}catch{}
  const originalByCode=new Map(edits.images.map(item=>[rochaCode(item.code+' PU'),item.original]));
  const catalogParts=[],jobs=[],missing=[],replacedGenerative=[],specs={};
  for(const product of products){
    const code=rochaCode(product.code);if(!validCode(code))throw Error('Código inválido no catálogo: '+product.code);
    const isPU=String(product.material).toUpperCase()==='PU',folder=isPU?puFolder:rubberFolder;
    const sourceText=[product.specs,product.name,product.application].filter(Boolean).join(' | ');
    const proof='Catálogo Borrachas Rocha · '+product.code;
    const spec={description:text(product.name).slice(0,240),supplier:'BORRACHAS ROCHA',material:isPU?'PU':'Borracha',
      features:text(product.specs||'').slice(0,240),dimensions:documentedDimensions(sourceText),proof};
    specs[code]=spec;
    catalogParts.push({code,description:spec.description,application:text(product.application),brand:text(product.brand),material:spec.material,originalCode:text(product.originalCode),sourceCode:product.code});
    let image=product.image;
    if(isPU&&originalByCode.has(code)){image=originalByCode.get(code);replacedGenerative.push(code);}
    else if(isPU){
      // Prefer exact code-labelled original JPEGs over prepared transparent cuts.
      const candidates=puFiles.filter(name=>/\.jpe?g$/i.test(name)&&rochaCode(name.replace(/\.jpe?g$/i,'').replace(/[()]/g,''))===code);
      if(candidates.length)image=candidates.find(name=>/^BR[ _]/i.test(name))||candidates[0];
    }
    const relative=image?path.posix.join(folder,String(image).replaceAll('\\','/')):null;
    if(!relative||/recortes-final\//i.test(relative)||!await exists(safeSource(sourceRoot,relative))){missing.push({code,reason:'Sem fotografia original identificada no catálogo.'});continue;}
    const original=await readFile(safeSource(sourceRoot,relative)),sourceSha=sha(original);
    const id='seed-'+sha(JSON.stringify(['rocha-matte-v2',code,sourceSha])).slice(0,24);
    jobs.push({id,code,relative,sourceSha,raw:original,mime:/\.png$/i.test(relative)?'image/png':'image/jpeg',proof});
  }
  const byImage=new Map();for(const job of jobs){if(!byImage.has(job.sourceSha))byImage.set(job.sourceSha,new Set());byImage.get(job.sourceSha).add(job.code);}
  let finalNotes='';try{finalNotes=await readFile(path.join(sourceRoot,'output/catalogo-pu-2026-por-montadora/final-2026/LEIA-ME.md'),'utf8');}catch{}
  const declared=declaredPhotoFamilies(finalNotes,new Set(catalogParts.map(part=>part.code)));
  const shared=mergeFamilies([...byImage.values()].filter(set=>set.size>1).map(set=>[...set]).concat(declared));
  // Chromium canvas and browser inference share the same RGB/padding conventions
  // as the scanner. No Python, remote inference, or image upload is used.
  const require=createRequire(import.meta.url);
  const {chromium}=require(process.env.ROCHA_PLAYWRIGHT_PATH||path.join(root,'.tmp/sales-test-tools/node_modules/playwright'));
  const browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const neural=await hasScannerModel(),references=[],rejected=[],neuralOnly=[],imageEmbeddings=new Map();
  try{
    const page=await browser.newPage();await page.setContent('<!doctype html><title>Local scanner import</title>');
    await page.route(/^https?:\/\//,route=>route.abort());
    for(const [index,job] of jobs.entries()){
      try{
        const sample=await page.evaluate(async({encoded,mime,size})=>{
          const image=new Image();image.src='data:'+mime+';base64,'+encoded;await image.decode();
          const scale=Math.min(1,640/Math.max(image.naturalWidth,image.naturalHeight));
          const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
          const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
          const bytes=array=>{let result='';for(let i=0;i<array.length;i+=8192)result+=String.fromCharCode(...array.subarray(i,i+8192));return btoa(result);};
          const pixels=n=>{const small=document.createElement('canvas');small.width=n;small.height=n;const c=small.getContext('2d'),p=ctx.getImageData(0,0,1,1).data;c.fillStyle='rgb('+[...p].slice(0,3).join(',')+')';c.fillRect(0,0,n,n);const s=n/Math.max(canvas.width,canvas.height),w=Math.round(canvas.width*s),h=Math.round(canvas.height*s);c.drawImage(canvas,Math.floor((n-w)/2),Math.floor((n-h)/2),w,h);return bytes(c.getImageData(0,0,n,n).data);};
          return {jpeg:canvas.toDataURL('image/jpeg',.87).split(',')[1],small:pixels(size),large:pixels(224),width:canvas.width,height:canvas.height};
        },{encoded:job.raw.toString('base64'),mime:job.mime,size:SAMPLE_SIZE});
        const vector=visualDescriptor(Uint8ClampedArray.from(Buffer.from(sample.small,'base64')));
        let embedding=imageEmbeddings.get(job.sourceSha)||null;
        if(neural&&!embedding){embedding=await offlineEmbedding(job.id,Buffer.from(sample.large,'base64'),1);imageEmbeddings.set(job.sourceSha,embedding);}
        if(!vector&&!embedding){rejected.push({code:job.code,reason:'A imagem não produziu representação visual válida.'});continue;}
        await writeFile(path.join(out,job.id+'.jpg'),Buffer.from(sample.jpeg,'base64'));
        const sharedCodes=shared.find(family=>family.includes(job.code))||[];
        references.push({id:job.id,code:job.code,proof:job.proof,vector,embedding,sharedCodes:sharedCodes.length>1?sharedCodes:[],source:{catalog:'Borrachas Rocha',file:job.relative,sha256:job.sourceSha,preprocess:'matte-v2'}});
        if(!vector)neuralOnly.push({code:job.code,reason:'Contorno incerto; referência neural somente.'});
      }catch(error){rejected.push({code:job.code,reason:'Falha de leitura: '+error.message.slice(0,150)});}
      if((index+1)%50===0)console.log('Acervo Rocha: '+(index+1)+'/'+jobs.length+' imagens processadas.');
    }
  }finally{await browser.close();}
  if(!references.length)throw Error('Nenhuma referência válida foi preparada; a base anterior foi preservada.');
  let kits=[];try{kits=readKits(await readFile(path.join(root,'private/expedicao.html'),'utf8'));}catch{}
  const kitCodes=new Set(kits.flatMap(kit=>catalogLines(kit.composicao).map(item=>item.code).filter(Boolean))),indexed=new Set(references.map(ref=>ref.code));
  const report={sourceProducts:catalogParts.length,sourceCodesWithImage:jobs.length,referenceCount:references.length,indexedCodes:indexed.size,neural,
    kitCodes:kitCodes.size,kitCodesWithReference:[...kitCodes].filter(code=>indexed.has(code)).length,
    kitCodesWithoutReference:[...kitCodes].filter(code=>!indexed.has(code)).sort(),sharedPhotoFamilies:shared,documentedPhotoFamilies:declared,
    documentedDimensions:Object.values(specs).filter(spec=>Object.keys(spec.dimensions).length).length,replacedGenerative,missing,rejected,neuralOnly};
  const manifest={version:2,source:'Catálogo local Borrachas Rocha',catalogSha256:sha(raw),catalogParts,specs,families:shared,references,report};
  await writeFile(path.join(root,'private/scanner-rocha.json'),JSON.stringify(manifest));
  await writeFile(path.join(root,'private/scanner-rocha-relatorio.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({products:report.sourceProducts,references:report.referenceCount,indexedCodes:report.indexedCodes,kitCodesWithReference:report.kitCodesWithReference,kitCodes:report.kitCodes,missing:missing.length,rejected:rejected.length,neuralOnly:neuralOnly.length,sharedFamilies:shared.length,neural}));
  return manifest;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await importRocha(process.argv[2]?path.resolve(process.argv[2]):undefined);

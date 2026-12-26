// Parallel, local-only object embeddings. Raw embeddings remain unchanged.
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {objectSample} from '../interno/src/scanner-object.mjs';
import {imageEmbedding} from '../interno/src/scanner-embedding.mjs';
import {validEmbedding} from '../interno/src/scanner-vision.mjs';
import {offlineEmbedding,hasScannerModel,modelDir} from './scanner-model.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),require=createRequire(import.meta.url);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const OBJECT_INDEX_VERSION='object-v1';
export const OBJECT_SAMPLING='client-rounded-v1';

// Same contain sampling as scanner-client: preserve aspect ratio and fill the
// square with the first image pixel, before shared objectSample normalization.
async function sampleImage(page,bytes){
  return Uint8ClampedArray.from(await page.evaluate(async encoded=>{
    const img=new Image();img.src='data:image/jpeg;base64,'+encoded;await img.decode();
    const source=document.createElement('canvas');source.width=img.naturalWidth;source.height=img.naturalHeight;
    const original=source.getContext('2d',{willReadFrequently:true});original.drawImage(img,0,0);
    const out=document.createElement('canvas');out.width=out.height=224;
    const ctx=out.getContext('2d',{willReadFrequently:true}),edge=original.getImageData(0,0,1,1).data;
    ctx.fillStyle=`rgb(${edge[0]},${edge[1]},${edge[2]})`;ctx.fillRect(0,0,224,224);
    const scale=Math.min(224/source.width,224/source.height),width=Math.round(source.width*scale),height=Math.round(source.height*scale);
    ctx.drawImage(source,Math.floor((224-width)/2),Math.floor((224-height)/2),width,height);
    return Array.from(ctx.getImageData(0,0,224,224).data);
  },bytes.toString('base64')));
}

async function browserEmbedding(page){
  try{
    await page.addScriptTag({content:'var tf;'});await page.addScriptTag({path:path.join(modelDir,'tf.min.js')});
    const model=JSON.parse(await readFile(path.join(modelDir,'model.json'),'utf8')),weights=(await readFile(path.join(modelDir,'weights.bin'))).toString('base64');
    await page.evaluate(async ({model,weights})=>{
      await tf.setBackend('webgl');await tf.ready();
      const bytes=Uint8Array.from(atob(weights),c=>c.charCodeAt(0));
      window.scannerObjectNet=await tf.loadLayersModel(tf.io.fromMemory({modelTopology:model.modelTopology,
        weightSpecs:model.weightsManifest[0].weights,weightData:bytes.buffer}));
    },{model,weights});
    await page.addScriptTag({content:'const MODEL_SIZE=224;'+imageEmbedding.toString()});
    return async rgba=>page.evaluate(async pixels=>{
      const rgb=new Uint8ClampedArray(pixels.length/4*3);
      for(let i=0,j=0;i<pixels.length;i+=4){rgb[j++]=pixels[i];rgb[j++]=pixels[i+1];rgb[j++]=pixels[i+2];}
      return imageEmbedding(tf,scannerObjectNet,rgb);
    },Array.from(rgba));
  }catch(error){console.warn('WebGL local indisponível; usando CPU: '+error.message.slice(0,180));return null;}
}

export async function prepareScannerObjects({assetRoot=path.join(root,'.tmp/interno-assets'),
  output=path.join(root,'private/scanner-object-index.json'),
  playwrightModule=process.env.ROCHA_PLAYWRIGHT_PATH||'../.tmp/sales-test-tools/node_modules/playwright',
  executablePath=process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'}={}){
  if(!await hasScannerModel())throw Error('Modelo local do scanner indisponível. Prepare-o antes de gerar objectEmbedding.');
  const indexPath=path.join(assetRoot,'scanner-index.json'),index=JSON.parse(await readFile(indexPath,'utf8'));
  let previous={};
  try{const stored=JSON.parse(await readFile(output,'utf8'));if(stored.version===OBJECT_INDEX_VERSION&&stored.sampling===OBJECT_SAMPLING)previous=stored.references||{};}
  catch(error){if(error.code!=='ENOENT')throw error;}
  const {chromium}=require(playwrightModule),browser=await chromium.launch({headless:true,executablePath});
  const references={};let reused=0,generated=0,unavailable=0;
  try{
    const context=await browser.newContext();await context.route(/^https?:\/\//,route=>route.abort());
    const page=await context.newPage();await page.setContent('<!doctype html><html></html>');
    let infer=await browserEmbedding(page);
    const cacheDirectory=path.join(modelDir,'vectors-v1');await mkdir(cacheDirectory,{recursive:true});
    async function cachedEmbedding(id,rgba){
      const cacheFile=path.join(cacheDirectory,id+'-1.txt');
      try{const cached=await readFile(cacheFile,'utf8');if(validEmbedding(cached))return cached;}catch(error){if(error.code!=='ENOENT')throw error;}
      if(infer)try{const embedding=await infer(rgba);if(!validEmbedding(embedding))throw Error('Vetor WebGL inválido');await writeFile(cacheFile,embedding);return embedding;}
      catch(error){console.warn('Inferência WebGL falhou; usando CPU: '+error.message.slice(0,180));infer=null;}
      return offlineEmbedding(id,rgba,1);
    }
    for(let i=0;i<index.references.length;i++){
      const ref=index.references[i];if(!/^[a-z0-9-]+$/i.test(ref.id))throw Error('Identificador inválido no índice do scanner.');
      const bytes=await readFile(path.join(assetRoot,'scanner-fotos',ref.id+'.jpg')),photoSha256=sha(bytes),cached=previous[ref.id];
      let objectEmbedding;
      if(cached?.photoSha256===photoSha256&&(cached.objectEmbedding===null||validEmbedding(cached.objectEmbedding))){objectEmbedding=cached.objectEmbedding;reused++;}
      else{
        const raw=await sampleImage(page,bytes),normalized=objectSample(raw,{size:224,margin:1.3});
        objectEmbedding=normalized?await cachedEmbedding(ref.id+'-'+OBJECT_INDEX_VERSION+'-'+sha(normalized),normalized):null;
        if(objectEmbedding&&!validEmbedding(objectEmbedding))throw Error('objectEmbedding inválido para '+ref.id);
        generated++;
      }
      references[ref.id]={objectEmbedding,photoSha256};
      if(objectEmbedding)ref.objectEmbedding=objectEmbedding;else{delete ref.objectEmbedding;unavailable++;}
      if((i+1)%50===0||i+1===index.references.length)console.log(JSON.stringify({processed:i+1,total:index.references.length,reused,generated,unavailable}));
    }
    await mkdir(path.dirname(output),{recursive:true});
    const temporary=output+'.tmp';await writeFile(temporary,JSON.stringify({version:OBJECT_INDEX_VERSION,sampling:OBJECT_SAMPLING,references}));await rename(temporary,output);
    // Another preparation may have added references while CPU embeddings ran.
    // Merge only matching photo bytes into the latest index, preserving those additions.
    const latest=JSON.parse(await readFile(indexPath,'utf8'));
    for(const ref of latest.references){const prepared=references[ref.id];if(!prepared)continue;
      const bytes=await readFile(path.join(assetRoot,'scanner-fotos',ref.id+'.jpg'));
      if(sha(bytes)!==prepared.photoSha256)continue;
      if(prepared.objectEmbedding)ref.objectEmbedding=prepared.objectEmbedding;else delete ref.objectEmbedding;
    }
    await writeFile(indexPath,JSON.stringify(latest));
    const summary={references:index.references.length,objectEmbeddings:index.references.length-unavailable,reused,generated,unavailable,output};console.log(JSON.stringify(summary));return summary;
  }finally{await browser.close();}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await prepareScannerObjects();

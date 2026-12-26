import {readFile,access,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {imageEmbedding} from '../interno/src/scanner-embedding.mjs';

export const modelDir=fileURLToPath(new URL('../.tmp/scanner-model/',import.meta.url));
export const modelFiles=['tf.min.js','model.json','weights.bin'];
export async function hasScannerModel() {
  try {await Promise.all(modelFiles.map(f=>access(path.join(modelDir,f))));return true;}catch{return false;}
}
let loading;
async function loadModel() {
  const tf=createRequire(import.meta.url)(path.join(modelDir,'tf.min.js'));
  await tf.setBackend('cpu');await tf.ready();
  const model=JSON.parse(await readFile(path.join(modelDir,'model.json'),'utf8')),data=await readFile(path.join(modelDir,'weights.bin'));
  const net=await tf.loadLayersModel(tf.io.fromMemory({modelTopology:model.modelTopology,weightSpecs:model.weightsManifest[0].weights,
    weightData:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)}));
  return {tf,net};
}
export async function offlineEmbedding(id,rgba,exposure) {
  const cache=path.join(modelDir,'vectors-v1'),file=path.join(cache,id+'-'+exposure+'.txt');
  try {return await readFile(file,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
  const {tf,net}=await (loading??=loadModel());
  const rgb=new Uint8ClampedArray(rgba.length/4*3);
  for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i]*exposure;rgb[j++]=rgba[i+1]*exposure;rgb[j++]=rgba[i+2]*exposure;}
  const embedding=await imageEmbedding(tf,net,rgb);
  if(embedding){await mkdir(cache,{recursive:true});await writeFile(file,embedding);}
  return embedding;
}

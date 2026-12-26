// Download public software and weights only. This script never opens catalog files.
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const dir=fileURLToPath(new URL('../.tmp/scanner-model/',import.meta.url));
const base='https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.50_224/';
const runtime='https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
async function get(url) {
  const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error('Falha ao baixar recurso público ('+response.status+').');
  return Buffer.from(await response.arrayBuffer());
}
const sha=b=>createHash('sha256').update(b).digest('hex');
await mkdir(dir,{recursive:true});
const [source,tf]=await Promise.all([get(base+'model.json'),get(runtime)]);
const model=JSON.parse(source),config=model.modelTopology.model_config.config;
const layer='global_average_pooling2d_1',idx=config.layers.findIndex(l=>l.name===layer);
if(idx<0)throw Error('Camada de representação ausente.');
config.layers=config.layers.slice(0,idx+1);config.output_layers=[[layer,0,0]];
const groups=model.weightsManifest.filter(g=>g.weights.every(w=>!w.name.startsWith('conv_preds/')));
const chunks=[];
for(let i=0;i<groups.length;i+=6)chunks.push(...await Promise.all(groups.slice(i,i+6).flatMap(g=>g.paths.map(p=>{
  if(!/^group\d+-shard1of1$/.test(p))throw Error('Nome inesperado de peso.');
  return get(base+p);
}))));
const weights=Buffer.concat(chunks);
model.weightsManifest=[{paths:['weights.bin'],weights:groups.flatMap(g=>g.weights)}];
const files={'tf.min.js':tf,'model.json':Buffer.from(JSON.stringify(model)),'weights.bin':weights};
const pinned={'tf.min.js':'300dfae273d20b4046f46a06d735688f03675a807561e9bcb5f664eb2f3d2831','model.json':'ec55774e66302e598ce1f9148083f70a1e3a725db8c0da7eef6faf4ed4b0781a','weights.bin':'72f999e0cd65c63f3c288bd685cb7b8aa82aded1cdfcc9add3dbfe568a2b8892'};
for(const [name,value] of Object.entries(files)){if(sha(value)!==pinned[name])throw Error('Artefato público diferente da versão conferida: '+name);await writeFile(path.join(dir,name),value);console.log(name,value.length,sha(value));}

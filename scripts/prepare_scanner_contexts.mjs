// Small real kit photographs for comparison only. Group photographs never enter
// the individual reference list. Every gallery angle retains its source hash.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readKits,catalogLines} from '../interno/src/scanner-catalog.mjs';
import {cleanReferenceJpeg} from '../interno/src/scanner-vision.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),sha=value=>createHash('sha256').update(value).digest('hex');
export function singleCodeKit(kit){
  const lines=catalogLines(kit.composicao),codes=new Set(lines.map(row=>row.code));
  if(!lines.length||codes.size!==1||lines.some(row=>!row.code||row.unit!=='PC'||!Number.isSafeInteger(row.quantity)||row.quantity<1))return null;
  const quantity=lines.reduce((sum,row)=>sum+row.quantity,0);
  return quantity>=2?{code:lines[0].code,quantity}:null;
}
export async function prepareScannerContexts(){
  const kits=readKits(await readFile(path.join(root,'private/expedicao.html'),'utf8')),jobs=new Map(),byHash=new Map();
  for(const kit of kits)for(const file of kit.imagens||[]){
    if(!/^private\/fotos\/[a-z0-9][a-z0-9._-]*\.webp$/i.test(file))continue;
    if(!jobs.has(file)){const raw=await readFile(path.join(root,file));jobs.set(file,{raw,hash:sha(raw),kits:[]});}
    const job=jobs.get(file);job.kits.push(kit);
    if(!byHash.has(job.hash))byHash.set(job.hash,new Set());
    for(const line of catalogLines(kit.composicao))byHash.get(job.hash).add(line.code||'UNKNOWN');
  }
  const out=path.join(root,'private/scanner-kit-fotos');await mkdir(out,{recursive:true});
  const require=createRequire(import.meta.url),{chromium}=require(path.join(root,'.tmp/sales-test-tools/node_modules/playwright'));
  const browser=await chromium.launch({headless:true,executablePath:process.env.ROCHA_CHROME_PATH||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
  const contexts={},crops=[],processed=new Map();
  try{
    const page=await browser.newPage();await page.setContent('<!doctype html><title>Kit reference preparation</title>');await page.route(/^https?:\/\//,r=>r.abort());
    for(const [file,job] of jobs){
      let prepared=processed.get(job.hash);
      if(!prepared){
        prepared=await page.evaluate(async encoded=>{
          const img=new Image();img.src='data:image/webp;base64,'+encoded;await img.decode();
          const c=document.createElement('canvas'),scale=Math.min(1,640/Math.max(img.width,img.height));c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
          const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);
          let jpeg;for(const quality of [.78,.6,.42]){jpeg=c.toDataURL('image/jpeg',quality).split(',')[1];if(jpeg.length<130000)break;}
          // Candidate object crops from a uniform-background heuristic, always
          // pending human review. A hand, shadow or touching objects can defeat it.
          const n=128,small=document.createElement('canvas');small.width=n;small.height=n;const s=small.getContext('2d');s.drawImage(img,0,0,n,n);
          const rgba=s.getImageData(0,0,n,n).data,border=[[],[],[]];
          for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(x<2||y<2||x>=n-2||y>=n-2)for(let k=0;k<3;k++)border[k].push(rgba[(y*n+x)*4+k]);
          const bg=border.map(a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]),mask=new Uint8Array(n*n),boxes=[];
          for(let i=0;i<mask.length;i++)mask[i]=Number(Math.max(...bg.map((v,k)=>Math.abs(v-rgba[i*4+k])))>45);
          for(let i=0;i<mask.length;i++)if(mask[i]){
            const group=[i];mask[i]=0;let l=n,t=n,r=0,b=0;
            for(let j=0;j<group.length;j++){const p=group[j],x=p%n,y=Math.floor(p/n);l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
              for(const q of [p-1,p+1,p-n,p+n])if(q>=0&&q<n*n&&Math.abs(q%n-x)<=1&&mask[q]){mask[q]=0;group.push(q);}}
            if(group.length>n*n*.015&&l>1&&t>1&&r<n-2&&b<n-2)boxes.push([Math.max(0,l-2)/n,Math.max(0,t-2)/n,Math.min(n,r+3)/n,Math.min(n,b+3)/n]);
          }
          return {jpeg,boxes:boxes.slice(0,8)};
        },job.raw.toString('base64'));
        if(prepared.jpeg.length>136536)continue;
        prepared.id='kit-'+job.hash.slice(0,24);await writeFile(path.join(out,prepared.id+'.jpg'),Buffer.from(cleanReferenceJpeg(prepared.jpeg),'base64'));processed.set(job.hash,prepared);
      }
      for(const kit of job.kits){
        if(!contexts[kit.codigo])contexts[kit.codigo]=[];
        if(!contexts[kit.codigo].some(row=>row.id===prepared.id))contexts[kit.codigo].push({id:prepared.id,sourceFile:file,sourceSha256:job.hash,kind:'context-kit'});
        const single=singleCodeKit(kit),conflict=byHash.get(job.hash).size!==1;
        if(single&&prepared.boxes.length>=2)for(const box of prepared.boxes)crops.push({kit:kit.codigo,code:single.code,quantity:single.quantity,file:file.slice('private/fotos/'.length),sha256:job.hash,box,
          status:'pending-review',conflict,reason:conflict?'Imagem reutilizada com códigos divergentes; confirmar fisicamente.':'Composição de um único código; recorte ainda requer revisão humana.'});
      }
    }
  }finally{await browser.close();}
  const report={kits:Object.keys(contexts).length,uniquePhotos:processed.size,cropProposals:crops.length,conflictedProposals:crops.filter(row=>row.conflict).length};
  await writeFile(path.join(root,'private/scanner-kit-contexts.json'),JSON.stringify({version:1,contexts,crops,report}));console.log(JSON.stringify(report));return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await prepareScannerContexts();

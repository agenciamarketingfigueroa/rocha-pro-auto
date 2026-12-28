import {isDetailReference} from './scanner-views.mjs';

// Same descriptor in the browser and the offline pilot. Input is a square RGB(A)
// thumbnail of the complete frame. All distances are visual, independent of SKU or stock.
export const SAMPLE_SIZE = 72;
export const DESCRIPTOR_SIZE = 56;

const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];

// This is a foreground/quality heuristic, not a detector trained on parts. Keep
// it shared by live capture and the descriptor so the UI can explain rejection.
function foreground(pixels,n) {
  if (!Number.isInteger(n)||n<8||pixels?.length!==n*n*4) return null;
  const border = [[], [], []];
  const alpha=[];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (x > 1 && y > 1 && x < n - 2 && y < n - 2) continue;
    const p=(y*n+x)*4;alpha.push(pixels[p+3]);
    if(pixels[p+3]>=128)for(let c=0;c<3;c++)border[c].push(pixels[p+c]);
  }
  const transparent=median(alpha)<128;
  const bg=border.map(values=>values.length?median(values):255);
  const deviation=[];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    if(x>1&&y>1&&x<n-2&&y<n-2)continue;
    const p=(y*n+x)*4;if(pixels[p+3]<128)continue;
    deviation.push(Math.max(...bg.map((value,c)=>Math.abs(pixels[p+c]-value))));
  }
  // A quiet background permits pale parts too. A noisy border raises the
  // threshold, instead of assuming every bench has the same light/color.
  const noise=deviation.length?median(deviation):0;
  const threshold=Math.min(66,Math.max(18,noise*2.5+14));
  const mask = new Uint8Array(n * n);
  let luminance=0,sharpness=0;
  for (let i = 0; i < mask.length; i++) {
    const [r,g,b] = pixels.subarray(i*4, i*4+3);
    const contrast = Math.max(Math.abs(r-bg[0]), Math.abs(g-bg[1]), Math.abs(b-bg[2]));
    const light=.299*r+.587*g+.114*b;luminance+=light;
    if(i%n>0)sharpness+=Math.abs(light-(.299*pixels[(i-1)*4]+.587*pixels[(i-1)*4+1]+.114*pixels[(i-1)*4+2]));
    if(i>=n)sharpness+=Math.abs(light-(.299*pixels[(i-n)*4]+.587*pixels[(i-n)*4+1]+.114*pixels[(i-n)*4+2]));
    // Red/orange PU is a real catalog material. A skin-color veto removes
    // those parts and cannot reliably distinguish a hand from the product.
    mask[i] = Number(transparent?pixels[i*4+3]>=128:pixels[i*4+3]>=128&&contrast>=threshold);
  }
  let largest = [], second = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const group = [i];
    mask[i] = 0;
    for (let j = 0; j < group.length; j++) {
      const p=group[j],x=p%n,y=Math.floor(p/n);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const nx=x+dx,ny=y+dy;if((dx===0&&dy===0)||nx<0||ny<0||nx>=n||ny>=n)continue;
        const next=ny*n+nx;if(mask[next]){mask[next]=0;group.push(next);}
      }
    }
    if (group.length > largest.length) { second = largest.length; largest = group; }
    else second = Math.max(second, group.length);
  }
  const size=largest.length,occupancy=size/(n*n);
  let left=n,top=n,right=0,bottom=0,edge=0;
  for(const p of largest){const x=p%n,y=Math.floor(p/n);left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);if(x===0||x===n-1||y===0||y===n-1)edge++;}
  const bounds=size?[left/n,top/n,(right-left+1)/n,(bottom-top+1)/n]:null;
  let state='ready',reason='Peça inteira no quadro.';
  if(size<Math.max(28,n*n*.006)){state=noise>18?'low-contrast':'empty';reason='Centralize uma peça sobre um fundo uniforme.';}
  else if(occupancy>.86||edge>n*.8){state='too-close';reason='Afaste um pouco para mostrar a peça inteira.';}
  else if(second>size*.55){state='cluttered';reason='Deixe apenas uma peça no enquadramento.';}
  return {state,reason,bounds,occupancy,sharpness:sharpness/(n*n*2),luminance:luminance/(n*n),largest};
}

export function foregroundAnalysis(pixels,n=SAMPLE_SIZE) {
  const result=foreground(pixels,n);
  if(!result)return {state:'empty',reason:'Quadro indisponível.',bounds:null,occupancy:0,sharpness:0,luminance:0};
  const {largest,...quality}=result;return quality;
}

export function visualDescriptor(pixels) {
  const n=SAMPLE_SIZE,object=foreground(pixels,n);
  if(!object||object.state!=='ready')return null;
  const {largest}=object,size=largest.length;
  let cx=0, cy=0, xx=0, yy=0, xy=0;
  for (const p of largest) { cx += p % n; cy += Math.floor(p/n); }
  cx /= size; cy /= size;
  for (const p of largest) {
    const x=p%n-cx, y=Math.floor(p/n)-cy;
    xx+=x*x; yy+=y*y; xy+=x*y;
  }
  // Rotate to principal axes and scale by the object bounds. No physical scale is inferred.
  const angle = Math.atan2(2*xy, xx-yy)/2, cos=Math.cos(angle), sin=Math.sin(angle);
  const points=largest.map(p=>{
    const x=p%n-cx, y=Math.floor(p/n)-cy;
    return [x*cos+y*sin, y*cos-x*sin,p];
  });
  const xs=points.map(a=>a[0]), ys=points.map(a=>a[1]);
  const left=Math.min(...xs), top=Math.min(...ys);
  const w=Math.max(...xs)-left+1, h=Math.max(...ys)-top+1;
  const grid=Array(36).fill(0), tone=Array(8).fill(0), radial=Array(8).fill(0);
  let red=0, blue=0;
  for (const [x,y,p] of points) {
    const gx=Math.min(5,Math.floor((x-left)*6/w)), gy=Math.min(5,Math.floor((y-top)*6/h));
    grid[gy*6+gx]++;
    radial[Math.min(7,Math.floor(8*Math.hypot(x/w,y/h)/0.72))]++;
    const [r,g,b]=pixels.subarray(p*4,p*4+3);
    tone[Math.min(7,Math.floor((0.299*r+0.587*g+0.114*b)/32))]++;
    red+=(r-g)/255; blue+=(b-g)/255;
  }
  return [...grid.map(v=>Math.min(1,v*36/(w*h))), ...radial.map(v=>v/size),
    ...tone.map(v=>v/size), Math.min(w,h)/Math.max(w,h), Math.min(1,size/(w*h)),
    0.5+red/(2*size),0.5+blue/(2*size)].map(v=>Math.round(v*1000)/1000);
}

export function visualDistance(a,b) {
  // Principal axes have arbitrary sign. Compare both orientations of each axis.
  let shape=Infinity;
  for (const flipX of [false,true]) for (const flipY of [false,true]) {
    let total=0;
    for(let y=0;y<6;y++) for(let x=0;x<6;x++)
      total+=Math.abs(a[y*6+x]-b[(flipY?5-y:y)*6+(flipX?5-x:x)]);
    shape=Math.min(shape,total/36);
  }
  const difference=(start,end)=>a.slice(start,end).reduce((sum,v,i)=>sum+Math.abs(v-b[start+i]),0);
  return shape*.31 + difference(36,44)*.14 + difference(44,52)*.075
    + Math.abs(a[52]-b[52])*.24 + Math.abs(a[53]-b[53])*.18 + difference(54,56)*.16;
}

export const validEmbedding=s=>typeof s==='string' && /^[A-Za-z0-9+/]{683}=$/.test(s);
const validDescriptor=v=>Array.isArray(v)&&v.length===DESCRIPTOR_SIZE&&v.every(value=>Number.isFinite(value)&&value>=0&&value<=1);
const embeddingCache=new Map();
function decodedEmbedding(value,cache=false){
  if(!validEmbedding(value))return null;
  if(cache&&embeddingCache.has(value))return embeddingCache.get(value);
  const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  const norm=Math.sqrt(bytes.reduce((sum,v)=>sum+v*v,0));
  if(!norm)return null;
  const result={bytes,norm};
  if(cache){
    if(embeddingCache.size>=1536)embeddingCache.delete(embeddingCache.keys().next().value);
    embeddingCache.set(value,result);
  }
  return result;
}
function cosine(a,b) {
  let product=0;
  for(let i=0;i<a.bytes.length;i++)product+=a.bytes[i]*b.bytes[i];
  return Math.min(1,Math.max(0,product/(a.norm*b.norm)));
}
function representationMatches(vector,references,query,{object=false}={}) {
  const shapeReady=validDescriptor(vector);
  if((!shapeReady&&!query)||(object&&!query))return {state:'unknown',matches:[]};
  const best=new Map();
  for(const ref of references||[]){
    if(!ref||typeof ref.code!=='string')continue;
    const hasShape=shapeReady&&validDescriptor(ref.vector),learned=query?decodedEmbedding(object?ref.objectEmbedding:ref.embedding,true):null;
    if(object&&!learned)continue;
    if(!hasShape&&!learned)continue;
    const shape=hasShape?visualDistance(vector,ref.vector):null;
    const neural=learned?1-cosine(query,learned):null;
    const distance=neural==null ? shape : hasShape ? .82*neural+.18*shape : neural;
    // These are conservative retrieval limits, not probabilities. Recalibrate
    // against reserved bench sessions before claiming real-world accuracy.
    const limit=neural==null ? .14 : hasShape ? .16 : .115;
    if(distance>limit)continue;
    // A strong shape conflict is useful negative evidence. Do not promote a
    // vaguely similar generic ImageNet feature over a visibly different part.
    if(hasShape&&neural!=null&&shape>.34&&neural>.025)continue;
    const rank=distance+(query&&!learned ? .07 : 0);
    const row={code:ref.code,id:ref.id,angle:ref.angle||'unclassified',scope:ref.scope||'full',distance:rank,evidence:neural==null?'shape':hasShape?'neural+shape':'neural',
      sharedCodes:Array.isArray(ref.sharedCodes)?ref.sharedCodes:[],
      uncertain:!hasShape||shape>.25||Array.isArray(ref.sharedCodes)&&ref.sharedCodes.length>1};
    if(!best.has(ref.code)||rank<best.get(ref.code).distance)best.set(ref.code,row);
  }
  return summarizeMatches([...best.values()]);
}

function summarizeMatches(rows){
  const ordered=rows.sort((a,b)=>a.distance-b.distance || a.code.localeCompare(b.code));
  if(!ordered.length)return {state:'unknown',matches:[]};
  const matches=ordered.filter(row=>row.distance<=ordered[0].distance+.065).slice(0,6);
  const first=matches[0],margin=matches[1]?matches[1].distance-first.distance:Infinity;
  const ambiguous=first.uncertain||first.distance>(first.evidence==='shape' ? .055 : .08)||margin<.035;
  return {state:ambiguous?'ambiguous':'suggested',matches};
}

function closestForComparison(vector,references,rawQuery,objectQuery,limit=3){
  const shapeReady=validDescriptor(vector),best=new Map();
  for(const ref of references){
    if(typeof ref.code!=='string')continue;
    const shape=shapeReady&&validDescriptor(ref.vector)?visualDistance(vector,ref.vector):null;
    const raw=rawQuery&&decodedEmbedding(ref.embedding,true);
    const object=objectQuery&&decodedEmbedding(ref.objectEmbedding,true);
    const rgb=raw?1-cosine(rawQuery,raw):null;
    const normalized=object?1-cosine(objectQuery,object):null;
    const neural=Math.min(rgb??Infinity,normalized??Infinity);
    let distance;
    if(shape!=null&&Number.isFinite(neural)){
      if(shape>.36||neural>.30)continue;
      distance=.72*neural+.28*shape;
      if(distance>.245)continue;
    }else if(neural<=.20){
      distance=neural+.04;
    }else if(!rawQuery&&!objectQuery&&shape!=null&&shape<=.20){
      distance=shape+.05;
    }else continue;
    if(!best.has(ref.code)||distance<best.get(ref.code).distance)
      best.set(ref.code,{code:ref.code,id:ref.id,angle:ref.angle||'unclassified',scope:'full',distance});
  }
  return [...best.values()].sort((a,b)=>a.distance-b.distance||a.code.localeCompare(b.code)).slice(0,limit);
}

// Broader retrieval for visual review, with the same negative-evidence gates.
// Does not turn a distant neighbor into a confirmed identification.
export function visualComparisonPool(vector,references,embedding,objectEmbedding){
  return closestForComparison(vector,(references||[]).filter(ref=>!isDetailReference(ref)),decodedEmbedding(embedding),decodedEmbedding(objectEmbedding),6);
}

export function visualMatches(vector,references,embedding=null,objectEmbedding=null,{scope='full',showComparisons=false,diagnostics}={}) {
  if(scope==='detail'){
    // An interior crop has no comparable whole-piece silhouette or physical
    // size. Compare only explicitly labelled detail views, with neural evidence.
    const details=(references||[]).filter(isDetailReference).map(ref=>({...ref,vector:null,objectEmbedding:null,scope:'detail'}));
    const result=representationMatches(null,details,decodedEmbedding(embedding));
    if(diagnostics)Object.assign(diagnostics,{eligibleReferences:details.length,rawShortlist:result.matches.length});
    return {...result,state:result.matches.length?'ambiguous':'unknown'};
  }
  if(scope!=='full')return {state:'unknown',matches:[]};
  // Legacy individual references stay usable without inventing an angle.
  // Detail/extra images cannot win a normal full-piece identification.
  references=(references||[]).filter(ref=>ref&&!isDetailReference(ref));
  const rawQuery=decodedEmbedding(embedding);
  const raw=representationMatches(vector,references,rawQuery);
  const objectQuery=decodedEmbedding(objectEmbedding);
  if(diagnostics)Object.assign(diagnostics,{eligibleReferences:references.length,rawShortlist:raw.matches.length});
  const compareIfEmpty=()=>{
    if(!showComparisons||raw.matches.length)return raw;
    const matches=closestForComparison(vector,references,rawQuery,objectQuery);
    return matches.length?{state:'comparison',matches}:raw;
  };
  if(!objectQuery||!references.some(ref=>validEmbedding(ref.objectEmbedding)))return compareIfEmpty();
  const normalized=representationMatches(vector,references,objectQuery,{object:true});
  if(diagnostics)diagnostics.normalizedShortlist=normalized.matches.length;
  // Evaluate normalized features before excluding codes at the raw shortlist.
  // For a new possibility require all three signals on the same reference:
  // a close silhouette, a strong normalized match and no strong RGB conflict.
  const byId=new Map(references.map(ref=>[ref.id,ref]));
  const admitted=new Map(raw.matches.map(row=>[row.code,row]));
  const promoted=normalized.matches.flatMap(row=>{
    const fromRaw=admitted.get(row.code);
    if(fromRaw)return [{...fromRaw,objectDistance:row.distance}];
    const ref=byId.get(row.id),learned=rawQuery&&decodedEmbedding(ref?.embedding,true);
    if(!learned||row.distance>.055||!validDescriptor(vector)||!validDescriptor(ref?.vector)||
      visualDistance(vector,ref.vector)>.10||1-cosine(rawQuery,learned)>.40)return [];
    return [{...row,objectDistance:row.distance,normalizedOnly:true}];
  });
  if(diagnostics)diagnostics.normalizedOnly=promoted.filter(row=>row.normalizedOnly).length;
  if(!promoted.length&&!raw.matches.length)return compareIfEmpty();
  const used=new Set(promoted.map(row=>row.code));
  const matches=[...promoted,...raw.matches.filter(row=>!used.has(row.code))].slice(0,6);
  const agreement=raw.state==='suggested'&&normalized.state==='suggested'&&raw.matches[0].code===normalized.matches[0]?.code&&matches[0].code===raw.matches[0].code;
  return {state:agreement?'suggested':'ambiguous',matches};
}

export const dimensionKeys = ['inner','outer','length'];
export function compareMeasures(dimensions={},measured={}) {
  let unknown=false;
  for (const key of dimensionKeys) {
    if (measured[key]==null) continue;
    const nominal=dimensions[key];
    if (!nominal) { unknown=true; continue; }
    if (Math.abs(nominal.value-measured[key])>(nominal.tolerance??0)+1e-8) return 'different';
  }
  return unknown?'missing':'compatible';
}

// WebKit may add an EXIF segment even to a freshly encoded canvas. Remove
// application metadata locally, before an administrator's validated photo leaves the device.
export function cleanReferenceJpeg(encoded) {
  const source=atob(encoded);
  if(source.charCodeAt(0)!==255||source.charCodeAt(1)!==216)throw Error('JPEG inválido.');
  const chunks=[source.slice(0,2)];
  for(let i=2;i+4<source.length;){
    if(source.charCodeAt(i)!==255)break;
    const marker=source.charCodeAt(i+1),length=source.charCodeAt(i+2)*256+source.charCodeAt(i+3);
    if(length<2||i+2+length>source.length)break;
    if(marker===218){chunks.push(source.slice(i));return btoa(chunks.join(''));}
    if(!(marker>=225&&marker<=239)&&marker!==254)chunks.push(source.slice(i,i+2+length));
    i+=2+length;
  }
  throw Error('Não foi possível preparar a foto. Tente outra captura.');
}

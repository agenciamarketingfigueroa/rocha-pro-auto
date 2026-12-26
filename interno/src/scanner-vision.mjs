// Same descriptor in the browser and the offline pilot. Input is a square RGB(A)
// thumbnail of the complete frame. All distances are visual, independent of SKU or stock.
export const SAMPLE_SIZE = 72;
export const DESCRIPTOR_SIZE = 56;

export function visualDescriptor(pixels) {
  const n = SAMPLE_SIZE;
  if (pixels.length !== n * n * 4) return null;
  const border = [[], [], []];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (x > 2 && y > 2 && x < n - 3 && y < n - 3) continue;
    for (let c = 0; c < 3; c++) border[c].push(pixels[(y * n + x) * 4 + c]);
  }
  const bg = border.map(values => values.sort((a,b) => a-b)[Math.floor(values.length / 2)]);
  const mask = new Uint8Array(n * n);
  for (let i = 0; i < mask.length; i++) {
    const [r,g,b] = pixels.subarray(i*4, i*4+3);
    const contrast = Math.max(Math.abs(r-bg[0]), Math.abs(g-bg[1]), Math.abs(b-bg[2]));
    // Ignore skin on light benches when photographing a dark part in the hand.
    const hand = r > 80 && r > g * 1.19 && g > b * 1.06 && r-b > 32;
    mask[i] = Number(contrast >= 42 && !hand);
  }
  // Keep one connected object. Reject background-only and excessively cluttered frames.
  let largest = [], second = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const group = [i];
    mask[i] = 0;
    for (let j = 0; j < group.length; j++) {
      const p = group[j], x = p % n;
      for (const next of [x ? p-1 : -1, x < n-1 ? p+1 : -1, p-n, p+n]) {
        if (next >= 0 && next < mask.length && mask[next]) { mask[next] = 0; group.push(next); }
      }
    }
    if (group.length > largest.length) { second = largest.length; largest = group; }
    else second = Math.max(second, group.length);
  }
  const size = largest.length;
  if (size < 45 || size > n*n*0.84 || second > size*0.72) return null;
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
function cosine(a,b) {
  let product=0,left=0,right=0;
  for(let i=0;i<a.length;i++){const x=a.charCodeAt(i),y=b.charCodeAt(i);product+=x*y;left+=x*x;right+=y*y;}
  return product/(Math.sqrt(left*right)||1);
}
export function visualMatches(vector,references,embedding=null) {
  if (!vector) return {state:'unknown',matches:[]};
  const best = new Map(),query=validEmbedding(embedding)?atob(embedding):null;
  for (const ref of references) {
    const shape=visualDistance(vector,ref.vector);
    const neural=!!query && validEmbedding(ref.embedding);
    const distance=neural ? .88*(1-cosine(query,atob(ref.embedding)))+.12*shape:shape;
    // When a learned index is available, old shape-only references use a conservative scale.
    const rank=distance+(query && !neural ? .12 : 0);
    if (!best.has(ref.code) || rank<best.get(ref.code).distance)
      best.set(ref.code,{code:ref.code,id:ref.id,distance:rank});
  }
  const ordered=[...best.values()].sort((a,b)=>a.distance-b.distance || a.code.localeCompare(b.code));
  if (!ordered.length || ordered[0].distance>(query ? .24 : .185)) return {state:'unknown',matches:[]};
  const matches=ordered.filter(row=>row.distance<=Math.min(query ? .30 : .22,ordered[0].distance+.09)).slice(0,6);
  const ambiguous=matches[0].distance>.105 || (matches[1] && matches[1].distance-matches[0].distance<.035);
  return {state:ambiguous?'ambiguous':'suggested',matches};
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

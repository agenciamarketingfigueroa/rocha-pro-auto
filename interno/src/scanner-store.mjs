import {DESCRIPTOR_SIZE,dimensionKeys} from './scanner-vision.mjs';

export const referenceId = /^(?:seed-[a-f0-9]{24}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export const validVector=v=>Array.isArray(v)&&v.length===DESCRIPTOR_SIZE&&v.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
const limited=(s,max)=>typeof s==='string'&&s.length<=max;
export function validSpecs(value) {
  if (!value || !['description','material','supplier','features'].every(k=>limited(value[k]??'',240))) return false;
  const dims=value.dimensions;
  return dims && typeof dims==='object' && !Array.isArray(dims) && Object.entries(dims).every(([k,d])=>dimensionKeys.includes(k) && d
    && Number.isFinite(d.value)&&d.value>0&&d.value<=10000 && (d.tolerance==null || Number.isFinite(d.tolerance)&&d.tolerance>=0&&d.tolerance<d.value));
}

// Accept small re-encoded JPEGs only. Omit EXIF, comments and original camera metadata.
function photoBytes(photo) {
  if (typeof photo!=='string'||photo.length>136536) return null;
  let bytes;
  try { bytes=Uint8Array.from(atob(photo),c=>c.charCodeAt(0)); } catch { return null; }
  if (bytes.length>102400||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217) return null;
  let frame=false;
  for (let i=2;i+4<bytes.length;) {
    if (bytes[i]!==255) return null;
    const marker=bytes[i+1], len=bytes[i+2]*256+bytes[i+3];
    if (len<2||i+2+len>bytes.length||marker===225||marker===254) return null;
    if (marker===192||marker===194) {
      const h=bytes[i+5]*256+bytes[i+6], w=bytes[i+7]*256+bytes[i+8];
      if (len<8||h<16||w<16||Math.max(w,h)>800) return null;
      frame=true;
    }
    if (marker===218) return frame?bytes:null;
    i+=2+len;
  }
  return null;
}

export class ScannerReferences {
  constructor(ctx) { this.storage=ctx.storage; }
  async fetch(request) {
    const url=new URL(request.url);
    if (url.pathname==='/registry' && request.method==='GET') {
      const records=await this.storage.list({prefix:'meta:'});
      return Response.json([...records.values()]);
    }
    if (url.pathname==='/image' && request.method==='GET') {
      const id=url.searchParams.get('id');
      if (!referenceId.test(id)) return new Response(null,{status:404});
      const meta=await this.storage.get('meta:ref:'+id);
      if (meta?.active===false) return new Response(null,{status:404});
      if(id.startsWith('seed-'))return new Response(null,{status:204});
      if(!meta?.active)return new Response(null,{status:404});
      const blob=await this.storage.get('image:'+id);
      return new Response(blob||null,{status:blob?200:404});
    }
    if (url.pathname!=='/save' || request.method!=='POST') return new Response(null,{status:404});
    const {key,entry,base,photo}=await request.json();
    const bytes=photo==null?null:photoBytes(photo);
    if (photo!=null&&!bytes) return Response.json({error:'Use uma foto JPEG de até 100 KB preparada pelo scanner.'},{status:400});
    return this.storage.transaction(async tx=>{
      const previous=await tx.get('meta:'+key);
      if ((previous?.revision??0)!==base)
        return Response.json({error:'A referência foi alterada. Atualize a base antes de tentar novamente.'},{status:409});
      const record={...entry,revision:base+1,updatedAt:new Date().toISOString()};
      await tx.put('meta:'+key,record);
      if (bytes) await tx.put('image:'+entry.id,bytes.buffer);
      if (entry.kind==='ref' && !entry.active) await tx.delete('image:'+entry.id);
      return Response.json({revision:record.revision});
    });
  }
}

export function mergedReferences(seeds,records,codes) {
  const refs=new Map(seeds.map(ref=>[ref.id,{...ref,revision:0,active:true}]));
  for (const row of records) if (row.kind==='ref') {
    if(row.id.startsWith('seed-')) {
      const seed=refs.get(row.id);
      // Reviews keep their code, revision and retirement status, while a rebuilt
      // catalog supplies the current descriptors. Removed seeds stay dormant.
      if(seed)refs.set(row.id,{...seed,...row,vector:seed.vector,embedding:seed.embedding,objectEmbedding:seed.objectEmbedding,
        // A reassignment outside the documented visual family must not keep
        // suggesting the original, now unrelated source codes.
        sharedCodes:seed.sharedCodes?.includes(row.code)?seed.sharedCodes:undefined});
    } else refs.set(row.id,row);
  }
  return [...refs.values()].filter(ref=>ref.active&&codes.has(ref.code));
}

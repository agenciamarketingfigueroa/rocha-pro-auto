import {supabaseRpc} from './supabase-server.mjs';

const MAX_UPLOAD=10_000_000;
const MAX_FILE=9_900_000;
export const importForm=`<h1>Importação única</h1><p>Selecione o lote JSON preparado para a carga de vendas ou estoque.</p><form method="post" enctype="multipart/form-data"><label for="batch">Lote JSON</label><input id="batch" type="file" name="batch" accept="application/json,.json" required><button type="submit">Importar lote</button></form>`;

// Count the actual stream rather than trusting Content-Length. Never log the file.
async function boundedBody(request) {
  if(!request.body)throw new Error('INVALID');
  if(Number(request.headers.get('content-length'))>MAX_UPLOAD)throw new Error('INVALID');
  const reader=request.body.getReader();let total=0;const chunks=[];
  try {
    while(true) {
      const {value,done}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>MAX_UPLOAD) {await reader.cancel();throw new Error('INVALID');}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  const result=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}
  return result;
}

export async function importSalesOnce(request,env,token,fetcher=fetch) {
  if(!/^[a-f0-9]{64}$/.test(env.SUPABASE_IMPORT_KEY||'') || env.SUPABASE_IMPORT_KEY===env.SUPABASE_WORKER_KEY)throw new Error('CONFIG');
  const contentType=request.headers.get('content-type')||'';
  if(!/^multipart\/form-data\s*;\s*boundary=/i.test(contentType))throw new Error('INVALID');
  const bytes=await boundedBody(request);
  const form=await new Request('https://upload.internal/',{method:'POST',headers:{'content-type':contentType},body:bytes}).formData();
  if([...form.keys()].some(k=>k!=='batch')||form.getAll('batch').length!==1)throw new Error('INVALID');
  const file=form.get('batch');
  if(!file || typeof file==='string' || typeof file.arrayBuffer!=='function' || file.size<1 || file.size>MAX_FILE)throw new Error('INVALID');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  const batch=JSON.parse(text);
  if(!batch || typeof batch!=='object' || Array.isArray(batch) || batch.version!==1 || !Array.isArray(batch.rows) || batch.rows.length<1 || batch.rows.length>5000)throw new Error('INVALID');
  // Keep the original text intact: IDs and monetary amounts must never be rounded.
  const result=await supabaseRpc(env,'rocha_import_sales_once',{p_capability:env.SUPABASE_IMPORT_KEY,p_batch_text:text},token,fetcher);
  if(!result || !Number.isSafeInteger(result.applied) || result.applied<0 || typeof result.replayed!=='boolean')throw new Error('INVALID');
  return {applied:result.applied,replayed:result.replayed};
}

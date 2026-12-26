export async function limitedJson(request) {
  if (request.headers.get('Content-Type')?.split(';')[0]!=='application/json') return null;
  const limit=145000;
  if (Number(request.headers.get('Content-Length'))>limit || !request.body) return null;
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let size=0,source='';
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    size+=value.length;
    if (size>limit) { await reader.cancel(); return null; }
    source+=decoder.decode(value,{stream:true});
  }
  try { return JSON.parse(source+decoder.decode()); } catch { return null; }
}

// Local visual review only. Never loads production passwords or private kit data.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import worker from '../interno/src/worker.mjs';

const root=new URL('../',import.meta.url);
const origin='http://127.0.0.1:4185';
const kits=[{codigo:'KIT19999',descricao:'Kit fictício de demonstração',composicao:'DEMO01: 02 PC / DEMO02: 01 PC',imagens:[],pastas_fotos:[],linha:1,anotacao_csv:''},{codigo:'KIT19998',descricao:'Segundo kit fictício de demonstração',composicao:'DEMO01: 01 PC / DEMO03: 02 PAR',imagens:[],pastas_fotos:[],linha:2,anotacao_csv:''}];
const lookup=(await readFile(new URL('expedicao/template.html',root),'utf8')).replace('/*__KITS__*/ []',JSON.stringify(kits));
const purchase=(await readFile(new URL('interno/pedido-compra.html',root),'utf8')).replace('/*__KITS__*/ []',JSON.stringify(kits)).replace('/*__PURCHASE_CORE__*/',(await readFile(new URL('interno/src/purchase-core.mjs',root),'utf8')).replace(/^export /gm,''));
const env={ADMIN_PASSWORD:'preview-admin',STAFF_PASSWORD:'preview-staff',SESSION_SECRET:'synthetic-preview-session-secret-at-least-32-characters',LOGIN_LIMITER:{limit:async()=>({success:true})},PRIVATE_ASSETS:{fetch:async request=>{
  const path=new URL(request.url).pathname;
  if(path==='/expedicao.html') return new Response(lookup);
  if(path==='/pedido-compra.html') return new Response(purchase);
  const filename=path.startsWith('/brand/')?path.slice(7):path==='/apple-touch-icon.png'?'apple-touch-icon-180.png':null;
  if(filename && /^[a-z0-9.-]+$/.test(filename)) {
    try {return new Response(await readFile(new URL('assets/identidade-visual/01-marca/'+filename,root)));} catch {}
  }
  return new Response('Não encontrado',{status:404});
}}};
const login=await worker.fetch(new Request(origin+'/login',{method:'POST',headers:{Origin:origin},body:new URLSearchParams({password:'preview-staff'})}),env);
const cookie=login.headers.get('Set-Cookie').split(';')[0];
export const server=http.createServer(async(req,res)=>{
  try {
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers)) if(value) headers.set(name,Array.isArray(value)?value.join(','):value);
    headers.set('Cookie',cookie);
    const body=[];for await(const chunk of req) body.push(chunk);
    const response=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(body)}:{})}),env);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  } catch {res.writeHead(500);res.end('Falha na prévia local.');}
});
server.listen(4185,'127.0.0.1',()=>console.log(`Prévia com dados fictícios: ${origin}`));

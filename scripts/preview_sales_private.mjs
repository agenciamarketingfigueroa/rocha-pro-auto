// Isolated preview: synthetic Auth and sales. Never reads .env, private/ or secrets.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import defaultWorker from '../interno/src/worker.mjs';
import {dayInSaoPaulo,shiftDay} from '../interno/src/sales-core.mjs';

export async function createSalesPreview(worker=defaultWorker,{manualSync=false}={}) {
  const id='00000000-0000-4000-8000-000000000001';
  const env={AUTH_PROVIDER:'supabase',SALES_SOURCE:'supabase',SUPABASE_URL:'https://synthetic.example.test',SUPABASE_API_KEY:'synthetic-preview-key',SUPABASE_READER_TOKEN:'synthetic-preview-reader',AUTH_USERS_JSON:JSON.stringify({[id]:'staff'}),SESSION_SECRET:'synthetic-private-sales-preview-secret-over-32-characters',LOGIN_LIMITER:{limit:async()=>({success:true})},PRIVATE_ASSETS:{fetch:async request=>{
    const path=new URL(request.url).pathname;
    if(path==='/expedicao.html')return new Response('const KITS = '+JSON.stringify([{codigo:'KITDEMOA',imagens:['private/fotos/demo.webp'],pastas_fotos:['DEMO']}])+';');
    if(path==='/fotos/demo.webp')return new Response(Uint8Array.from(atob('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AA/v89WAAAAA=='),c=>c.charCodeAt(0)));
    const file=path.startsWith('/brand/')?path.slice(7):path==='/apple-touch-icon.png'?'apple-touch-icon-180.png':null;
    if(file && /^[a-z0-9.-]+$/.test(file))try{return new Response(await readFile(new URL('../assets/identidade-visual/01-marca/'+file,import.meta.url)));}catch{}
    return new Response('Somente demonstração de vendas',{status:404});
  }}};
  const today=dayInSaoPaulo();
  const row=(order,day,gross,fee,shipping,net,status='paid')=>({order_id:order,line_id:'1',sale_day:day,sku:'KITDEMOA',product:'Kit fictício A',quantity:2,status,gross,fee,seller_shipping:shipping,net});
  const rows=[{...row('DEMO-9007199254740993123',today,'100.10','10.01','5.02','85.07'),destination_state:'MG'},{...row('DEMO-PREVIOUS',shiftDay(today,-8),'200.20','20.02','10.04','170.14'),destination_state:'SP'},{...row('DEMO-RETURNED',today,'999.99','99.99','10.00','890.00','returned'),destination_state:'RJ'}];
  rows.push({...row('DEMO-HISTORICAL',shiftDay(today,-100),'50.05','5.01','1.01','44.03'),sku:'KITOLD',product:'Kit histórico campeão',quantity:10});
  const state={dispatch:{day:today,time:'15:15',observed_at:new Date().toISOString()},fail:false,stockFail:false,calls:[],rows,stock:[{listing_id:'MLB123456789',variation_id:null,sku:'KITDEMOA',product:'Kit fictício A',quantity:1,status:'active',components:[{code:'DEMO-P1',name:'Peça fictícia',quantity:2}]}]};
  if(manualSync) {
    const sessions=new Map();
    Object.assign(env,{AUTH_SESSION_STORE:'durable',AUTH_USERS_JSON:JSON.stringify({[id]:'admin'}),SUPABASE_WORKER_KEY:'e'.repeat(64),
      SALES_SYNC_WEB_APP_URL:'https://script.google.com/macros/s/synthetic-sales-preview/exec',SALES_SYNC_SHARED_SECRET:'b'.repeat(64),
      SUPABASE_SESSIONS:{idFromName:sid=>sid,get:sid=>({async fetch(url,init){
        const {sub}=JSON.parse(init.body);
        const path=new URL(url).pathname;
        if(path==='/init'){sessions.set(sid,sub);return Response.json({ok:true});}
        if(sessions.get(sid)!==sub)return Response.json({ok:false},{status:401});
        return path==='/token'?Response.json({access_token:'synthetic-access'}):Response.json({ok:true});
      }})}});
  }
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    if(manualSync&&String(url)===env.SALES_SYNC_WEB_APP_URL&&state.appScript)return state.appScript(JSON.parse(init.body));
    if(!String(url).startsWith(env.SUPABASE_URL+'/'))throw new Error('Preview has no external access');
    state.calls.push(new URL(url).pathname);
    if(String(url).endsWith('/rocha_fleet_snapshot')) {
      const {p_model,p_uf}=JSON.parse(init.body);
      return Response.json(state.fleetSnapshot ? await state.fleetSnapshot(p_model,p_uf) : {version:null});
    }
    if(String(url).includes('/auth/v1/token')) {
      const credentials=JSON.parse(init.body);
      return credentials.email==='preview@example.test'&&credentials.password==='preview-only'?Response.json({access_token:'synthetic-access',refresh_token:'synthetic-refresh',expires_in:3600,user:{id,email_confirmed_at:'2026-01-01'}}):Response.json({error:'invalid'},{status:400});
    }
    const stock=String(url).includes('stock_snapshot');
    if(state.fail || state.stockFail&&stock)return Response.json({error:'synthetic unavailable'},{status:503});
    if(stock)return Response.json({as_of:state.stockAsOf||new Date().toISOString(),rows:state.stock});
    if(state.snapshot){const snapshot=state.snapshot();if(snapshot)return Response.json(snapshot);}
    return Response.json({as_of:state.salesAsOf||new Date().toISOString(),dispatch:state.dispatch,rows:state.rows});
  };
  const server=http.createServer(async(req,res)=>{
    try {
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const request=new Request('http://127.0.0.1:'+server.address().port+req.url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
      const response=await worker.fetch(request,env);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    }catch{res.writeHead(500);res.end('Falha na prévia fictícia.');}
  });
  return {server,state,restore:()=>{globalThis.fetch=originalFetch;}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {server}=await createSalesPreview();
  server.listen(4186,'127.0.0.1',()=>console.log('Prévia fictícia: http://127.0.0.1:4186 · preview@example.test / preview-only'));
}

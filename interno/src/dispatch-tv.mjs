import {dispatchSource} from './sales-client-sources.generated.mjs';

export function dispatchInventory(stock, catalog=[]) {
  const groups=new Map();
  const code=value=>typeof value==='string'?value.trim().toUpperCase():'';
  for(const item of catalog)if(/^KIT[0-9A-Z-]+$/.test(code(item.code)))groups.set(code(item.code),[]);
  for(const item of stock||[]) {
    const sku=code(item.sku);
    if(!/^KIT[0-9A-Z-]+$/.test(sku)||['closed','deleted'].includes(item.status))continue;
    if(!groups.has(sku))groups.set(sku,[]);
    groups.get(sku).push(item.quantity);
  }
  return [...groups].map(([sku,balances])=>{
    const unique=new Set(balances);
    const balance=unique.size===1?balances[0]:null;
    const quantity=Number.isSafeInteger(balance)&&balance>=0?balance:null;
    return {sku,quantity,state:quantity===null?'unknown':quantity===0?'zero':quantity<=2?'low':'ok',conflict:unique.size>1};
  }).sort((a,b)=>a.sku.localeCompare(b.sku,'pt-BR',{numeric:true}));
}

export function dispatchClient() {
  const $=id=>document.getElementById(id);
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number=value=>value===null?'—':value.toLocaleString('pt-BR');
  const labels={ok:'DISPONÍVEL',low:'BAIXO',zero:'ZERADO',unknown:'SEM SALDO'};
  let data={mode:'disconnected',kits:[],stockAsOf:null},page=0,seconds=20,playing=true,busy=false,error=false,nextAt=Date.now()+20000;
  try {
    const saved=JSON.parse(localStorage.getItem('rochapro.dispatch.v1'));
    if([10,20,30,60].includes(saved?.seconds))seconds=saved.seconds;
    if(typeof saved?.playing==='boolean')playing=saved.playing;
  }catch{}
  const save=()=>{try{localStorage.setItem('rochapro.dispatch.v1',JSON.stringify({seconds,playing}));}catch{}};
  const layout=()=>{
    const columns=innerWidth>=1500?3:innerWidth>=800?2:1;
    const rows=Math.max(1,Math.floor(($('board').clientHeight-48)/Math.max(48,Math.min(70,innerHeight*.064))));
    return {columns,rows,size:columns*rows};
  };
  const pages=()=>Math.max(1,Math.ceil(data.kits.length/layout().size));
  const reset=()=>{nextAt=Date.now()+seconds*1000;};
  function render() {
    const {columns,rows,size}=layout(),count=pages();
    page=Math.min(page,count-1);
    const offset=page*size,items=data.kits.slice(offset,offset+size);
    $('kit-count').textContent=data.kits.length?number(data.kits.length)+' KITS':'TODOS OS KITS';
    $('page-count').textContent=String(page+1).padStart(2,'0')+' / '+String(count).padStart(2,'0');
    $('range').textContent=items.length?`${offset+1}–${offset+items.length} de ${number(data.kits.length)} kits`:'Estoque de kits';
    const failed=error||data.mode==='error';
    $('status').className=failed?'warning':data.mode==='live'?'live':'';
    $('status').textContent=failed?(data.stockAsOf?'FALHA NA ATUALIZAÇÃO · DADOS ANTERIORES':'ESTOQUE INDISPONÍVEL'):data.mode==='live'?'ESTOQUE CONECTADO':'AGUARDANDO ESTOQUE';
    $('status').title=data.message||'';
    $('update').textContent=data.stockAsOf?'Estoque: '+new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'America/Sao_Paulo'}).format(new Date(data.stockAsOf))+' · Brasília':data.message||'Aguardando sincronização';
    $('play').textContent=playing?'Pausar':'Continuar';$('play').setAttribute('aria-pressed',String(playing));
    $('interval').value=String(seconds);
    $('previous').disabled=$('next').disabled=count===1;
    $('board').style.setProperty('--columns',columns);
    $('board').innerHTML=items.length?Array.from({length:columns},(_,column)=>{
      const columnItems=items.slice(column*rows,(column+1)*rows);
      return `<section class="stock-column" aria-label="Lista de kits ${column+1}"><div class="column-head"><span>KIT</span><span>ESTOQUE <small>UN.</small></span></div><div class="stock-rows">${columnItems.map(row=>`<article class="stock-row ${row.state}"><strong class="kit-code">${escape(row.sku)}</strong><div class="balance"><strong>${number(row.quantity)}</strong><span>${row.conflict?'CONFERIR SALDO':labels[row.state]}</span></div></article>`).join('')}</div></section>`;
    }).join(''):`<div class="empty"><span>EXPEDIÇÃO / ROCHAPRO</span><h2>${failed?'Estoque indisponível.':data.mode==='live'?'Nenhum kit cadastrado.':'Aguardando o estoque.'}</h2><p>${data.mode==='live'?'Os kits aparecerão após o cadastro.':'A lista aparecerá assim que os saldos forem sincronizados.'}</p></div>`;
  }
  function move(direction){page=(page+direction+pages())%pages();reset();render();}
  async function refresh() {
    if(busy)return;busy=true;$('refresh').disabled=true;
    try {
      const response=await fetch('/api/expedicao/estoque',{cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(90000)});
      if([401,403].includes(response.status)||response.type==='opaqueredirect'){location.assign('/login');return;}
      if(!response.ok)throw new Error('unavailable');
      const next=await response.json();
      if(!['live','disconnected','error'].includes(next.mode)||!Array.isArray(next.kits)||next.kits.some(row=>typeof row.sku!=='string'||!(row.quantity===null||Number.isSafeInteger(row.quantity)&&row.quantity>=0)||!Object.hasOwn(labels,row.state))||next.stockAsOf!==null&&!Number.isFinite(Date.parse(next.stockAsOf)))throw new Error('invalid');
      if(next.mode!=='live'&&data.stockAsOf)error=true;
      else {data=next;error=false;}
    }catch{error=true;}
    finally{busy=false;$('refresh').disabled=false;render();}
  }
  function tick() {
    $('clock').textContent=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'America/Sao_Paulo'}).format(new Date());
    if(!playing||document.hidden||pages()===1){reset();$('progress').style.width='0%';return;}
    if(Date.now()>=nextAt)move(1);
    $('progress').style.width=Math.max(0,Math.min(100,100-(nextAt-Date.now())/(seconds*10)))+'%';
  }
  $('previous').addEventListener('click',()=>move(-1));$('next').addEventListener('click',()=>move(1));
  $('play').addEventListener('click',()=>{playing=!playing;reset();save();render();});
  $('interval').addEventListener('change',()=>{seconds=Number($('interval').value);reset();save();});
  $('refresh').addEventListener('click',refresh);
  $('fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{$('update').textContent='Use a opção de tela cheia do navegador.';}});
  document.addEventListener('fullscreenchange',()=>{$('fullscreen').textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';});
  document.addEventListener('keydown',event=>{if(['INPUT','SELECT','TEXTAREA','BUTTON','A'].includes(event.target.tagName)||event.ctrlKey||event.altKey||event.metaKey)return;if(event.key==='ArrowRight'){event.preventDefault();move(1);}if(event.key==='ArrowLeft'){event.preventDefault();move(-1);}if(event.code==='Space'){event.preventDefault();$('play').click();}});
  window.addEventListener('resize',()=>{reset();render();});
  document.addEventListener('visibilitychange',()=>{reset();if(!document.hidden)refresh();});
  reset();render();tick();refresh();setInterval(tick,250);setInterval(()=>{if(!document.hidden)refresh();},60000);
}

export function dispatchPage(head,nonce) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Expedição · RochaPro</title>${head}<style>${dispatchStyles}</style></head><body><header><a class="brand" href="/" aria-label="Central de ferramentas"><img src="/brand/logo-horizontal-claro.svg" alt="RochaPro Auto Peças" width="192" height="48"></a><div class="desk"><i></i> EXPEDIÇÃO <span>/ ESTOQUE</span></div><div class="clock"><strong id="clock"></strong><span>BRASÍLIA</span></div><button id="fullscreen">Tela cheia</button></header><main><div class="heading"><div><span class="eyebrow">ROCHAPRO / CONTROLE DE ESTOQUE</span><h1>Estoque de kits<span>.</span></h1></div><span id="kit-count">TODOS OS KITS</span><div class="legend" aria-label="Legenda dos saldos"><span><i class="ok"></i>Disponível</span><span><i class="low"></i>Baixo · 1–2</span><span><i class="zero"></i>Zerado</span><span><i class="unknown"></i>Sem saldo</span></div></div><section id="board" aria-label="Estoque completo dos kits"></section></main><footer><div class="feed"><span id="status" role="status">AGUARDANDO ESTOQUE</span><span id="update">Aguardando sincronização</span><button id="refresh">Atualizar</button></div><div class="controls"><div class="pagination"><strong id="page-count">01 / 01</strong><span id="range">Estoque de kits</span></div><div class="playback"><button id="previous" aria-label="Página anterior">←</button><button id="play" aria-pressed="true">Pausar</button><button id="next" aria-label="Próxima página">→</button><label for="interval">Trocar a cada</label><select id="interval"><option value="10">10 s</option><option value="20" selected>20 s</option><option value="30">30 s</option><option value="60">60 s</option></select></div><span class="signature">ROCHAPRO <b>/</b> EXPEDIÇÃO</span></div><div class="progress-track"><div id="progress"></div></div></footer><script nonce="${nonce}">${dispatchSource}\ndispatchClient();</script></body></html>`;
}

const dispatchStyles=`
:root{color-scheme:dark;--bg:#090b0e;--panel:#111419;--line:#272b31;--muted:#939ba7;--ok:#64e5a3;--low:#ffce73;--zero:#ff747e;--unknown:#a3aab5}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:#f1f3f6;font-family:Arial,system-ui,sans-serif;height:100dvh;min-height:440px;display:flex;flex-direction:column}button,select{font:inherit;color:#c4cad3;border:1px solid #343a43;border-radius:5px;background:#15191f;padding:8px 12px;cursor:pointer;min-height:36px}button:hover,select:hover{background:#262d37;color:#fff}button:disabled{opacity:.35;cursor:default}button:focus-visible,a:focus-visible,select:focus-visible{outline:2px solid #ffce73;outline-offset:4px}header{display:flex;align-items:center;gap:28px;padding:18px 32px;border-bottom:1px solid var(--line);background:#0e1014;flex:none}.brand img{display:block;width:180px;height:auto}.desk{border-left:1px solid #343942;padding-left:28px;display:flex;align-items:center;gap:10px;font-size:13px;letter-spacing:.14em;font-weight:700}.desk>i{width:7px;height:7px;border-radius:50%;background:#e10606;box-shadow:0 0 14px #e1060655}.desk>span{color:#818995;font-weight:400}.clock{margin-left:auto;text-align:right;display:flex;gap:9px;align-items:center}.clock strong{font:500 22px Consolas,monospace;font-variant-numeric:tabular-nums}.clock span{font-size:9px;color:var(--muted);letter-spacing:.1em}header button{font-size:12px}main{padding:28px 32px 16px;display:flex;flex-direction:column;flex:1;min-height:0}.heading{display:flex;align-items:center;gap:24px;margin-bottom:26px;flex:none}.eyebrow{font:10px Consolas,monospace;letter-spacing:.17em;color:var(--muted)}h1{font-size:clamp(28px,2.4vw,46px);letter-spacing:-.045em;margin:8px 0 0;font-weight:600;line-height:1.1}h1>span{color:#e10606}#kit-count{border:1px solid #363d48;border-radius:5px;padding:8px 12px;font:12px Consolas,monospace;color:#c5cbd4;margin-top:15px}.legend{display:flex;gap:18px;margin-left:auto;align-items:center;font-size:11px;color:#aeb6c2}.legend>span{display:flex;align-items:center;gap:7px;white-space:nowrap}.legend i{height:6px;width:6px;border-radius:50%;background:currentColor}.ok{color:var(--ok)}.low{color:var(--low)}.zero{color:var(--zero)}.unknown{color:var(--unknown)}#board{flex:1;min-height:0;display:grid;grid-template-columns:repeat(var(--columns,3),minmax(0,1fr));gap:24px}.stock-column{min-width:0;overflow:hidden;border-top:2px solid #505966;display:flex;flex-direction:column}.column-head{display:flex;justify-content:space-between;padding:14px 16px;color:#929ca9;font:11px Consolas,monospace;letter-spacing:.1em;border-bottom:1px solid #343b45}.column-head small{font-size:9px;color:#6f7887;margin-left:8px}.stock-rows{display:flex;flex-direction:column}.stock-row{height:clamp(48px,6.4dvh,70px);min-height:48px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid #272d35;padding:7px 16px;background:#11151a}.stock-row:nth-child(even){background:#151a20}.stock-row.zero{background:#241418;box-shadow:inset 3px 0 #e75461}.stock-row.low{background:#251f15;box-shadow:inset 3px 0 #d4a34c}.stock-row.unknown{background:#14171c}.kit-code{font:600 clamp(19px,1.6vw,32px) Consolas,'Courier New',monospace;letter-spacing:-.025em;white-space:nowrap;color:#edf0f4;overflow:hidden;text-overflow:ellipsis}.balance{text-align:right;min-width:90px;flex:none;display:flex;flex-direction:column;gap:3px}.balance>strong{font:600 clamp(24px,1.9vw,38px)/1 Consolas,monospace;font-variant-numeric:tabular-nums}.balance>span{font:8px Consolas,monospace;letter-spacing:.1em}.empty{grid-column:1/-1;align-self:center;justify-self:center;text-align:center}.empty>span{font:11px Consolas,monospace;color:var(--muted);letter-spacing:.15em}.empty h2{font-size:32px;font-weight:500}.empty p{color:var(--muted);font-size:14px}footer{flex:none;background:#0e1115}.feed{display:flex;align-items:center;gap:20px;padding:10px 32px;border-block:1px solid var(--line);font:11px Consolas,monospace;color:var(--muted)}#status{font-size:10px;letter-spacing:.06em;color:var(--muted)}#status::before{content:'';display:inline-block;width:5px;height:5px;border-radius:50%;margin-right:8px;background:currentColor}#status.live{color:var(--ok)}#status.warning{color:var(--low)}#update{margin-left:auto}#refresh{font-size:10px;padding:4px 9px;min-height:27px}.controls{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 32px}.pagination{display:flex;align-items:center;gap:16px}.pagination>strong{font:16px Consolas,monospace;color:#f1f3f6}.pagination>span{color:var(--muted);font-size:11px}.playback{display:flex;align-items:center;gap:6px}.playback button,.playback select{font-size:11px;padding:6px 12px;min-height:30px}.playback label{font-size:10px;color:var(--muted);margin-left:14px}.signature{font:10px Consolas,monospace;color:#aab2be;letter-spacing:.08em}.signature b{color:#e10606;margin-inline:6px}.progress-track{height:3px;background:#252a32}#progress{height:100%;width:0;background:#e10606}@media(min-width:2200px){header{padding-block:24px}main{padding-top:38px}.legend{font-size:14px}.column-head{font-size:14px}.balance>span{font-size:11px}.feed,#status{font-size:13px}.controls{padding-block:18px}}@media(max-height:800px){header{padding-block:12px}.brand img{width:150px}main{padding-top:18px}.heading{margin-bottom:18px}h1{font-size:30px}.column-head{padding-block:10px}.controls{padding-block:9px}.feed{padding-block:7px}}@media(max-width:1100px){.desk>span,.signature{display:none}.heading{flex-wrap:wrap;gap:16px}.legend{gap:12px}.kit-code{font-size:23px}.balance>strong{font-size:28px}#board{gap:16px}}@media(max-width:799px){header{padding:12px 16px;gap:12px}.brand img{width:112px}.desk{padding-left:12px;font-size:10px;letter-spacing:.06em}.clock strong{font-size:16px}.clock span{display:none}header button{font-size:10px;padding:6px 8px}main{padding:18px 16px 12px}.eyebrow{font-size:8px}.heading{margin-bottom:16px;gap:10px}h1{font-size:28px}#kit-count{margin-left:auto;font-size:10px;padding:6px 8px}.legend{margin-left:0;flex-basis:100%;font-size:9px;justify-content:space-between;gap:6px}.feed{padding:8px 16px;gap:8px;flex-wrap:wrap}#status{font-size:8px}#update{font-size:9px}.controls{padding:10px 16px;flex-wrap:wrap;gap:10px}.pagination{width:100%;justify-content:space-between}.playback{width:100%;justify-content:center}.playback label{margin-left:6px}.kit-code{font-size:24px}.balance>strong{font-size:28px}.empty h2{font-size:24px}.empty p{font-size:12px;max-width:300px}.column-head{padding-block:10px}}
@media(max-width:540px){.desk{display:none}}
`;

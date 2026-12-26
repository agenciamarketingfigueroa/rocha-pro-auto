import {MODEL_SIZE,imageEmbedding} from './scanner-embedding.mjs';
import {SAMPLE_SIZE,visualDescriptor,visualMatches,compareMeasures,dimensionKeys,cleanReferenceJpeg} from './scanner-vision.mjs';

const $=id=>document.getElementById(id);
const admin=$('main').dataset.admin==='true';
const endpoint='/api/scanner/';
const imageUrl=id=>endpoint+'fotos/'+encodeURIComponent(id);
const fmt=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:4});
const labels={inner:'Ø interno',outer:'Ø externo',length:'Comprimento / altura'};
const missing='Não informado';
let neural=false,modelPromise=null;
let parts=new Map(),references=[],indexed=new Map(),baseReady=false,loadId=0;
let stream=null, captureId=0, queryId=0, shotReady=false, cropStart=null, cropping=false;
let options=[],assessment='',selected='',kitData=null,level='all',coverage='all',pageSize=36,activeTab='scan';
let pendingReview=null,adminCode='',refDraft=null,refVersion=0,testCase=null;
const tests=[];
function el(tag,value='',cls='') {
  const node=document.createElement(tag);
  if (value!=='') node.textContent=value;
  if (cls) node.className=cls;
  return node;
}
function button(label,action,cls='text-button') {
  const b=el('button',label,cls); b.type='button'; b.addEventListener('click',action);return b;
}
function photo(src,alt) {
  const img=el('img'); img.alt=alt;img.loading='lazy';img.src=src;return img;
}
function reveal(id) { $(id).focus({preventScroll:true});$(id).scrollIntoView({block:'start',behavior:'auto'}); }
function normal(value) {return value.trim().toUpperCase().replace(/\s+/g,'');}
function status(id,message) {$(id).textContent=message;}
function setGroup(key,value) {for (const b of document.querySelectorAll('[data-'+key+']')) b.setAttribute('aria-pressed',String(b.dataset[key]===value));}
async function api(path,body) {
  const response=await fetch(endpoint+path,{cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
  if (response.status===401) throw Error('Sessão expirada. Entre novamente pela Central.');
  const result=await response.json();
  if (!response.ok) throw Error(result.error||'Leitura indisponível. Tente novamente.');
  return result;
}
function description(part) {return part.spec.description||part.description||'Descrição pendente';}
function tile(part,onClick,id=indexed.get(part.code)?.[0]?.id) {
  const b=button('',onClick,'thumb');
  if (id) b.append(photo(imageUrl(id),'Referência de '+part.code));
  else b.append(el('span','Foto pendente','hint no-thumb'));
  b.append(el('b',part.code));b.title=description(part);return b;
}
function showLibrary() {
  const search=$('library-search').value.trim().toLocaleLowerCase('pt-BR');
  const filtered=[...parts.values()].filter(p=>(coverage==='all'||indexed.has(p.code)===(coverage==='ready'))
    && (p.code+' '+description(p)).toLocaleLowerCase('pt-BR').includes(search))
    .sort((a,b)=>Number(indexed.has(b.code))-Number(indexed.has(a.code))||a.code.localeCompare(b.code));
  status('library-count',filtered.length+' peças');
  $('library').replaceChildren(...filtered.slice(0,pageSize).map(p=>tile(p,()=>openPart(p.code))));
  $('library-more').hidden=filtered.length<=pageSize;
}
async function loadCatalog() {
  const id=++loadId;
  try {
    const data=await api('catalogo');
    if (id!==loadId) return;
    baseReady=data.available;neural=data.neural; references=data.references;
    parts=new Map(data.parts.map(p=>[p.code,p])); indexed=new Map();
    for (const ref of references) {
      if (!indexed.has(ref.code)) indexed.set(ref.code,[]);
      indexed.get(ref.code).push(ref);
    }
    $('codes').replaceChildren(...[...parts.values()].sort((a,b)=>a.code.localeCompare(b.code)).map(p=>{
      const o=el('option');o.value=p.code;o.label=description(p);return o;
    }));
    status('ref-count',indexed.size+' de '+parts.size+' códigos têm foto conferida.');
    const demo=[...indexed.keys()];
    const samples=[demo[0],demo[Math.floor(demo.length/2)],demo.at(-1)].filter((v,i,a)=>v&&a.indexOf(v)===i);
    $('samples').replaceChildren(...samples.map(code=>tile(parts.get(code),()=>openPart(code))));
    $('sample-img').hidden=!demo.length;
    if (demo.length) $('sample-img').src=imageUrl(indexed.get(demo[0])[0].id);
    status('sample-caption',demo.length?'Referência do catálogo · '+demo[0]:'Área de captura');
    status('load-status',baseReady?'':'Base de fotos indisponível. A consulta por código continua disponível.');
    if (activeTab==='library') showLibrary();
  } catch (error) {
    if (id!==loadId)return;
    baseReady=false;references=[];indexed.clear();$('samples').replaceChildren();$('sample-img').hidden=true;
    status('load-status',error.message+' Atualize a página para tentar novamente.');
  }
}
function stopCamera() {
  ++captureId;
  if (stream) for (const track of stream.getTracks()) track.stop();
  stream=null;$('camera').srcObject=null;$('camera').hidden=true;$('snap').hidden=true;$('stop').hidden=true;$('open-camera').hidden=false;
  $('frame-idle').hidden=shotReady;
}
function resetCrop() {cropping=false;cropStart=null;$('crop-box').hidden=true;$('stage').classList.remove('cropping');$('crop').textContent='Recortar foto';}
function clearResults() {
  ++queryId;selected='';kitData=null;options=[];testCase=null;$('kit-panel').hidden=true;$('candidates').hidden=true;
  $('matches').replaceChildren();$('kits').replaceChildren();
  for (const key of dimensionKeys) $('filter-'+key).value='';
}
function discardShot() {
  stopCamera();resetCrop();shotReady=false;$('shot').width=1;$('shot').height=1;
  $('shot').hidden=true;$('frame-idle').hidden=false;$('stage').classList.remove('review');$('shot-actions').hidden=true;$('upload').value='';
  status('capture-hint','Enquadre uma única peça sobre um fundo liso e claro.');
  status('capture-status','');
}
function tab(name) {
  if(activeTab==='scan'&&name!=='scan'){discardShot();clearResults();assessment='';}
  if(activeTab==='admin'&&name!=='admin'){pendingReview=null;clearDraftPhoto();}
  stopCamera();resetCrop();activeTab=name;setGroup('tab',name);
  for (const t of ['scan','library',...(admin?['admin']:[])]) $(t+'-panel').hidden=t!==name;
  $('kit-panel').hidden=name!=='scan'||!selected;$('candidates').hidden=name!=='scan'||!assessment;
  if(name==='library') showLibrary();
  if(name==='admin') editPart(false);
}
function nextScan() {
  clearResults();assessment='';discardShot();tab('scan');$('code').value='';
  $('open-camera').focus({preventScroll:true});$('stage').scrollIntoView({block:'center'});
}
async function openCamera() {
  clearResults();assessment='';discardShot(); const version=captureId;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Error('unavailable');
    status('capture-status','Abrindo câmera…');
    const acquired=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}}});
    if (version!==captureId || document.hidden) {acquired.getTracks().forEach(t=>t.stop());return;}
    stream=acquired;$('camera').srcObject=stream;$('frame-idle').hidden=true;$('camera').hidden=false;
    await $('camera').play();if(version!==captureId)return;
    $('snap').hidden=false;$('stop').hidden=false;$('open-camera').hidden=true;status('capture-status','');
  } catch {
    if(version!==captureId)return;
    stopCamera();status('capture-status','Câmera indisponível ou sem permissão. Use Enviar foto para escolher uma imagem da galeria.');
  }
}
function frame(source,w,h,rect=[0,0,w,h],max=900) {
  const [x,y,cw,ch]=rect, scale=Math.min(1,max/Math.max(cw,ch));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(cw*scale));canvas.height=Math.max(1,Math.round(ch*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(source,x,y,cw,ch,0,0,canvas.width,canvas.height);return canvas;
}
async function fileCanvas(file) {
  if (!file||file.size>28*1024*1024) throw Error('Escolha uma foto de até 28 MB.');
  const src=URL.createObjectURL(file),img=new Image();
  try {
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=src;});
    if(!img.naturalWidth)throw Error();
    return frame(img,img.naturalWidth,img.naturalHeight);
  } catch {throw Error('Este formato não abriu. Escolha uma foto JPEG, PNG ou WebP.');}
  finally {URL.revokeObjectURL(src);}
}
function sample(canvas,n) {
  const small=document.createElement('canvas');small.width=n;small.height=n;
  const ctx=small.getContext('2d',{willReadFrequently:true}), p=canvas.getContext('2d').getImageData(0,0,1,1).data;
  ctx.fillStyle='rgb('+[...p].slice(0,3).join(',')+')';ctx.fillRect(0,0,n,n);
  const scale=n/Math.max(canvas.width,canvas.height),w=Math.round(canvas.width*scale),h=Math.round(canvas.height*scale);
  ctx.drawImage(canvas,Math.floor((n-w)/2),Math.floor((n-h)/2),w,h);
  return ctx.getImageData(0,0,n,n).data;
}
function vector(canvas) {return visualDescriptor(sample(canvas,SAMPLE_SIZE));}
async function loadModel(){
  const base='/scanner-de-pecas/modelo-v1/';
  // The bundled generator runtime assigns to an existing global in strict mode.
  // Declaring it here keeps the library on its CSP-compatible path.
  if(!('regeneratorRuntime' in globalThis))globalThis.regeneratorRuntime=undefined;
  if(!globalThis.tf?.setBackend) await new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=base+'tf.min.js';script.onload=resolve;script.onerror=reject;document.head.append(script);
  });
  const tf=globalThis.tf;
  try{if(!await tf.setBackend('webgl'))await tf.setBackend('cpu');}catch{await tf.setBackend('cpu');}
  await tf.ready();return tf.loadLayersModel(base+'model.json');
}
async function descriptorFor(canvas){
  if(!neural)return null;
  try{
    const model=await (modelPromise??=loadModel());
    const rgba=sample(canvas,MODEL_SIZE),rgb=new Uint8Array(MODEL_SIZE*MODEL_SIZE*3);
    for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2];}
    return await imageEmbedding(globalThis.tf,model,rgb);
  }catch{modelPromise=null;return null;}
}
function displayShot(canvas) {
  clearResults();discardShot();shotReady=true;
  const shot=$('shot');shot.width=canvas.width;shot.height=canvas.height;shot.getContext('2d').drawImage(canvas,0,0);
  shot.hidden=false;$('frame-idle').hidden=true;$('stage').classList.add('review');$('shot-actions').hidden=false;
  status('capture-hint','Foto da consulta. Recorte a imagem se houver outra peça no quadro.');
}
async function analyze(canvas) {
  displayShot(canvas);const version=captureId;
  status('capture-status','Comparando com as referências conferidas…');
  await loadCatalog();if(version!==captureId)return;
  const embedding=await descriptorFor($('shot'));if(version!==captureId)return;
  const result=visualMatches(vector($('shot')),references,embedding);
  assessment=result.state;
  options=result.matches.map(m=>({...m,alternative:false}));
  // Include registered siblings even if only one variant has an individual photo.
  const siblings=new Set(options.flatMap(m=>parts.get(m.code).variants));
  for(const code of siblings) if (!options.some(m=>m.code===code)) options.push({code,alternative:true});
  testCase=baseReady?{top:result.matches.slice(0,3).map(m=>m.code),known:new Set(indexed.keys()),state:assessment,logged:false}:null;
  if(admin){$('record-test').disabled=!testCase;$('truth').value='';$('unknown-truth').checked=false;updateBench();}
  status('capture-status',neural&&!embedding?'Modelo indisponível neste aparelho. Comparação por forma e cor.':'');$('candidates').hidden=false;renderMatches();reveal('results-title');
}
function capture() {
  const video=$('camera'),w=video.videoWidth,h=video.videoHeight;if(!w||!h)return;
  const stage=$('stage').getBoundingClientRect(), guide=document.querySelector('.guide').getBoundingClientRect();
  const scale=Math.max(stage.width/w,stage.height/h),side=Math.min(w,h,guide.width/scale);
  const canvas=frame(video,w,h,[(w-side)/2,(h-side)/2,side,side]);
  stopCamera();void analyze(canvas);
}
function canvasPoint(event) {
  const shot=$('shot'),rect=shot.getBoundingClientRect(),scale=Math.min(rect.width/shot.width,rect.height/shot.height);
  const left=(rect.width-shot.width*scale)/2,top=(rect.height-shot.height*scale)/2;
  const clamp=(n,max)=>Math.max(0,Math.min(max,n));
  const x=clamp((event.clientX-rect.left-left)/scale,shot.width),y=clamp((event.clientY-rect.top-top)/scale,shot.height);
  return {x,y,left:left+x*scale,top:top+y*scale};
}
$('shot').addEventListener('pointerdown',e=>{if(!cropping)return;cropStart=canvasPoint(e);$('shot').setPointerCapture(e.pointerId);});
$('shot').addEventListener('pointermove',e=>{
  if(!cropStart)return;
  const p=canvasPoint(e),box=$('crop-box');
  Object.assign(box.style,{left:Math.min(p.left,cropStart.left)+'px',top:Math.min(p.top,cropStart.top)+'px',width:Math.abs(p.left-cropStart.left)+'px',height:Math.abs(p.top-cropStart.top)+'px'});box.hidden=false;
});
$('shot').addEventListener('pointerup',e=>{
  if(!cropStart)return;
  const p=canvasPoint(e),a=cropStart;resetCrop();
  const w=Math.abs(p.x-a.x),h=Math.abs(p.y-a.y);
  if(Math.min(w,h)<24){status('capture-status','O recorte ficou pequeno. Selecione a peça inteira.');return;}
  const shot=$('shot');void analyze(frame(shot,shot.width,shot.height,[Math.min(p.x,a.x),Math.min(p.y,a.y),w,h]));
});
$('shot').addEventListener('pointercancel',resetCrop);
function chooseCrop() {
  if(cropping){resetCrop();status('capture-status','');return;}
  cropping=true;$('stage').classList.add('cropping');$('crop').textContent='Cancelar recorte';
  status('capture-status','Arraste de um canto ao outro para selecionar a peça.');
}
function openPart(code) {
  clearResults();tab('scan');assessment='manual';options=[code,...parts.get(code).variants].map(c=>({code:c}));
  $('candidates').hidden=false;renderMatches();
  if(admin) $('bench').hidden=true;
  reveal('results-title');
}
function info(root,p,ref) {
  root.append(ref?photo(imageUrl(ref.id),'Referência de '+p.code):el('p','Foto individual pendente','hint'));
  root.append(el('h3',p.code,'code'),el('p',description(p)));
  const dl=el('dl','','details');
  const detail=(k,v)=>{const row=el('div');row.append(el('dt',k),el('dd',v||missing));dl.append(row);};
  detail('Material',p.spec.material);detail('Fornecedor',p.spec.supplier||p.suppliers.join(' / '));detail('Unidade na composição',p.units.join(' / '));
  if(p.saleUnit) detail('Unidade do fornecedor',p.saleUnit);
  for(const key of dimensionKeys){const d=p.spec.dimensions?.[key];detail(labels[key],d?fmt(d.value)+' mm'+(d.tolerance!=null?' ± '+fmt(d.tolerance):' · nominal'):null);}
  root.append(dl);
  if(p.spec.features) root.append(el('p',p.spec.features,'hint'));
}
function renderMatches() {
  const manual=assessment==='manual',ambiguous=assessment==='ambiguous'||options.some(m=>m.alternative);
  status('results-title',manual?'Ficha e variações':options.length?'Comparar possibilidades':'Peça não reconhecida');
  status('result-note',manual?'Confira a ficha antes de consultar os kits.':!options.length?
    'Tente outro ângulo ou consulte o código da embalagem.':ambiguous?
    'Há peças visualmente próximas. Compare a marcação e as medidas antes de confirmar.':'Confira a foto de referência e o código antes de confirmar.');
  if(admin)$('bench').hidden=manual;
  const measured={};
  for(const key of dimensionKeys) {
    const input=$('filter-'+key);
    if(input.value&&!input.validity.valid){$('matches').replaceChildren(el('p','Informe medidas positivas em milímetros.','hint'));return;}
    if(input.value)measured[key]=input.valueAsNumber;
  }
  const nodes=[];
  for(const match of options){
    const part=parts.get(match.code);if(!part)continue;
    const result=compareMeasures(part.spec.dimensions,measured);
    if(result==='different')continue;
    const card=el('article','','candidate');
    info(card,part,(indexed.get(part.code)||[]).find(r=>r.id===match.id)||indexed.get(part.code)?.[0]);
    if(match.alternative)card.append(el('p','Variante cadastrada para comparação.','hint'));
    if(result==='missing')card.append(el('p','Medida pendente na ficha.','hint'));
    const go=button(manual?'Consultar kits':'Confirmar peça',()=>showKits(part.code),'button secondary');
    if(!manual){
      const label=el('label','','check'),check=el('input');check.type='checkbox';go.disabled=true;
      check.onchange=()=>{go.disabled=!check.checked;};
      label.append(check,document.createTextNode('Conferi o código na peça, na embalagem ou na ficha da bancada.'));card.append(label);
    }
    card.append(go);
    if(admin&&manual)card.append(button('Validar referências',()=>{tab('admin');$('admin-code').value=part.code;editPart(true);}));
    nodes.push(card);
  }
  if(options.length&&!nodes.length)nodes.push(el('p','Nenhuma possibilidade com as medidas informadas.','hint'));
  $('matches').replaceChildren(...nodes);
}
function renderKits() {
  if(!kitData)return;
  const time=kitData.stockAsOf?new Date(kitData.stockAsOf).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'horário indisponível';
  const stale=kitData.stale||Date.now()-Date.parse(kitData.stockAsOf)>30*60*1000;
  const stockNote=kitData.mode==='live'?'Saldo anunciado no Mercado Livre · '+time+(stale?' · captura desatualizada':''):'Saldo anunciado indisponível';
  status('kit-note',kitData.kits.length+' kits · '+stockNote+'. Estoque físico não informado.');
  const container=$('kits');container.replaceChildren();setGroup('level',level);
  const orders=kitData.purchases||[];
  if(kitData.historyAvailable===false)container.append(el('p','Histórico de compras indisponível.','hint'));
  const loose=orders.filter(row=>!row.kits.length);
  if(loose.length){const note=el('details');note.append(el('summary','Pedidos da peça sem vínculo confirmado a um kit ('+loose.length+')'));
    for(const row of loose)note.append(el('p',purchaseLabel(row)));container.append(note);}
  const rows=kitData.kits.filter(k=>level==='all'||k.level===level);
  if(!rows.length)container.append(el('p','Nenhum kit encontrado neste filtro.','hint'));
  for(const kit of rows){
    const card=el('article','','kit-card'),head=el('div','','kit-head');
    if(kit.photo)head.append(photo(kit.photo,'Foto do kit '+kit.sku));
    const title=el('div');title.append(el('h3',kit.sku,'code'),el('p',kit.name||'Nome pendente no cadastro'));
    if(kit.application)title.append(el('p',kit.application));
    head.append(title,el('strong',kit.conflict?'Saldo divergente':kit.quantity===null?'Saldo desconhecido':fmt(kit.quantity)+' un. · '+({zero:'zerado',low:'saldo baixo',ok:'disponível'}[kit.level]),'balance '+kit.level));
    card.append(head,el('p','Uso de '+selected+' por kit · '+(kit.used?kit.used.map(p=>fmt(p.quantity)+' '+p.unit).join(' + '):'conferir quantidade e unidade'),'hint'));
    card.append(el('p',stockNote+(kit.sold!==null?' · '+kit.sold+' vendidos em 30 dias':''),'hint'));
    for(const row of orders.filter(row=>row.kits.includes(kit.sku)))card.append(el('p',purchaseLabel(row),'purchase-note'));
    const details=el('details'),summary=el('summary','Composição completa ('+kit.lines.length+')');details.append(summary);
    for(const line of kit.lines){
      const row=el('div','','component'),p=parts.get(line.code),ref=indexed.get(line.code)?.[0];
      if(ref)row.append(photo(imageUrl(ref.id),line.code));
      const copy=el('div');if(p)copy.append(button(p.code,()=>showKits(p.code)));
      copy.append(el('p',p?description(p):'Anotação a conferir'),el('p',line.raw,'hint'));row.append(copy);details.append(row);
    }
    card.append(details);container.append(card);
  }
}
const purchaseLabel=row=>'Pedido de compra · '+row.date.split('-').reverse().join('/')+' · '+row.supplier+' · envio confirmado pela equipe';
async function showKits(code,refresh=false){
  const id=++queryId;
  stopCamera();selected=code;activeTab='scan';$('kit-panel').hidden=false;
  if(!refresh){level='all';kitData=null;$('kits').replaceChildren();status('kit-title','Kits com a peça '+code);reveal('kit-title');}
  status('kit-note','Consultando composição, saldo e pedidos…');
  try{
    const data=await api('kits?codigo='+encodeURIComponent(code));
    if(id!==queryId)return;
    if(refresh&&kitData?.mode==='live'&&data.mode!=='live'){
      kitData={...kitData,stale:true,purchases:data.purchases,historyAvailable:data.historyAvailable};renderKits();
      $('kit-note').append(document.createTextNode(' A leitura atual falhou.'));return;
    }
    kitData=data;renderKits();
  }catch(e){if(id!==queryId)return;if(kitData){kitData.stale=true;renderKits();$('kit-note').append(document.createTextNode(' '+e.message));}else status('kit-note',e.message);}
}
function updateBench() {
  const known=tests.filter(t=>t.known),unknown=tests.filter(t=>!t.known);
  const hit=known.filter(t=>t.top[0]===t.truth).length,three=known.filter(t=>t.top.includes(t.truth)).length;
  const wrong=tests.filter(t=>t.top[0]&&t.top[0]!==t.truth).length;
  status('test-totals',tests.length?'Nesta sessão · primeira sugestão '+hit+'/'+known.length+' · entre três '+three+'/'+known.length+
    ' · primeiras sugestões incorretas '+wrong+'/'+tests.length+' · peças sem referência sugeridas '+unknown.filter(t=>t.top.length).length+'/'+unknown.length+'.':'Os resultados desta sessão podem ser baixados em CSV.');
}
function recordTest(){
  if(!testCase||testCase.logged)return;
  const truth=normal($('truth').value),unknown=$('unknown-truth').checked;
  if((!unknown&&!testCase.known.has(truth))||(unknown&&testCase.known.has(truth))){
    status('test-totals','Confira o código e indique se a peça tinha referência visual no momento da análise.');return;
  }
  tests.push({truth,known:!unknown,top:testCase.top,state:testCase.state,at:new Date().toISOString()});
  testCase.logged=true;$('record-test').disabled=true;updateBench();
}
function exportTests(){
  if(!tests.length){status('test-totals','Registre um teste antes de baixar os resultados.');return;}
  const rows=[['Instante','Código conferido','Tinha referência','Sugestão 1','Sugestão 2','Sugestão 3','Resultado'],
    ...tests.map(t=>[t.at,t.truth,t.known?'sim':'não',t.top[0],t.top[1],t.top[2],t.state])];
  const csv=rows.map(row=>row.map(s=>'"'+String(s||'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n');
  const href=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));
  const a=el('a');a.href=href;a.download='scanner-bancada.csv';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
}
function clearDraftPhoto(){
  if(!admin)return;
  ++refVersion;refDraft=null;$('new-ref').value='';$('ref-image').removeAttribute('src');$('ref-preview').hidden=true;
}
function editPart(force){
  const code=normal($('admin-code').value),part=parts.get(code);
  $('admin-editor').hidden=!part;
  if(!force && code===adminCode)return;
  adminCode=code;clearDraftPhoto();$('source-list').replaceChildren();status('admin-status','');
  $('proof').value='';$('verified').checked=false;
  if(!part)return;
  for(const key of ['description','supplier','material','features'])$('spec-'+key).value=part.spec[key]||(key==='description'?part.description:key==='supplier'?part.suppliers.join(' / '):'')||'';
  for(const key of dimensionKeys){const d=part.spec.dimensions?.[key];$('spec-'+key).value=d?.value??'';$('tol-'+key).value=d?.tolerance??'';}
  const list=$('admin-refs');list.replaceChildren();
  for(const ref of indexed.get(code)||[]){
    const row=el('div','','ref-row');
    row.append(photo(imageUrl(ref.id),'Referência de '+code),el('span',ref.proof));
    const edit=el('details');edit.append(el('summary','Corrigir associação'));
    const target=el('input');target.value=code;target.setAttribute('list','codes');target.setAttribute('aria-label','Código correto da foto');
    edit.append(target,button('Salvar código correto',()=>saveAdmin('referencias',{id:ref.id,code:normal(target.value),active:true,revision:ref.revision}),'button secondary'),
      button('Retirar esta referência',()=>saveAdmin('referencias',{id:ref.id,code,active:false,revision:ref.revision})));
    row.append(edit);list.append(row);
  }
  if(!list.children.length)list.append(el('p','Aguardando a primeira foto individual.','hint'));
  if(pendingReview){const canvas=pendingReview;pendingReview=null;void prepareRef(canvas).catch(e=>status('admin-status',e.message));}
}
async function saveAdmin(route,data){
  const proof=$('proof').value.trim();
  if(!$('verified').checked||proof.length<3){status('admin-status','Informe a origem da conferência e marque a validação pessoal.');return;}
  if(!parts.has(data.code)){status('admin-status','Escolha um código existente no catálogo.');return;}
  try{
    await api(route,{...data,verified:true,proof});await loadCatalog();editPart(true);
    status('admin-status','Validação salva. A equipe recebe a atualização na próxima consulta.');
  }catch(e){status('admin-status',e.message);}
}
function saveSpec(){
  const spec={dimensions:{}};
  for(const k of ['description','supplier','material','features'])spec[k]=$('spec-'+k).value.trim();
  for(const key of dimensionKeys){
    const v=$('spec-'+key),t=$('tol-'+key);
    if(!v.validity.valid||!t.validity.valid||(!v.value&&t.value)){status('admin-status','Revise as medidas e tolerâncias.');return;}
    if(v.value)spec.dimensions[key]={value:v.valueAsNumber,tolerance:t.value?t.valueAsNumber:null};
  }
  void saveAdmin('ficha',{code:adminCode,spec,revision:parts.get(adminCode).spec.revision||0});
}
async function prepareRef(canvas){
  const version=refVersion;
  const copy=frame(canvas,canvas.width,canvas.height,undefined,600);
  let data=copy.toDataURL('image/jpeg',.82);
  if(data.length>136500)data=frame(copy,copy.width,copy.height,undefined,400).toDataURL('image/jpeg',.7);
  const descriptor=vector(copy);
  if(!descriptor||data.length>136500)throw Error('A peça precisa estar isolada e nítida sobre um fundo liso. Tente outro enquadramento.');
  const embedding=await descriptorFor(copy);if(version!==refVersion)return;
  refDraft={id:crypto.randomUUID(),photo:cleanReferenceJpeg(data.split(',')[1]),vector:descriptor,embedding};
  $('ref-image').src=data;$('ref-preview').hidden=false;
}
async function sourceGallery(){
  const code=adminCode,box=$('source-list');box.replaceChildren();
  try {
    const data=await api('origens?codigo='+encodeURIComponent(code));if(adminCode!==code)return;
    for(const kit of data.kits)for(const src of kit.photos){
      const b=button('',async()=>{
        try{
          const img=new Image();img.src=src;await img.decode();
          if(adminCode!==code)return;
          tab('scan');displayShot(frame(img,img.naturalWidth,img.naturalHeight));chooseCrop();
          $('stage').scrollIntoView({block:'center'});status('capture-status','Recorte somente o componente cujo código foi conferido. Depois, toque em Validar esta foto.');
        }catch{status('admin-status','Não foi possível abrir a foto do kit.');}
      },'thumb');
      b.append(photo(src,'Foto de '+kit.sku),el('b',kit.sku));box.append(b);
    }
    if(!box.children.length)box.append(el('p','Nenhuma foto de kit disponível.','hint'));
  }catch(e){status('admin-status',e.message);}
}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
for(const b of document.querySelectorAll('[data-level]'))b.onclick=()=>{level=b.dataset.level;renderKits();};
for(const b of document.querySelectorAll('[data-coverage]'))b.onclick=()=>{coverage=b.dataset.coverage;setGroup('coverage',coverage);pageSize=36;showLibrary();};
document.querySelector('[data-open-library]').onclick=()=>tab('library');
$('library-more').onclick=()=>{pageSize+=36;showLibrary();};
$('library-search').oninput=()=>{pageSize=36;showLibrary();};
$('lookup').onsubmit=e=>{
  e.preventDefault();const code=normal($('code').value);
  if(parts.has(code))openPart(code);else status('capture-status','Código ausente no catálogo. Confira os sufixos e zeros à esquerda.');
};
$('open-camera').onclick=openCamera;$('snap').onclick=capture;$('stop').onclick=()=>{stopCamera();status('capture-status','Câmera encerrada.');};
$('crop').onclick=chooseCrop;$('next').onclick=nextScan;$('next-kit').onclick=nextScan;
$('upload').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;discardShot();clearResults();const id=captureId;
  try{const canvas=await fileCanvas(file);if(captureId===id)await analyze(canvas);}catch(err){if(id===captureId)status('capture-status',err.message);}
};
for(const key of dimensionKeys)$('filter-'+key).oninput=renderMatches;
$('refresh-kits').onclick=()=>{if(selected)void showKits(selected,true);};
if(admin){
  $('admin-code').oninput=()=>editPart(false);$('save-spec').onclick=saveSpec;$('kit-sources').onclick=sourceGallery;
  $('new-ref').onchange=async e=>{
    const file=e.target.files[0];clearDraftPhoto();const version=refVersion;if(!file)return;
    try{const canvas=await fileCanvas(file);if(version===refVersion)await prepareRef(canvas);}catch(err){if(version===refVersion)status('admin-status',err.message);}
  };
  $('validate-shot').onclick=async()=>{
    const shot=$('shot'),copy=frame(shot,shot.width,shot.height);const code=normal($('admin-code').value)||options[0]?.code||'';
    tab('admin');$('admin-code').value=code;editPart(true);
    if(!parts.has(code)){pendingReview=copy;status('admin-status','Escolha o código correto para validar esta foto.');$('admin-code').focus();return;}
    try{await prepareRef(copy);$('ref-preview').scrollIntoView({block:'center'});}catch(e){status('admin-status',e.message);}
  };
  $('save-ref').onclick=()=>{if(refDraft)void saveAdmin('referencias',{...refDraft,code:adminCode,active:true,revision:0});};
  $('record-test').onclick=recordTest;$('export-tests').onclick=exportTests;
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){stopCamera();return;}
  if(selected&&activeTab==='scan')void showKits(selected,true);
});
window.addEventListener('pagehide',()=>{pendingReview=null;discardShot();clearDraftPhoto();clearResults();assessment='';});
setInterval(()=>{if(!document.hidden&&selected&&activeTab==='scan')void showKits(selected,true);},15*60*1000);
void loadCatalog();

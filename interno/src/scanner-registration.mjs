import {scannerViews,emptyViewAngles,viewProgress,canShowWholePiece,scopeForAngle} from './scanner-views.mjs';
import {SAMPLE_SIZE,visualDescriptor,cleanReferenceJpeg} from './scanner-vision.mjs';
import {deadline} from './scanner-runtime.mjs';
const drawings={front:'<rect x="20" y="17" width="56" height="46" rx="6"/><circle cx="48" cy="40" r="13"/>',side:'<rect x="35" y="15" width="25" height="50" rx="4"/><path d="M35 28h25M35 52h25M14 40h12m-5-5 5 5-5 5m61-5H70m5-5-5 5 5 5"/>',oblique:'<path d="m25 29 35-14 20 18v29L45 76 25 58V29l20 18 35-14M45 47v29"/><ellipse cx="53" cy="31" rx="13" ry="8" transform="rotate(-22 53 31)"/>',detail:'<circle cx="42" cy="35" r="23"/><circle cx="42" cy="35" r="11"/><path d="m58 53 20 20M9 35h10m23-35v12m0 46v11M65 35h12"/>',extra:'<path d="M17 17h60v46H17zM24 52l14-15 10 10 10-17 13 22"/><circle cx="32" cy="29" r="5"/><path d="M77 9v20m-10-10h20"/>'};
const illustration=key=>'<svg aria-hidden="true" viewBox="0 0 96 84" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">'+drawings[key]+'</svg>';
const node=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const clone=value=>JSON.parse(JSON.stringify(value));
const normal=value=>value.trim().toUpperCase().replace(/\s+/g,'');
const refUrl=id=>'/api/scanner/fotos/'+encodeURIComponent(id);
const failure=(error,fallback)=>error?.name==='QuotaExceededError'||error?.name==='RangeError'||/memory|allocation/i.test(error?.message||'')?'O aparelho ficou sem memória para esta imagem. Use uma foto menor, feche outras abas e tente novamente. Seu rascunho continua preservado.':error?.message||fallback;

// Keep only optimized JPEGs between captures; only the active preview is raw.
export function createRegistration({root,api,getParts,getReferences,loadCatalog,fileCanvas,frame,descriptorsFor,stopScanner=()=>{},onClose=()=>{}}){
  if(!root)return null;
  const $=id=>root.querySelector('#reg-'+id),status=(message,success=false)=>{$('status').textContent=message;$('status').classList.toggle('reg-success',success);};
  let code='',part=null,revision=0,specRevision=0,angles=emptyViewAngles(),photos=new Map(),existing=[],kitRecords=[];
  let savedAngles=emptyViewAngles();
  const beforeNotApplicable=new Map();
  const reclassifications=new Map();
  let dirty=false,editedForm=false,saving=false,loading=false,decodingFile=false,operationId=null,pendingCode='',loadVersion=0,previewVersion=0;
  let stream=null,activeSlot='',working=null,cropping=false,cropStart=null,previousFocus=null,editingReference=null,personalRegistration=false;
  const action=(label,fn,cls='button secondary')=>{const b=node('button',label,cls);b.type='button';b.onclick=fn;return b;};
  const canSaveScope=()=>reclassifications.size>0&&!editedForm;
  const changed=(scopeOnly=false)=>{
    dirty=true;editedForm||=!scopeOnly;operationId=null;
    $('physical').checked=false;$('verified').checked=false;$('next').hidden=true;$('save').disabled=false;
    $('save').textContent=canSaveScope()?'Salvar classificação das fotos':'Salvar ficha e fotos';
  };
  const setBusy=busy=>{for(const n of root.querySelectorAll('input,button,select,textarea'))if(n.id!=='reg-close')n.disabled=busy;};
  function stopCamera(){++previewVersion;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;$('video').srcObject=null;$('video').hidden=true;$('snap').hidden=true;$('camera-open').hidden=false;}
  function resetCrop(){cropping=false;cropStart=null;$('crop-box').hidden=true;$('camera-stage').classList.remove('cropping');$('crop').textContent='Recortar';}
  function releaseWorking(){working=null;const c=$('preview');c.width=1;c.height=1;c.hidden=true;$('use').hidden=true;$('crop').hidden=true;$('whole-label').hidden=true;$('camera-placeholder').hidden=false;$('capture').dataset.preview='false';resetCrop();}
  function closeCapture(){stopCamera();releaseWorking();editingReference=null;$('capture').hidden=true;$('upload').value='';$('capture-status').textContent='';previousFocus?.focus?.({preventScroll:true});}
  function progress(){const checked=Object.fromEntries(Object.entries(angles).map(([k,v])=>[k,v.status==='na'&&String(v.reason||'').trim().length<2?{status:'pending'}:v])),p=viewProgress({angles:checked});$('progress').textContent=p.completed+' / 4 vistas'+(p.extra?' + extra':'')+(p.complete?' · completo':' · em andamento');$('progress-bar').style.width=p.completed/4*100+'%';}
  function renderViews(){
    const list=$('views');list.replaceChildren();
    for(const view of scannerViews){
      const current=angles[view.key],draft=photos.get(view.key),corrected=reclassifications.has(current.id),card=node('article','','reg-view');card.dataset.view=view.key;card.dataset.status=current.status;
      const head=node('div','','reg-view-head'),drawing=node('div');drawing.innerHTML=illustration(view.key);const title=node('div');title.append(node('h3',(scannerViews.indexOf(view)+1)+'. '+view.label));
      const state=current.status==='photo'?(draft?'Foto preparada · ainda não salva':'Foto salva'):current.status==='na'?(String(current.reason||'').trim().length<2?'Justifique para concluir':'Não se aplica'):view.required?'Pendente':'Opcional';title.append(node('p',state,'reg-view-status'));head.append(drawing,title);card.append(head,node('p',view.hint,'hint'));
      if(current.status==='photo'){
        const img=node('img','','reg-view-image');img.alt=view.label+' · '+code;img.src=draft?'data:image/jpeg;base64,'+draft.photo:refUrl(current.id);card.append(img);
        const kind=scopeForAngle(view.key,current.wholePiece)==='full'?'Peça inteira · busca por peça':'Recorte parcial · comparação apenas como detalhe';
        card.append(node('p',kind+(corrected?' · salve para aplicar':''),'reg-reference-info'));
      }
      const buttons=node('div','','reg-view-buttons');buttons.append(action(current.status==='photo'?'Refazer foto':'Fotografar',()=>startView(view.key,true)),action('Galeria',()=>startView(view.key,false)));
      if(!draft&&canShowWholePiece(view.key)&&current.status==='photo'&&!current.id.startsWith('seed-')){
        const ref=existing.find(item=>item.id===current.id);
        if(ref)buttons.append(action('Corrigir classificação',()=>void reviewView(view.key,ref)));
      }
      if(current.status!=='pending')buttons.append(action('Remover',()=>{angles[view.key]={status:'pending'};photos.delete(view.key);beforeNotApplicable.delete(view.key);changed();renderViews();},'text-button'));card.append(buttons);
      const label=node('label','','check'),check=node('input');check.type='checkbox';check.checked=current.status==='na';check.setAttribute('aria-label',view.label+' não se aplica');label.append(check,document.createTextNode('Esta vista não se aplica'));card.append(label);
      const reason=node('input');reason.className='reg-na-reason';reason.maxLength=160;reason.placeholder='Explique por que não se aplica';reason.setAttribute('aria-label','Motivo: '+view.label);reason.hidden=current.status!=='na';reason.value=current.reason||'';
      check.onchange=()=>{
        if(check.checked){if(current.status==='photo')beforeNotApplicable.set(view.key,clone(current));angles[view.key]={status:'na',reason:reason.value};}
        else angles[view.key]=beforeNotApplicable.get(view.key)||(photos.has(view.key)?{status:'photo',id:photos.get(view.key).id}:{status:'pending'});
        changed();renderViews();
      };
      reason.oninput=()=>{angles[view.key]={status:'na',reason:reason.value};changed();title.querySelector('.reg-view-status').textContent=reason.value.trim().length<2?'Justifique para concluir':'Não se aplica';progress();};card.append(reason);list.append(card);
    }
    progress();
  }
  function existingInfo(data){
    const box=$('existing');box.replaceChildren();const spec=part.spec||{};
    const measures=Object.entries({inner:'Ø interno',outer:'Ø externo',length:'Comprimento / altura'}).filter(([key])=>spec.dimensions?.[key]).map(([key,label])=>label+': '+spec.dimensions[key].value.toLocaleString('pt-BR')+' mm');
    box.append(node('p','Material: '+(spec.material||part.material||'pendente')+' · '+(measures.length?measures.join(' · '):'Medidas ainda pendentes'),'hint'));
    box.append(node('p',spec.features||'Características adicionais pendentes.','hint'));
    const list=node('div','','reg-existing-photos');
    for(const ref of existing){const item=node('div','','reg-existing-photo'),img=node('img');img.alt='Referência existente '+code;img.loading='lazy';img.src=refUrl(ref.id);item.append(img,node('p',scannerViews.find(v=>v.key===ref.angle)?.label||'Ângulo ainda não classificado'));if(ref.scope==='detail')item.append(node('p','Recorte de detalhe'));list.append(item);}
    if(list.children.length)box.append(list);else box.append(node('p','Nenhuma foto individual cadastrada.','hint'));
    $('kits').textContent=data.kits?.length?'Kits associados: '+data.kits.map(k=>k.sku+(k.name?' · '+k.name:'')).join(' / '):'Nenhum kit associado a este código.';
  }
  async function loadPart(next,{discard=false}={}){
    if(loading)return;
    next=normal(next);if(!next){status('Digite o código completo.');return;}
    if(!getParts().has(next)){status('Código ausente no catálogo. Confira zeros, prefixos e sufixos.');return;}
    if(saving){status('Aguarde a conclusão do salvamento.');return;}
    if(dirty&&!discard&&code!==next){pendingCode=next;$('discard-switch').hidden=false;status('Há alterações neste código. Salve ou descarte o rascunho antes de trocar de peça.');return;}
    if(code===next&&dirty&&!discard){status('Seu rascunho está preservado. Continue as fotos ou salve.');return;}
    closeCapture();const version=++loadVersion;loading=true;setBusy(true);status('Abrindo ficha e fotos cadastradas…');
    try{
      const data=await api('cadastro?codigo='+encodeURIComponent(next));if(version!==loadVersion)return;
      if(data.available===false)throw Error('O cadastro está indisponível. Seu rascunho foi preservado. Tente novamente.');
      code=next;part=data.part||getParts().get(code);part={...part,spec:part.spec||{}};revision=data.views?.revision||0;specRevision=data.specRevision||0;
      angles=clone(data.views?.angles||emptyViewAngles());existing=data.references||getReferences().filter(ref=>ref.code===code);kitRecords=data.kits||[];photos.clear();reclassifications.clear();beforeNotApplicable.clear();operationId=null;dirty=false;pendingCode='';
      savedAngles=clone(angles);editedForm=false;$('save').textContent='Salvar ficha e fotos';
      $('code').value=code;$('discard-switch').hidden=true;$('editor').hidden=false;$('part-code').textContent=code;$('part-name').textContent=part.spec.description||part.description||'Descrição pendente';
      const warnings=data.quarantineWarnings||part.quarantineWarnings||[];$('warning').textContent=warnings.length?'Associação em conflito: '+warnings.join(' ')+' Confirme fisicamente o código; a galeria compartilhada não identifica a peça.':'';
      for(const key of ['description','supplier','material','features'])$(''+key).value=part.spec[key]||(key==='description'?part.description:key==='supplier'?part.suppliers?.join(' / '):key==='material'?part.material:'')||'';
      for(const key of ['inner','outer','length']){const d=part.spec.dimensions?.[key];$(key).value=d?.value??'';$('tol-'+key).value=d?.tolerance??'';}
      personalRegistration=data.personalRegistration===true;
      $('audit-fields').open=!personalRegistration;
      $('audit-note').textContent=personalRegistration?'· opcional':'· obrigatório';
      for(const field of ['responsible','proof','confirmed-by','physical','verified'])$(field).required=!personalRegistration;
      $('responsible').value='';$('proof').value='';$('confirmed-by').value='';$('physical').checked=false;$('verified').checked=false;$('next').hidden=true;$('save').disabled=false;
      existingInfo(data);renderViews();status('Ficha aberta. Fotografe os ângulos pendentes; fotos sem ângulo continuam separadas.');
    }catch(error){if(version===loadVersion)status(error.message||'Não foi possível abrir a ficha. Tente novamente.');}
    finally{if(version===loadVersion){loading=false;setBusy(false);}}
  }
  function open(next){stopScanner();root.hidden=false;$('title').focus({preventScroll:true});root.scrollIntoView({block:'start'});if(next)void loadPart(next);else if(code)status(dirty?'Rascunho preservado. Continue o cadastro.':'Selecione uma peça ou continue a ficha aberta.');else $('code').focus();}
  function close(){closeCapture();root.hidden=true;onClose();}
  function nextPart(){if(saving)return;if(dirty){status('Salve o progresso antes de cadastrar a próxima peça.');return;}closeCapture();++loadVersion;code='';part=null;angles=emptyViewAngles();photos.clear();reclassifications.clear();existing=[];operationId=null;$('code').value='';$('editor').hidden=true;status('Digite o próximo código.');$('code').focus();}
  function readSpec(){
    const spec={dimensions:{}};for(const key of ['description','material','supplier','features'])spec[key]=$(key).value.trim();
    for(const key of ['inner','outer','length']){const v=$(key),t=$('tol-'+key);if(!v.validity.valid||!t.validity.valid||!v.value&&t.value)throw Error('Revise as medidas e tolerâncias em milímetros.');if(v.value)spec.dimensions[key]={value:v.valueAsNumber,tolerance:t.value?t.valueAsNumber:null};}
    return spec;
  }
  function showCapture(slot){
    previousFocus=document.activeElement;closeCapture();activeSlot=slot;const view=scannerViews.find(v=>v.key===slot);if(!view)return;
    $('capture').hidden=false;$('capture-step').textContent=view.required?'VISTA '+(scannerViews.indexOf(view)+1)+' DE 4':'QUINTA FOTO · OPCIONAL';$('capture-title').textContent=view.label;
    $('angle-guidance').innerHTML=illustration(slot);$('angle-tip').textContent=view.hint;$('camera-placeholder').hidden=false;$('whole-label').hidden=true;$('detail-note').hidden=canShowWholePiece(slot);$('use').hidden=true;$('crop').hidden=true;
    $('capture').dataset.preview='false';$('camera-open').hidden=false;$('gallery').hidden=false;$('capture-title').focus({preventScroll:true});
  }
  function startView(slot,useCamera){showCapture(slot);if(useCamera)void openCamera();else $('upload').click();}
  async function openCamera(){
    stopCamera();releaseWorking();const version=previewVersion;$('capture-status').textContent='Abrindo câmera…';$('camera-placeholder').hidden=false;$('use').hidden=true;$('crop').hidden=true;$('whole-label').hidden=true;
    try{
      if(!navigator.mediaDevices?.getUserMedia)throw Error('A câmera não está disponível. Use a galeria e abra a Central por HTTPS.');
      const acquired=await deadline(()=>navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1600},height:{ideal:1200}}}),20000,'A câmera não respondeu. Permita o acesso ou use uma foto da galeria.',{onLate:value=>value.getTracks().forEach(t=>t.stop())});
      if(version!==previewVersion||root.hidden||document.hidden){acquired.getTracks().forEach(t=>t.stop());return;}
      stream=acquired;$('video').srcObject=acquired;$('video').hidden=false;
      await deadline(()=>$('video').play(),10000,'A imagem da câmera não abriu. Tente novamente ou use a galeria.');if(version!==previewVersion)return;
      $('snap').hidden=false;$('camera-open').hidden=true;$('camera-placeholder').hidden=true;$('capture-status').textContent='Enquadre esta vista e toque em Capturar imagem.';
      for(const track of acquired.getVideoTracks())track.addEventListener('ended',()=>{if(stream===acquired){stopCamera();$('capture-status').textContent='A câmera foi desconectada. Abra novamente ou use a galeria.';}},{once:true});
    }catch(error){if(version!==previewVersion)return;stopCamera();$('capture-status').textContent=error.name==='NotAllowedError'?'O acesso à câmera foi recusado. Permita o acesso no navegador ou envie da galeria.':['NotReadableError','NotFoundError'].includes(error.name)?'A câmera não está disponível ou está em uso por outro aplicativo. Use a galeria ou tente novamente.':failure(error,'Não foi possível abrir a câmera. Use a galeria.');}
  }
  function showPreview(canvas){
    stopCamera();working=frame(canvas,canvas.width,canvas.height,undefined,1600);const c=$('preview');c.width=working.width;c.height=working.height;c.getContext('2d').drawImage(working,0,0);
    const ask=canShowWholePiece(activeSlot);
    c.hidden=false;$('capture').dataset.preview='true';$('camera-placeholder').hidden=true;$('use').hidden=false;$('crop').hidden=!!editingReference;
    $('whole').checked=false;$('partial').checked=false;$('whole-label').hidden=!ask;$('use').disabled=ask;
    $('use').textContent=editingReference?'Aplicar classificação':'Usar esta foto';
    $('camera-open').hidden=!!editingReference;$('gallery').hidden=!!editingReference;
    $('capture-status').textContent=ask?'Confira a prévia e indique se a peça inteira aparece.':'Confira o detalhe e use esta foto.';
  }
  async function reviewView(slot,reference){
    showCapture(slot);
    editingReference=reference;
    const version=previewVersion;
    $('camera-open').hidden=true;$('gallery').hidden=true;
    $('capture-status').textContent='Abrindo a foto original…';
    try{
      const canvas=await deadline(async signal=>{
        const response=await fetch(refUrl(reference.id),{cache:'no-store',signal});
        if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('Não foi possível ler a foto salva.');
        return fileCanvas(await response.blob());
      },22000,'A foto salva demorou a abrir. Tente novamente.');
      if(version===previewVersion&&!$('capture').hidden)showPreview(canvas);
    }catch(error){if(version===previewVersion)$('capture-status').textContent=failure(error,'Não foi possível abrir a foto salva.');}
  }
  function snap(){const v=$('video');if(!v.videoWidth||!v.videoHeight){$('capture-status').textContent='A câmera ainda está abrindo. Tente capturar novamente.';return;}try{showPreview(frame(v,v.videoWidth,v.videoHeight,undefined,1600));}catch(error){$('capture-status').textContent=failure(error,'Não foi possível capturar. Tente novamente ou use a galeria.');}}
  async function upload(file){
    if(!file)return;stopCamera();decodingFile=true;const version=previewVersion;$('capture-status').textContent='Abrindo foto…';
    try{const canvas=await fileCanvas(file);if(version===previewVersion&&!$('capture').hidden)showPreview(canvas);}catch(error){if(version===previewVersion)$('capture-status').textContent=failure(error,'Não foi possível abrir esta foto. Use uma imagem menor.');}
    finally{decodingFile=false;$('upload').value='';}
  }
  function point(event){
    const c=$('preview'),rect=c.getBoundingClientRect(),scale=Math.min(rect.width/c.width,rect.height/c.height),left=(rect.width-c.width*scale)/2,top=(rect.height-c.height*scale)/2;
    const x=Math.max(0,Math.min(c.width,(event.clientX-rect.left-left)/scale)),y=Math.max(0,Math.min(c.height,(event.clientY-rect.top-top)/scale));return {x,y,left:left+x*scale,top:top+y*scale};
  }
  function toggleCrop(){if(!working)return;if(cropping){resetCrop();return;}cropping=true;$('camera-stage').classList.add('cropping');$('crop').textContent='Cancelar recorte';$('capture-status').textContent='Arraste de um canto ao outro da peça. Mantenha as extremidades visíveis nas vistas completas.';}
  function sample(canvas,size){
    const small=document.createElement('canvas');small.width=size;small.height=size;const c=small.getContext('2d',{willReadFrequently:true}),first=canvas.getContext('2d').getImageData(0,0,1,1).data;
    c.fillStyle='rgb('+[...first].slice(0,3).join(',')+')';c.fillRect(0,0,size,size);const scale=size/Math.max(canvas.width,canvas.height),w=Math.round(canvas.width*scale),h=Math.round(canvas.height*scale);c.drawImage(canvas,Math.floor((size-w)/2),Math.floor((size-h)/2),w,h);return c.getImageData(0,0,size,size).data;
  }
  async function usePhoto(){
    if(!working||saving)return;
    const raw=working,slot=activeSlot,version=previewVersion,wholePiece=canShowWholePiece(slot)&&$('whole').checked,scope=scopeForAngle(slot,wholePiece),isCurrent=()=>version===previewVersion&&!root.hidden&&!$('capture').hidden;
    if(canShowWholePiece(slot)&&!wholePiece&&!$('partial').checked)return;
    const ref=editingReference;
    for(const b of $('capture').querySelectorAll('button,input'))if(b.id!=='reg-capture-close')b.disabled=true;
    $('capture-status').textContent='Preparando a referência no aparelho…';
    try{
      // Features come from the uncompressed preview, before the optimized JPEG.
      const descriptor=scope==='full'?visualDescriptor(sample(raw,SAMPLE_SIZE)):null;
      const learned=await descriptorsFor(raw,isCurrent,{detail:scope==='detail'});if(!isCurrent())return;
      const embedding=learned.embedding||ref?.embedding||null;
      if(scope==='detail'&&!embedding)throw Error('O detalhe precisa do processador visual. Tente novamente quando o modelo estiver disponível; seu rascunho continua preservado.');
      if(!descriptor&&!embedding)throw Error('Não foi possível extrair uma referência válida. Use uma peça nítida sobre fundo uniforme.');
      if(ref){
        reclassifications.set(ref.id,{id:ref.id,angle:slot,revision:ref.revision,wholePiece,
          vector:descriptor,embedding,objectEmbedding:wholePiece?learned.objectEmbedding||null:null});
        angles[slot]={status:'photo',id:ref.id,wholePiece};changed(true);renderViews();closeCapture();
        status('Classificação preparada. Salve para atualizar a busca sem trocar a foto.');
        return;
      }
      let copy=frame(raw,raw.width,raw.height,undefined,600),photo=cleanReferenceJpeg(copy.toDataURL('image/jpeg',.82).split(',')[1]);
      if(atob(photo).length>102400){copy=frame(raw,raw.width,raw.height,undefined,400);photo=cleanReferenceJpeg(copy.toDataURL('image/jpeg',.7).split(',')[1]);}
      if(atob(photo).length>102400)throw Error('A foto otimizada excedeu 100 KiB. Faça um enquadramento mais simples e tente novamente.');
      if([...photos].some(([key,p])=>key!==slot&&p.photo===photo))throw Error('Esta mesma foto já foi usada em outro ângulo. Fotografe uma vista diferente.');
      const draft={id:crypto.randomUUID(),angle:slot,wholePiece,scope,photo,vector:descriptor,embedding,objectEmbedding:scope==='full'?learned.objectEmbedding||null:null};
      photos.set(slot,draft);angles[slot]={status:'photo',id:draft.id,wholePiece};changed();renderViews();closeCapture();status('Foto preparada para '+scannerViews.find(v=>v.key===slot).label+'. Continue os outros ângulos ou salve o progresso.');
    }catch(error){if(isCurrent())$('capture-status').textContent=failure(error,'Não foi possível preparar a foto. Tente novamente.');}
    finally{for(const b of $('capture').querySelectorAll('button,input'))b.disabled=false;}
  }
  async function save(event){
    event.preventDefault();if(!code||saving)return;
    const scopeOnly=canSaveScope();
    if(!scopeOnly&&!$('save-form').reportValidity())return;
    let spec={dimensions:{}};
    if(!scopeOnly)try{spec=readSpec();}catch(error){status(error.message);return;}
    for(const view of scannerViews)if(angles[view.key].status==='na'&&String(angles[view.key].reason||'').trim().length<2){status('Justifique por que '+view.label+' não se aplica.');return;}
    if(!scopeOnly&&!personalRegistration&&(!$('physical').checked||!$('verified').checked)){status('A confirmação física da Nathalia e a autorização das referências são necessárias.');return;}
    operationId??=crypto.randomUUID();const payload={operationId,code,revision,specRevision,spec,proof:$('proof').value.trim(),responsible:$('responsible').value.trim(),confirmedBy:$('confirmed-by').value.trim(),verified:$('verified').checked,physicalConfirmed:$('physical').checked,
      angles:clone(angles),photos:[...photos].filter(([key,p])=>angles[key].status==='photo'&&angles[key].id===p.id).map(([,p])=>p),
      reclassifications:[...reclassifications.values()].filter(p=>angles[p.angle].id===p.id),...(scopeOnly?{scopeOnly:true}:{})};
    saving=true;setBusy(true);status('Salvando ficha e fotos em uma única confirmação…');
    try{
      const result=await api('cadastro',payload);revision=result.revision;specRevision=result.specRevision;
      if(!scopeOnly)part={...part,spec:{...spec,revision:specRevision}};
      const previousIds=new Set(Object.values(savedAngles).filter(row=>row.status==='photo').map(row=>row.id));
      const currentIds=new Set(Object.values(angles).filter(row=>row.status==='photo').map(row=>row.id));
      existing=[...existing.filter(ref=>(!previousIds.has(ref.id)||currentIds.has(ref.id))&&!payload.photos.some(p=>p.id===ref.id)),...payload.photos.map(({photo,...ref})=>({...ref,code}))];
      savedAngles=clone(angles);
      photos.clear();reclassifications.clear();beforeNotApplicable.clear();dirty=false;editedForm=false;operationId=null;$('physical').checked=false;$('verified').checked=false;$('next').hidden=false;$('save').textContent='Salvar ficha e fotos';
      existingInfo({kits:kitRecords});renderViews();status(scopeOnly?'Classificação salva. O scanner já pode comparar as vistas inteiras.':result.complete?'Cadastro salvo. As quatro vistas foram concluídas. Pode cadastrar a próxima peça.':'Progresso salvo. As vistas pendentes continuam identificadas para completar depois.',true);
      try{if(await loadCatalog(result.version)===false)throw Error('CATALOG');existing=getReferences().filter(ref=>ref.code===code);part=getParts().get(code)||part;existingInfo({kits:kitRecords});}catch{status('Cadastro salvo. Não foi possível atualizar a consulta local agora; recarregue o acervo antes de analisar.',true);}
    }catch(error){
      if(error.status===409){pendingCode=code;$('discard-switch').textContent='Descartar rascunho e reabrir a ficha atualizada';$('discard-switch').hidden=false;}
      status((error.message||'Não foi possível salvar.')+(error.status===409?' Seu rascunho foi preservado. Abra a ficha em outra aba para comparar a revisão antes de descartar ou refazer.':' Seu rascunho foi preservado. Tente salvar novamente sem alterar os dados para retomar a mesma operação.'));
    }finally{saving=false;setBusy(false);$('save').disabled=!dirty;}
  }
  $('lookup').onsubmit=event=>{event.preventDefault();void loadPart($('code').value);};
  $('discard-switch').onclick=()=>{if(pendingCode)void loadPart(pendingCode,{discard:true});};
  $('close').onclick=close;$('next').onclick=nextPart;$('save-form').onsubmit=save;
  $('audit-fields').addEventListener('invalid',()=>{$('audit-fields').open=true;},true);
  $('save-form').addEventListener('input',event=>{if(['reg-physical','reg-verified'].includes(event.target.id)){dirty=true;editedForm=true;operationId=null;$('save').textContent='Salvar ficha e fotos';$('save').disabled=false;$('next').hidden=true;}else changed();});
  $('camera-open').onclick=openCamera;$('capture-close').onclick=closeCapture;$('gallery').onclick=()=>$('upload').click();$('snap').onclick=snap;$('crop').onclick=toggleCrop;$('use').onclick=usePhoto;
  $('whole').onchange=$('partial').onchange=()=>{$('use').disabled=false;};
  $('upload').onchange=event=>{const file=event.target.files[0];if(file)void upload(file);};
  $('upload').addEventListener('cancel',()=>{if(!working&&!stream&&!decodingFile&&!$('upload').files.length)closeCapture();});
  $('preview').addEventListener('pointerdown',event=>{if(!cropping)return;cropStart=point(event);$('preview').setPointerCapture(event.pointerId);});
  $('preview').addEventListener('pointermove',event=>{if(!cropStart)return;const p=point(event),a=cropStart,box=$('crop-box');Object.assign(box.style,{left:Math.min(p.left,a.left)+'px',top:Math.min(p.top,a.top)+'px',width:Math.abs(p.left-a.left)+'px',height:Math.abs(p.top-a.top)+'px'});box.hidden=false;});
  $('preview').addEventListener('pointerup',event=>{if(!cropStart)return;const p=point(event),a=cropStart;resetCrop();const w=Math.abs(p.x-a.x),h=Math.abs(p.y-a.y);if(Math.min(w,h)<24){$('capture-status').textContent='O recorte ficou pequeno. Selecione a característica inteira.';return;}showPreview(frame(working,working.width,working.height,[Math.min(p.x,a.x),Math.min(p.y,a.y),w,h],1600));});
  $('preview').addEventListener('pointercancel',resetCrop);
  root.addEventListener('keydown',event=>{if($('capture').hidden)return;if(event.key==='Escape'){event.preventDefault();closeCapture();return;}if(event.key!=='Tab')return;const controls=[...$('capture').querySelectorAll('button,input')].filter(n=>!n.hidden&&!n.disabled&&n.getClientRects().length);if(!controls.length)return;const first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&!root.hidden&&!$('capture').hidden){if(decodingFile)return;const hadCamera=!!stream;stopCamera();$('capture-status').textContent=hadCamera?'A câmera foi pausada ao sair da tela. Seu cadastro está preservado; abra a câmera para continuar.':working?'A preparação foi pausada ao sair da tela. A prévia está preservada; toque em Usar esta foto para continuar.':'Seu rascunho está preservado. Envie uma foto ou abra a câmera para continuar.';}});
  window.addEventListener('pagehide',()=>{stopCamera();releaseWorking();});
  return {open,close,hasDraft:()=>dirty};
}

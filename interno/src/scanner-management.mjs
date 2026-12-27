const el=(tag,text='',className='')=>{const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;};
const fmt=n=>n.toLocaleString('pt-BR');
const bytes=n=>n==null?'Indisponível':n<1024?fmt(n)+' B':n<1024*1024?(n/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})+' KiB':(n/1024/1024).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MiB';
const angleLabels={front:'Frontal',side:'Lateral',oblique:'45°',detail:'Detalhe',extra:'Extra'};
const fold=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

export function createScannerManagement({root,api,onOpenCode,onRegister=()=>{},onClose=()=>{}}){
  const $=id=>root.querySelector('#'+id);let data=null,filter='all',size=40,version=0;
  const register=onOpenCode||onRegister;
  const showStatus=message=>{$('management-status').textContent=message;};
  function storage(){
    const info=data.storage,box=$('management-storage-body');box.replaceChildren();
    box.append(el('p','Banco SQLite do cadastro · '+bytes(info.databaseBytes),'storage-total'));
    if(info.ratio!==null){
      const meter=el('meter');meter.min=0;meter.max=1;meter.low=.8;meter.high=.9;meter.optimum=0;meter.value=Math.min(1,info.ratio);
      meter.setAttribute('aria-label','Uso do orçamento de armazenamento do cadastro');box.append(meter);
      box.append(el('p',(info.ratio*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'% de '+bytes(info.limitBytes)+' · '+info.limitLabel,'hint'));
    }else box.append(el('p','Uso real indisponível nesta leitura. Atualize para tentar novamente.','hint'));
    if(info.level==='warning'||info.level==='critical')box.append(el('p',info.level==='critical'?'Atenção: 90% ou mais do limite/orçamento. Revise o armazenamento antes de continuar o cadastro.':'Atenção: 80% ou mais do limite/orçamento. Planeje a revisão do armazenamento.','storage-warning'));
    box.append(el('p','JPEGs no banco · '+bytes(info.imageBytes)+' · '+(info.imageCount==null?'quantidade indisponível':fmt(info.imageCount)+' fotos')+'. '+info.accountNote,'hint'));
    if(info.measuredAt)box.append(el('p','Medição do objeto · '+new Date(info.measuredAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),'hint'));
    if(info.seedAssets)box.append(el('p','Acervo importado em assets privados · '+fmt(info.seedAssets.imageCount||0)+' fotos · '+bytes(info.seedAssets.imageBytes)+' de imagens + '+bytes(info.seedAssets.referenceMetadataBytes)+' de referências. Esses arquivos não estão no SQLite.','hint'));
    const table=el('table');const head=el('tr');for(const title of ['Padrão','Fotografias','Previsão com vetores e reserva'])head.append(el('th',title));table.append(head);
    for(const estimate of info.estimates||[]){const row=el('tr');row.append(el('td',estimate.photosPerCode+' por código'),el('td',fmt(estimate.photos)),el('td',bytes(estimate.estimatedBytes)));table.append(row);}
    box.append(table,el('p','Estimativa conservadora: JPEG no limite de 100 KiB, 8 KiB por foto para vetores e metadados, 2 KiB por código e reserva de 20% para SQLite. Não é consumo faturado nem espaço livre da conta.','hint'));
    const link=el('a','Limites oficiais Cloudflare');link.href=info.sources.limits;link.target='_blank';link.rel='noopener';box.append(link);
  }
  function summary(){
    const s=data.summary,box=$('management-summary');box.replaceChildren();
    for(const [title,value] of [['Códigos',s.codes],['Com referências',s.withReferences],['Quatro vistas conferidas',s.complete],['Sem fotos',s.withoutPhotos],['Fotos incompletas',s.incomplete],['Medidas a conferir',s.pendingMeasures],['Associações em conflito',s.conflicts]]){
      const tile=el('div');tile.append(el('strong',fmt(value)),el('span',title));box.append(tile);
    }
    if(!data.stock.available)showStatus('Saldo indisponível. Os filtros de kits zerados/baixos precisam de uma captura de estoque válida.');
    else if(data.stock.stockAsOf)showStatus('Saldo anunciado em '+new Date(data.stock.stockAsOf).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})+(data.stock.stale?' · captura desatualizada':'')+'. Anúncios repetidos do mesmo SKU não são somados.');
  }
  function render(){
    if(!data)return;
    const query=fold($('management-search').value),rows=data.rows.filter(row=>(!query||fold(row.code+' '+row.description+' '+row.material).includes(query))&&
      (filter==='all'||filter==='missing'&&row.withoutPhotos||filter==='incomplete'&&!row.complete||filter==='measures'&&row.missingMeasures.length||
        filter==='conflicts'&&row.conflict||filter==='zero'&&row.restock.some(kit=>kit.level==='zero')||filter==='low'&&row.restock.some(kit=>kit.level==='low')));
    $('management-count').textContent=fmt(rows.length)+' de '+fmt(data.summary.codes)+' códigos';
    $('management-more').hidden=rows.length<=size;
    for(const button of root.querySelectorAll('[data-management-filter]'))button.setAttribute('aria-pressed',String(button.dataset.managementFilter===filter));
    $('management-rows').replaceChildren(...rows.slice(0,size).map(row=>{
      const article=el('article','','management-row'),heading=el('div','','management-row-heading');
      heading.append(el('h3',row.code,'code'),el('span',row.completed+'/4 vistas conferidas','management-progress'));article.append(heading,el('p',row.description||'Descrição pendente'));
      const angles=el('div','','management-angles');
      for(const [key,title] of Object.entries(angleLabels)){
        const entry=row.angles[key];if(key==='extra'&&entry.status==='pending')continue;
        const text=title+' · '+(entry.status==='photo'?'foto salva':entry.status==='na'?'não se aplica':'pendente');
        const chip=el('span',text,entry.status);if(entry.reason)chip.title=entry.reason;angles.append(chip);
      }
      article.append(angles);
      if(row.legacyReferences)article.append(el('p',row.legacyReferences+' referência(s) anterior(es) sem ângulo classificado.','hint'));
      if(row.conflictReasons.length)article.append(el('p',row.conflictReasons.join(' '),'storage-warning'));
      if(row.restock.length)article.append(el('p','Reposição · '+row.restock.map(kit=>kit.sku+' ('+(kit.level==='zero'?'zerado':'baixo')+')').join(', '),'hint'));
      const button=el('button','Cadastrar / revisar '+row.code,'button secondary');button.type='button';button.onclick=()=>register(row.code);article.append(button);
      return article;
    }));
  }
  async function open(){
    root.hidden=false;const id=++version;showStatus('Carregando andamento e armazenamento…');$('management-refresh').disabled=true;
    try{const result=await api('gestao');if(id!==version)return;data=result;showStatus('');summary();storage();render();}
    catch(error){if(id===version)showStatus(error.message||'Não foi possível consultar o acervo. Tente novamente.');}
    finally{if(id===version)$('management-refresh').disabled=false;}
  }
  $('management-refresh').onclick=open;
  $('management-search').oninput=()=>{size=40;render();};
  for(const button of root.querySelectorAll('[data-management-filter]'))button.onclick=()=>{filter=button.dataset.managementFilter;size=40;render();};
  $('management-more').onclick=()=>{size+=40;render();};
  $('management-back').onclick=()=>{++version;root.hidden=true;$('management-refresh').disabled=false;onClose();};
  return {open,close(){++version;root.hidden=true;$('management-refresh').disabled=false;},refresh:open};
}

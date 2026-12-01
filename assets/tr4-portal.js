import {rankResources,supportResult,manualForYear,terms} from './tr4-support.mjs';
import {searchManualPages,pageResultMarkup,createManualIndexLoader,matchesArchiveYear} from './tr4-page-search.mjs';

const {resources,guides,pageIndexUrl}=JSON.parse(document.querySelector('#tr4-library-data').textContent);
const loadManualIndex=createManualIndexLoader(pageIndexUrl);
const $=selector=>document.querySelector(selector);
const quoteBar=$('.quote-bar');
function syncQuoteBar(){
  const selected=/^\d+/.test($('#selected-count').textContent);
  quoteBar.hidden=!selected;document.body.classList.toggle('has-selection',selected);
}
new MutationObserver(syncQuoteBar).observe($('#selected-count'),{childList:true,characterData:true,subtree:true});
syncQuoteBar();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cards=[...document.querySelectorAll('[data-resource]')];
const sections=[...document.querySelectorAll('[data-section]')];
const search=$('#resource-search'),category=$('#resource-category'),year=$('#resource-year'),system=$('#resource-system');
const resourceMap=new Map(resources.map(r=>[r.id,r]));
let librarySequence=0,pageHits=[],shownPages=12,searchTimer;
function applyLibrary(found){
  let count=0;
  for(const card of cards){
    const resource=resourceMap.get(card.dataset.resource);
    const visible=found.has(resource.id)&&(category.value==='all'||category.value===resource.category)&&matchesArchiveYear(resource,year.value)&&(system.value==='all'||resource.system===system.value);
    card.hidden=!visible;if(visible)count++;
  }
  const filtered=search.value.trim()||category.value!=='all'||year.value||system.value!=='all';
  for(const section of sections){
    const visible=[...section.querySelectorAll('[data-resource]')].filter(c=>!c.hidden).length;
    section.hidden=visible===0;
    section.querySelector('summary small').textContent=`${visible} ${visible===1?'material':'materiais'}`;
    if(filtered&&visible)section.open=true;
    else if(!filtered)section.open=section.dataset.section==='proprietario';
  }
  $('#resource-count').textContent=`${count} ${count===1?'material encontrado':'materiais encontrados'}`;
  $('#resource-empty').hidden=count!==0;
}
function renderPages(){
  $('#manual-page-results').hidden=pageHits.length===0;
  $('#manual-page-list').innerHTML=pageHits.slice(0,shownPages).map(pageResultMarkup).join('');
  $('#manual-page-count').textContent=`${pageHits.length} ${pageHits.length===1?'página encontrada':'páginas encontradas'} · mostrando ${Math.min(shownPages,pageHits.length)}`;
  $('#manual-page-more').hidden=shownPages>=pageHits.length;
}
async function refreshLibrary(){
  const request=++librarySequence;
  const query=search.value.trim(),filters={category:category.value,year:year.value,system:system.value};
  const found=new Set(rankResources(query,resources).map(x=>x.resource.id));
  pageHits=[];shownPages=12;renderPages();applyLibrary(found);
  const status=$('#manual-search-status');
  if(!terms(query).length||!['all','tecnico'].includes(category.value)){status.hidden=true;return;}
  status.hidden=false;status.textContent='Buscando o assunto nas páginas dos manuais…';
  $('#resource-empty').hidden=true;
  try{
    const index=await loadManualIndex();if(request!==librarySequence)return;
    pageHits=searchManualPages(query,index,resources,filters);
    for(const hit of pageHits)found.add(hit.resource.id);
    applyLibrary(found);renderPages();
    status.hidden=pageHits.length>0;
    status.textContent='Nenhuma página encontrada com esses termos e filtros. Confira os materiais por título abaixo ou tente o nome do componente.';
  }catch(error){
    if(request!==librarySequence)return;
    applyLibrary(found);status.hidden=false;
    status.textContent='Não foi possível carregar a busca nas páginas. Os materiais continuam disponíveis por título; tente pesquisar novamente.';
  }
}
function clearLibrary(){clearTimeout(searchTimer);search.value='';category.value='all';year.value='';system.value='all';refreshLibrary();}
search.addEventListener('input',()=>{librarySequence++;clearTimeout(searchTimer);searchTimer=setTimeout(refreshLibrary,180);});
category.addEventListener('change',refreshLibrary);year.addEventListener('change',refreshLibrary);system.addEventListener('change',refreshLibrary);
$('#manual-page-more').addEventListener('click',()=>{shownPages+=12;renderPages();});
$('#resource-clear').addEventListener('click',clearLibrary);
$('#resource-empty-clear').addEventListener('click',()=>{clearLibrary();search.focus();});
$('#expand-sections').addEventListener('click',()=>sections.filter(s=>!s.hidden).forEach(s=>s.open=true));
$('#collapse-sections').addEventListener('click',()=>sections.forEach(s=>s.open=false));
const form=$('#support-form'),supportYear=$('#support-year'),question=$('#support-question'),result=$('#support-result');
let supportSequence=0;
async function showSupport(){
  const request=++supportSequence;
  const query=question.value.trim();
  if(!terms(query).length){question.setCustomValidity('Digite o assunto que você deseja consultar.');question.reportValidity();return;}
  question.setCustomValidity('');
  const mentionedYear=query.match(/\b(200[2-9]|201[0-5])\b/)?.[1];
  if(!supportYear.value&&mentionedYear)supportYear.value=mentionedYear;
  if(mentionedYear&&supportYear.value&&supportYear.value!=='unknown'&&mentionedYear!==supportYear.value){
    result.hidden=false;result.innerHTML=`<h3>Vamos conferir o ano.</h3><p>Você selecionou ${esc(supportYear.value)} e mencionou ${esc(mentionedYear)} na pergunta. Ajuste o campo do ano para consultar a edição certa.</p>`;result.focus();return;
  }
  const response=supportResult(query,supportYear.value,resources,guides);
  let html='';
  if(response.guide){
    const g=response.guide;
    html=`<p class="guide-label">Orientação conferida · edição 2014</p><h3>${esc(g.question)}</h3><p class="answer">${esc(g.answer)}</p><p class="source-reference">${esc(g.sourceTitle)} · ${esc(g.chapter)} · página impressa ${esc(g.printed_page)} / página ${g.exact_pdf_page} do PDF.</p><a class="support-source" href="${esc(g.sourceUrl)}" target="_blank" rel="noopener noreferrer">Abrir a página de referência</a>`;
  }else{
    html='<p class="guide-label">Consulta aos documentos</p><h3>Comece pela referência do seu veículo.</h3>';
    if(response.editionMismatch)html+='<p>Há uma orientação conferida sobre esse assunto no manual de 2014. Para o ano indicado, consulte a edição correspondente antes de aplicar informações técnicas.</p>';
    else html+='<p>Estes são os materiais mais próximos do assunto informado. Confira o ano, a edição e a versão abrangida no documento.</p>';
    if(response.manual)html+=`<p><a class="support-source" href="${esc(response.manual.url)}" target="_blank" rel="noopener noreferrer">Abrir o manual identificado no acervo como ${response.manual.year}</a></p>`;
    else if(supportYear.value&&supportYear.value!=='unknown')html+=`<p class="support-alert">O acervo não tem um manual do proprietário identificado como ${esc(supportYear.value)}. Confira as referências técnicas abaixo e a edição de cada documento.</p>`;
    else html+='<p>Selecione o ano da sua TR4 para conferir se há um manual identificado no acervo.</p>';
  }
  html+='<div id="support-manual-pages"><p role="status">Buscando páginas do manual técnico…</p></div>';
  if(response.related.length){
    html+='<h4>Outras referências da biblioteca</h4><ul class="support-related">'+response.related.map(r=>`<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a><span>${esc(r.format)}${r.year?' · Acervo: '+r.year:' · Conferir aplicação'}</span></li>`).join('')+'</ul>';
  }else html+='<p>Experimente pesquisar o nome do componente, como tração, motor, elétrica ou suspensão.</p>';
  html+='<a class="library-jump" href="#biblioteca">Continuar na biblioteca por seções</a>';
  result.innerHTML=html;result.hidden=false;result.focus();
  try{
    const index=await loadManualIndex();if(request!==supportSequence)return;
    const hits=searchManualPages(query,index,resources,{year:supportYear.value});
    $('#support-manual-pages').innerHTML=hits.length?`<h4>Páginas do manual técnico</h4><p>Trechos dos PDFs identificados no acervo. Confira a edição, o motor e a versão.</p><div class="page-results-grid">${hits.slice(0,6).map(pageResultMarkup).join('')}</div>`:'<p>Nenhuma página do manual técnico foi encontrada com esse assunto e ano. Você pode continuar pela busca da biblioteca.</p>';
  }catch(error){
    if(request!==supportSequence)return;
    $('#support-manual-pages').innerHTML='<p>Não foi possível carregar a busca por páginas. Tente novamente ou abra os documentos da biblioteca.</p>';
  }
}
form.addEventListener('submit',event=>{event.preventDefault();showSupport();});
question.addEventListener('input',()=>question.setCustomValidity(''));
document.querySelectorAll('[data-question]').forEach(button=>button.addEventListener('click',()=>{question.value=button.dataset.question;showSupport();}));
// Native details also work without JavaScript; open a linked section/card on arrival.
function revealHash(){
  const id=decodeURIComponent(location.hash.slice(1));if(!id)return;
  const target=document.getElementById(id);if(!target)return;
  let parent=target.closest('details');if(parent)parent.open=true;
}
window.addEventListener('hashchange',revealHash);revealHash();

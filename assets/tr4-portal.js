import {rankResources,supportResult,manualForYear,terms} from './tr4-support.mjs';

const {resources,guides}=JSON.parse(document.querySelector('#tr4-library-data').textContent);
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
const search=$('#resource-search'),category=$('#resource-category'),year=$('#resource-year');
function refreshLibrary(){
  const found=new Set(rankResources(search.value,resources).map(x=>x.resource.id));
  let count=0;
  for(const card of cards){
    const resource=resources.find(r=>r.id===card.dataset.resource);
    const visible=found.has(resource.id)&&(category.value==='all'||category.value===resource.category)&&(!year.value||String(resource.year)===year.value);
    card.hidden=!visible;if(visible)count++;
  }
  const filtered=search.value.trim()||category.value!=='all'||year.value;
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
function clearLibrary(){search.value='';category.value='all';year.value='';refreshLibrary();}
search.addEventListener('input',refreshLibrary);
category.addEventListener('change',refreshLibrary);year.addEventListener('change',refreshLibrary);
$('#resource-clear').addEventListener('click',clearLibrary);
$('#resource-empty-clear').addEventListener('click',()=>{clearLibrary();search.focus();});
$('#expand-sections').addEventListener('click',()=>sections.filter(s=>!s.hidden).forEach(s=>s.open=true));
$('#collapse-sections').addEventListener('click',()=>sections.forEach(s=>s.open=false));
const form=$('#support-form'),supportYear=$('#support-year'),question=$('#support-question'),result=$('#support-result');
function showSupport(){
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
    else if(supportYear.value&&supportYear.value!=='unknown')html+=`<p class="support-alert">O acervo não tem um manual identificado como ${esc(supportYear.value)}. Consulte a identificação dos documentos com sua oficina ou com a comunidade TR4 Club.</p>`;
    else html+='<p>Selecione o ano da sua TR4 para conferir se há um manual identificado no acervo.</p>';
  }
  if(response.related.length){
    html+='<h4>Outras referências da biblioteca</h4><ul class="support-related">'+response.related.map(r=>`<li><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a><span>${esc(r.format)}${r.year?' · Acervo: '+r.year:' · Conferir aplicação'}</span></li>`).join('')+'</ul>';
  }else html+='<p>Experimente pesquisar o nome do componente, como tração, motor, elétrica ou suspensão.</p>';
  html+='<a class="library-jump" href="#biblioteca">Continuar na biblioteca por seções</a>';
  result.innerHTML=html;result.hidden=false;result.focus();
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

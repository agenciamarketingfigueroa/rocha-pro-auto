import {normalize,terms} from './tr4-support.mjs';

const ignored=new Set('fica ficam encontrar encontro consultar consulte consulta saber informacao informacoes sobre esta esse essa isso qual trocar troca troco verificar verifica verificacao procedimento procedimentos manual tecnico tecnica pagina pdf'.split(' '));
const variants={cambio:['cambio','transmissao'],fusivel:['fusivel','fusiveis'],fusiveis:['fusivel','fusiveis'],
  torque:['torque','aperto'],radiador:['radiador'],dagua:['agua'],bucha:['bucha','buchas'],
  reduzida:['reduzida','transferencia'],cardan:['cardan','carda'],arcondicionado:['condicionado']};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function matchesArchiveYear(resource,year){
  return !year||year==='unknown'||String(resource.year)===String(year)||(resource.archiveYears||[]).includes(Number(year));
}

export function searchManualPages(query,index,resources,filters={}){
  const input=terms(query).filter(t=>!ignored.has(t)&&!/^20\d{2}$/.test(t));
  if(!input.length)return [];
  const mentionedYear=String(query).match(/\b(20\d{2})\b/)?.[1];
  const year=filters.year&&filters.year!=='unknown'?filters.year:mentionedYear;
  const eligible=new Map(resources.filter(r=>r.category==='tecnico'&&matchesArchiveYear(r,year)&&
    (!filters.system||filters.system==='all'||r.system===filters.system)&&
    (!filters.category||['all','tecnico'].includes(filters.category))).map(r=>[r.id,r]));
  const has=(text,term)=>(variants[term]||[term]).some(word=>{
    const stem=word.length>4?word.replace(/s$/,''):word;
    return text.some(t=>t===word||(stem.length>=4&&t.startsWith(stem)));
  });
  const phrase=input.join(' ');
  return index.pages.flatMap(([resourceId,page,printedPage,text])=>{
    const resource=eligible.get(resourceId);if(!resource)return [];
    const normalized=normalize(text),words=normalized.match(/[a-z0-9]+/g)||[];
    const title=terms(resource.title),hits=input.filter(t=>has(words,t));
    if(hits.length<Math.ceil(input.length*.6))return [];
    const coverage=input.filter(t=>has(words,t)||has(title,t)).length;
    if(coverage!==input.length)return [];
    const exactPhrase=normalized.includes(phrase);
    const header=normalized.slice(0,240).match(/[a-z0-9]+/g)||[];
    const score=hits.length*12+input.filter(t=>has(title,t)).length*4+input.filter(t=>has(header,t)).length*8+(exactPhrase?24:0)+
      Math.min(10,hits.reduce((n,t)=>n+words.filter(w=>w===t).length,0))-
      (/\b(?:indice|conteudo)\b/.test(normalized.slice(0,180))?15:0);
    const firstHit=exactPhrase?normalized.indexOf(phrase):Math.max(0,normalized.search(new RegExp(hits.map(t=>t.replace(/[^a-z0-9]/g,'')).join('|'))));
    const before=Math.max(0,firstHit-90);
    const start=before?Math.max(before,text.indexOf(' ',before)+1):0;
    const after=Math.min(text.length,start+330);
    const end=after<text.length?Math.max(start,text.lastIndexOf(' ',after)):after;
    const snippet=(start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
    return [{resource,page,printedPage,snippet,score,url:resource.url+'#page='+page}];
  }).sort((a,b)=>b.score-a.score||a.resource.title.localeCompare(b.resource.title,'pt-BR')||a.page-b.page);
}

export function pageResultMarkup(hit){
  const {resource,page,printedPage,snippet,url}=hit;
  return `<article class="page-hit"><p class="page-hit-edition">${esc(resource.systemLabel)} · Acervo: ${esc(resource.editions.join(' / '))}</p><h4><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(resource.title)}</a></h4><p class="page-hit-reference">Página ${page} do PDF${printedPage?' · página impressa '+esc(printedPage):''}</p><blockquote>${esc(snippet)}</blockquote><p class="page-hit-file">${esc(resource.filename)}</p><a class="resource-open" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Abrir na página ${page}</a></article>`;
}

export function createManualIndexLoader(url){
  let pending;
  return ()=>pending||(pending=fetch(url).then(response=>{
    if(!response.ok)throw Error('Índice indisponível');return response.json();
  }).then(index=>{
    if(index.version!==1||!Array.isArray(index.pages))throw Error('Índice inválido');return index;
  }).catch(error=>{pending=null;throw error;}));
}

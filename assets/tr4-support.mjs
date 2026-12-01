// Search and source routing only. There is no remote model or diagnosis service.
export const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const stop = new Set('a o as os um uma de do da dos das e em no na nos nas para por com meu minha minha qual quais como onde posso preciso gostaria saber tr4 pajero ano'.split(' '));
const aliases = {oleo:'lubrificacao',lubrificante:'lubrificacao',cambio:'transmissao',fusivel:'eletrica',fusiveis:'eletrica',lampada:'eletrica',lampadas:'eletrica',chicote:'eletrica',painel:'eletrica',bucha:'suspensao',buchas:'suspensao',barulho:'suspensao',4:'tracao','4x4':'tracao',reduzida:'tracao',radiador:'arrefecimento',aquecimento:'arrefecimento'};
export function terms(query) {
  return [...new Set((normalize(query).match(/[a-z0-9]+/g)||[]).filter(x=>!stop.has(x)))];
}
export function resourceKeywords(resource) {
  let text = normalize(resource.title+' '+resource.description+' '+resource.category+' '+(resource.year||''));
  if (/\b(?:transmissao|tracao|eixo|cardan)\b/.test(text)) text+=' cambio diferencial reduzida 4x4 alavanca';
  if (/lubrificacao|manual-do-proprietario/.test(resource.id)) text+=' oleo fluidos motor nivel';
  if (/eletrica|circuito|chicote/.test(text)) text+=' fusivel fusiveis lampada painel luz bateria';
  if (/suspensao/.test(text)) text+=' bucha buchas amortecedor ruido barulho';
  if (/arrefecimento/.test(text)) text+=' radiador temperatura aquecimento agua';
  return text;
}
export function rankResources(query, resources) {
  const input=terms(query);
  if(!input.length)return resources.map(resource=>({resource,score:1}));
  const years=input.filter(t=>/^(200[2-9]|201[0-5])$/.test(t));
  return resources.filter(r=>!years.length||years.includes(String(r.year))||(r.archiveYears||[]).some(y=>years.includes(String(y)))).map(resource=>{
    const title=terms(resource.title),hay=terms(resourceKeywords(resource));
    const has=(words,t)=>words.some(word=>word===t||(t.length>=4&&!/^\d+$/.test(t)&&word.startsWith(t)));
    const score=input.reduce((n,t)=>n+(has(title,t)?7:has(hay,t)?3:aliases[t]&&has(hay,aliases[t])?2:0),0);
    return {resource,score};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.resource.title.localeCompare(b.resource.title,'pt-BR'));
}
export function findGuide(query, guides) {
  const input=terms(query).map(t=>({luzes:'luz',pneus:'pneu'}[t]||t));
  if(!input.length)return null;
  const phrase=input.join(' '), generic=new Set(['motor','luz','painel']);
  const matches=guides.filter(g=>g.id!=='tracao-indicadores'||input.some(t=>['2wd','4wd','tracao','piscando'].includes(t)))
    .map(guide=>({guide,score:guide.keywords.reduce((n,k)=>{
      const words=terms(k).join(' ');
      if(words.includes(' '))return n+(phrase.includes(words)?22:0);
      return n+(input.includes(words)?generic.has(words)?2:6:0);
    },0)}))
    .filter(x=>x.score>=6).sort((a,b)=>b.score-a.score);
  return matches[0]?.guide||null;
}
export function manualForYear(year, resources) {
  return resources.find(r=>r.category==='proprietario'&&String(r.year)===String(year))||null;
}
export function supportResult(query, year, resources, guides) {
  const guide=findGuide(query,guides), manual=manualForYear(year,resources);
  return {guide:guide&&guide.applicableYears.includes(Number(year))?guide:null,
    editionMismatch:!!guide&&!guide.applicableYears.includes(Number(year)),
    manual, related:rankResources(query,resources).slice(0,4).map(x=>x.resource)};
}

// Evaluation bookkeeping only. None of these records enrolls an image.
export function assertIndependentSources(views,enrolledHashes) {
  const seen=new Set();
  for(const view of views){
    if(!/^[a-f0-9]{64}$/.test(view.sha256||''))throw Error('SHA-256 da avaliação ausente.');
    if(enrolledHashes.has(view.sha256))throw Error('A foto de avaliação já está cadastrada como referência: '+view.file);
    if(seen.has(view.sha256))throw Error('A avaliação repete a mesma fotografia: '+view.file);
    seen.add(view.sha256);
  }
}

export function relatedCodes(code,families,references=[]) {
  const codes=new Set([code]);let changed=true;
  const groups=[...families,...references.map(ref=>[ref.code,...(ref.sharedCodes||[])])];
  while(changed){changed=false;for(const group of groups){
    if(!group.some(item=>codes.has(item)))continue;
    for(const item of group)if(!codes.has(item)){codes.add(item);changed=true;}
  }}
  return codes;
}

export function withoutFamily(code,references,families) {
  const excluded=relatedCodes(code,families,references);
  const identical=new Set(references.filter(ref=>excluded.has(ref.code)).map(ref=>ref.embedding).filter(Boolean));
  return references.filter(ref=>!excluded.has(ref.code)&&!(ref.sharedCodes||[]).some(item=>excluded.has(item))&&!identical.has(ref.embedding));
}

export function shownCodes(result) {
  const first=result.matches[0],ordered=[first?.code,...(first?.sharedCodes||[]),...result.matches.slice(1).map(row=>row.code)].filter(Boolean);
  return [...new Set(ordered)].slice(0,3);
}

export function scoreViews(rows) {
  return {queries:rows.length,independentSourcePhotos:new Set(rows.map(row=>row.sha256).filter(Boolean)).size,
    top1:rows.filter(row=>row.expected.some(code=>row.codes[0]===code)).length,
    top3:rows.filter(row=>row.expected.some(code=>row.codes.slice(0,3).includes(code))).length,
    incorrectFirst:rows.filter(row=>row.codes.length&&!row.expected.includes(row.codes[0])).length,
    abstained:rows.filter(row=>row.state==='unknown').length,
    alternatives:rows.filter(row=>row.state==='ambiguous').length,
    singleSuggestionWrong:rows.filter(row=>row.state==='suggested'&&!row.expected.includes(row.codes[0])).length};
}

export function distribution(values) {
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b),at=p=>sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*p)-1)]:null;
  return {n:sorted.length,minMs:sorted[0]??null,medianMs:at(.5),p95Ms:at(.95),maxMs:sorted.at(-1)??null};
}

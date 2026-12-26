import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {reviewedVectors} from './prepare_scanner.mjs';
import {readKits} from '../interno/src/scanner-catalog.mjs';
import {visualMatches} from '../interno/src/scanner-vision.mjs';

const read=async file=>JSON.parse(await readFile(resolve(file),'utf8'));
const [kitHtml,manifest,set,index]=await Promise.all([readFile('private/expedicao.html','utf8'),
  read('private/scanner-referencias.json'),read('private/scanner-avaliacao.json'),read('.tmp/interno-assets/scanner-index.json')]);
const enrolled=new Set(manifest.references.map(r=>r.sha256)),tested=new Set(),kits=readKits(kitHtml);
for(const view of set.known){
  if(enrolled.has(view.sha256)||tested.has(view.sha256))throw Error('O teste requer uma tomada diferente das demais e das referências.');
  tested.add(view.sha256);
}
function evaluate(views,refs,unknown=false) {
  let top1=0,top3=0,wrong=0,abstain=0,ambiguous=0;
  for(const v of views){
    const result=visualMatches(v.vector,refs,v.embedding),codes=result.matches.slice(0,3).map(m=>m.code);
    if(!codes.length)abstain++;
    else if(codes[0]===v.code&&!unknown)top1++;else wrong++;
    if(codes.includes(v.code)&&!unknown)top3++;
    if(result.state==='ambiguous')ambiguous++;
  }
  return {n:views.length,top1,top3,wrong,abstain,ambiguous};
}
const views=await reviewedVectors(set.known,kits);
const darker=await reviewedVectors(set.known,kits,null,{exposure:.72});
const unknownSet=new Set(set.unknownCodes);
const report={codes:new Set(index.references.map(r=>r.code)).size,references:index.references.length,
  reservedPhotos:evaluate(views,index.references),simulatedLowerExposure:evaluate(darker,index.references),
  heldOutCodes:evaluate(views.filter(v=>unknownSet.has(v.code)),index.references.filter(r=>!unknownSet.has(r.code)),true)};
console.log(JSON.stringify(report,null,2));

import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePart, compositionParts, addToOrder, findSupplier, resolveKit, purchaseMessage, purchaseUrl, purchaseSource, purchaseDate, restorePurchaseDraft, purchaseGroupMessage, purchaseGroupUrl } from './purchase-core.mjs';
const kits = [
  {codigo:'KIT10051',descricao:'Kit L200',composicao:'0811: 06 PC / 3013: 04 PC'},
  {codigo:'KIT10110',descricao:'Kit Pampa',composicao:'3010: 02 PC / 0811: 02 PC'},
];
test('whole kits multiply every component and repeated supplier codes accumulate',()=>{
  const first=addToOrder([],compositionParts(kits[0].composicao).map(parsePart),3);
  const order=addToOrder(first,compositionParts(kits[1].composicao).map(parsePart),2);
  assert.deepEqual(order,[{code:'0811',quantity:22,unit:'PC'},{code:'3013',quantity:12,unit:'PC'},{code:'3010',quantity:4,unit:'PC'}]);
  assert.equal(first[0].quantity,18);
});
test('supplier lookup preserves leading zeros and does not add every kit containing a part',()=>{
  assert.equal(findSupplier(' 0811 ',kits).length,2);
  assert.equal(findSupplier('811',kits).length,0);
  const order=addToOrder([],[{code:'0811',quantity:10,unit:'PC'}]);
  assert.equal(order[0].quantity,10);
  assert.equal(resolveKit('51',kits).codigo,'KIT10051');
  assert.equal(resolveKit('kit 110',kits).codigo,'KIT10110');
});
test('piece units normalize but pairs and supplier kits remain separate',()=>{
  assert.equal(parsePart('0811: 04 PEÇAS').unit,'PC');
  assert.equal(parsePart('9004: 01 KIT (C/ 06 PEÇAS)').quantity,1);
  const result=addToOrder([],[parsePart('0811: 02 PC'),parsePart('0811: 01 PAR')]);
  assert.equal(result.length,2);
});
test('missing or ambiguous amounts and placeholder codes require review',()=>{
  for(const raw of ['0811','0811: 04','0811: 02 PC ou 3013: 02 PC','0913/0914: 04 PC CADA','0000: 02 PC (SOB MEDIDA)']){
    assert.throws(()=>addToOrder([],[parsePart(raw)]),/Confira/);
  }
  assert.equal(parsePart('PN13423: 12 PC').code,'PN13423');
  assert.equal(parsePart('PN13423: 12 PC').external,true);
});
test('invalid amounts and overflow do not partially modify the order',()=>{
  const order=[{code:'0811',quantity:999998,unit:'PC'}];
  for(const quantity of [0,-1,1.5,NaN,Infinity]) assert.throws(()=>addToOrder(order,[{code:'3013',quantity,unit:'PC'}]));
  assert.throws(()=>addToOrder(order,[{code:'3013',quantity:4,unit:'PC'},{code:'0811',quantity:2,unit:'PC'}]));
  assert.deepEqual(order,[{code:'0811',quantity:999998,unit:'PC'}]);
});
test('WhatsApp message contains only remaining supplier codes and amounts, addressed to Tigrinho',()=>{
  const order=addToOrder([],compositionParts(kits[0].composicao).map(parsePart),2).filter(item=>item.code!=='3013');
  order[0].quantity=25;
  const message=purchaseMessage(order),url=new URL(purchaseUrl(order));
  assert.equal(message, 'Fala, Tigrinho! Tudo bem?\n\nPreciso dessas peças:\n\n25 PC — código 0811\n\nConsegue separar pra gente? Valeu!');
  assert.doesNotMatch(message,/3013|KIT10051|L200|Pampa/);
  assert.equal(url.pathname,'/5531971606904');
  assert.equal(url.searchParams.get('text'),message);
  assert.equal(purchaseUrl([]),'');
  assert.equal(purchaseUrl([{code:'0811',quantity:null,unit:'PC'}]),'');
});

test('group message records kits, per-kit composition, multipliers, loose parts and final shared-code totals',()=>{
  const sources=[purchaseSource(kits[0],compositionParts(kits[0].composicao).map(parsePart),3),purchaseSource(kits[1],compositionParts(kits[1].composicao).map(parsePart),2),purchaseSource(null,[{code:'0811',quantity:5,unit:'PC'}])];
  const order=sources.reduce((rows,source)=>addToOrder(rows,source.parts,source.quantity),[]);
  const draft={date:'2026-12-17',order,sources,untracked:false};
  const message=purchaseGroupMessage(draft);
  assert.match(message,/Data: 17\/12\/2026/);
  assert.match(message,/3 × KIT10051 — Kit L200/);
  assert.match(message,/2 × KIT10110 — Kit Pampa/);
  assert.match(message,/0811: 6 PC por kit → 18 PC/);
  assert.match(message,/PEÇAS AVULSAS ADICIONADAS[\s\S]*5 PC — código 0811/);
  const totals=message.split('*RESUMO GERAL — QUANTIDADES FINAIS*')[1];
  assert.match(totals,/27 PC — código 0811/);
  assert.match(totals,/12 PC — código 3013/);
  assert.match(totals,/4 PC — código 3010/);
  assert.match(totals,/Total por unidade: 43 PC/);
  assert.doesNotMatch(message,/ATENÇÃO|AJUSTES NO/);
  const url=new URL(purchaseGroupUrl(draft));
  assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/');assert.equal(url.searchParams.get('phone'),null);assert.equal(url.searchParams.get('text'),message);
});

test('final edits and exclusions are disclosed without presenting reference kits as complete purchases',()=>{
  const parts=compositionParts(kits[0].composicao).map(parsePart),source=purchaseSource(kits[0],parts,3);
  const order=[{code:'0811',quantity:25,unit:'PC'}];
  const message=purchaseGroupMessage({date:'2026-12-17',order,sources:[source]});
  assert.match(message,/KITS DE REFERÊNCIA/);assert.match(message,/antes de lançar kits completos/);
  assert.match(message,/0811 \(PC\): de 18 para 25/);assert.match(message,/3013 \(PC\): de 12 para 0 — excluído/);
  const totals=message.split('*RESUMO GERAL — QUANTIDADES FINAIS*')[1];
  assert.match(totals,/25 PC — código 0811/);assert.doesNotMatch(totals,/3013/);
  assert.equal(purchaseMessage(order),'Fala, Tigrinho! Tudo bem?\n\nPreciso dessas peças:\n\n25 PC — código 0811\n\nConsegue separar pra gente? Valeu!');
  const partial=purchaseSource(kits[0],[parts[0]],2);
  assert.equal(partial.adjusted,true);
  const partialMessage=purchaseGroupMessage({date:'2026-12-17',order:addToOrder([],partial.parts,2),sources:[partial]});
  assert.match(partialMessage,/Composição ajustada para este pedido/);assert.doesNotMatch(partialMessage,/3013/);
});

test('draft snapshots survive catalog changes, merge identical kits and keep distinct units',()=>{
  const selected={...kits[0]};
  const source=purchaseSource(selected,compositionParts(selected.composicao).map(parsePart),2);
  selected.descricao='Nome alterado';selected.composicao='9999: 99 PC';
  const sources=[source,purchaseSource(kits[0],compositionParts(kits[0].composicao).map(parsePart),1),purchaseSource(null,[{code:'0811',quantity:1,unit:'PAR'}])];
  const order=sources.reduce((rows,entry)=>addToOrder(rows,entry.parts,entry.quantity),[]);
  const restored=restorePurchaseDraft(JSON.parse(JSON.stringify({version:2,date:'2026-12-17',order,sources,untracked:false})));
  const message=purchaseGroupMessage(restored);
  assert.match(message,/3 × KIT10051 — Kit L200/);assert.doesNotMatch(message,/Nome alterado|9999/);
  assert.match(message,/18 PC — código 0811/);assert.match(message,/1 PAR — código 0811/);
  assert.match(message,/Total por unidade: 1 PAR \+ 30 PC|Total por unidade: 30 PC \+ 1 PAR/);
  restored.sources[0].parts[0].quantity=999;
  assert.equal(source.parts[0].quantity,6);
});

test('old drafts retain supplier rows and explicitly lack kit tracking; invalid drafts and dates cannot generate messages',()=>{
  const old=[{code:'0811',quantity:8,unit:'PC'}],draft=restorePurchaseDraft(old,'2026-12-17');
  assert.deepEqual(draft.order,old);assert.equal(draft.untracked,true);
  const message=purchaseGroupMessage(draft);
  assert.match(message,/Rascunho antigo/);assert.match(message,/8 PC — código 0811/);assert.doesNotMatch(message,/KIT10051|Kit L200/);
  assert.equal(purchaseGroupMessage({...draft,date:'2026-02-30'}),'');
  assert.equal(purchaseGroupUrl({...draft,date:''}),'');
  assert.equal(purchaseGroupMessage({...draft,order:[{code:'0811',quantity:null,unit:'PC'}]}),'');
  assert.throws(()=>restorePurchaseDraft({...draft,sources:[{kind:'kit',quantity:-2,parts:old}]}));
  assert.equal(purchaseDate(new Date('2026-12-18T02:59:59Z')),'2026-12-17');
  assert.equal(purchaseDate(new Date('2026-12-18T03:00:00Z')),'2026-12-18');
});

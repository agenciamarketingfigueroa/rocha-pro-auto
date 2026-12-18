import test from 'node:test';
import assert from 'node:assert/strict';
import {costOfKit, pricesFor, quoteIndex, quoteLocation} from './custos.mjs';

const entry = (codigo,centavos,unidade='UN',data='2026-11-07') => ({codigo,centavos,unidade,data});
const prices = quoteIndex([entry('0001',100),entry('0001',125,'UN','2026-11-27'),
  entry('0001 PU',250),entry('0002',310),entry('0003',510,'KIT')]);

test('Multiplica quatro e duas peças pelas cotações mais recentes em centavos', () => {
  const kit=costOfKit('0001: 4 PC / 0002: 2 PC',prices);
  assert.equal(kit.complete,true);
  assert.deepEqual(kit.lines.map(l=>l.subtotal),[500,620]);
  assert.equal(kit.subtotal,1120);
  assert.deepEqual(pricesFor(prices,'1').map(q=>q.centavos),[125,100]);
});

test('Mantém PU, conjunto e outra marca separados e mostra pendências', () => {
  const kit=costOfKit('0001 PU: 2 peças / 0003: 1 PC / PN0001: 1 PC / 0002: 02 / 9999: 2 PC',prices);
  assert.equal(kit.complete,false);
  assert.equal(kit.pending,4);
  assert.equal(kit.subtotal,500);
  assert.equal(kit.lines[1].subtotal,null);
  assert.equal(kit.lines[2].quote,null);
  assert.equal(kit.lines[3].quote.centavos,310);
  assert.equal(costOfKit('0003: 2 KIT',prices).subtotal,1020);
  assert.equal(costOfKit('0001 (PU): 1 PC',prices).complete,false);
  assert.equal(costOfKit('0001: 0 PC',prices).complete,false);
  assert.equal(costOfKit('',prices).complete,false);
});

test('A identificação do fornecedor após a unidade mantém a variante e a quantidade', () => {
  const kit = costOfKit('0001 PU: 04PC / 0002: 02 PC (BORRACHAS ROCHA)', prices);
  assert.equal(kit.complete, true);
  assert.equal(kit.subtotal, 1620);
  assert.equal(costOfKit('0002: 02 PC (JOÃO)', prices).complete, false);
});

test('Nova cotação em PDF atualiza o custo, preserva o histórico e não confunde sufixos',()=>{
  const old={...entry('0012 A',900,'UN','2026-10-01'),documento:'SYNTH-OLD',foto:3};
  const current={...entry('0012 A',800,'UN','2026-12-01'),documento:'SYNTH-NEW',pagina:1};
  const history=quoteIndex([old,current,entry('0012',700)]);
  assert.equal(pricesFor(history,'0012A')[0].documento,'SYNTH-NEW');
  assert.deepEqual(pricesFor(history,'0012 A').map(row=>row.centavos),[800,900]);
  assert.equal(pricesFor(history,'0012')[0].centavos,700);
  assert.equal(costOfKit('0012 A: 2 PC',history).subtotal,1600);
  assert.equal(quoteLocation(current),'Página 1');
  assert.equal(quoteLocation(old),'Foto 3');
  assert.equal(quoteLocation(entry('0012',700)),'Origem não informada');
});

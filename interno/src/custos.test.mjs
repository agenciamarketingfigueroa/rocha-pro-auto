import test from 'node:test';
import assert from 'node:assert/strict';
import {costOfKit, pricesFor, quoteIndex} from './custos.mjs';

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

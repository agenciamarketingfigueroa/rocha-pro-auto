import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSheetSales} from './sheets-sales.mjs';
const date='2026-12-15T20:00:00Z';
const row=['15/12/2026 12:30','00090071992547409931','SKU-DEMO','Kit fictício','Entregue','2','R$ 1.200,10','R$ 100,05','R$ 50,00','R$ 1.100,05','R$ 1.050,05','Sim','item-01'];
test('adapta planilha sem arredondar pedido, valores ou assumir custos ausentes',()=>{
  const batch=normalizeSheetSales([row],date);assert.equal(batch.rows[0].order_id,row[1]);assert.equal(batch.rows[0].net,'1050.05');assert.equal(batch.rows[0].sold_at_local,'2026-12-15T12:30:00');
  const missing=[...row];missing[7]='';missing[8]='';missing[9]='';missing[10]='';assert.equal(normalizeSheetSales([missing],date).rows[0].net,null);
});
test('rejeita status não mapeado, inclusão inconsistente, divergência e IDs numéricos',()=>{
  for(const [index,value] of [[4,'Desconhecido'],[11,'Não'],[9,'R$ 1,00'],[1,9007199254740992]]) {const bad=[...row];bad[index]=value;assert.throws(()=>normalizeSheetSales([bad],date));}
  const returned=[...row];returned[4]='Devolução com reembolso';returned[11]='Não';assert.equal(normalizeSheetSales([returned],date).rows[0].status,'returned');
});
test('aceita UF opcional sem inventar destino para arquivos antigos',()=>{
  const old=normalizeSheetSales([row],date).rows[0];assert.equal(Object.hasOwn(old,'destination_state'),false);
  const withUf=normalizeSheetSales([[...row,'rj']],date).rows[0];assert.equal(withUf.destination_state,'RJ');
  const blank=normalizeSheetSales([[...row,'']],date).rows[0];assert.equal(blank.destination_state,null);
  assert.throws(()=>normalizeSheetSales([[...row,'XX']],date),/UF/);
});

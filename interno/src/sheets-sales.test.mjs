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

test('preserva líquido negativo com o sinal antes ou depois do símbolo monetário',()=>{
  const negative=[...row];negative[6]='R$ 0,00';negative[7]='R$ 0,00';negative[8]='R$ 48,84';negative[9]='R$ 0,00';
  for(const net of ['-R$ 48,84','R$ -48,84']) {
    negative[10]=net;assert.equal(normalizeSheetSales([negative],date).rows[0].net,'-48.84');
  }
  negative[10]='-R$ -48,84';assert.throws(()=>normalizeSheetSales([negative],date),/MONEY_FORMAT/);
});

test('preserva o bruto original e o saldo pós-reembolso sem incluir estornos nas vendas',()=>{
  const reversed=[...row];reversed[4]='Devolução com reembolso';reversed[6]='R$ 59,90';reversed[7]='R$ 0,00';reversed[8]='R$ 48,84';reversed[9]='';reversed[10]='-R$ 48,84';reversed[11]='Não';
  const result=normalizeSheetSales([reversed],date).rows[0];
  assert.equal(result.gross,'59.90');assert.equal(result.net,'-48.84');assert.equal(result.status,'returned');
  reversed[10]='';assert.equal(normalizeSheetSales([reversed],date).rows[0].net,null);
});

test('envio agendado conta como venda somente com data reconhecida e inclusão confirmada',()=>{
  const scheduled=[...row];
  for(const status of ['Para enviar no dia 4 de janeiro','Para enviar no dia 7 de janeiro','Para enviar no dia 31 de março']) {
    scheduled[4]=status;
    assert.equal(normalizeSheetSales([scheduled],date).rows[0].status,'paid');
  }
  scheduled[11]='Não';
  assert.throws(()=>normalizeSheetSales([scheduled],date),/STATUS_REVIEW/);
  scheduled[11]='Sim';
  scheduled[4]='Para enviar no dia 7 de janeiro - cancelada';
  assert.throws(()=>normalizeSheetSales([scheduled],date),/STATUS_REVIEW/);
});

test('pedido pronto para emitir NF-e exige inclusão confirmada e não bloqueia vendas posteriores',()=>{
  const invoice=[...row];invoice[4]='Pronta para emitir NF-e da venda';
  const later=[...row];later[0]='25/12/2026 13:54';later[1]='00090071992547409932';later[12]='item-02';later[4]='Para enviar no dia 29 de dezembro';
  const batch=normalizeSheetSales([invoice,later],date);
  assert.equal(batch.rows.length,2);
  assert.ok(batch.rows.every(record=>record.status==='paid'));
  invoice[11]='Não';
  assert.throws(()=>normalizeSheetSales([invoice,later],date),/STATUS_REVIEW/);
  invoice[11]='Sim';invoice[4]='Pronta para emitir NF-e da venda - cancelada';
  assert.throws(()=>normalizeSheetSales([invoice,later],date),/STATUS_REVIEW/);
});

test('envio amanhã exige inclusão confirmada e permite importar os pedidos seguintes',()=>{
  const tomorrow=[...row];
  tomorrow[4]='Para enviar amanhã';
  const later=[...row];
  later[0]='27/12/2026 22:21';
  later[1]='00090071992547409933';
  later[4]='Para enviar no dia 30 de dezembro';
  assert.deepEqual(normalizeSheetSales([tomorrow,later],date).rows.map(sale=>sale.status),['paid','paid']);
  tomorrow[11]='Não';
  assert.throws(()=>normalizeSheetSales([tomorrow,later],date),/STATUS_REVIEW/);
});

test('etiqueta impressa confirma venda somente com Sim, mantendo todos os valores originais',()=>{
  const printed=[...row];printed[4]='Etiqueta impressa';
  const result=normalizeSheetSales([printed],date).rows[0];
  assert.deepEqual([result.status,result.gross,result.fee,result.seller_shipping,result.net],['paid','1200.10','100.05','50.00','1050.05']);
  printed[11]='Não';assert.throws(()=>normalizeSheetSales([printed],date),/STATUS_REVIEW/);
  printed[4]='Etiqueta impressa cancelada';printed[11]='Sim';
  assert.throws(()=>normalizeSheetSales([printed],date),/STATUS_REVIEW/);
});

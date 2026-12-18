import test from 'node:test';
import assert from 'node:assert/strict';
import {extractSheetRows} from '../../scripts/extract_sheet_xlsx.mjs';
import {normalizeSheetSales} from './sheets-sales.mjs';
test('extração aceita texto e centavos exatos e recusa ID numérico',()=>{
  const headers=['Data e hora','Pedido ML','SKU','Produto','Situação no ML','Qtd.','Bruto','Tarifa ML','Frete','Após tarifas','Líquido ML','Conta no total?','ID estável da linha'];
  const values=[...headers,'00090071992547409931','KIT-X','Kit fictício','Entregue','Sim','linha-01'];
  const shared='<sst>'+values.map(v=>`<si><t>${v}</t></si>`).join('')+'</sst>';
  const header=Array.from('BCDEFGHIJKLMN',(c,i)=>`<c r="${c}5" t="s"><v>${i}</v></c>`).join('');
  const cells=['<c r="B6"><v>46371.5</v></c>','<c r="C6" t="s"><v>13</v></c>','<c r="D6" t="s"><v>14</v></c>','<c r="E6" t="s"><v>15</v></c>','<c r="F6" t="s"><v>16</v></c>','<c r="G6"><v>1.0</v></c>','<c r="H6"><v>12.50</v></c>','<c r="I6"><v>1</v></c>','<c r="J6"><v>0.5</v></c>','<c r="K6"><v>11.5</v></c>','<c r="L6"><v>11</v></c>','<c r="M6" t="s"><v>17</v></c>','<c r="N6" t="s"><v>18</v></c>'].join('');
  const xml=`<worksheet><row r="5">${header}</row><row r="6">${cells}</row></worksheet>`;
  const rows=extractSheetRows(shared,xml);const result=normalizeSheetSales(rows,'2026-12-15T20:00:00Z');assert.equal(result.rows[0].order_id,values[13]);assert.equal(result.rows[0].net,'11.00');
  assert.throws(()=>extractSheetRows(shared,xml.replace('t="s"><v>13</v>','><v>13</v>')),/ID_NAO_TEXTO/);
  assert.throws(()=>extractSheetRows(shared,xml.replace('t="s"><v>13</v>','t="str"><v>13</v>')),/ID_NAO_TEXTO/);
  const withUfShared=shared.replace('</sst>','<si><t>UF de destino</t></si><si><t>SP</t></si></sst>');
  const withUfXml=xml.replace('</row><row r="6">','<c r="O5" t="s"><v>19</v></c></row><row r="6">').replace('</row></worksheet>','<c r="O6" t="s"><v>20</v></c></row></worksheet>');
  assert.equal(normalizeSheetSales(extractSheetRows(withUfShared,withUfXml),'2026-12-15T20:00:00Z').rows[0].destination_state,'SP');
  assert.throws(()=>extractSheetRows(withUfShared,withUfXml.replace('<c r="O5" t="s"><v>19</v></c>','')),/CABECALHO_UF/);
});

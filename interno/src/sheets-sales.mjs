import {normalizeBatch} from './sales-import.mjs';

// B:N (optional UF in O) on the private sheet, starting at row 6.
// Input is formatted text only.
// Explicit statuses and inclusion flags prevent a newly introduced state from
// silently changing sales totals.
const states = new Map([
  ['Para enviar',['paid','Sim']], ['A caminho',['paid','Sim']], ['Entregue',['paid','Sim']],
  ['Pronta para emitir NF-e da venda',['paid','Sim']], ['Para enviar amanhã',['paid','Sim']], ['Etiqueta impressa',['paid','Sim']],
  ['Cancelada pelo comprador',['cancelled','Não']], ['Devolução com reembolso',['returned','Não']],
  ['Reclamação encerrada com reembolso',['refunded','Não']],
]);

function money(value) {
  if(value===undefined||value===null||value==='')return '';
  if(typeof value!=='string')throw new Error('MONEY_TEXT');
  const m=value.trim().replace(/^-\s*R\$\s*/, 'R$ -').match(/^R\$\s*(-?(?:\d{1,3}(?:\.\d{3})+|\d+)),(\d{2})$/);
  if(!m)throw new Error('MONEY_FORMAT');
  return `${m[1].replaceAll('.','')}.${m[2]}`;
}
function localDate(value) {
  if(typeof value!=='string')throw new Error('DATE_FORMAT');
  const m=value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if(!m)throw new Error('DATE_FORMAT');
  return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}T${m[4].padStart(2,'0')}:${m[5]}:${m[6]||'00'}`;
}
export function normalizeSheetSales(values,observedAt) {
  if(!Array.isArray(values))throw new Error('ROWS');
  const records=values.filter(row=>Array.isArray(row)&&row.some(v=>v!==null&&v!==undefined&&v!=='')).map(row=>{
    const [date,order,sku,product,status,quantity,gross,fee,shipping,afterFees,net,included,line,uf]=row;
    const scheduledShipping = /^Para enviar no dia (?:0?[1-9]|[12][0-9]|3[01]) de (?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)$/;
    const mapping=states.get(scheduledShipping.test(status) ? 'Para enviar' : status);
    if(!mapping||included!==mapping[1])throw new Error('STATUS_REVIEW');
    // Orders and line IDs must have been verified as text in Sheets cell metadata.
    if(typeof order!=='string'||typeof line!=='string')throw new Error('ID_TEXT');
    const a=money(afterFees),g=money(gross),f=money(fee),s=money(shipping),n=money(net);
    const cents=x=>BigInt(x.replace('.',''));
    if(a && g && f && cents(a)!==cents(g)-cents(f))throw new Error('AFTER_FEES_MISMATCH');
    return {sold_at_local:localDate(date),order_id:order,line_id:line,sku,product,quantity:String(quantity??''),status:mapping[0],gross:g,fee:f,seller_shipping:s,net:n,...(row.length>13?{destination_state:uf}: {})};
  });
  return normalizeBatch(records,{source:'spreadsheet',observedAt});
}

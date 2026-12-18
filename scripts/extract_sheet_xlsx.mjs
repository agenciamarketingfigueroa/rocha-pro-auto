// Extracts only the buyer-free Pedidos columns from a private XLSX snapshot.
// Usage: node scripts/extract_sheet_xlsx.mjs PRIVATE_XLSX PRIVATE_JSON
import {execFileSync} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

function textXml(value) {
  return value.replace(/&#x([0-9a-f]+);|&#(\d+);|&(amp|lt|gt|quot|apos);/gi,(_,hex,dec,named)=>hex?String.fromCodePoint(parseInt(hex,16)):dec?String.fromCodePoint(Number(dec)):({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[named.toLowerCase()]);
}
const attr=(tag,name)=>tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
function decimal(raw) {
  const m=raw.match(/^(-?\d+)(?:\.(\d{1,2}))?$/);
  if(!m)throw new Error('VALOR_NAO_EXATO');
  return `R$ ${m[1]},${(m[2]||'').padEnd(2,'0')}`;
}
function dateSerial(raw) {
  if(!/^\d+(?:\.\d+)?$/.test(raw))throw new Error('DATA');
  const d=new Date(Date.UTC(1899,11,30)+Math.round(Number(raw)*86400000));
  if(!Number.isFinite(d.getTime()))throw new Error('DATA');
  return `${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}/${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2,'0')}:${String(d.getUTCMinutes()).padStart(2,'0')}:${String(d.getUTCSeconds()).padStart(2,'0')}`;
}
export function extractSheetRows(sharedXml,sheetXml) {
  const shared=Array.from(sharedXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g),m=>Array.from(m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g),v=>textXml(v[1])).join(''));
  if(!shared.length)throw new Error('SHARED_STRINGS');
  const rows=[];let headers;
  for(const r of sheetXml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const rowNum=Number(attr(r[1],'r'));if(!Number.isInteger(rowNum)||rowNum<5)continue;
    const mapped={};
    for(const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col=attr(c[1],'r')?.replace(/\d/g,'');if(!'BCDEFGHIJKLMNO'.includes(col||'')||!col)continue;
      const raw=c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1];if(raw===undefined||raw==='')continue;
      const type=attr(c[1],'t')||'';let value;
      if(type==='s') {if(!/^\d+$/.test(raw)||Number(raw)>=shared.length)throw new Error('SHARED_INDEX');value=shared[Number(raw)];}
      else if(type==='str') {if(col==='C'||col==='N')throw new Error('ID_NAO_TEXTO');value=textXml(raw);}
      else if(type==='') {if(col==='C'||col==='N')throw new Error('ID_NAO_TEXTO');value=col==='B'?dateSerial(raw):'HIJKL'.includes(col)?decimal(raw):col==='G'&&/^\d+\.0+$/.test(raw)?raw.split('.')[0]:raw;}
      else throw new Error('CELL_TYPE');
      mapped[col]=value;
    }
    if(rowNum===5){headers=mapped;continue;}
    if(!mapped.C&&!mapped.N)continue;
    if(mapped.O && headers?.O!=='UF de destino')throw new Error('CABECALHO_UF');
    rows.push(Array.from(headers?.O==='UF de destino'?'BCDEFGHIJKLMNO':'BCDEFGHIJKLMN',col=>mapped[col]??''));
  }
  const expected={B:'Data e hora',C:'Pedido ML',D:'SKU',E:'Produto',F:'Situação no ML',G:'Qtd.',H:'Bruto',I:'Tarifa ML',J:'Frete',K:'Após tarifas',L:'Líquido ML',M:'Conta no total?',N:'ID estável da linha'};
  if(!headers||Object.entries(expected).some(([col,value])=>headers[col]!==value))throw new Error('CABECALHO');
  if(headers.O && headers.O!=='UF de destino')throw new Error('CABECALHO_UF');
  if(!rows.length)throw new Error('SEM_LINHAS');return rows;
}
export async function extractWorkbook(input,output) {
  const read=entry=>execFileSync('tar.exe',['-xOf',input,entry],{encoding:'utf8',maxBuffer:10_000_000,windowsHide:true});
  const workbook=read('xl/workbook.xml');
  const names=Array.from(workbook.matchAll(/<sheet\b([^>]*?)\/?\s*>/g),m=>textXml(attr(m[1],'name')||''));
  if(names[2]!=='Pedidos')throw new Error('ABA');
  const rows=extractSheetRows(read('xl/sharedStrings.xml'),read('xl/worksheets/sheet3.xml'));
  await writeFile(output,JSON.stringify(rows),{encoding:'utf8',flag:'wx'});return rows.length;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){try{if(process.argv.length!==4)throw Error('ARGS');console.log(`Extração privada concluída: ${await extractWorkbook(process.argv[2],process.argv[3])} linhas.`)}catch{console.error('Extração privada interrompida: revise o formato da planilha. Nenhum dado foi exibido.');process.exitCode=1;}}

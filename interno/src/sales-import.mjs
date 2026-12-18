// Canonical, buyer-free CSV contract. All input cells remain text.
export const salesColumns = ['sold_at_local','order_id','line_id','sku','product','quantity','status','gross','fee','seller_shipping','net'];
const states = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));

export function destinationState(value) {
  if(value===null || value===undefined || value==='') return null;
  if(typeof value!=='string' || !states.has(value.trim().toUpperCase())) throw new Error('UF');
  return value.trim().toUpperCase();
}

export function decimalMoney(value) {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value !== 'string' || !/^-?\d{1,12}(?:[.,]\d{1,2})?$/.test(value.trim())) throw new Error('MONEY');
  const [whole,fraction=''] = value.trim().replace(',','.').split('.');
  return `${whole}.${fraction.padEnd(2,'0')}`;
}

export function parseCsv(text) {
  if (typeof text !== 'string' || text.length > 10_000_000) throw new Error('CSV_SIZE');
  const rows=[];let row=[],cell='',quoted=false,closed=false;
  const delimiter=text.split(/\r?\n/,1)[0].includes(';')?';':',';
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++) {
    const c=text[i];
    if(quoted) {if(c==='"') {if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
    if(c==='"') {if(cell || closed)throw new Error('CSV_QUOTE');quoted=true;continue;}
    if(c===delimiter || c==='\n' || c==='\r') {
      row.push(cell);cell='';closed=false;
      if(c!==delimiter) {if(c==='\r'&&text[i+1]==='\n')i++;if(row.some(v=>v!==''))rows.push(row);row=[];}
    } else {if(closed)throw new Error('CSV_QUOTE');cell+=c;}
  }
  if(quoted)throw new Error('CSV_QUOTE');
  if(cell || row.length || closed){row.push(cell);if(row.some(v=>v!==''))rows.push(row);}
  if(!rows.length)throw new Error('CSV_EMPTY');
  const header=rows.shift();
  if(![salesColumns.length,salesColumns.length+1].includes(header.length) || new Set(header).size!==header.length || salesColumns.some(name=>!header.includes(name)) || header.some(name=>!salesColumns.includes(name)&&name!=='destination_state'))throw new Error('CSV_COLUMNS');
  return rows.map(cells=>{if(cells.length!==header.length)throw new Error('CSV_COLUMNS');return Object.fromEntries(header.map((name,i)=>[name,cells[i]]));});
}

export function normalizeBatch(records, {source='spreadsheet',observedAt}={}) {
  if (!/^[a-z][a-z0-9_-]{0,39}$/.test(source) || typeof observedAt!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(observedAt) || !Number.isFinite(Date.parse(observedAt)) || new Date(observedAt).toISOString()!==observedAt.replace(/Z$/,observedAt.includes('.')?'Z':'.000Z')) throw new Error('BATCH_METADATA');
  if(!Array.isArray(records) || !records.length || records.length>5000)throw new Error('BATCH_SIZE');
  const seen=new Set();
  const rows=records.map((record,index)=>{
    try {
      if(Object.keys(record).some(key=>!salesColumns.includes(key)&&key!=='destination_state'))throw new Error('COLUMNS');
      const row={};
      for(const key of ['order_id','line_id','sku','product']) {
        if(typeof record[key]!=='string' || !record[key].trim() || record[key].length>300 || /[\x00-\x1f]/.test(record[key]))throw new Error('TEXT');
        row[key]=record[key].trim();
      }
      if(/^[+-]?\d+(?:[.,]\d+)?[eE][+-]?\d+$/.test(row.order_id) || /^\d+[.,]\d+$/.test(row.order_id))throw new Error('ID_TEXT');
      const local=record.sold_at_local;
      if(typeof local!=='string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2})?$/.test(local))throw new Error('DATE');
      const full=local.length===10?local+'T00:00:00':local;
      if(!Number.isFinite(Date.parse(full+'Z')) || new Date(full+'Z').toISOString().slice(0,19)!==full)throw new Error('DATE');
      row.sold_at_local=full;
      if(!/^[1-9]\d{0,5}$/.test(record.quantity))throw new Error('QUANTITY');
      row.quantity=Number(record.quantity);
      if(!['paid','cancelled','returned','refunded','pending'].includes(record.status))throw new Error('STATUS');
      row.status=record.status;
      if(Object.hasOwn(record,'destination_state')) row.destination_state=destinationState(record.destination_state);
      for(const key of ['gross','fee','seller_shipping','net'])row[key]=decimalMoney(record[key]);
      for(const key of ['gross','fee','seller_shipping'])if(row[key]?.startsWith('-'))throw new Error('NEGATIVE');
      // Reversals retain the original gross and the observed post-refund balance.
      // An unknown reversal balance must not be derived from the original sale.
      if(!['cancelled','returned','refunded'].includes(row.status)&&row.gross!==null&&row.fee!==null&&row.seller_shipping!==null) {
        const cents=v=>BigInt(v.replace('.',''));
        const expected=cents(row.gross)-cents(row.fee)-cents(row.seller_shipping);
        if(row.net!==null&&cents(row.net)!==expected)throw new Error('NET_MISMATCH');
        if(row.net===null) {const sign=expected<0n?'-':'';const abs=expected<0n?-expected:expected;row.net=`${sign}${abs/100n}.${String(abs%100n).padStart(2,'0')}`;}
      }
      if(row.net!==null)decimalMoney(row.net); // Derived values must fit numeric(14,2), too.
      const key=JSON.stringify([row.order_id,row.line_id]);
      if(seen.has(key))throw new Error('DUPLICATE_LINE');seen.add(key);
      return row;
    }catch(error){throw new Error(`Linha ${index+2}: ${error.message}`);}
  });
  rows.sort((a,b)=>JSON.stringify([a.order_id,a.line_id]).localeCompare(JSON.stringify([b.order_id,b.line_id]),'en'));
  return {version:1,source,observed_at:new Date(observedAt).toISOString(),rows};
}

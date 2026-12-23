// Shared calculation rules. Money remains in BRL; unavailable data stays null.
export function dayInSaoPaulo(value = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
  const part = name => parts.find(p => p.type === name).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function shiftDay(day, offset) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0,10);
}

export function periodRange(days, end = dayInSaoPaulo()) {
  if(Number(days)===-1) {const yesterday=shiftDay(end,-1);return {start:yesterday,end:yesterday};}
  if (![1,7,14,30].includes(Number(days))) throw new Error('Período inválido.');
  return {start:shiftDay(end,1-Number(days)),end};
}

export function salesReportRange(days,data={}) {
  const end=data.end||dayInSaoPaulo();
  const first=(data.orders||[]).reduce((min,row)=>row.day<min?row.day:min,end);
  const range=Number(days)===0?{start:data.operationStart||first,end}:periodRange(days,end);
  const duration=Math.round((Date.parse(range.end)-Date.parse(range.start))/86400000)+1;
  return {...range,duration,comparisonStart:Number(days)===0?null:shiftDay(range.start,-duration),comparisonEnd:Number(days)===0?null:shiftDay(range.start,-1)};
}

export function salesPreviousSummary(orders,range,exact=false) {
  return range.comparisonStart?salesSummary(orders,range.comparisonStart,range.comparisonEnd,exact):{gross:null,orders:null,units:null,ticket:null,net:null,fee:null,sellerShipping:null};
}

export function salesSummary(orders, start, end, exact=false) {
  const selected = orders.filter(o => o.day >= start && o.day <= end && o.currency === 'BRL');
  const paid = selected.filter(o => o.status === 'paid');
  if (exact || orders.some(o=>Object.hasOwn(o,'fee'))) {
    const gross=exactMoneySum(paid.map(o=>o.gross));
    const count=new Set(paid.map(o=>o.id)).size;
    const refunded=selected.filter(o=>o.status==='returned' || o.status==='refunded');
    return {gross,fee:exactMoneySum(paid.map(o=>o.fee)),sellerShipping:exactMoneySum(paid.map(o=>o.sellerShipping)),net:exactMoneySum(paid.map(o=>o.net)),
      refundGross:exactMoneySum(refunded.map(o=>o.gross)),refundOrders:new Set(refunded.map(o=>o.id)).size,
      orders:count,units:paid.reduce((sum,o)=>sum+o.items.reduce((n,i)=>n+i.quantity,0),0),
      ticket:gross===null||!count?null:centsDecimal((BigInt(gross.replace('.',''))+BigInt(Math.floor(count/2)))/BigInt(count)),
      cancelled:new Set(selected.filter(o=>['cancelled','returned','refunded'].includes(o.status)).map(o=>o.id)).size};
  }
  const gross = paid.reduce((sum,o) => sum + o.gross,0);
  return {
    gross, orders:paid.length, units:paid.reduce((sum,o) => sum + o.items.reduce((n,i) => n+i.quantity,0),0),
    ticket:paid.length ? gross / paid.length : null,
    cancelled:selected.filter(o => o.status === 'cancelled').length,
  };
}

export function percentChange(current, previous) {
  if(typeof current==='string')current=Number(current);
  if(typeof previous==='string')previous=Number(previous);
  return Number.isFinite(current) && Number.isFinite(previous) && previous > 0 ? (current-previous)/previous*100 : null;
}

export function productRanking(orders, start, end) {
  const products = new Map();
  for (const order of orders) {
    if (order.status !== 'paid' || order.currency !== 'BRL' || order.day < start || order.day > end) continue;
    for (const item of order.items) {
      // Keep listing/variation identities separate: equal SKUs do not prove shared stock.
      const key = `${item.id}:${item.variation ?? ''}`;
      const row = products.get(key) || {key,id:item.id,sku:item.sku,title:item.title,units:0,gross:0,...(Object.hasOwn(item,'gross')?{net:'0.00'}:{})};
      row.units += item.quantity;
      row.gross = Object.hasOwn(item,'gross') ? exactMoneySum([row.gross===0?'0.00':row.gross,item.gross]) : row.gross + item.quantity * item.unitPrice;
      if(Object.hasOwn(item,'gross'))row.net=exactMoneySum([row.net,order.items.length===1?order.net:null]);
      products.set(key,row);
    }
  }
  return [...products.values()].sort((a,b) => {
    if(a.units!==b.units)return b.units-a.units;
    if(a.gross===null || b.gross===null)return a.gross===b.gross?0:a.gross===null?1:-1;
    if(typeof a.gross==='string' && typeof b.gross==='string') {
      const diff=BigInt(b.gross.replace('.',''))-BigInt(a.gross.replace('.',''));
      return diff>0n?1:diff<0n?-1:0;
    }
    return b.gross-a.gross;
  });
}

export function tvStockState(quantity) {
  return quantity===null||quantity===undefined?'unknown':quantity===0?'zero':quantity<=2?'low':'ok';
}

export function tvStockForSku(stock,sku) {
  if(!Array.isArray(stock)||!sku)return null;
  const matches=stock.filter(row=>row.sku===sku && !['closed','deleted'].includes(row.status));
  const balances=new Set(matches.map(row=>row.quantity??null));
  return matches.length&&balances.size===1?[...balances][0]:null;
}

// The user confirmed that an exact KIT code represents one physical stock pool.
// Ads repeat that balance; never sum them. Conflicting/missing balances stay unknown.
export function kitProductRanking(orders,start,end) {
  return productRanking(orders.map(order=>({...order,items:order.items.map(item=>({...item,id:String(item.sku||item.id).trim().toUpperCase(),variation:null}))})),start,end);
}

export function kitStockBalances(stock) {
  const kits=new Map();
  for(const row of stock) {
    if(['closed','deleted'].includes(row.status))continue;
    const sku=String(row.sku||row.id).trim().toUpperCase();
    const group=kits.get(sku)||[];group.push(row);kits.set(sku,group);
  }
  return [...kits].map(([sku,items])=>{
    const balances=new Set(items.map(row=>row.quantity??null));
    const quantity=balances.size===1?[...balances][0]:null;
    return {sku,items,quantity,balanceConflict:balances.size>1};
  });
}

export function kitInventoryRows(stock,orders,end,minimum=2) {
  const start=shiftDay(end,-29),ranking=kitProductRanking(orders,start,end);
  const sales=new Map(ranking.map(row=>[row.sku?.trim().toUpperCase()||row.id,row]));
  const champions=new Set(ranking.filter(row=>row.units>0).slice(0,12).map(row=>row.sku?.trim().toUpperCase()||row.id));
  return kitStockBalances(stock).map(({sku,items,quantity,balanceConflict})=>{
    const sold=sales.get(sku)?.units||0;
    const state=quantity===null?'unknown':quantity===0?'zero':quantity<=minimum?'low':'ok';
    const champion=champions.has(sku);
    return {...items[0],key:`kit:${sku}`,id:sku,variation:null,sku,quantity,listingCount:items.length,
      balanceConflict,sold,champion,priority:champion&&['zero','low'].includes(state),state,
      coverage:quantity===null||!sold?null:quantity/(sold/30)};
  }).sort((a,b)=>Number(b.priority)-Number(a.priority)||({zero:0,low:1,unknown:2,ok:3}[a.state]-{zero:0,low:1,unknown:2,ok:3}[b.state])||b.sold-a.sold||a.sku.localeCompare(b.sku));
}

export function kitNeedsTvRestock(row) {
  return row.quantity===0||row.quantity===1&&row.champion;
}

export function centsDecimal(cents) {
  const sign=cents<0n?'-':'';
  const abs=cents<0n?-cents:cents;
  return `${sign}${abs/100n}.${String(abs%100n).padStart(2,'0')}`;
}

export function exactMoneySum(values) {
  if(values.some(v=>v===null||v===undefined))return null;
  return centsDecimal(values.reduce((sum,v)=>sum+BigInt(v.replace('.','')),0n));
}

export function formatSalesMoney(value) {
  if(value===null||value===undefined)return '—';
  if(typeof value==='number')return value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const [whole,fraction]=value.split('.');
  const negative=whole.startsWith('-');
  return `${negative?'-':''}R$ ${BigInt(negative?whole.slice(1):whole).toLocaleString('pt-BR')},${fraction}`;
}

export function inventoryRows(stock, orders, end, minimum = 3) {
  const start = shiftDay(end,-29);
  const ranking = new Map(productRanking(orders,start,end).map(r => [r.key,r]));
  return stock.filter(item => !['closed','deleted'].includes(item.status)).map(item => {
    const sold = ranking.get(item.key)?.units || 0;
    const coverage = item.quantity === null ? null : sold > 0 ? item.quantity/(sold/30) : null;
    const state = item.quantity === null ? 'unknown' : item.quantity === 0 ? 'zero' : item.quantity <= minimum || (coverage !== null && coverage <= 7) ? 'low' : 'ok';
    return {...item,sold,coverage,state};
  }).sort((a,b) => ({zero:0,low:1,unknown:2,ok:3}[a.state]-{zero:0,low:1,unknown:2,ok:3}[b.state]) || b.sold-a.sold || a.title.localeCompare(b.title,'pt-BR'));
}

export function dailySales(orders, start, end, exact=false) {
  const rows = [];
  for (let day = start; day <= end; day = shiftDay(day,1)) {
    rows.push({day,...salesSummary(orders,day,day,exact)});
  }
  return rows;
}

export function demoSales(end = dayInSaoPaulo(), privateSales=false) {
  const products = [
    {id:'DEMO-TR4',sku:'DEMO-001',title:'Kit de buchas · Pajero TR4',quantity:0},
    {id:'DEMO-HILUX',sku:'DEMO-002',title:'Kit de suspensão · Hilux',quantity:2},
    {id:'DEMO-TROLLER',sku:'DEMO-003',title:'Kit traseiro · Troller',quantity:18},
    {id:'DEMO-FRONTIER',sku:'DEMO-004',title:'Bieletas · Frontier',quantity:3},
    {id:'DEMO-L200',sku:'DEMO-005',title:'Kit de buchas · L200',quantity:24},
    {id:'DEMO-RANGER',sku:'DEMO-006',title:'Kit de suspensão · Ranger',quantity:0},
  ];
  const orders = [];
  const demoStates = ['SP','SP','SP','MG','MG','RJ','PR','SC','BA','GO','ES','RS'];
  for (let d=0;d<60;d++) {
    const count = 3 + (d*7%9) + (d < 30 ? 2 : 0);
    for(let n=0;n<count;n++) {
      const product = products[(d+n*2)%products.length];
      const quantity = n%4===0 ? 2 : 1;
      const unitPrice = 95 + (d+n)%8*23;
      orders.push({id:`DEMO-${d}-${n}`,day:shiftDay(end,-d),destinationState:demoStates[(d+n)%demoStates.length],currency:'BRL',status:n===5 && d%4===0?'cancelled':'paid',gross:quantity*unitPrice,items:[{...product,quantity,unitPrice}]});
    }
  }
  if(privateSales)for(const order of orders) {
    const gross=BigInt(order.gross)*100n;
    order.gross=centsDecimal(gross);order.fee=centsDecimal(gross*12n/100n);order.sellerShipping='10.00';order.net=centsDecimal(gross-gross*12n/100n-1000n);
    order.items=order.items.map(item=>({...item,gross:order.gross}));
  }
  return {mode:'demo',...(privateSales?{source:'supabase',stockAsOf:new Date().toISOString()}:{}),account:'RochaPro · demonstração',asOf:new Date().toISOString(),start:shiftDay(end,-59),end,orders,stock:products.map(p=>({...p,key:`${p.id}:`,status:'active',...(privateSales?{components:[{code:'DEMO-PECA',name:'Peça fictícia',quantity:2}]}:{})})),scope:{name:'Somente produtos RochaPro',includedStock:products.length,excludedStock:0,excludedLines:0},financial:privateSales||null};
}

export function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"','""')}"`;
}

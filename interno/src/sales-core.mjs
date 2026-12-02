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
  if (![1,7,14,30].includes(Number(days))) throw new Error('Período inválido.');
  return {start:shiftDay(end,1-Number(days)),end};
}

export function salesSummary(orders, start, end) {
  const selected = orders.filter(o => o.day >= start && o.day <= end && o.currency === 'BRL');
  const paid = selected.filter(o => o.status === 'paid');
  const gross = paid.reduce((sum,o) => sum + o.gross,0);
  return {
    gross, orders:paid.length, units:paid.reduce((sum,o) => sum + o.items.reduce((n,i) => n+i.quantity,0),0),
    ticket:paid.length ? gross / paid.length : null,
    cancelled:selected.filter(o => o.status === 'cancelled').length,
  };
}

export function percentChange(current, previous) {
  return Number.isFinite(current) && Number.isFinite(previous) && previous > 0 ? (current-previous)/previous*100 : null;
}

export function productRanking(orders, start, end) {
  const products = new Map();
  for (const order of orders) {
    if (order.status !== 'paid' || order.currency !== 'BRL' || order.day < start || order.day > end) continue;
    for (const item of order.items) {
      // Keep listing/variation identities separate: equal SKUs do not prove shared stock.
      const key = `${item.id}:${item.variation ?? ''}`;
      const row = products.get(key) || {key,id:item.id,sku:item.sku,title:item.title,units:0,gross:0};
      row.units += item.quantity;
      row.gross += item.quantity * item.unitPrice;
      products.set(key,row);
    }
  }
  return [...products.values()].sort((a,b) => b.units-a.units || b.gross-a.gross);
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

export function dailySales(orders, start, end) {
  const rows = [];
  for (let day = start; day <= end; day = shiftDay(day,1)) {
    rows.push({day,...salesSummary(orders,day,day)});
  }
  return rows;
}

export function demoSales(end = dayInSaoPaulo()) {
  const products = [
    {id:'DEMO-TR4',sku:'DEMO-001',title:'Kit de buchas · Pajero TR4',quantity:0},
    {id:'DEMO-HILUX',sku:'DEMO-002',title:'Kit de suspensão · Hilux',quantity:2},
    {id:'DEMO-TROLLER',sku:'DEMO-003',title:'Kit traseiro · Troller',quantity:18},
    {id:'DEMO-FRONTIER',sku:'DEMO-004',title:'Bieletas · Frontier',quantity:3},
    {id:'DEMO-L200',sku:'DEMO-005',title:'Kit de buchas · L200',quantity:24},
    {id:'DEMO-RANGER',sku:'DEMO-006',title:'Kit de suspensão · Ranger',quantity:0},
  ];
  const orders = [];
  for (let d=0;d<60;d++) {
    const count = 3 + (d*7%9) + (d < 30 ? 2 : 0);
    for(let n=0;n<count;n++) {
      const product = products[(d+n*2)%products.length];
      const quantity = n%4===0 ? 2 : 1;
      const unitPrice = 95 + (d+n)%8*23;
      orders.push({id:`DEMO-${d}-${n}`,day:shiftDay(end,-d),currency:'BRL',status:n===5 && d%4===0?'cancelled':'paid',gross:quantity*unitPrice,items:[{...product,quantity,unitPrice}]});
    }
  }
  return {mode:'demo',account:'RochaPro · demonstração',asOf:new Date().toISOString(),start:shiftDay(end,-59),end,orders,stock:products.map(p=>({...p,key:`${p.id}:`,status:'active'})),scope:{name:'Somente produtos RochaPro',includedStock:products.length,excludedStock:0,excludedLines:0},financial:null};
}

export function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"','""')}"`;
}

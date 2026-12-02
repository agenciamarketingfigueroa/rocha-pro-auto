import {salesCatalog} from './sales-catalog.mjs';
import {mercadoLivreLinks} from '../../content/marketplace.mjs';

const normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const codes=new Set(salesCatalog.map(row=>row.code));
const titles=new Set(salesCatalog.map(row=>normalize(row.title)));
const brands=new Set(['ROCHAPRO','ROCHA PRO','ROCHAPRO AUTO PECAS','ROCHA PRO AUTO PECAS','BORRACHAS ROCHA']);
const listingIds=new Set(Object.values(mercadoLivreLinks).map(link=>link.match(/\bMLB-?(\d+)\b/)?.[1]).filter(Boolean).map(id=>'MLB'+id));

export function isRochaProduct(product) {
  if(listingIds.has(product.id)) return true;
  // Codes in a SKU are a product identity. "Kit 10" in a title is not.
  const match=String(product.sku??'').trim().match(/^KIT[\s_-]*(\d+)$/i);
  if(match) {
    const numeric=Number(match[1]);
    if(Number.isSafeInteger(numeric) && codes.has(`KIT${numeric<10000?10000+numeric:numeric}`)) return true;
  }
  if(brands.has(normalize(product.brand))) return true;
  return titles.has(normalize(product.baseTitle || product.title));
}

export function rochaOnly(orders,stock) {
  const ownStock=stock.filter(isRochaProduct);
  const identities=new Set(ownStock.map(row=>row.key));
  const ownOrders=[];
  let excludedLines=0;
  let includedLines=0;
  for(const order of orders) {
    const items=order.items.filter(item=>{
      const include=isRochaProduct(item) || identities.has(`${item.id}:${item.variation??''}`);
      if(include) includedLines++; else excludedLines++;
      return include;
    });
    if(!items.length) continue;
    // Mixed orders contribute only their RochaPro lines, including to ticket and units.
    const gross=Math.round(items.reduce((sum,item)=>sum+item.quantity*item.unitPrice,0)*100)/100;
    ownOrders.push({...order,items,gross});
  }
  return {orders:ownOrders,stock:ownStock,scope:{name:'Somente produtos RochaPro',includedStock:ownStock.length,excludedStock:stock.length-ownStock.length,includedLines,excludedLines}};
}

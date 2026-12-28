import {kitStockBalances} from './sales-core.mjs';

// The keys are the model segments present in the validated private fleet sheet.
// Match product descriptions separately: a monitored fleet family is not a fitment.
const fleetProductFamilies = [
  ['Nissan Frontier', /\bFRONTIER\b/],
  ['Ford F100', /\bF[ -]?100\b/],
  ['Ford F1000', /\bF[ -]?1000\b/],
  ['Chevrolet S10', /\bS[ -]?10\b/],
  ['Mitsubishi Pajero TR4', /\bTR[ -]?4\b/],
  ['Ford Ranger', /\bRANGER\b/],
  ['Mitsubishi L200 Triton', /\bL[ -]?200\b.*\bTRITON\b/],
  ['Troller T4', /\bTROLLER\b(?!.*\bPANTANAL\b)/],
  ['Mercedes-Benz Sprinter', /\bSPRINTER\b/],
  ['VW comerciais 8/9 (seleção)', /\b(?:VW|VOLKSWAGEN)\b.*\b(?:8[. -]?(?:120|140|150)|9[. -]?(?:150|160))\b/],
  ['Chevrolet Tracker', /\bTRACKER\b/],
  ['Toyota Hilux SW4', /\bSW[ -]?4\b/],
  ['Fiat Doblò', /\bDOBLO\b/],
  ['Mitsubishi ASX', /\bASX\b/],
  ['Chevrolet D10', /\bD[ -]?10\b/],
];
export const fleetUfs = 'AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO'.split(' ');
const fleetFold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const fleetCompare = (a, b) => a.localeCompare(b, 'pt-BR');
const fleetShare = (count, total) => total > 0 ? 100 * count / total : null;

export function fleetFamilies(title) {
  const text = fleetFold(title);
  return fleetProductFamilies.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
}

// A shared title must not be attributed to its single *monitored* vehicle
// when another application is named but lies outside the fleet selection.
function fleetSaleFamily(title, families) {
  if (families.length !== 1) return null;
  const text = fleetFold(title);
  // A Troller listing can name the marque alone. Keep it as a related kit,
  // but require the T4 designation to attribute a sale to the monitored model.
  if (families[0] === 'Troller T4' && !/\bT[ -]?4\b/.test(text)) return null;
  if (/\b(?:BLAZER|TRAILBLAZER|X[ -]?TERRA|OUTLANDER|SPORTAGE|SILVERADO|L[ -]?300|F[ -]?(?:250|350|4000)|D[ -]?(?:20|40))\b/.test(text)) return null;
  if (/\bPAJERO\s+(?:SPORT|FULL|GLS)\b/.test(text)) return null;
  if (families[0] !== 'Toyota Hilux SW4' && /\bHILUX\b/.test(text)) return null;
  if (families[0] !== 'Mitsubishi L200 Triton' && /\bL[ -]?200\b/.test(text)) return null;
  if (families[0] === 'Toyota Hilux SW4' && /\bHILUX\s*(?:\/|E)\s*SW[ -]?4\b/.test(text)) return null;
  return families[0];
}

function fleetCommercialContext(catalog, salesData, selectedUf) {
  const kits = new Map();
  const catalogModels = new Set();
  const byModel = new Map();
  const live = salesData?.mode === 'live' && salesData.source === 'supabase';
  const orders = live && Array.isArray(salesData.orders) ? salesData.orders : null;
  const stock = live && Array.isArray(salesData.stock) ? salesData.stock : [];
  const balances = new Map(kitStockBalances(stock).map(item => [item.sku, item.quantity]));
  let unassignedSales = 0;
  let unknownDestinationSales = 0;

  function kitFor(code) {
    if (!kits.has(code)) kits.set(code, {code, titles:new Map(), sales:0, unknownDestination:0});
    return kits.get(code);
  }
  for (const item of catalog || []) {
    for (const model of fleetFamilies(item.title)) {
      kitFor(item.code).titles.set(model, item.title);
      catalogModels.add(model);
    }
    for (const line of item.fleetApplicationLines || []) {
      for (const model of fleetFamilies(line)) {
        kitFor(item.code).titles.set(model, item.title + ' · ' + line);
        catalogModels.add(model);
      }
    }
  }

  for (const order of orders || []) {
    if (order.status !== 'paid' || order.currency !== 'BRL') continue;
    const missingUf = Boolean(selectedUf && !order.destinationState);
    const inScope = !selectedUf || selectedUf === order.destinationState;
    for (const item of order.items) {
      const code = String(item.sku ?? '').trim().toUpperCase();
      const isKit = /^KIT\d+$/.test(code);
      const families = fleetFamilies(item.title);
      const kit = isKit ? kitFor(code) : null;
      // The sale may identify a different member of a shared application or
      // a recent product that has not yet appeared in the public catalog.
      if (kit) {
        for (const model of families) if (!kit.titles.has(model)) kit.titles.set(model, item.title);
        if (inScope) kit.sales += item.quantity;
        if (missingUf) kit.unknownDestination += item.quantity;
      }
      const family = isKit ? fleetSaleFamily(item.title, families) : null;
      if (missingUf) unknownDestinationSales += item.quantity;
      if (!family) {
        if (inScope) unassignedSales += item.quantity;
        continue;
      }
      const counts = byModel.get(family) || {sales:0, unknownDestination:0};
      if (inScope) counts.sales += item.quantity;
      if (missingUf) counts.unknownDestination += item.quantity;
      byModel.set(family, counts);
    }
  }
  function measured(counts) {
    if (!orders || (!counts?.sales && counts?.unknownDestination)) return null;
    return counts?.sales || 0;
  }
  return {
    catalogModels,
    units: model => measured(byModel.get(model)),
    kits: model => [...kits.values()].filter(kit => kit.titles.has(model)).map(kit => ({
      code:kit.code, title:kit.titles.get(model), sales:measured(kit),
      stock:balances.get(kit.code) ?? null, application:'Aplicação a confirmar',
    })).sort((a,b) => (b.sales ?? -1) - (a.sales ?? -1) || fleetCompare(a.code,b.code)),
    unassignedSales: orders ? unassignedSales : null,
    unknownDestination: model => !orders ? null : model ? (byModel.get(model)?.unknownDestination || 0) : unknownDestinationSales,
  };
}

// The SQL RPC already aggregates one published month at the requested grain.
// Source controls and repeated national/state totals must never enter these sums.
export function selectFleetView(aggregate, salesData, catalog, filters = {}, detailed = false) {
  const result = aggregate || {};
  const model = filters.model || '';
  const uf = filters.uf || '';
  const sort = filters.sort === 'share' ? 'share' : 'quantity';
  const total = result.total ?? null;
  const commerce = fleetCommercialContext(catalog, salesData, uf);
  const rank = (rows, denominator) => rows.map(row => ({...row, share:fleetShare(row.quantity,denominator)}))
    .sort((a,b) => b.quantity - a.quantity || fleetCompare(a.key,b.key));
  const models = (result.models || []).map(row => ({
    key:row.model, label:row.model, quantity:row.quantity, share:fleetShare(row.quantity,total), sales:commerce.units(row.model),
  })).sort((a,b) => (b.sales ?? -1) - (a.sales ?? -1) || b.quantity - a.quantity || fleetCompare(a.key,b.key));
  const states = rank((result.states || []).map(row => ({
    key:row.uf, label:row.uf, quantity:row.quantity,
  })), total);
  const cities = rank((result.cities || []).map(row => ({
    key:row.uf + '/' + row.city, label:row.city, uf:row.uf, quantity:row.quantity,
  })), total);
  const recommendations = cities.map(city => ({...city, share:fleetShare(city.quantity,result.national_total)}));
  if (sort === 'share') recommendations.sort((a,b) => (b.share ?? -1) - (a.share ?? -1) || fleetCompare(a.key,b.key));
  const unmapped = models.filter(row => !commerce.catalogModels.has(row.key));
  const unknownDestinationSales = commerce.unknownDestination(model);
  return {
    filters:{model,uf,yearBand:'',sort},
    options:{
      models:(result.available_models || []).map(label => ({key:label,label})),
      ufs:fleetUfs, yearBands:[],
    },
    total, stateCount:total === null ? null : result.state_count,
    cityCount:total === null ? null : result.city_count,
    states, cities, models, recommendations, years:[],
    kits:detailed && model ? commerce.kits(model) : [],
    unmapped:{quantity:total === null ? null : unmapped.reduce((sum,row) => sum + row.quantity,0), variants:unmapped.map(row => row.key)},
    unassignedSales:commerce.unassignedSales, salesPartial:Boolean(uf && unknownDestinationSales), unknownDestinationSales,
    unknownUfQuantity:result.unknown_uf_quantity ?? null, unknownCityQuantity:result.unknown_city_quantity ?? null,
    unknownYearQuantity:total,
  };
}

export const PURCHASE_PHONE = '5531971606904';
export const ORDER_LIMIT = 999999;
export const ORDER_UNITS = ['PC', 'PAR', 'KIT'];
export function supplierCode(value) { return String(value).trim().toUpperCase().replace(/\s+/g, ''); }
export function validCode(code) { return /^[A-Z0-9][A-Z0-9._-]*$/.test(code) && !/^0+$/.test(code) && !/^KIT\d+$/i.test(code); }
export function validQuantity(value) { return Number.isSafeInteger(value) && value > 0 && value <= ORDER_LIMIT; }
export function unitCode(value) {
  const unit = String(value || '').toUpperCase();
  return /^(PC|PCS|PÇ|PÇS|PEÇA|PEÇAS|UN|UND)$/.test(unit) ? 'PC' : unit === 'PARES' ? 'PAR' : unit;
}
export function compositionParts(value) { return String(value || '').split(/\s+\/\s+|\n+|\s*\|\s*/).map(p => p.trim().replace(/^\/\s*|\s*\/$/g, '')).filter(Boolean); }
export function parsePart(raw) {
  const external = /\b(PN\s*\d|PAUSE|JOÃO|JOAO|SOB\s+MEDIDA|ALFA)/i.test(raw);
  const match = raw.match(/^\s*(?:PAUSE\s*:?\s*)?([A-Z0-9][A-Z0-9._-]*(?:\s+\d+)?)\s*(?:\([^)]*\))?\s*:\s*(\d+)\s*(PC|PCS|PÇ|PÇS|PEÇA|PEÇAS|UN|UND|PAR|PARES|KIT)\s*(?:\([^)]*\))?\s*$/i);
  if (match) {
    const code = supplierCode(match[1]);
    return { code: validCode(code) ? code : '', quantity: validQuantity(Number(match[2])) ? Number(match[2]) : null, unit: unitCode(match[3]), raw, external };
  }
  const codeMatch = raw.match(/^\s*(?:PAUSE\s*:?\s*)?([A-Z0-9][A-Z0-9._-]*)\s*(?:\([^)]*\))?\s*:/i) || raw.match(/^\s*([A-Z0-9][A-Z0-9._-]*)\s*$/i);
  const code = codeMatch ? supplierCode(codeMatch[1]) : '';
  // Preserve uncertain annotations for manual review, without guessing amounts or units.
  return { code: validCode(code) ? code : '', quantity: null, unit: '', raw, external };
}
export function resolveKit(value, kits) {
  const input = supplierCode(value);
  const direct = kits.find(k => k.codigo.toUpperCase() === input);
  if (direct) return direct;
  const match = input.match(/^(?:KIT)?(\d{1,5})$/);
  if (!match) return null;
  const number = Number(match[1]);
  const code = `KIT${number >= 1 && number <= 9999 ? number + 10000 : number}`;
  return kits.find(k => k.codigo.toUpperCase() === code) || null;
}
export function findSupplier(value, kits) {
  const code = supplierCode(value);
  const matches = [];
  for (const kit of kits) for (const raw of compositionParts(kit.composicao)) {
    const part = parsePart(raw);
    if (part.code === code) matches.push({ ...part, kit: kit.codigo });
  }
  return matches;
}
export function validItem(item) { return validCode(item.code) && validQuantity(item.quantity) && ORDER_UNITS.includes(item.unit); }
export function addToOrder(order, parts, multiplier = 1) {
  if (!parts.length || !validQuantity(multiplier) || !parts.every(validItem)) throw new Error('Confira o código, a quantidade e a unidade de todas as peças.');
  const result = order.map(item => ({ ...item }));
  if (!result.every(validItem)) throw new Error('Corrija as quantidades do pedido antes de adicionar peças.');
  for (const part of parts) {
    const quantity = part.quantity * multiplier;
    const existing = result.find(item => item.code === part.code && item.unit === part.unit);
    const total = quantity + (existing?.quantity || 0);
    if (!validQuantity(total)) throw new Error('A quantidade máxima por código e unidade é 999999.');
    if (existing) existing.quantity = total;
    else result.push({ code: part.code, quantity, unit: part.unit });
  }
  return result;
}
export function purchaseMessage(order) {
  if (!order.length || !order.every(validItem)) return '';
  return ['Fala, Tigrinho! Tudo bem?', '', 'Preciso dessas peças:', '',
    ...order.map(item => `${item.quantity} ${item.unit} — código ${item.code}`),
    '', 'Consegue separar pra gente? Valeu!'].join('\n');
}
export function purchaseUrl(order) { const message = purchaseMessage(order); return message ? `https://wa.me/${PURCHASE_PHONE}?text=${encodeURIComponent(message)}` : ''; }

export function purchaseDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const value = type => parts.find(part => part.type === type).value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}
export function validPurchaseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}
function sortedParts(parts) { return parts.map(part => ({code:part.code,quantity:part.quantity,unit:part.unit})).sort((a,b) => a.code.localeCompare(b.code) || a.unit.localeCompare(b.unit)); }
export function purchaseSource(kit, parts, quantity = 1) {
  const selected = addToOrder([],parts);
  addToOrder([],selected,quantity); // Validate multiplication before recording the selection.
  if (!kit) return {kind:'part',quantity:1,parts:addToOrder([],selected,quantity)};
  const original = compositionParts(kit.composicao).map(parsePart);
  let adjusted = true;
  try { adjusted = JSON.stringify(sortedParts(addToOrder([],original))) !== JSON.stringify(sortedParts(selected)); } catch {}
  return {kind:'kit',codigo:kit.codigo,descricao:kit.descricao,quantity,parts:selected,adjusted};
}
export function validPurchaseSource(source) {
  return !!source && ['kit','part','legacy'].includes(source.kind) && validQuantity(source.quantity) &&
    Array.isArray(source.parts) && source.parts.length > 0 && source.parts.every(part => part && validItem(part) && validQuantity(part.quantity * source.quantity)) &&
    (source.kind === 'kit' ? /^KIT\d+$/i.test(source.codigo) && typeof source.descricao === 'string' && typeof source.adjusted === 'boolean' : source.quantity === 1);
}
export function restorePurchaseDraft(saved, date = purchaseDate()) {
  const validRows = rows => Array.isArray(rows) && rows.every(item => item && validCode(item.code) && ORDER_UNITS.includes(item.unit) && (item.quantity === null || validQuantity(item.quantity)));
  const copyRows = rows => rows.map(({code,quantity,unit}) => ({code,quantity,unit}));
  if (saved === null) return {version:2,date,order:[],sources:[],untracked:false};
  if (Array.isArray(saved)) {
    if (!validRows(saved)) throw new Error('Rascunho inválido.');
    const parts = copyRows(saved.filter(validItem));
    return {version:2,date,order:copyRows(saved),sources:parts.length ? [{kind:'legacy',quantity:1,parts}] : [],untracked:saved.length > 0};
  }
  if (!saved || saved.version !== 2 || !validPurchaseDate(saved.date) || !validRows(saved.order) || !Array.isArray(saved.sources) || !saved.sources.every(validPurchaseSource) || typeof saved.untracked !== 'boolean') throw new Error('Rascunho inválido.');
  return {version:2,date:saved.date,order:copyRows(saved.order),sources:saved.sources.map(source => ({kind:source.kind,quantity:source.quantity,parts:copyRows(source.parts),...(source.kind === 'kit' ? {codigo:source.codigo,descricao:source.descricao,adjusted:source.adjusted} : {})})),untracked:saved.untracked};
}
export function purchaseKitSummary(sources) {
  const kits = [];
  for (const source of sources.filter(source => source.kind === 'kit')) {
    const existing = kits.find(kit => kit.codigo === source.codigo && kit.descricao === source.descricao && kit.adjusted === source.adjusted && JSON.stringify(sortedParts(kit.parts)) === JSON.stringify(sortedParts(source.parts)));
    if (existing) existing.quantity += source.quantity;
    else kits.push({...source,parts:source.parts.map(part => ({...part}))});
  }
  return kits;
}
export function purchaseAdjustments(order, sources) {
  const totals = new Map();
  const row = part => {const key = `${part.code}:${part.unit}`;if (!totals.has(key)) totals.set(key,{code:part.code,unit:part.unit,expected:0,quantity:0});return totals.get(key);};
  for (const source of sources) for (const part of source.parts) row(part).expected += part.quantity * source.quantity;
  for (const part of order) row(part).quantity += part.quantity;
  return [...totals.values()].filter(part => part.quantity !== part.expected).sort((a,b) => a.code.localeCompare(b.code) || a.unit.localeCompare(b.unit));
}
export function purchaseGroupMessage(draft) {
  if (!draft || !validPurchaseDate(draft.date) || !Array.isArray(draft.order) || !draft.order.length || !draft.order.every(item => item && validItem(item)) || !Array.isArray(draft.sources) || !draft.sources.every(validPurchaseSource)) return '';
  const kits = purchaseKitSummary(draft.sources), adjustments = purchaseAdjustments(draft.order,draft.sources);
  let finalParts;
  try { finalParts = sortedParts(addToOrder([],draft.order)); } catch { return ''; }
  const clean = value => String(value).replace(/\s+/g,' ').trim();
  const lines = ['*PEDIDO DE COMPRA · ROCHAPRO*',`Data: ${draft.date.split('-').reverse().join('/')}`,'Fornecedor: Tigrinho · Borrachas Rocha',''];
  if (adjustments.length || kits.some(kit => kit.adjusted)) lines.push('ATENÇÃO: há ajustes nas peças dos kits. Confira o resumo final antes de lançar kits completos.','');
  if (draft.untracked) lines.push('Rascunho antigo: os kits das peças já existentes não foram registrados. Não é possível identificá-los com segurança.','');
  if (kits.length) {
    lines.push(adjustments.length || kits.some(kit => kit.adjusted) ? '*KITS DE REFERÊNCIA*' : '*KITS DO PEDIDO*','');
    for (const kit of kits) {
      lines.push(`${kit.quantity} × ${clean(kit.codigo)} — ${clean(kit.descricao)}`);
      if (kit.adjusted) lines.push('Composição ajustada para este pedido.');
      lines.push('Composição por kit:');
      for (const part of sortedParts(kit.parts)) lines.push(`• ${part.code}: ${part.quantity} ${part.unit} por kit → ${part.quantity * kit.quantity} ${part.unit}`);
      lines.push('');
    }
  } else if (!draft.untracked) lines.push('Nenhum kit adicionado. Pedido de peças avulsas.','');
  const loose = draft.sources.filter(source => source.kind === 'part').flatMap(source => source.parts);
  if (loose.length) {
    lines.push('*PEÇAS AVULSAS ADICIONADAS*');
    const totals = new Map();
    for (const part of loose) {const key = `${part.code}:${part.unit}`;const saved = totals.get(key);if (saved) saved.quantity += part.quantity;else totals.set(key,{...part});}
    for (const part of sortedParts([...totals.values()])) lines.push(`• ${part.quantity} ${part.unit} — código ${part.code}`);
    lines.push('');
  }
  if (adjustments.length) {
    lines.push('*AJUSTES NO PEDIDO FINAL*');
    for (const part of adjustments) lines.push(`• ${part.code} (${part.unit}): de ${part.expected} para ${part.quantity}${part.quantity === 0 ? ' — excluído' : ''}`);
    lines.push('');
  }
  lines.push('*RESUMO GERAL — QUANTIDADES FINAIS*');
  const totals = new Map();
  for (const part of finalParts) {lines.push(`• ${part.quantity} ${part.unit} — código ${part.code}`);totals.set(part.unit,(totals.get(part.unit) || 0) + part.quantity);}
  lines.push('',`Total por unidade: ${[...totals].map(([unit,quantity]) => `${quantity} ${unit}`).join(' + ')}`);
  return lines.join('\n');
}
export function purchaseGroupUrl(draft) {const message = purchaseGroupMessage(draft);return message ? `https://wa.me/?text=${encodeURIComponent(message)}` : '';}

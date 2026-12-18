import { compositionParts, parsePart, supplierCode, unitCode } from './purchase-core.mjs';

function priceKey(code) {
  return supplierCode(code).replace(/\.$/, '');
}

export function quoteIndex(quotes) {
  const index = new Map();
  for (const quote of [...quotes].sort((a, b) => b.data.localeCompare(a.data))) {
    const key = priceKey(quote.codigo);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(quote);
  }
  return index;
}

export function pricesFor(index, code) {
  const key = priceKey(code);
  if (index.has(key)) return index.get(key);
  if (/^\d{1,3}[A-Z]*$/.test(key)) {
    const padded = key.replace(/^\d+/, digits => digits.padStart(4, '0'));
    return index.get(padded) || [];
  }
  return [];
}

export function quoteLocation(quote) {
  if (Number.isSafeInteger(quote.pagina) && quote.pagina > 0) return 'Página ' + quote.pagina;
  if (Number.isSafeInteger(quote.foto) && quote.foto > 0) return 'Foto ' + quote.foto;
  return 'Origem não informada';
}

function costPart(raw, index) {
  // Keep letter suffixes and PU as part of the supplier reference.
  const specification = raw.replace(/\s*\((?:BORRACHAS\s+)?ROCHA\)\s*$/i, '');
  const simple = specification.match(/^([\dA-Z._-]+(?:\s+(?:PU|[A-Z]))?)\s*:\s*(\d+)\s*(PC|PCS|PÇ|PÇS|PEÇAS?|UN|UND|PAR|PARES|KIT)$/i);
  const parsed = parsePart(simple ? supplierCode(simple[1]) + ': ' + simple[2] + ' ' + simple[3] : raw);
  // An annotated reference may describe another variant. Preserve the full note for review.
  const prefix = raw.split(':')[0].trim();
  const reference = /^[\dA-Z._-]+(?:\s+(?:PU|[A-Z]))?$/i.test(prefix) ? prefix : '';
  const quote = !parsed.external && reference ? pricesFor(index, reference)[0] : null;
  let issue = '';
  if (parsed.external) issue = 'Outro fornecedor ou peça sob medida';
  else if (!reference) issue = 'Conferir código ou variante';
  else if (!quote) issue = 'Sem cotação';
  else if (!simple || !parsed.quantity) issue = 'Conferir quantidade e unidade';
  else if (parsed.unit !== unitCode(quote.unidade)) issue = 'Unidade diferente da cotação';
  const subtotal = issue ? null : parsed.quantity * quote.centavos;
  return { ...parsed, code: reference || parsed.code, quote, issue, subtotal };
}

export function costOfKit(composition, index) {
  const lines = compositionParts(composition).flatMap(line => line.split(/\s*\/\s*(?=[\dA-Z][\dA-Z ._-]*\s*:)/i))
    .map(raw => costPart(raw.trim(), index));
  const known = lines.filter(line => line.subtotal !== null);
  return {
    lines,
    subtotal: known.reduce((sum, line) => sum + line.subtotal, 0),
    complete: lines.length > 0 && lines.length === known.length,
    pending: lines.length - known.length
  };
}

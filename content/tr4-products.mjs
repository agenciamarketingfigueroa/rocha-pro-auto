// Indisponíveis na linha TR4, conforme orientação da RochaPro.
const unavailable = new Set(['KIT10923', 'KIT10463']);

export function selectTR4Products(catalog) {
  return catalog.filter(product => /\bTR\s*4\b/i.test(product.nome) && !unavailable.has(product.codigo));
}

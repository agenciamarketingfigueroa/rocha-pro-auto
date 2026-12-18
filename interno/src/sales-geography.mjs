// Contagem por pedido pago, não por linha ou peça. UFs ausentes e conflitantes
// permanecem sem localização; não são tratadas como vendas zero.
export function salesByState(orders, start, end) {
  const states = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
  const selected = new Map();
  for (const order of orders) {
    if (order.status !== 'paid' || order.currency !== 'BRL' || order.day < start || order.day > end) continue;
    const uf = typeof order.destinationState === 'string' ? order.destinationState.trim().toUpperCase() : '';
    const known = states.has(uf) ? uf : null;
    const previous = selected.get(order.id);
    if (!previous) selected.set(order.id, {uf:known,conflict:false});
    else if (known && previous.uf && known !== previous.uf) previous.conflict = true;
    else if (known && !previous.uf) previous.uf = known;
  }
  const counts = {};
  let unknown = 0;
  for (const row of selected.values()) {
    if (!row.uf || row.conflict) unknown++;
    else counts[row.uf] = (counts[row.uf] || 0) + 1;
  }
  return {counts,unknown,total:selected.size,located:selected.size-unknown};
}

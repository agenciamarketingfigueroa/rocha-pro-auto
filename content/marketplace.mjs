// Anúncios fornecidos pela RochaPro. Acrescente os próximos links pelo código do kit.
export const mercadoLivreLinks = {
  KIT10055: 'https://www.mercadolivre.com.br/kit-bucha-estabilizadora-dianteira-traseira-pajero-tr4-todas/up/MLBU5661573708?pdp_filters=item_id:MLB5446329571',
  KIT10082: 'https://www.mercadolivre.com.br/kit-bucha-barra-estabilizadora-dianteira-pajero-tr4-todas/up/MLBU5808422407?pdp_filters=item_id:MLB7966043642',
  KIT10170: 'https://www.mercadolivre.com.br/kit-bucha-barra-estabilizadora-traseira-pajero-tr4-2002-a-2015-lonada/up/MLBU5810807036?pdp_filters=item_id:MLB5511822859',
  KIT10190: 'https://www.mercadolivre.com.br/kit-de-bucha-do-braco-traseiro-pajero-tr4-2002-a-2015-lonada/up/MLBU5810619879?pdp_filters=item_id:MLB7967347898',
  KIT10273: 'https://produto.mercadolivre.com.br/MLB-5639437999-kit-de-buchas-ponta-do-braco-tensor-dianteiro-pajero-io-1998-e-2002-lonada-_JM',
  KIT10358: 'https://produto.mercadolivre.com.br/MLB-8085044600-kit-bucha-braco-transversal-varo-traseiro-pajero-tr4-2002-a-2015-_JM',
  KIT10426: 'https://produto.mercadolivre.com.br/MLB-5639576045-kit-buchas-da-travessa-do-cmbio-pajero-tr4-2002-a-2015-_JM',
};

export function mercadoLivreButton(code) {
  const url = mercadoLivreLinks[code];
  if (!url) return '';
  return `<a class="marketplace-link" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Comprar ${code} no Mercado Livre">Comprar no Mercado Livre</a>`;
}

// Only the map markup comes from a trusted template. Sheet labels are text.
function fleetEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
}

function fleetNumber(value) {
  return Number.isFinite(value) ? value.toLocaleString('pt-BR') : '—';
}

function fleetPercentText(value) {
  if (!Number.isFinite(value)) return '—';
  if (value > 0 && value < 0.1) return '&lt;0,1%';
  return value.toLocaleString('pt-BR', {maximumFractionDigits:1}) + '%';
}

function fleetMonth(value) {
  if (!/^\d{4}-(0[1-9]|1[0-2])(?:-01)?$/.test(value || '')) return '—';
  return value.slice(5, 7) + '/' + value.slice(0, 4);
}

function fleetSource(status) {
  const label = fleetEscape(status.source || 'Senatran / RENAVAM');
  try {
    const url = new URL(status.sourceUrl);
    if (url.protocol === 'https:' && /(^|\.)gov\.br$/i.test(url.hostname)) {
      return `<a href="${fleetEscape(url.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
  } catch {}
  return label;
}

function fleetProvenance(status) {
  const formatter = new Intl.DateTimeFormat('pt-BR', {timeZone:'America/Sao_Paulo', dateStyle:'short', timeStyle:'short'});
  const stamp = (value, fallback) => Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : fallback;
  const tags = [
    status.stale && 'Referência desatualizada',
    status.refreshError && 'Falha na atualização',
    status.commercialError && 'Atualização comercial incompleta',
  ].filter(Boolean).map(s => `<strong class="fleet-warning">${s}</strong>`).join('');
  return `<div class="fleet-provenance" aria-label="Origem e atualização da frota">
    <span>Fonte ${fleetSource(status)}</span><span>Referência <b>${fleetMonth(status.referenceMonth)}</b></span>
    <span>Última importação <b>${stamp(status.updatedAt,'Pendente')}</b></span>
    ${status.state==='ready' ? `<span>Vendas <b>${stamp(status.salesAsOf,'indisponíveis')}</b></span><span>Estoque <b>${stamp(status.stockAsOf,'indisponível')}</b></span>` : ''}${tags}
  </div>`;
}

function fleetFilter(label, key, value, choices, first) {
  const options = choices.map(option => typeof option === 'string' ? {key:option, label:option} : option);
  if (first) options.unshift({key:'', label:first});
  return `<label class="fleet-filter"><span>${label}</span><select data-fleet-filter="${key}">
    ${options.map(option => `<option value="${fleetEscape(option.key)}"${String(value ?? '') === String(option.key) ? ' selected' : ''}>${fleetEscape(option.label)}</option>`).join('')}
  </select></label>`;
}

function fleetFilterBar(view, detailed) {
  const {options, filters} = view;
  return `<div class="fleet-filters" role="group" aria-label="Filtrar frota registrada">
    ${fleetFilter('Marca / modelo','model',filters.model,options.models,detailed ? '' : 'Todos os monitorados')}
    ${fleetFilter('UF','uf',filters.uf,options.ufs,'Brasil inteiro')}
    ${options.yearBands.length ? fleetFilter('Ano de fabricação','yearBand',filters.yearBand,options.yearBands,'Todos os anos') : ''}
    ${detailed ? fleetFilter('Ordenar cidades por','sort',filters.sort,[
      {key:'quantity',label:'Frota absoluta'}, {key:'share',label:'Participação no modelo'}
    ]) : ''}
  </div>`;
}

function fleetKpis(view, status, detailed) {
  const metrics = [
    [detailed ? 'Frota do veículo' : 'Frota monitorada', fleetNumber(view.total)],
    ['UFs cobertas', fleetNumber(view.stateCount)],
    ['Cidades cobertas', fleetNumber(view.cityCount)],
    ['Mês da frota', fleetMonth(status.referenceMonth)],
  ];
  return `<dl class="fleet-kpis">${metrics.map(([label, value]) => `<div class="card fleet-kpi"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
}

function fleetTable(headers, rows, caption) {
  if (!rows.length) return '<p class="fleet-no-rows">Sem dados neste recorte.</p>';
  return `<div class="fleet-table-wrap" role="region" aria-label="${caption}" tabindex="0">
    <table class="fleet-table"><caption class="sr-only">${caption}</caption><thead><tr>
    ${headers.map((s, i) => `<th scope="col"${i ? ' class="fleet-numeric"':''}>${s}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('')}</tbody></table></div>`;
}

function fleetRankRow(index, label, values) {
  return `<tr><th scope="row"><span class="fleet-place"><span class="fleet-position">${index + 1}</span>
    <span>${fleetEscape(label)}</span></span></th>${values.map(value => `<td>${value}</td>`).join('')}</tr>`;
}

function fleetPanel(title, content, note = '') {
  return `<article class="card fleet-panel"><h2>${title}</h2>${note ? `<p class="fleet-caption">${note}</p>` : ''}${content}</article>`;
}

function fleetPlaces(title, rows, location) {
  return fleetPanel(title, fleetTable(
    [location,'Veículos','%'],
    rows.map((row,i) => fleetRankRow(i, row.label + (row.uf ? ' · ' + row.uf : ''), [fleetNumber(row.quantity),fleetPercentText(row.share)])),
    title
  ), 'Participação no recorte');
}

function fleetMap(view, markup) {
  const scale = view.states.length
    ? `<span class="fleet-scale">0 <i></i> ${fleetNumber(view.states[0].quantity)}</span>` : '';
  return fleetPanel('Frota por UF', `<div class="fleet-map">${markup}</div>
    <div class="fleet-map-legend">${scale}<span class="fleet-missing"><i></i>Sem dado</span></div>`,
    'Veículos registrados · malha IBGE');
}

function fleetModels(view) {
  const rows = view.models.map((row,i) => fleetRankRow(i, row.label, [fleetNumber(row.quantity),fleetNumber(row.sales)]));
  return fleetPanel('Modelos monitorados', fleetTable(['Modelo','Frota','Vendas'], rows, 'Frota e vendas por modelo'), 'Vendas válidas atribuídas ao modelo · unidades');
}

function fleetRecommendations(view) {
  const selectedUF = Boolean(view.filters.uf);
  const local = new Map(view.cities.map(row => [row.key,row.share]));
  const headers = ['Município','Veículos', ...(selectedUF ? ['% local'] : []), '% Brasil'];
  const rows = view.recommendations.slice(0,15).map((row,i) => fleetRankRow(i, row.label + ' · ' + row.uf, [
    fleetNumber(row.quantity), ...(selectedUF ? [fleetPercentText(local.get(row.key))] : []), fleetPercentText(row.share)
  ]));
  return fleetPanel('Cidades para testar tráfego',
    fleetTable(headers,rows,'Até 15 cidades para testar tráfego pago'),
    'Ranking por frota registrada. Conversão ainda não comprovada.');
}

function fleetKits(view) {
  const rows = view.kits.map(kit => `<tr><th scope="row"><b>${fleetEscape(kit.code)}</b>
    <small>${fleetEscape(kit.title)}</small><small class="fleet-app">${fleetEscape(kit.application || 'Aplicação a confirmar')}</small></th>
    <td>${fleetNumber(kit.sales)}</td><td>${fleetNumber(kit.stock)}</td></tr>`);
  return fleetPanel('Kits relacionados', rows.length
    ? fleetTable(['Kit','Vendas','Saldo'], rows, 'Vendas válidas e estoque atual por kit')
    : '<p class="fleet-no-rows">Aplicação a confirmar</p>', 'Vendas do kit em todas as aplicações · saldo atual');
}

function fleetYears(view) {
  if (!view.options.yearBands.length) return '';
  const rows = view.years.map(row => `<tr><th scope="row">${fleetEscape(row.label)}</th><td>${fleetNumber(row.quantity)}</td><td>${fleetPercentText(row.share)}</td></tr>`);
  return fleetPanel('Ano de fabricação', fleetTable(['Faixa','Veículos','%'],rows,'Distribuição por ano de fabricação'));
}

function fleetCoverage(view, detailed) {
  const pieces = ['Frota registrada indica mercado potencial.'];
  if (!view.options.yearBands.length) pieces.push('Geração e ano de fabricação indisponíveis.');
  else if (view.unknownYearQuantity > 0) pieces.push(`${fleetNumber(view.unknownYearQuantity)} veículos sem ano informado.`);
  if (view.unknownUfQuantity > 0) pieces.push(`${fleetNumber(view.unknownUfQuantity)} veículos sem UF e município.`);
  const cityOnly = view.unknownCityQuantity - view.unknownUfQuantity;
  if (cityOnly > 0) pieces.push(`${fleetNumber(cityOnly)} com UF e sem município.`);
  if (view.unmapped?.quantity > 0) {
    const names = (view.unmapped.variants || []).slice(0,3).map(fleetEscape).join(', ');
    pieces.push(`Frota sem vínculo no catálogo · ${fleetNumber(view.unmapped.quantity)} veículos${names ? ' (' + names + ')' : ''}.`);
  }
  if (!detailed && view.unassignedSales > 0) pieces.push(`Vendas sem modelo atribuído · ${fleetNumber(view.unassignedSales)} un.`);
  pieces.push('Vendas do histórico completo' + (view.filters.uf ? ', por UF de destino' : '') + '.');
  if (view.salesPartial) pieces.push(`${fleetNumber(view.unknownDestinationSales)} un. sem destino identificado.`);
  return `<p class="fleet-coverage">${pieces.join(' ')}</p>`;
}

export function renderFleetSlide(type, view, status = {}, mapMarkup = '') {
  const detailed = type === 'fleet-detail';
  const controls = view?.options && view.filters ? fleetFilterBar(view,detailed) : '';
  const provenance = fleetProvenance(status);
  if (status.state !== 'ready' || !view) {
    const messages = {
      demo:['Frota disponível no modo real','Encerre a demonstração para consultar a edição oficial.'],
      loading:['Carregando a frota','Consultando a última importação.'],
      error:['Frota indisponível','Falha ao consultar a base de frota.'],
      pending:['Aguardando a primeira importação','Os indicadores serão exibidos após a validação da base oficial.'],
    };
    const [title, copy] = messages[status.state] || messages.pending;
    return `<section class="fleet-view">${controls}<article class="card fleet-pending" role="status">
      <span class="fleet-pending-mark" aria-hidden="true"></span><h2>${title}</h2><p>${copy}</p></article>${provenance}</section>`;
  }
  const states = fleetPlaces('Top 10 UFs', view.states.slice(0,10), 'UF');
  const panels = detailed
    ? states + fleetRecommendations(view) + `<div class="fleet-side">${fleetKits(view)}${fleetYears(view)}</div>`
    : fleetMap(view,mapMarkup) + states + fleetPlaces('Top 15 cidades',view.cities.slice(0,15),'Município') + fleetModels(view);
  return `<section class="fleet-view">
    ${controls}${fleetKpis(view,status,detailed)}
    ${view.total === null ? '<p class="fleet-notice" role="status">Sem registros de frota para os filtros selecionados.</p>' : ''}
    <div class="fleet-panels ${detailed ? 'fleet-detail-panels' : 'fleet-general-panels'}">${panels}</div>
    <div class="fleet-foot">${fleetCoverage(view,detailed)}${provenance}</div>
  </section>`;
}

export function paintFleetMap(board, view) {
  const quantities = new Map((view?.states || []).map(row => [row.key,row.quantity]));
  const maximum = Math.max(1, ...quantities.values());
  for (const path of board.querySelectorAll('.fleet-map [data-uf]')) {
    const value = quantities.get(path.dataset.uf);
    const hasValue = Number.isFinite(value);
    path.style.fill = hasValue ? `hsl(356 76% ${27 + value / maximum * 36}%)` : '#3d4047';
    const title = path.querySelector('title');
    if (title) title.textContent = path.dataset.name + (hasValue ? ' · ' + fleetNumber(value) + ' veículos' : ' · sem dado no recorte');
  }
}

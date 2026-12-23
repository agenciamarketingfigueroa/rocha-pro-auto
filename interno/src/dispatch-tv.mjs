import {dispatchSource} from './sales-client-sources.generated.mjs';
import {kitStockBalances} from './sales-core.mjs';
import {dispatchStyles} from './dispatch-styles.mjs';

const stockGroups = [
  {id:'zero', title:'Zerados', limit:'0 un.'},
  {id:'critical', title:'Última unidade', limit:'1 un.'},
  {id:'two', title:'Estoque crítico', limit:'2 un.'},
  {id:'low', title:'Baixos', limit:'3–4 un.'},
  {id:'ok', title:'Disponíveis', limit:'5+ un.'},
  {id:'unknown', title:'A conferir', limit:'Saldo indefinido'}
];

export function dispatchInventory(stock) {
  const byCode = new Intl.Collator('pt-BR', {numeric:true});
  return kitStockBalances(stock || [])
    .filter(({sku}) => /^KIT[0-9A-Z-]+$/.test(sku))
    .map(({sku, quantity, balanceConflict}) => {
      let state = 'unknown';
      if (quantity !== null) state = quantity <= 2 ? 'critical' : quantity <= 4 ? 'low' : 'ok';
      return {sku, quantity, state, conflict:balanceConflict};
    })
    .sort((a,b) => a.quantity === b.quantity ? byCode.compare(a.sku,b.sku) : (a.quantity ?? Infinity) - (b.quantity ?? Infinity));
}

export function dispatchClient(groups) {
  const $ = id => document.getElementById(id);
  const board = $('board');
  const tv = document.body.dataset.tv === 'true';
  const stockInterval = 15 * 60 * 1000;
  const count = new Intl.NumberFormat('pt-BR');
  const stamp = new Intl.DateTimeFormat('pt-BR', {
    day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', timeZone:'America/Sao_Paulo'
  });
  const clock = new Intl.DateTimeFormat('pt-BR', {timeStyle:'medium', timeZone:'America/Sao_Paulo'});
  const info = Object.fromEntries(groups.map(group=>[group.id,group]));
  const feedback = {loading:'Consultando estoque', live:'Estoque conectado', disconnected:'Aguardando estoque', error:'Estoque indisponível'};
  let data = {mode:'loading', kits:[], stockAsOf:null};
  let filter = 'all', query = '', pages = [], page = 0, total = 0;
  let seconds = 20, playing = true, nextAt = 0, busy = false, failed = false;

  if (tv) {
    try {
      const saved = JSON.parse(localStorage.getItem('rochapro.dispatch.v1'));
      if ([10,20,30,60].includes(saved?.seconds)) seconds = saved.seconds;
      if (typeof saved?.playing === 'boolean') playing = saved.playing;
    } catch {}
  }
  function savePlayback() {
    try { localStorage.setItem('rochapro.dispatch.v1', JSON.stringify({seconds, playing})); } catch {}
  }
  function resetTimer() { nextAt = Date.now() + seconds * 1000; }
  function groupOf(kit) {
    if (kit.quantity === 0) return 'zero';
    return kit.quantity === 2 ? 'two' : kit.state;
  }

  function renderSummary() {
    const known = data.mode === 'live';
    const totals = Object.fromEntries(groups.map(group=>[group.id,0]));
    for (const kit of data.kits) totals[groupOf(kit)]++;
    $('kit-count').textContent = known ? count.format(data.kits.length) : '—';
    $('zero-count').textContent = known ? count.format(totals.zero) : '—';
    $('zero-caption').textContent = known && totals.zero === 1 ? 'kit zerado' : 'kits zerados';
    $('priority').dataset.clear = String(known && totals.zero === 0);
    for (const item of document.querySelectorAll('[data-group]')) {
      const key = item.dataset.group;
      const value = item.querySelector('[data-count]');
      if (value) value.textContent = known ? count.format(totals[key]) : '—';
      if (key === 'unknown') item.hidden = !totals.unknown && key !== filter;
      if (!tv) item.setAttribute('aria-pressed', String(key === filter));
    }
    for (const part of $('distribution').children) {
      const amount = totals[part.dataset.mark];
      part.style.flexGrow = amount;
      part.hidden = !amount;
    }
    const status = $('status');
    status.className = 'feed-status ' + (failed ? 'warning' : data.mode);
    status.textContent = failed && data.stockAsOf ? 'Falha na atualização · dados anteriores' : failed ? feedback.error : feedback[data.mode];
    $('update').textContent = data.stockAsOf ? stamp.format(new Date(data.stockAsOf)) + ' · Brasília' : 'Aguardando captura';
  }

  function stockTable(kits,group) {
    const table = $('stock-table').content.firstElementChild.cloneNode(true);
    table.setAttribute('aria-label',group.title + ', ' + group.limit);
    const body = table.tBodies[0];
    for (const kit of kits) {
      const row = $('stock-row').content.querySelector('tr').cloneNode(true);
      const code = row.querySelector('.kit-code');
      code.append(document.createTextNode(kit.sku.slice(3)));
      code.setAttribute('aria-label',kit.sku);
      const cell = row.querySelector('.balance');
      cell.firstElementChild.textContent = kit.quantity === null ? '—' : count.format(kit.quantity);
      if (kit.quantity === null) {
        cell.title = kit.conflict ? 'Saldos divergentes na planilha' : 'Saldo não informado';
        cell.setAttribute('aria-label',cell.title);
      }
      body.append(row);
    }
    return table;
  }
  function renderSection(key,kits,columns=1) {
    const group = info[key];
    const section = $('stock-section').content.firstElementChild.cloneNode(true);
    section.classList.add(key);
    section.querySelector('h2').textContent = group.title;
    section.querySelector('small').textContent = group.limit;
    if (key === 'zero') section.classList.add('urgent-band');
    else if (columns > 1) section.classList.add('wide-band');
    const grid = section.querySelector('.section-body');
    const size = Math.ceil(kits.length / columns);
    for (let start=0; start<kits.length; start+=size) grid.append(stockTable(kits.slice(start,start+size),group));
    return section;
  }
  function showPage() {
    const current = pages[page];
    const pageCount = pages.length || 1;
    $('previous').disabled = $('next').disabled = pageCount === 1;
    $('page-count').textContent = String(page+1).padStart(2,'0') + ' / ' + String(pageCount).padStart(2,'0');
    $('range').textContent = current ? count.format(current.start+1) + '–' + count.format(current.end) + ' de ' + count.format(total) : '';
    if (tv) {
      const tracks = document.createDocumentFragment();
      for (let index=0; index<pageCount; index++) {
        const item = document.createElement('i');
        if (index === page) {
          item.className = 'current';
          const progress = document.createElement('b');
          progress.id = 'progress';
          item.append(progress);
        }
        tracks.append(item);
      }
      $('tracks').replaceChildren(tracks);
    }
    if (!current) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      const message = document.createElement('p');
      message.textContent = failed ? 'A consulta ao estoque falhou.' : data.mode !== 'live' ? feedback[data.mode] + '…'
        : query || filter !== 'all' ? 'Nenhum kit encontrado nesta seleção.' : 'Nenhum kit nesta captura de estoque.';
      empty.append(message);
      if (!tv && (query || filter !== 'all')) {
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.textContent = 'Limpar filtros';
        clear.addEventListener('click', () => { $('search').value = ''; query = ''; selectGroup('all'); });
        empty.append(clear);
      }
      board.replaceChildren(empty);
      return;
    }
    const fragment = document.createDocumentFragment();
    if (current.zeros.length) fragment.append(renderSection('zero',current.zeros,current.maxColumns));
    const first = current.columns[0]?.[0];
    if (first && current.columns.every(blocks=>blocks.length === 1 && blocks[0].key === first.key)) {
      const kits = current.columns.flatMap(blocks=>blocks[0].kits);
      fragment.append(renderSection(first.key,kits,current.maxColumns));
    } else {
      for (const blocks of current.columns) {
        const column = document.createElement('div');
        column.className = 'stock-column';
        for (const block of blocks) column.append(renderSection(block.key,block.kits));
        fragment.append(column);
      }
    }
    board.replaceChildren(fragment);
  }

  function layout(keepPosition = true) {
    const start = keepPosition ? pages[page]?.start || 0 : 0;
    const kits = data.kits.filter(kit=>(filter === 'all' || groupOf(kit) === filter) && kit.sku.includes(query));
    const style = getComputedStyle(board);
    const maxColumns = Number(style.getPropertyValue('--columns'));
    const head = parseFloat(style.getPropertyValue('--head-height'));
    const row = parseFloat(style.getPropertyValue('--row-height'));
    const gap = parseFloat(style.getPropertyValue('--block-gap'));
    const height = Math.max(board.clientHeight, head + row);
    pages = [];
    total = kits.length;
    let index = 0;
    while (index < total) {
      const part = {start:index,zeros:[],columns:[],maxColumns};
      let available = height;
      if (kits[index].quantity === 0) {
        const capacity = Math.max(1,Math.floor((height-head)/row)) * maxColumns;
        while (index < total && kits[index].quantity === 0 && part.zeros.length < capacity) part.zeros.push(kits[index++]);
        available -= head + Math.ceil(part.zeros.length/maxColumns)*row + gap;
      }
      for (let col=0; col<maxColumns && index<total && available>=head+row; col++) {
        const blocks = [];
        let used = 0, block;
        while (index < total) {
          const key = groupOf(kits[index]);
          const newBlock = block?.key !== key;
          const cost = row + (newBlock ? head + (blocks.length ? gap : 0) : 0);
          if (used + cost > available) break;
          if (newBlock) {
            block = {key,kits:[]};
            blocks.push(block);
          }
          block.kits.push(kits[index++]);
          used += cost;
        }
        part.columns.push(blocks);
      }
      part.end = index;
      pages.push(part);
    }
    const match = pages.findIndex(part=>start<part.end);
    page = match < 0 ? Math.max(0,pages.length-1) : match;
    showPage();
  }
  function selectGroup(key) {
    filter = key;
    renderSummary();
    layout(false);
  }
  function move(direction) {
    page = (page + direction + pages.length) % (pages.length || 1);
    resetTimer();
    showPage();
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    $('refresh').disabled = true;
    let keepPosition = true;
    try {
      const response = await fetch('/api/expedicao/estoque', {cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(90000)});
      if ([401,403].includes(response.status) || response.type === 'opaqueredirect') {
        location.assign('/login');
        return;
      }
      if (!response.ok) throw Error('STOCK_UNAVAILABLE');
      const next = await response.json();
      if (!['live','disconnected','error'].includes(next.mode) || !Array.isArray(next.kits) ||
          next.mode === 'live' && !Number.isFinite(Date.parse(next.stockAsOf)) ||
          next.kits.some(kit=>typeof kit.sku !== 'string' || !Object.hasOwn(info,kit.state) ||
            !(kit.quantity === null || Number.isSafeInteger(kit.quantity) && kit.quantity >= 0))) throw Error('INVALID_STOCK');
      failed = next.mode === 'error' || (next.mode !== 'live' && Boolean(data.stockAsOf));
      if (!failed || !data.stockAsOf) {
        if (tv && playing && data.stockAsOf && next.mode === 'live') {
          const prior = new Set(data.kits.filter(kit=>kit.quantity === 0).map(kit=>kit.sku));
          keepPosition = !next.kits.some(kit=>kit.quantity === 0 && !prior.has(kit.sku));
          if (!keepPosition) resetTimer();
        }
        data = next;
      }
    } catch {
      failed = true;
    } finally {
      busy = false;
      $('refresh').disabled = false;
      renderSummary();
      layout(keepPosition);
    }
  }
  function playbackState() {
    const label = playing ? 'Pausar' : 'Continuar';
    $('play').classList.toggle('paused',!playing);
    $('play-label').textContent = label;
    $('play').title = label;
    $('play').setAttribute('aria-pressed',String(!playing));
    $('interval').value = String(seconds);
  }
  function tick() {
    if (document.hidden) return;
    $('clock').textContent = clock.format(new Date());
    if (!playing || pages.length < 2) return;
    if (Date.now() >= nextAt) move(1);
    const fraction = 1 - (nextAt - Date.now()) / (seconds * 1000);
    $('progress').style.transform = 'scaleX(' + Math.max(0,Math.min(1,fraction)) + ')';
  }
  $('previous').addEventListener('click', () => move(-1));
  $('next').addEventListener('click', () => move(1));
  $('refresh').addEventListener('click', refresh);
  if (tv) {
    $('play').addEventListener('click', () => { playing = !playing; resetTimer(); savePlayback(); playbackState(); tick(); });
    $('interval').addEventListener('change', () => { seconds = Number($('interval').value); resetTimer(); savePlayback(); });
    $('fullscreen').addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { $('status').textContent = 'Use a opção de tela cheia do navegador.'; }
    });
    document.addEventListener('fullscreenchange', () => {
      $('full-label').textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia';
    });
    resetTimer();
    playbackState();
    tick();
    setInterval(tick,500);
  } else {
    for (const control of document.querySelectorAll('button[data-group]')) {
      control.addEventListener('click', () => selectGroup(control.dataset.group === filter ? 'all' : control.dataset.group));
    }
    $('search').addEventListener('input', () => { query = $('search').value.trim().toUpperCase().replace(/\s+/g,''); layout(false); });
  }
  document.addEventListener('keydown', event => {
    if (event.target.closest('button, a, select, input, textarea') || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
    if (tv && event.code === 'Space') { event.preventDefault(); $('play').click(); }
  });
  new ResizeObserver(() => layout()).observe(board);
  document.addEventListener('visibilitychange', () => { resetTimer(); if (!document.hidden) refresh(); });
  renderSummary();
  layout();
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); },stockInterval);
}

export function dispatchPage(head, nonce, tv = false) {
  const item = tv ? 'div' : 'button';
  const control = tv ? '' : ' type="button" aria-pressed="false"';
  const icon = (name, extra='') => `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  const states = stockGroups.filter(group=>group.id!=='zero').map(group=>`<${item} class="state" data-group="${group.id}"${control}${group.id==='unknown'?' hidden':''}><span class="state-name">${group.title}<span class="state-limit">${group.limit}</span></span><strong data-count>—</strong></${item}>`).join('');
  const marks = stockGroups.map(group=>`<i data-mark="${group.id}" hidden></i>`).join('');
  const modeControls = tv
    ? `<a class="pill secondary" href="/painel-expedicao" aria-label="Voltar ao painel">${icon('back')}Painel</a><button id="fullscreen" class="pill primary">${icon('full')}<span id="full-label">Tela cheia</span></button>`
    : `<a class="pill primary" href="/painel-expedicao/tv">${icon('tv')}Modo TV</a>`;
  const headingControl = tv
    ? '<div class="clock"><time id="clock"></time><small>Brasília</small></div>'
    : `<label class="search">${icon('search')}<span class="sr">Buscar por código do kit</span><input id="search" type="search" autocomplete="off" placeholder="Buscar kit"></label>`;
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Expedição${tv ? ' em TV' : ''} · RochaPro</title>
${head}<style>${dispatchStyles}</style></head>
<body data-tv="${tv}">${dispatchIcons}
<header class="topbar">
  <a class="brand" href="/" aria-label="RochaPro · Central de ferramentas"><img src="/brand/logo-horizontal-claro.svg" alt="RochaPro Auto Peças" width="164" height="42"></a>
  <a class="crumb" href="/">Área interna</a>
  <div class="tools"><span id="status" class="feed-status" role="status">Consultando estoque</span>${modeControls}</div>
</header>
<div class="workspace">
  <aside class="rail" aria-label="Resumo do estoque">
    <${item} id="priority" class="priority" data-group="zero"${control}>
      <span class="priority-label">${icon('package')}Pedir agora</span>${tv?'':icon('out','filter-arrow')}
      <strong class="priority-number" id="zero-count">—</strong><span class="priority-note" id="zero-caption">kits zerados</span>
    </${item}>
    <div class="overview">
      <${item} class="total" data-group="all"${control}><span class="total-label">Todos os kits</span><strong id="kit-count">—</strong></${item}>
      <div class="distribution" id="distribution" aria-hidden="true">${marks}</div>
      <div class="states" aria-label="Faixas de estoque">${states}</div>
    </div>
    <div class="source"><span class="source-label">Última captura</span><button class="icon-button" id="refresh" aria-label="Atualizar estoque" title="Atualizar estoque">${icon('refresh')}</button><time id="update"></time><small>Atualização a cada 15 min</small></div>
  </aside>
  <main>
    <header class="board-heading"><div><h1>Expedição</h1><div class="order">${icon('sort')}Estoque de kits · Menor saldo primeiro</div></div>${headingControl}</header>
    <div id="board" aria-label="Kits por prioridade de reposição"></div>
    <footer class="bottom">
      <span class="page-position">${tv?'Lâmina':'Página'} <strong id="page-count">01 / 01</strong></span>
      ${tv?'<span class="tracks" id="tracks" aria-hidden="true"></span>':''}<span id="range"></span>
      <div class="playback">
        <button class="icon-button" id="previous" aria-label="Página anterior" title="Página anterior">${icon('back')}</button>
        ${tv?`<button class="icon-button" id="play" aria-pressed="false" title="Pausar">${icon('pause','pause-icon')}${icon('play','run-icon')}<span id="play-label" class="sr">Pausar</span></button>`:''}
        <button class="icon-button" id="next" aria-label="Próxima página" title="Próxima página">${icon('next')}</button>
        ${tv?'<label class="sr" for="interval">Intervalo entre lâminas</label><select id="interval"><option value="10">10 s</option><option value="20" selected>20 s</option><option value="30">30 s</option><option value="60">60 s</option></select>':''}
      </div>
    </footer>
  </main>
</div>
<template id="stock-section"><section class="band"><div class="band-head"><h2></h2><small></small></div><div class="section-body"></div></section></template>
<template id="stock-table"><table><colgroup><col><col></colgroup><thead class="sr"><tr><th scope="col">Código do kit</th><th scope="col">Estoque em unidades</th></tr></thead><tbody></tbody></table></template>
<template id="stock-row"><table><tbody><tr class="stock-row"><th scope="row" class="kit-code"><span class="code-prefix">KIT</span></th><td class="balance"><span class="qty"></span></td></tr></tbody></table></template>
<script nonce="${nonce}">${dispatchSource}\ndispatchClient(${JSON.stringify(stockGroups)});</script></body></html>`;
}

const dispatchIcons = `<svg xmlns="http://www.w3.org/2000/svg" class="symbols" aria-hidden="true"><defs>
<symbol id="i-package" viewBox="0 0 24 24"><path d="m3 8 9-5 9 5-9 5-9-5Zm0 0v9l9 5 9-5V8M12 13v9M7.5 5.5l9 5"/></symbol>
<symbol id="i-out" viewBox="0 0 24 24"><path d="M6 18 18 6M6 6h12v12"/></symbol>
<symbol id="i-back" viewBox="0 0 24 24"><path d="m14.5 5-7 7 7 7"/></symbol>
<symbol id="i-next" viewBox="0 0 24 24"><path d="m9.5 5 7 7-7 7"/></symbol>
<symbol id="i-full" viewBox="0 0 24 24"><path d="M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6"/></symbol>
<symbol id="i-tv" viewBox="0 0 24 24"><rect x="2.5" y="4" width="19" height="13.5" rx="2"/><path d="M9 21h6m-3-3v3"/></symbol>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></symbol>
<symbol id="i-sort" viewBox="0 0 24 24"><path d="M4 4v15m-3-3 3 3 3-3M10 6h4m-4 5h7m-7 5h11"/></symbol>
<symbol id="i-refresh" viewBox="0 0 24 24"><path d="M20 7a8 8 0 0 0-14-2L3 8m0-5v5h5M4 17a8 8 0 0 0 14 2l3-3m0 5v-5h-5"/></symbol>
<symbol id="i-pause" viewBox="0 0 24 24"><path d="M9 5v14m6-14v14" stroke-width="3.4"/></symbol>
<symbol id="i-play" viewBox="0 0 24 24"><path d="m7 4 12 8-12 8V4Z" fill="currentColor" stroke="none"/></symbol>
</defs></svg>`;

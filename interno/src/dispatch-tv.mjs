import {dispatchSource} from './sales-client-sources.generated.mjs';
import {kitStockBalances} from './sales-core.mjs';

export function dispatchInventory(stock) {
  const byCode = new Intl.Collator('pt-BR', {numeric:true});
  return kitStockBalances(stock || [])
    .filter(({sku}) => /^KIT[0-9A-Z-]+$/.test(sku))
    .map(({sku, quantity, balanceConflict}) => {
      let state = 'unknown';
      if (quantity !== null) state = quantity <= 2 ? 'critical' : quantity <= 4 ? 'low' : 'ok';
      return {sku, quantity, state, conflict:balanceConflict};
    })
    .sort((a,b) => byCode.compare(a.sku,b.sku));
}

export function dispatchClient() {
  const $ = id => document.getElementById(id);
  const board = $('board');
  const tv = document.body.dataset.tv === 'true';
  const stockInterval = 15 * 60 * 1000;
  const counts = new Intl.NumberFormat('pt-BR');
  const stamp = new Intl.DateTimeFormat('pt-BR', {
    day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', timeZone:'America/Sao_Paulo'
  });
  const clock = new Intl.DateTimeFormat('pt-BR', {timeStyle:'medium', timeZone:'America/Sao_Paulo'});
  const descriptions = {critical:'Estoque crítico', low:'Estoque baixo', ok:'Estoque disponível', unknown:'Saldo não informado'};
  const feedback = {loading:'Consultando estoque', live:'Estoque conectado', disconnected:'Aguardando estoque', error:'Estoque indisponível'};
  let data = {mode:'loading', kits:[], stockAsOf:null};
  let page = 0, pageSize = 1, pageCount = 1;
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

  function renderBoard() {
    const style = getComputedStyle(board);
    const columns = Number(style.getPropertyValue('--columns'));
    const headHeight = parseFloat(style.getPropertyValue('--head-height'));
    const rowHeight = parseFloat(style.getPropertyValue('--row-height'));
    const rows = Math.max(1, Math.floor((board.clientHeight - headHeight) / rowHeight));
    const oldOffset = page * pageSize;
    pageSize = columns * rows;
    pageCount = Math.max(1, Math.ceil(data.kits.length / pageSize));
    page = Math.min(Math.floor(oldOffset / pageSize), pageCount - 1);
    const offset = page * pageSize;
    const items = data.kits.slice(offset, offset + pageSize);

    $('page-count').textContent = String(page + 1).padStart(2,'0') + ' / ' + String(pageCount).padStart(2,'0');
    $('range').textContent = items.length ? counts.format(offset + 1) + '–' + counts.format(offset + items.length) + ' de ' + counts.format(data.kits.length) : '';
    $('previous').disabled = $('next').disabled = pageCount === 1;
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'empty';
      empty.textContent = failed ? 'A consulta ao estoque falhou.' : data.mode === 'live'
        ? 'Nenhum kit nesta captura de estoque.' : feedback[data.mode] + '…';
      board.replaceChildren(empty);
      return;
    }

    const tables = document.createDocumentFragment();
    for (let start = 0; start < items.length; start += rows) {
      const table = $('stock-table').content.firstElementChild.cloneNode(true);
      const body = table.tBodies[0];
      for (const kit of items.slice(start, start + rows)) {
        const row = body.insertRow();
        row.className = 'stock-row ' + kit.state;
        const code = document.createElement('th');
        code.scope = 'row';
        code.className = 'kit-code';
        code.textContent = kit.sku;
        row.append(code);
        const balance = row.insertCell();
        balance.className = 'balance';
        balance.textContent = kit.quantity === null ? '—' : counts.format(kit.quantity);
        balance.title = kit.conflict ? 'Conferir saldos divergentes na planilha' : descriptions[kit.state];
        if (kit.quantity === null) balance.setAttribute('aria-label', balance.title);
      }
      tables.append(table);
    }
    board.replaceChildren(tables);
  }

  function render() {
    const status = $('status');
    status.className = failed ? 'warning' : data.mode;
    status.textContent = failed && data.stockAsOf ? 'Falha na atualização · dados anteriores' : failed ? feedback.error : feedback[data.mode];
    $('update').textContent = data.stockAsOf ? 'Captura de ' + stamp.format(new Date(data.stockAsOf)) + ' · Brasília' : '';
    $('kit-count').textContent = data.mode === 'live' ? counts.format(data.kits.length) + (data.kits.length === 1 ? ' kit' : ' kits') : '';
    if (tv) {
      $('play').textContent = playing ? 'Pausar' : 'Continuar';
      $('play').setAttribute('aria-pressed', String(!playing));
      $('interval').value = String(seconds);
    }
    renderBoard();
  }
  function move(direction) {
    page = (page + direction + pageCount) % pageCount;
    resetTimer();
    renderBoard();
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    $('refresh').disabled = true;
    try {
      const response = await fetch('/api/expedicao/estoque', {
        cache:'no-store', redirect:'manual', signal:AbortSignal.timeout(90000)
      });
      if ([401,403].includes(response.status) || response.type === 'opaqueredirect') {
        location.assign('/login');
        return;
      }
      if (!response.ok) throw Error('STOCK_UNAVAILABLE');
      const next = await response.json();
      if (!['live','disconnected','error'].includes(next.mode) || !Array.isArray(next.kits) ||
          next.mode === 'live' && !Number.isFinite(Date.parse(next.stockAsOf)) ||
          next.kits.some(kit => typeof kit.sku !== 'string' || !Object.hasOwn(descriptions,kit.state) ||
            !(kit.quantity === null || Number.isSafeInteger(kit.quantity) && kit.quantity >= 0))) throw Error('INVALID_STOCK');
      failed = next.mode === 'error' || (next.mode !== 'live' && Boolean(data.stockAsOf));
      if (!failed || !data.stockAsOf) data = next;
    } catch {
      failed = true;
    } finally {
      busy = false;
      $('refresh').disabled = false;
      render();
    }
  }
  function tick() {
    if (document.hidden) return;
    $('clock').textContent = clock.format(new Date());
    const progress = $('progress');
    if (!playing || pageCount === 1) {
      progress.style.transform = 'scaleX(0)';
      return;
    }
    if (Date.now() >= nextAt) move(1);
    const fraction = 1 - (nextAt - Date.now()) / (seconds * 1000);
    progress.style.transform = 'scaleX(' + Math.max(0,Math.min(1,fraction)) + ')';
  }

  $('previous').addEventListener('click', () => move(-1));
  $('next').addEventListener('click', () => move(1));
  $('refresh').addEventListener('click', refresh);
  if (tv) {
    $('play').addEventListener('click', () => { playing = !playing; resetTimer(); savePlayback(); render(); tick(); });
    $('interval').addEventListener('change', () => { seconds = Number($('interval').value); resetTimer(); savePlayback(); });
    $('fullscreen').addEventListener('click', async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { $('status').textContent = 'Use a opção de tela cheia do navegador.'; }
    });
    document.addEventListener('fullscreenchange', () => {
      $('fullscreen').textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia';
    });
    resetTimer();
    tick();
    setInterval(tick, 500);
  }
  document.addEventListener('keydown', event => {
    if (event.target.closest('button, a, select, input, textarea') || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); move(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1); }
    if (tv && event.code === 'Space') { event.preventDefault(); $('play').click(); }
  });
  window.addEventListener('resize', () => { resetTimer(); renderBoard(); });
  new ResizeObserver(renderBoard).observe(board);
  document.addEventListener('visibilitychange', () => {
    resetTimer();
    if (!document.hidden) refresh();
  });
  render();
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, stockInterval);
}

export function dispatchPage(head, nonce, tv = false) {
  const modeControl = tv
    ? '<a class="exit-mode" href="/painel-expedicao">Voltar ao painel</a><button id="fullscreen" class="mode-button">Tela cheia</button>'
    : '<a class="mode-button" href="/painel-expedicao/tv"><i class="monitor" aria-hidden="true"></i>Modo TV</a>';
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Expedição${tv ? ' em TV' : ''} · RochaPro</title>
${head}<style>${dispatchStyles}</style></head>
<body data-tv="${tv}">
<header class="masthead">
  <a class="brand" href="/" aria-label="RochaPro · Central de ferramentas"><img src="/brand/logo-horizontal-claro.svg" alt="RochaPro Auto Peças" width="164" height="42"></a>
  <div class="desk"><i aria-hidden="true"></i>Expedição</div>
  <div class="mode-controls">${tv ? '<div class="clock"><time id="clock"></time><span>Brasília</span></div>' : ''}${modeControl}</div>
</header>
<main>
  <div class="heading"><div class="title"><h1>Estoque de kits</h1><span id="kit-count"></span></div>
    <ul class="legend" aria-label="Faixas de estoque em unidades">
      <li class="critical"><i></i>0–2</li><li class="low"><i></i>3–4</li><li class="ok"><i></i>5+</li><li class="unknown"><i></i>Indefinido</li>
    </ul>
  </div>
  <div id="board" aria-label="Estoque dos kits"></div>
  <template id="stock-table"><table class="stock-column" aria-label="Estoque por kit">
    <colgroup><col><col class="qty-col"></colgroup><thead><tr><th scope="col">Código do kit</th><th scope="col">Estoque <small>(un.)</small></th></tr></thead><tbody></tbody>
  </table></template>
</main>
<footer>
  <div class="transport"><div class="pagination"><span>${tv ? 'Lâmina' : 'Página'}</span><strong id="page-count">01 / 01</strong><span id="range"></span></div>
    <div class="playback">
      <button id="previous" aria-label="Página anterior" title="Página anterior">←</button>
      ${tv ? '<button id="play" aria-pressed="false">Pausar</button>' : ''}
      <button id="next" aria-label="Próxima página" title="Próxima página">→</button>
      ${tv ? '<label for="interval">Intervalo</label><select id="interval"><option value="10">10 s</option><option value="20" selected>20 s</option><option value="30">30 s</option><option value="60">60 s</option></select>' : ''}
    </div>
  </div>
  ${tv ? '<div class="progress-track" aria-hidden="true"><div id="progress"></div></div>' : ''}
  <div class="feed"><span id="status" role="status">Consultando estoque</span><span id="update"></span>
    <span class="frequency">Atualização a cada 15 min</span><button id="refresh">Atualizar</button>
  </div>
</footer>
<script nonce="${nonce}">${dispatchSource}\ndispatchClient();</script></body></html>`;
}

const dispatchStyles = `
:root {
  color-scheme:dark;
  --red:#e10606; --bg:#0b0b0c; --line:#323234; --muted:#b0b0b5;
  --critical:#ff737d; --low:#ffcf60; --ok:#58df9c; --unknown:#aaaaaf;
  --mono:ui-monospace,"SFMono-Regular",Consolas,"Liberation Mono",monospace;
  --gutter:clamp(16px,2vw,56px);
  font-family:Montserrat,system-ui,-apple-system,"Segoe UI",sans-serif;
}
* { box-sizing:border-box; }
body {
  margin:0; height:100vh; height:100dvh; min-height:360px;
  display:flex; flex-direction:column; background:var(--bg); color:#fafafa;
}
button, select, .mode-button, .exit-mode {
  font:inherit; font-size:13px; font-weight:600; line-height:1.2;
  display:inline-flex; align-items:center; justify-content:center; gap:9px;
  min-height:36px; border:1px solid var(--line); border-radius:5px;
  background:#1b1b1d; color:#eee; padding:7px 13px; text-decoration:none; cursor:pointer;
}
button:hover, select:hover, .exit-mode:hover { background:#303033; color:white; }
button:disabled { opacity:.4; cursor:default; }
:focus-visible { outline:2px solid #fff; outline-offset:3px; }
.masthead {
  display:flex; align-items:center; gap:26px; flex:none; min-height:62px;
  padding:10px var(--gutter); background:#111112; border-bottom:1px solid var(--line);
}
.brand { display:flex; align-items:center; }
.brand img { display:block; width:clamp(125px,10vw,205px); height:auto; }
.desk { display:flex; align-items:center; gap:12px; color:#dbdbde; font-size:13px; font-weight:650; }
.desk i { width:13px; height:17px; transform:skewX(-24deg); border-inline:4px solid var(--red); }
.mode-controls { display:flex; align-items:center; gap:14px; margin-left:auto; }
.mode-button { background:#cc1015; border-color:#e72c30; color:white; }
.mode-button:hover { background:#e1181d; }
.monitor { width:15px; height:10px; border:1.5px solid; border-radius:2px; position:relative; margin-bottom:2px; }
.monitor::after { content:""; position:absolute; bottom:-4px; left:3px; width:6px; border-bottom:1.5px solid; }
.exit-mode { background:transparent; }
.clock { display:flex; flex-direction:column; text-align:right; margin-right:10px; }
.clock time { font:600 17px/1.1 var(--mono); font-variant-numeric:tabular-nums; }
.clock span { font-size:10px; color:var(--muted); }
main { flex:1; min-height:0; display:flex; flex-direction:column; padding:0 var(--gutter); }
.heading { display:flex; flex:none; align-items:center; justify-content:space-between; gap:12px 20px; padding:clamp(12px,2vh,30px) 0; }
.title,.legend,.pagination,.playback,.feed { display:flex; align-items:center; }
.title { gap:16px; }
h1 { font-size:clamp(26px,2.05vw,52px); letter-spacing:-.045em; line-height:1.1; margin:0; font-weight:740; }
#kit-count { font:500 clamp(12px,.86vw,19px)/1.2 var(--mono); color:var(--muted); white-space:nowrap; }
#kit-count:not(:empty) { padding-left:16px; border-left:1px solid #4b4b4e; }
.legend { list-style:none; padding:0; margin:0; gap:clamp(14px,1.2vw,30px); font:550 clamp(12px,.86vw,18px)/1 var(--mono); }
.legend li { display:inline-flex; align-items:center; gap:7px; white-space:nowrap; color:#d9d9dd; }
.legend i { width:7px; height:7px; background:var(--ink); border-radius:1px; }
.critical { --ink:var(--critical); --tint:#351b20; }
.low { --ink:var(--low); --tint:#30281a; }
.ok { --ink:var(--ok); --tint:#142a21; }
.unknown { --ink:var(--unknown); --tint:#212124; }
.legend .unknown i { height:2px; }
#board {
  --columns:1; --head-height:30px; --row-height:34px;
  flex:1; min-height:0; display:grid; grid-template-columns:repeat(var(--columns),minmax(0,1fr));
  align-content:start; align-items:start; gap:clamp(10px,1.15vw,30px);
}
.stock-column { width:100%; border-spacing:0; table-layout:fixed; }
.qty-col { width:32%; }
.stock-column th, .stock-column td { padding:0 clamp(10px,1.05vw,26px); text-align:left; }
.stock-column thead th {
  height:var(--head-height); border-top:2px solid #6c6c70; border-bottom:1px solid #404043;
  background:#242426; color:#dedee0; font:650 clamp(10px,.78vw,16px)/1 var(--mono);
  letter-spacing:.055em; text-transform:uppercase; white-space:nowrap;
}
.stock-column thead th:last-child { text-align:right; }
.stock-column small { font:inherit; color:#b0b0b5; }
.stock-row { background:#151516; }
.stock-row:nth-child(even) { background:#1a1a1c; }
.stock-row th, .stock-row td {
  height:var(--row-height); border-bottom:1px solid #303033;
  vertical-align:middle; font-family:var(--mono); font-variant-numeric:tabular-nums;
}
.kit-code {
  font-size:clamp(17px,2.04vh,42px); font-weight:530; line-height:1.05; letter-spacing:.01em;
  white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
}
.stock-row .balance {
  font-size:clamp(20px,2.36vh,48px); font-weight:700; line-height:1; text-align:right;
  color:var(--ink); background:var(--tint); box-shadow:inset -3px 0 var(--ink);
}
.empty { grid-column:1/-1; align-self:start; padding:36px 16px; margin:0; border-top:1px solid var(--line); text-align:center; color:var(--muted); }
footer { flex:none; }
.transport,.feed { display:flex; align-items:center; gap:16px; padding:10px var(--gutter); }
.pagination { gap:10px; color:var(--muted); font-size:12px; }
.pagination strong { font:600 clamp(14px,1vw,23px) var(--mono); color:#f9f9fa; white-space:nowrap; }
#range { font:11px var(--mono); }
#range:not(:empty) { border-left:1px solid var(--line); padding-left:12px; }
.playback { margin-left:auto; gap:6px; }
.playback button,.playback select { min-height:32px; padding:5px 11px; }
#previous,#next { font:18px/1 var(--mono); }
#play { min-width:84px; }
.playback label { font-size:12px; color:var(--muted); margin-left:10px; }
.progress-track { height:2px; background:#303032; }
#progress { height:100%; background:var(--red); transform:scaleX(0); transform-origin:left; }
.feed { border-top:1px solid var(--line); background:#121214; gap:14px; padding-block:7px; color:var(--muted); font-size:12px; }
#status { font-weight:600; color:#d5d5d8; }
#status::before { content:""; display:inline-block; width:7px; height:7px; border-radius:50%; margin-right:8px; background:var(--unknown); }
#status.live::before { background:var(--ok); }
#status.warning { color:var(--low); }
#status.warning::before { background:var(--low); }
.frequency { margin-left:auto; }
#refresh { min-height:28px; font-size:11px; padding:4px 10px; }
@media (min-width:720px) { #board { --columns:2; } }
@media (min-width:1200px) { #board { --columns:3; } }
@media (min-height:900px) { #board { --row-height:42px; --head-height:36px; } }
@media (min-height:1350px) { #board { --row-height:56px; --head-height:42px; } }
@media (min-height:1850px) { #board { --row-height:72px; --head-height:52px; } }
@media (max-width:719px) {
  .masthead { min-height:54px; gap:14px; }
  .brand img { width:110px; }
  .desk { font-size:12px; gap:7px; }
  .mode-controls { gap:6px; }
  .clock { display:none; }
  .heading { flex-wrap:wrap; padding-block:14px; }
  .title { gap:12px; }
  .legend { gap:16px; }
  .feed { flex-wrap:wrap; gap:4px 10px; font-size:11px; }
  .frequency { display:none; }
  #refresh { margin-left:auto; }
  .pagination { gap:6px; }
  .transport { gap:6px; }
  body[data-tv="true"] .transport { flex-wrap:wrap; }
  .playback label { margin-left:5px; }
}
@media (max-width:480px) {
  .masthead { gap:10px; }
  body[data-tv="true"] .desk { display:none; }
  .heading { gap:12px; }
  .title { width:100%; }
  .mode-controls a,.mode-controls button { padding-inline:9px; font-size:12px; }
  #range { font-size:10px; }
  .transport { padding-block:7px; }
  .legend { font-size:11px; }
}
@media (max-height:500px) {
  .masthead { min-height:40px; padding-block:4px; }
  .brand img { width:100px; }
  .heading,.transport { padding-block:6px; }
  .heading h1 { font-size:23px; }
  #board { --row-height:28px; --head-height:22px; }
  .clock { display:none; }
}
`;

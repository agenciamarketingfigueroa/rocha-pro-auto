// Embedded by internal-ui.mjs with the shared sales-core functions.
export function salesDashboardClient(privateSales=false) {
  const $=id=>document.getElementById(id);
  const money=formatSalesMoney;
  const number=value=>value===null || value===undefined?'—':value.toLocaleString('pt-BR',{maximumFractionDigits:0});
  const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const shortDate=day=>`${day.slice(8,10)}/${day.slice(5,7)}`;
  let data={mode:'disconnected',orders:null,stock:null};
  let liveData=data;
  let days=7;
  let busy=false;
  let requestId=0;
  let updateError='';

  function kpi(id,current,previous,moneyValue=false) {
    $(id+'-value').textContent=moneyValue?money(current):number(current);
    const delta=percentChange(current,previous);
    $(id+'-delta').className='delta'+(delta===null || delta===0?'':delta>0?' positive':' negative');
    $(id+'-delta').textContent=delta===null?'—':`${delta>0?'+':''}${delta.toLocaleString('pt-BR',{maximumFractionDigits:1})}%`;
    $(id+'-comparison').textContent=delta===null?'Sem comparação disponível':'vs. período anterior';
  }

  function chart(start,end) {
    const daily=dailySales(data.orders,start,end,privateSales);
    const range=salesReportRange(days,data);
    const before=range.comparisonStart?dailySales(data.orders,range.comparisonStart,range.comparisonEnd,privateSales):[];
    if([...daily,...before].some(row=>row.gross===null)) {$('sales-chart').innerHTML='<p class="chart-empty">Bruto indisponível em parte do período. Confira a carga.</p>';return;}
    const style=getComputedStyle($('sales-chart'));
    const width=Math.max(240,$('sales-chart').clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight));
    const height=230,left=60,right=12,top=18,bottom=35;
    const maximum=Math.max(...daily.map(row=>row.gross),...before.map(row=>row.gross),1)*1.1;
    const x=i=>left+(width-left-right)*(daily.length===1?.5:i/(daily.length-1));
    const y=value=>height-bottom-(height-bottom-top)*value/maximum;
    const points=rows=>rows.map((row,index)=>`${x(index)},${y(row.gross)}`).join(' ');
    let grid='';
    for(let i=0;i<=3;i++) {
      const amount=maximum*i/3;
      grid+=`<line x1="${left}" y1="${y(amount)}" x2="${width-right}" y2="${y(amount)}" stroke="#e9e9e9"/><text x="${left-10}" y="${y(amount)+5}" text-anchor="end" fill="#777" font-size="14">${number(amount)}</text>`;
    }
    const indexes=[...new Set([0,Math.floor((daily.length-1)/2),daily.length-1])];
    const labels=indexes.map(i=>`<text x="${x(i)}" y="${height-8}" text-anchor="middle" fill="#777" font-size="14">${shortDate(daily[i].day)}</text>`).join('');
    const dots=daily.map((row,i)=>`<circle cx="${x(i)}" cy="${y(row.gross)}" r="${daily.length===1?5:3}" fill="#e10606"><title>${shortDate(row.day)}: ${money(row.gross)} · ${number(row.orders)} pedidos</title></circle>`).join('');
    const summary=daily.map(row=>`${shortDate(row.day)}: ${money(row.gross)}`).join('; ');
    $('sales-chart').innerHTML=`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Vendas por dia"><title>Vendas brutas diárias</title><desc>${escape(summary)}</desc>${grid}<polyline points="${points(before)}" fill="none" stroke="#b8b8b8" stroke-width="2" stroke-dasharray="5 5"/><polyline points="${points(daily)}" fill="none" stroke="#e10606" stroke-width="3" stroke-linejoin="round"/>${dots}${labels}</svg>`;
  }

  function filteredStock() {
    if(!data.stock) return [];
    const minimum=Number.isFinite($('stock-minimum').valueAsNumber)?Math.max(0,Math.min(9999,Math.floor($('stock-minimum').valueAsNumber))):3;
    const all=(privateSales?kitInventoryRows:inventoryRows)(data.stock,data.orders,data.end,minimum);
    const search=$('stock-search').value.trim().toLocaleLowerCase('pt-BR');
    const state=$('stock-filter').value;
    return all.filter(row=>(state==='all' || state==='priority'&&(privateSales?kitNeedsTvRestock(row):['zero','low'].includes(row.state)) || row.state===state) && `${row.title} ${row.sku} ${row.id}`.toLocaleLowerCase('pt-BR').includes(search));
  }


  function renderGeography(ready, start, end) {
    $('geo-mode').textContent=data.mode==='demo'?'Demonstração · dados fictícios':'Brasil · por UF';
    const paths=[...document.querySelectorAll('.brazil-map [data-uf]')];
    const result=ready?salesByState(data.orders,start,end):null;
    const ranking=result?Object.entries(result.counts).sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])):[];
    const max=ranking[0]?.[1] || 1;
    const names=Object.fromEntries(paths.map(path=>[path.dataset.uf,path.dataset.name]));
    for(const path of paths) {
      const count=result?.counts[path.dataset.uf] || 0;
      path.style.fill=count ? (count/max>.65?'#ba080e':count/max>.3?'#e14347':'#f39b9d') : '#d9d9d6';
      const text=!result?'dados indisponíveis':count?`${number(count)} pedido${count===1?'':'s'} identificado${count===1?'':'s'}`:result.unknown?'nenhuma venda identificada; há pedidos sem destino': 'nenhum pedido no período';
      path.querySelector('title').textContent=path.dataset.name+': '+text;
    }
    $('geo-states').textContent=result && (!result.total || result.located)?number(ranking.length):'—';
    $('geo-orders').textContent=result && (!result.total || result.located)?number(result.located):'—';
    $('geo-list').className=ranking.length?'':'geo-empty';
    $('geo-list').innerHTML=ranking.length?`<ol class="geo-list">${ranking.map(([uf,count])=>`<li class="geo-row"><b>${uf}</b><span>${escape(names[uf])}</span><strong>${number(count)} pedido${count===1?'':'s'}</strong></li>`).join('')}</ol>`:!result?'Aguardando dados de vendas.':result.total?'A fonte de vendas ainda não informa o estado de destino dos pedidos.':'Nenhum pedido pago no período selecionado.';
    $('geo-coverage').textContent=!result?'Os destinos aparecerão quando estiverem disponíveis na fonte de vendas.':result.unknown?`${number(result.unknown)} de ${number(result.total)} pedido${result.total===1?'':'s'} sem UF de destino identificada. O mapa pode estar incompleto.`:'Contagem por pedido pago. Cores mais fortes indicam mais pedidos no período.';
  }

  function renderStock() {
    $('estoque').hidden=false;
    $('export').hidden=privateSales;
    if(!data.stock) {
      $('stock-zero').textContent='—';$('stock-low').textContent='—';
      $('stock-body').innerHTML='<tr><td colspan="5" class="empty-row">Aguardando atualização dos saldos de estoque.</td></tr>';
      $('stock-count').textContent='Estoque atual · independente do período de vendas';
      return;
    }
    const minimum=Number.isFinite($('stock-minimum').valueAsNumber)?Math.max(0,Math.min(9999,Math.floor($('stock-minimum').valueAsNumber))):3;
    const all=(privateSales?kitInventoryRows:inventoryRows)(data.stock,data.orders,data.end,minimum);
    $('stock-zero').textContent=number(all.filter(row=>row.state==='zero').length);
    $('stock-low').textContent=number(all.filter(row=>row.state==='low').length);
    const rows=filteredStock();
    const names={zero:'Zerado',low:'Estoque baixo',ok:'Em estoque',unknown:'Saldo indisponível'};
    $('stock-body').innerHTML=rows.length?rows.map(row=>`<tr><td><strong class="${privateSales?'stock-kit-code':''}">${escape(privateSales?(row.sku||row.id):row.title)}</strong><small>${privateSales?number(row.listingCount)+' anúncios vinculados':escape(row.sku||'Sem SKU')}${privateSales?'': ' · '+escape(row.id)+(row.variation?' · variação '+escape(row.variation):'')+(row.status==='paused'?' · Pausado':'')}${privateSales&&row.priority?' · CAMPEÃO · REPOR':''}</small></td><td class="numeric"><strong>${number(row.quantity)}</strong></td><td class="numeric">${number(row.sold)}</td><td class="numeric">${row.quantity===0?'0 dias':row.coverage===null?'Sem base de giro':row.coverage.toLocaleString('pt-BR',{maximumFractionDigits:1})+' dias'}</td><td><span class="stock-badge ${row.state}">${names[row.state]}</span></td></tr>`).join(''):'<tr><td colspan="5" class="empty-row">Nenhum anúncio encontrado para estes filtros.</td></tr>';
    const stockStamp=data.stockAsOf?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(data.stockAsOf)):null;
    $('stock-count').textContent=`${number(rows.length)} de ${number(all.length)} ${privateSales?'kits':'anúncios / variações'} · estoque atual${stockStamp?' · atualizado em '+stockStamp+' · Brasília':''}`;
  }

  function render() {
    const range=salesReportRange(days,data);
    $('range-label').textContent=`${shortDate(range.start)} a ${shortDate(range.end)} · comparação com ${range.duration===1?'o dia anterior':'os '+range.duration+' dias anteriores'}`;
    if(days===0)$('range-label').textContent=`${shortDate(range.start)}/${range.start.slice(0,4)} a ${shortDate(range.end)}/${range.end.slice(0,4)} · desde a primeira venda registrada`;
    if(days===-1)$('range-label').textContent='Ontem · '+$('range-label').textContent;
    document.body.classList.toggle('period-all',days===0);
    const demo=data.mode==='demo';
    const ready=['demo','live'].includes(data.mode);
    $('connection').className='connection '+data.mode;
    $('connection-title').textContent=demo?'Demonstração · dados fictícios':data.mode==='live'?'Conta conectada · '+data.account:data.mode==='error'?'Atualização indisponível':'Conexão pendente';
    $('connection-copy').textContent=demo?'Os valores abaixo são exemplos para conferir o painel e não representam vendas da RochaPro.':data.mode==='live'?privateSales?'Consulta automática a cada minuto. Valores desconhecidos aparecem como indisponíveis.':'Consulta automática a cada minuto enquanto o painel estiver aberto. Estoque consultado na conta vendedora.':data.message||'Aguardando configuração da fonte de vendas.';
    if(data.mode==='live' && updateError) {
      $('connection').className='connection error';$('connection-title').textContent='Atualização falhou · dados anteriores';$('connection-copy').textContent=updateError+' A data da última consulta permanece abaixo.';
    }
    $('demo').hidden=data.mode==='live';$('demo').textContent=demo?'Voltar à conexão':'Ver demonstração';
    $('scope-status').textContent=privateSales?'Somente kits RochaPro da carga validada. Cancelamentos e devoluções ficam fora das vendas válidas.':data.mode==='live' && data.scope && (data.scope.excludedStock || data.scope.excludedLines)?`${number(data.scope.excludedStock)} anúncios e ${number(data.scope.excludedLines)} itens de pedido fora do recorte ou sem vínculo com a linha RochaPro.`:'Produtos de estética automotiva ficam fora dos indicadores e da reposição.';
    $('export').disabled=!ready;
    if(ready) {
      const summary=salesSummary(data.orders,range.start,range.end,privateSales);
      const previous=salesPreviousSummary(data.orders,range,privateSales);
      kpi('gross',summary.gross,previous.gross,true);kpi('orders',summary.orders,previous.orders);kpi('ticket',summary.ticket,previous.ticket,true);
      $('units').textContent=number(summary.units)+' unidades';
      chart(range.start,range.end);
      const ranking=(privateSales?kitProductRanking:productRanking)(data.orders,range.start,range.end).slice(0,5);
      $('ranking').innerHTML=ranking.length?ranking.map(row=>`<div class="ranking-row"><div class="rank-title"><strong>${escape(row.title)}</strong><span>${number(row.units)} un.</span></div><div class="rank-track"><div style="width:${row.units/ranking[0].units*100}%"></div></div></div>`).join(''):'<p class="chart-empty">Nenhuma venda paga neste período.</p>';
    } else {
      kpi('gross',null,null,true);kpi('orders',null,null);kpi('ticket',null,null,true);
      $('units').textContent='— unidades';
      $('sales-chart').innerHTML='<p class="chart-empty">O histórico aparecerá após a conexão da conta.</p>';
      $('ranking').innerHTML='<p class="chart-empty">Os produtos aparecerão com as vendas confirmadas.</p>';
    }
    // A paid order is not proof that the proceeds have been released.
    $('received-value').textContent='—';$('received-delta').textContent='';
    $('received-comparison').textContent=ready?'Aguardando conciliação financeira':'Aguardando dados';
    if(privateSales) {
      const summary=ready?salesSummary(data.orders,range.start,range.end,true):{};
      const previous=ready?salesPreviousSummary(data.orders,range,true):{};
      kpi('refund',summary.refundGross??null,previous.refundGross??null,true);
      if(ready) $('refund-value').parentElement.querySelector('.kpi-detail').textContent=summary.refundOrders+' pedido'+(summary.refundOrders===1?'':'s')+' · bruto dos itens reembolsados, pela data da venda';
      else $('refund-value').parentElement.querySelector('.kpi-detail').textContent='Bruto dos itens reembolsados, pela data da venda';
      kpi('received',summary.net??null,previous.net??null,true);kpi('fee',summary.fee??null,previous.fee??null,true);kpi('shipping',summary.sellerShipping??null,previous.sellerShipping??null,true);
    }
    renderGeography(ready,range.start,range.end);
    renderStock();
    $('last-update').textContent=demo?'Demonstração com dados fictícios · nenhuma sincronização realizada':data.asOf?(privateSales?'Dados da planilha atualizados em ':'Dados consultados em ')+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Sao_Paulo'}).format(new Date(data.asOf))+' · Brasília':'Nenhuma sincronização realizada';
  }

  async function refresh() {
    if(busy || data.mode==='demo') return;
    busy=true;$('refresh').disabled=true;
    const id=++requestId;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),90000);
    try {
      const response=await fetch('/api/vendas',{cache:'no-store',signal:controller.signal,redirect:'manual'});
      if(response.status===401 || response.status===403 || response.type==='opaqueredirect') {location.assign('/login');return;}
      if(!response.ok) throw new Error('unavailable');
      const next=await response.json();
      if(!['live','disconnected','error'].includes(next.mode) || next.mode==='live'&&(!Array.isArray(next.orders)||(next.stock!==null&&!Array.isArray(next.stock)))) throw new Error('invalid');
      liveData=next;
      if(id!==requestId || data.mode==='demo') return;
      if(next.mode!=='live' && data.mode==='live') {
        updateError=next.message;render();
      } else {data=next;updateError='';render();}
    } catch {
      if(id!==requestId || data.mode==='demo') return;
      if(data.mode==='live') {updateError='Não foi possível atualizar. Os últimos dados carregados continuam na tela.';render();}
      else {$('connection').className='connection error';$('connection-title').textContent='Não foi possível atualizar';$('connection-copy').textContent='Tente novamente em instantes.';}
    } finally {clearTimeout(timeout);busy=false;$('refresh').disabled=data.mode==='demo';}
  }

  document.querySelectorAll('[data-days]').forEach(button=>button.addEventListener('click',()=>{
    days=Number(button.dataset.days);
    document.querySelectorAll('[data-days]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    render();
  }));
  for(const id of ['stock-search','stock-filter','stock-minimum']) $(id).addEventListener(id==='stock-filter'?'change':'input',renderStock);
  $('demo').addEventListener('click',()=>{requestId++;data=data.mode==='demo'?liveData:demoSales(undefined,privateSales);$('refresh').disabled=data.mode==='demo';render();});
  $('refresh').addEventListener('click',refresh);
  $('export').addEventListener('click',()=>{
    if(!['live','demo'].includes(data.mode)) return;
    const lines=[['Origem',data.mode==='demo'?'DEMONSTRAÇÃO — DADOS FICTÍCIOS':'Mercado Livre'],['Recorte','Somente produtos RochaPro'],['Consulta',data.asOf],['Produto','SKU','Anúncio','Variação','Disponível','Vendidos 30 dias','Cobertura em dias','Situação'],...filteredStock().map(row=>[row.title,row.sku,row.id,row.variation,row.quantity,row.sold,row.coverage===null?'':row.coverage.toFixed(1),row.state])];
    const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download=`rochapro-${data.mode==='demo'?'demonstracao-':''}estoque-${data.end}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  render();refresh();
  setInterval(()=>{if(!document.hidden && data.mode!=='demo') refresh();},60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && data.mode!=='demo') refresh();});
  window.addEventListener('resize',()=>{if(['live','demo'].includes(data.mode)) render();});
}

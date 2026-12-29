import {internalDocument,toolsNav} from './internal-ui.mjs';
import {prospectingStyles} from './prospecting-styles.mjs';
import {prospectingChannels,prospectingFields,prospectingStages,prospectingViewTools} from './prospecting-view.mjs';
import {prospectingClient} from './prospecting-client.mjs';

export function prospectingPage(head,nonce,role) {
  const metrics = {
    total:'Total de leads', new:'Novos', contacted:'Contatados', followUp:'Retornos pendentes',
    visits:'Visitas agendadas', proposals:'Propostas', converted:'Clientes convertidos', rate:'Taxa de conversão',
  };
  const selects = [
    ['city','Município','Todos'], ['priority','Prioridade','Todas'], ['segment','Segmento','Todos'],
    ['brand','Marca atendida','Todas'], ['stage','Etapa','Todas'], ['owner','Responsável interno','Todos'],
  ];
  const body = `<main id="main" class="shell prospecting">
    ${toolsNav('prospecting',{prospecting:true})}
    <div class="title-row crm-title">
      <h1>Prospecção de Clientes</h1>
      <div class="crm-header-actions">
        <button type="button" class="button secondary" id="crm-refresh">Atualizar</button>
        ${role === 'admin' ? '<button type="button" class="button secondary" id="crm-import" disabled>Importar CSV</button>' : ''}
        <button type="button" class="button" id="crm-new" disabled>Novo lead</button>
      </div>
    </div>
    <p id="crm-status" class="crm-live" role="status">Carregando a base de prospecção…</p>
    <noscript><p>Ative o JavaScript para usar a ferramenta de prospecção.</p></noscript>
    <dl id="crm-metrics" class="crm-metrics" aria-label="Indicadores da prospecção">
      ${Object.entries(metrics).map(([key,label]) => `<div class="crm-metric"><dt>${label}</dt><dd data-crm-metric="${key}">—</dd></div>`).join('')}
    </dl>
    <section class="crm-panel" aria-labelledby="crm-agenda-title">
      <div class="crm-section-header"><h2 id="crm-agenda-title">Minhas próximas ações</h2><span class="crm-meta">Horário de Brasília</span></div>
      <div id="crm-agenda" class="crm-agenda"></div>
    </section>
    <section class="crm-funnel" aria-labelledby="crm-funnel-title">
      <div class="crm-section-header crm-funnel-header"><h2 id="crm-funnel-title">Funil comercial</h2><button type="button" class="button secondary" id="crm-export" disabled>Exportar CSV</button></div>
      <div class="crm-toolbar">
        <label class="crm-search"><span class="visually-hidden">Buscar empresa, telefone, cidade ou segmento</span><input id="crm-search" type="search" placeholder="Empresa, telefone, cidade ou segmento" autocomplete="off"></label>
        <div class="crm-toggle" role="group" aria-label="Visualização do funil">
          <button id="crm-kanban" type="button" aria-pressed="true">Kanban</button>
          <button id="crm-list" type="button" aria-pressed="false">Lista</button>
        </div>
      </div>
      <details class="crm-filters">
        <summary>Filtros <span id="crm-filter-count"></span></summary>
        <form id="crm-filters" class="crm-filter-grid">
          ${selects.map(([key,label,empty]) => `<label class="crm-field">${label}<select name="${key}"><option value="">${empty}</option></select></label>`).join('')}
          <label class="crm-field">Retorno de<input type="date" name="from"></label>
          <label class="crm-field">Retorno até<input type="date" name="through"></label>
          <div class="crm-actions crm-span"><button id="crm-clear" type="button" class="crm-link">Limpar filtros</button></div>
        </form>
      </details>
      <div class="crm-results-toolbar">
        <span id="crm-count" class="crm-count" aria-live="polite"></span>
        <div class="crm-actions">
          <label class="crm-field" id="crm-lane-control" hidden>Ir para etapa
            <select id="crm-lane-select"><option value="">Selecionar etapa</option>${Object.entries(prospectingStages).map(([key,label]) => `<option value="${key}">${label}</option>`).join('')}</select>
          </label>
          <label class="crm-field">Ordenar por
            <select id="crm-sort"><option value="priority">Prioridade</option><option value="next_action">Próxima ação</option></select>
          </label>
        </div>
      </div>
      <div id="crm-results"></div>
    </section>
    <dialog id="crm-dialog" class="crm-dialog" aria-labelledby="crm-dialog-title">
      <div class="crm-dialog-header">
        <div class="crm-dialog-heading"><h2 id="crm-dialog-title" tabindex="-1"></h2><button type="button" id="crm-close" class="button secondary">Fechar</button></div>
        <div id="crm-dialog-tabs" class="crm-dialog-tabs" role="group" aria-label="Opções da ficha"></div>
      </div>
      <div class="crm-dialog-body">
        <p id="crm-dialog-status" class="crm-dialog-message" role="status"></p>
        <div id="crm-dialog-content" class="crm-dialog-content"></div>
      </div>
    </dialog>
    <footer class="footer"><span><strong>ROCHAPRO</strong><b>/</b> FERRAMENTAS INTERNAS</span><span>Acesso restrito à equipe</span></footer>
  </main>`;
  const script = `<script nonce="${nonce}">(${prospectingClient})(${JSON.stringify(prospectingStages)},${JSON.stringify(prospectingChannels)},${JSON.stringify(prospectingFields)},${prospectingViewTools});</script>`;
  return internalDocument('Prospecção de Clientes',head + '<style>' + prospectingStyles + '</style>',body,script);
}

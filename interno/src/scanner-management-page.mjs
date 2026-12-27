export function managementPanel(){
  return `<section id="management-panel" class="scan-panel scanner-management" hidden aria-labelledby="management-title">
    <button type="button" id="management-back" class="text-button">Voltar ao scanner</button><div class="panel-heading"><h2 id="management-title" tabindex="-1">Andamento do acervo</h2><button type="button" id="management-refresh" class="text-button">Atualizar</button></div>
    <p id="management-status" class="message" role="status"></p><div id="management-summary" class="management-summary"></div>
    <details id="management-storage"><summary>Armazenamento e previsão</summary><div id="management-storage-body"></div></details>
    <label for="management-search">Buscar código ou descrição</label><input id="management-search" type="search" placeholder="Todo o catálogo">
    <div class="chips" aria-label="Filtrar andamento"><button type="button" data-management-filter="all" aria-pressed="true">Todos</button><button type="button" data-management-filter="missing">Sem fotos</button><button type="button" data-management-filter="incomplete">Fotos incompletas</button><button type="button" data-management-filter="measures">Medidas pendentes</button><button type="button" data-management-filter="conflicts">Associações em conflito</button><button type="button" data-management-filter="zero">Kits zerados</button><button type="button" data-management-filter="low">Kits com saldo baixo</button></div>
    <p id="management-count" class="hint"></p><div id="management-rows"></div><button type="button" id="management-more" class="text-button" hidden>Mostrar mais códigos</button>
    <p class="hint">As quatro vistas são frontal, lateral, inclinada a 45° e detalhe. “Não se aplica” exige justificativa. Fotos antigas sem ângulo não completam o padrão automaticamente. Medidas ausentes precisam de conferência de aplicabilidade.</p>
  </section>`;
}

import {internalDocument,internalIcon} from './internal-ui.mjs';
import {registrationPanel} from './scanner-registration-page.mjs';
import {managementPanel} from './scanner-management-page.mjs';

const icons={
  camera:'<path d="M3 8h4l2-3h6l2 3h4v12H3z"/><circle cx="12" cy="13" r="3.5"/>',
  upload:'<path d="M12 16V3m-4 4 4-4 4 4M4 15v5h16v-5"/>',
  arrow:'<path d="m9 5 7 7-7 7"/>',
  book:'<path d="M4 4h6a3 3 0 0 1 2 1 3 3 0 0 1 2-1h6v15h-6a4 4 0 0 0-2 1 4 4 0 0 0-2-1H4zM12 6v13"/>'
};
const icon=name=>'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
const dimLabels={inner:'Ø interno',outer:'Ø externo',length:'Comprimento / altura'};
const measureFields=(prefix,tolerances=false)=>Object.entries(dimLabels).map(([key,label])=>
  `<div><label for="${prefix}-${key}">${label} (mm)</label><input id="${prefix}-${key}" type="number" min="0.001" max="10000" step="any" inputmode="decimal" placeholder="—">${tolerances?`<label for="tol-${key}">Tolerância ± (mm)</label><input id="tol-${key}" type="number" min="0" step="any" inputmode="decimal" placeholder="—">`:''}</div>`).join('');

function adminPanel() {
  return `<section id="admin-panel" class="scan-panel" hidden><h2>Validar referências</h2>
    <p class="hint">Confira o código na peça, na embalagem ou na ficha técnica.</p>
    <label for="admin-code">Código completo da peça</label><input id="admin-code" list="codes" autocomplete="off" placeholder="Buscar código do catálogo">
    <div id="admin-editor" hidden><h3>Ficha da peça</h3>
    <div class="field-grid">${[['description','Descrição'],['supplier','Fornecedor'],['material','Material'],['features','Outras características']].map(([k,l])=>`<div><label for="spec-${k}">${l}</label><input id="spec-${k}" maxlength="240"></div>`).join('')}</div>
    <div class="measures">${measureFields('spec',true)}</div>
    <label for="proof">Origem da conferência</label><input id="proof" maxlength="200" placeholder="Etiqueta, ficha técnica ou identificação da fábrica">
    <label class="check"><input type="checkbox" id="verified">Conferi pessoalmente os dados e o código completo.</label>
    <button class="button secondary" id="save-spec">Salvar ficha conferida</button><hr>
    <h3>Fotos de referência</h3><button id="register-current" class="button secondary">Completar as quatro vistas desta peça</button><p class="hint">Frontal, lateral, 45° e detalhe, com uma quinta foto opcional. O cadastro guiado registra os ângulos e a conferência física.</p><button id="kit-sources" class="text-button">Ver fotos dos kits desta peça</button><div id="source-list" class="library"></div><div id="admin-refs" class="ref-list"></div>
    <div hidden><label for="new-ref">Foto individual legada</label><input type="file" id="new-ref" accept="image/*"><div id="ref-preview" hidden><img id="ref-image" alt="Foto que será salva"><button class="button" id="save-ref">Validar e salvar foto</button></div></div>
    </div><p id="admin-status" class="message" role="status"></p></section>`;
}

export function scannerPage(head,nonce,role) {
  const admin=role==='admin';
  const page=internalDocument('Scanner de peças',head,`
    <main id="main" class="scanner" data-admin="${admin}" data-view="idle">
      <nav class="scanner-nav" aria-label="Localização"><a href="/">${icon('arrow')} Central</a><span>SCANNER DE PEÇAS</span></nav>
      <div id="load-status" class="message" role="status">Carregando catálogo…</div><button id="retry-catalog" class="text-button" hidden>Tentar carregar novamente</button>
      <section id="scan-panel" aria-label="Scanner">
        <article class="capture">
          <div id="stage" class="stage">
            <div id="frame-idle"><div class="idle-symbol" aria-hidden="true">${internalIcon('scan',52)}</div><h1>Que peça é essa?</h1><p>Fotografe uma peça.<br>Confira o código e encontre os kits.</p><img id="sample-img" alt="Referência do catálogo" hidden><span id="sample-caption"></span></div>
            <video id="camera" playsinline muted hidden></video><canvas id="shot" aria-label="Imagem da peça" hidden></canvas>
            <div class="guide" aria-hidden="true"><i></i><i></i><i></i><i></i><span class="scan-beam"></span></div>
            <div class="stage-top"><span id="live-mode">CÂMERA</span><span id="hud-count"></span></div>
            <div class="stage-bottom"><span id="live-status" role="status" aria-live="polite">Posicione a peça</span><span id="live-detail">Mantenha a peça inteira dentro do quadro.</span></div>
            <div id="crop-box" hidden></div>
          </div>
          <div class="capture-actions"><button id="snap" class="button" hidden>${icon('camera')} Capturar imagem</button><button id="stop" class="text-button" hidden>Cancelar</button></div>
          <div id="shot-actions" class="actions-line review-actions" hidden><button class="button" id="analyze-shot">Analisar foto</button><button class="button secondary" id="crop">Recortar foto</button><details><summary>Mais opções da foto</summary><label class="check"><input id="query-detail" type="checkbox">Esta foto mostra só um detalhe ou o interior da peça.</label><p class="hint">Fotos de detalhe são comparadas apenas com detalhes cadastrados e sempre precisam de conferência.</p>${admin?'<button class="text-button" id="validate-shot">Cadastrar esta peça</button>':''}<button class="text-button" id="next">Nova foto</button></details></div>
          <p id="capture-hint" class="hint camera-hint">Uma peça por vez, sobre um fundo claro.</p>
        </article>
      </section>
      <p id="capture-status" class="message" role="status"></p>
      <section id="candidates" class="results-panel" hidden aria-labelledby="results-title"><span class="result-eyebrow">RESULTADO</span><h2 id="results-title" tabindex="-1">Peça encontrada</h2><p id="result-note" class="hint"></p>
        <div id="ai-review" hidden><button type="button" id="analyze-ai" class="button secondary">Comparar foto com IA</button><p class="hint">Envia esta foto reduzida e referências do acervo à OpenAI. A conferência humana continua obrigatória.</p><p id="ai-status" class="message" role="status"></p></div>
        <div id="matches" class="candidate-list"></div>
        <button id="result-again" class="button">${internalIcon('scan',20)} Escanear outra peça</button>
        <details class="result-options"><summary>Conferir leitura</summary><details id="caliper"><summary>Conferir medidas</summary><p class="hint">As medidas são opcionais. Use o paquímetro fora da foto e informe os valores em milímetros. As tolerâncias vêm da ficha.</p><div class="measures">${measureFields('filter')}</div><label for="filter-material">Material conhecido</label><input id="filter-material" list="scanner-materials" placeholder="Deixe em branco se não souber"></details>
        ${admin?`<details id="bench"><summary>Registrar teste de bancada</summary><p class="hint">Reserve uma foto nova, fora das referências cadastradas. Confira a peça com a Nathalia, inclusive quando a análise não encontrar resultado. Os registros ficam nesta sessão; baixe o CSV antes de sair.</p><label for="truth">Código correto (ou SEM-CADASTRO)</label><input id="truth" list="codes" autocomplete="off"><label class="check"><input id="unknown-truth" type="checkbox">A peça não tem referência visual cadastrada.</label><label for="test-reviewer">Conferido por</label><input id="test-reviewer" maxlength="100" placeholder="Nome de quem conferiu fisicamente"><label for="test-conditions">Condições do teste</label><input id="test-conditions" maxlength="200" placeholder="iPhone/Safari, luz, fundo, vista, medidas"><label class="check"><input id="test-verified" type="checkbox">Conferimos fisicamente o código e esta tomada não faz parte das fotos de referência.</label><div class="capture-actions"><button class="button secondary" id="record-test">Registrar resultado</button><button class="text-button" id="export-tests">Baixar resultados (CSV)</button></div><p id="test-totals" class="hint" role="status"></p></details>`:''}</details>
      </section>
      <div class="photo-actions"><button type="button" data-native-photo class="button">${icon('camera')} Tirar foto</button><button type="button" data-import-photo class="button secondary">${icon('upload')} Enviar foto</button><button id="open-camera" class="text-button">${internalIcon('scan',21)} Usar câmera no navegador</button><input id="native-photo" class="photo-input" type="file" accept="image/*" capture="environment" aria-label="Tirar foto com a câmera do celular" tabindex="-1"><input id="upload" class="photo-input" type="file" accept="image/*" aria-label="Escolher uma foto da peça" tabindex="-1"></div>
      ${admin?'<div class="scanner-admin-actions"><button id="register-part" class="button secondary">Cadastrar peça</button><button id="manage-scanner" class="text-button">Andamento do acervo</button></div>':''}
      <details class="camera-options"><summary>Leitura automática · opcional</summary><button id="live-toggle" class="button secondary" hidden>Ativar leitura automática</button></details>
      <section id="kit-panel" class="scan-panel results-panel" hidden aria-labelledby="kit-title"><div class="panel-heading"><h2 id="kit-title" tabindex="-1">Kits relacionados</h2><button id="refresh-kits" class="text-button">Atualizar saldo</button></div><p id="kit-note" class="hint" role="status"></p>
        <div id="confirmed-part"></div><button id="back-candidates" class="text-button">Comparar outras possibilidades</button><div class="chips" aria-label="Filtrar kits"><button data-level="all" aria-pressed="true">Todos</button><button data-level="zero" aria-pressed="false">Zerados</button><button data-level="low" aria-pressed="false">Saldo baixo</button></div><div id="kits"></div><div id="assembly"></div><button class="button secondary" id="next-kit">Escanear outra peça</button>
      </section>
      <details id="scanner-tools" class="scanner-tools"><summary>Mais opções</summary><div class="tools-content">
        <nav class="scan-tabs" aria-label="Scanner"><button data-tab="scan" aria-pressed="true">Scanner</button><button data-tab="library" aria-pressed="false">Acervo</button>${admin?'<button data-tab="admin" aria-pressed="false">Validar base</button>':''}</nav>
        <section class="lookup-panel"><h2>Consultar pelo código</h2><form id="lookup"><label for="code">Código completo da peça</label><div class="input-action"><input id="code" list="codes" placeholder="Digite o código" autocomplete="off" required><button class="button secondary">Consultar</button></div></form></section>
        <section class="reference-panel"><p class="hint" id="ref-count"></p><div id="samples" class="samples"></div><button class="text-button" data-open-library>Ver todo o acervo ${icon('arrow')}</button></section>
      </div></details>
      <section id="library-panel" class="scan-panel" hidden><h2>Acervo de peças</h2><label for="library-search">Pesquisar código, nome ou característica</label><input id="library-search" type="search" placeholder="Buscar em todo o catálogo"><div class="chips" aria-label="Cobertura da base"><button data-coverage="all" aria-pressed="true">Todas</button><button data-coverage="ready" aria-pressed="false">Com foto</button><button data-coverage="missing" aria-pressed="false">Sem foto</button><button data-coverage="measures" aria-pressed="false">Medidas pendentes</button><button data-coverage="technical" aria-pressed="false">Ficha pendente</button></div><details class="catalog-filters"><summary>Filtrar por material e medidas</summary><label for="library-material">Material</label><input id="library-material" list="scanner-materials" placeholder="Material conhecido"><div class="measures">${measureFields('library')}</div><label class="check"><input id="library-unknown" type="checkbox">Incluir fichas com esses dados pendentes</label><p class="hint">Campos vazios não filtram. Uma lacuna pode precisar de conferência de aplicabilidade.</p></details><p id="coverage-summary" class="hint"></p><p id="library-count" class="hint"></p><div id="library" class="library"></div><button id="library-more" class="text-button" hidden>Mostrar mais peças</button></section>
      ${admin?adminPanel():''}
      ${admin?registrationPanel()+managementPanel():''}
      <datalist id="codes"></datalist><datalist id="scanner-materials"></datalist>
      <footer class="scanner-footer">ROCHAPRO <span>/</span> ACERVO BORRACHAS ROCHA</footer>
    </main>`,`<script type="module" nonce="${nonce}" src="/scanner-de-pecas/scanner-client.mjs"></script>`);
  // Keep the scanner theme after the shared light styles, and load its layout
  // before rendering the body so a cold stylesheet request cannot flash it.
  return page.replace('</head>','<style id="scanner-critical-theme">:root{color-scheme:dark;background:#09090b}body{background:#09090b;color:#f6f4f5}</style><link rel="stylesheet" href="/scanner-de-pecas/scanner.css">'+(admin?'<link rel="stylesheet" href="/scanner-de-pecas/scanner-registration.css"><link rel="stylesheet" href="/scanner-de-pecas/scanner-management.css">':'')+'</head>');
}

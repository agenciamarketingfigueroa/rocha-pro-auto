import {internalDocument,internalIcon} from './internal-ui.mjs';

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
    <h3>Fotos de referência</h3><button id="kit-sources" class="text-button">Ver fotos dos kits desta peça</button><div id="source-list" class="library"></div><div id="admin-refs" class="ref-list"></div>
    <label for="new-ref">Adicionar foto individual</label><input type="file" id="new-ref" accept="image/*">
    
    <div id="ref-preview" hidden><img id="ref-image" alt="Foto que será salva"><button class="button" id="save-ref">Validar e salvar foto</button></div>
    </div><p id="admin-status" class="message" role="status"></p></section>`;
}

export function scannerPage(head,nonce,role) {
  const admin=role==='admin';
  return internalDocument('Scanner de peças',head,`
    <main id="main" class="scanner" data-admin="${admin}">
      <nav class="crumb" aria-label="Localização"><a href="/">Central de ferramentas</a>${icon('arrow')}<span>Expedição</span></nav>
      <header class="scan-title"><div><h1>Scanner de peças</h1><p>Identifique a peça na bancada e consulte os kits que precisam dela.</p></div></header>
      <nav class="scan-tabs" aria-label="Scanner"><button data-tab="scan" aria-pressed="true">${internalIcon('scan',18)} Escanear</button><button data-tab="library" aria-pressed="false">${icon('book')} Referências</button>${admin?'<button data-tab="admin" aria-pressed="false">Validar base</button>':''}</nav>
      <div id="load-status" class="message" role="status">Carregando catálogo…</div>
      <section id="scan-panel"><div class="scan-layout">
        <article class="capture scan-panel"><div class="panel-heading"><h2>Captura da peça</h2>${internalIcon('scan',22)}</div>
          <div id="stage" class="stage"><div class="guide" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
          <div id="frame-idle"><img id="sample-img" alt="" hidden><span id="sample-caption"></span></div>
          <video id="camera" playsinline muted hidden></video><canvas id="shot" aria-label="Foto da peça para análise ou recorte" hidden></canvas><div id="crop-box" hidden></div></div>
          <p id="capture-hint" class="hint">Enquadre uma única peça sobre um fundo liso e claro.</p>
          <div class="capture-actions"><button id="open-camera" class="button">${icon('camera')} Escanear peça</button>
          <button id="snap" class="button" hidden>${icon('camera')} Capturar foto</button>
          <label for="upload" class="button secondary upload-button">${icon('upload')} Enviar foto<input id="upload" type="file" accept="image/*"></label>
          <button id="stop" class="button secondary" hidden>Fechar câmera</button></div>
          <div id="shot-actions" class="actions-line" hidden><button class="text-button" id="crop">Recortar foto</button>${admin?'<button class="text-button" id="validate-shot">Validar esta foto</button>':''}<button class="text-button" id="next">Escanear próxima peça</button></div>
          <p id="capture-status" class="message" role="status"></p></article>
        <aside class="scan-side"><section class="scan-panel"><h2>Consultar por código</h2><p class="hint">Use o código completo da peça ou do fornecedor.</p>
          <form id="lookup"><label for="code">Código da peça</label><div class="input-action"><input id="code" list="codes" placeholder="Digite o código" autocomplete="off" required><button class="button secondary">Consultar</button></div></form></section>
          <section class="scan-panel"><div class="panel-heading"><h2>Referências da bancada</h2>${icon('book')}</div><p class="hint" id="ref-count"></p><div id="samples" class="samples"></div><button class="text-button" data-open-library>Ver todas as referências ${icon('arrow')}</button></section></aside>
        </div></section>
      <section id="library-panel" class="scan-panel" hidden><h2>Referências da bancada</h2><label for="library-search">Pesquisar código ou descrição</label><input id="library-search" type="search" placeholder="Buscar peça"><div class="chips" aria-label="Cobertura da base"><button data-coverage="all" aria-pressed="true">Todas as peças</button><button data-coverage="ready" aria-pressed="false">Com foto</button><button data-coverage="missing" aria-pressed="false">Precisam de foto</button></div><p id="library-count" class="hint"></p><div id="library" class="library"></div><button id="library-more" class="text-button" hidden>Mostrar mais peças</button></section>
      ${admin?adminPanel():''}
      <section id="candidates" class="scan-panel results-panel" hidden aria-labelledby="results-title"><h2 id="results-title" tabindex="-1">Comparar possibilidades</h2><p id="result-note" class="hint"></p>
        <details id="caliper"><summary>Filtrar pelas medidas do paquímetro</summary><div class="measures">${measureFields('filter')}</div></details>
        <div id="matches" class="candidate-list"></div>
        ${admin?`<details id="bench"><summary>Teste de bancada com a Nath</summary><p class="hint">Avalie a primeira análise desta captura com o código conferido em mãos. Use uma foto nova a cada teste.</p><label for="truth">Código correto</label><input id="truth" list="codes" autocomplete="off"><label class="check"><input id="unknown-truth" type="checkbox">A peça não tem referência visual cadastrada.</label><div class="capture-actions"><button class="button secondary" id="record-test">Registrar resultado</button><button class="text-button" id="export-tests">Baixar resultados (CSV)</button></div><p id="test-totals" class="hint" role="status"></p></details>`:''}</section>
      <section id="kit-panel" class="scan-panel results-panel" hidden aria-labelledby="kit-title"><div class="panel-heading"><h2 id="kit-title" tabindex="-1">Kits relacionados</h2><button id="refresh-kits" class="text-button">Atualizar saldo</button></div><p id="kit-note" class="hint" role="status"></p>
        <div class="chips" aria-label="Filtrar kits"><button data-level="all" aria-pressed="true">Todos</button><button data-level="zero" aria-pressed="false">Zerados</button><button data-level="low" aria-pressed="false">Saldo baixo</button></div><div id="kits"></div>
        <button class="button secondary" id="next-kit">Escanear próxima peça</button></section>
      <datalist id="codes"></datalist>
    </main>`,`<link rel="stylesheet" href="/scanner-de-pecas/scanner.css"><script type="module" nonce="${nonce}" src="/scanner-de-pecas/scanner-client.mjs"></script>`);
}

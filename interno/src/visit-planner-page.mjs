import {internalDocument,toolsNav} from './internal-ui.mjs';

const styles=`
.visit-shell [hidden]{display:none!important}
.visit-shell{max-width:1020px}.visit-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
.visit-panel{padding:18px;margin-bottom:16px}.visit-panel h2{font-size:1.2rem;margin:0 0 12px}.visit-panel h3{font-size:1rem;margin:0 0 6px}
.visit-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.visit-wide{grid-column:1/-1}
.visit-panel label{display:grid;gap:5px;font-weight:700;font-size:.9rem}.visit-panel :is(input,select,textarea){min-width:0;width:100%;min-height:44px;font:inherit;font-size:16px;color:var(--ink);background:#fff;border:1px solid #aaa;border-radius:8px;padding:8px;text-align:left}
.visit-panel input[type=checkbox]{width:22px;min-height:22px;margin:0;accent-color:var(--red)}.visit-panel textarea{resize:vertical}
.visit-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}.visit-actions .button{min-height:44px;justify-content:center}
.visit-results{max-height:25rem;overflow:auto;margin-top:10px}.visit-results label{display:grid;grid-template-columns:22px 1fr;gap:10px;align-items:center;border-bottom:1px solid #e5e5e5;min-height:52px;padding:7px 4px;cursor:pointer}
.visit-results small,.visit-note{display:block;font-size:.86rem;color:var(--muted)}.visit-count{color:var(--muted);font-size:.9rem;margin:5px 0}
.visit-order{list-style:none;padding:0;margin:0}.visit-order>li{padding:9px 0;border-bottom:1px solid #ddd;overflow-wrap:anywhere}.visit-order>li:last-child{border-bottom:0}
.visit-row{display:flex;justify-content:space-between;align-items:center;gap:8px}.visit-row .button{min-height:44px;padding:8px 10px}.visit-order details{margin:7px 0}.visit-order summary{cursor:pointer;padding:4px 0;color:#8a0c0c;font-size:.9rem}
.visit-status{min-height:1.5em;margin:8px 0 15px}.visit-status[data-error=true]{color:#a01616;font-weight:700}.visit-next{border-left:4px solid var(--red)}
.visit-next p{margin:4px 0}.visit-map{display:block;width:100%;height:auto;border-radius:8px;margin:10px 0}.visit-history{padding-left:20px}.visit-history li{overflow-wrap:anywhere;margin-bottom:7px}.visit-history p{white-space:pre-wrap;margin:2px 0}
@media(max-width:720px){.visit-grid{grid-template-columns:minmax(0,1fr)}.visit-panel{padding:14px}.visit-results{max-height:19rem}.visit-actions>.button{flex:1 1 auto}.visit-shell .title-row{gap:8px}}
@media(max-width:385px){.visit-fields{grid-template-columns:minmax(0,1fr)}.visit-row{align-items:flex-start}.visit-row .button{padding-inline:8px}}
`;

export function visitPlannerPage(head,nonce) {
  const body=`<main id="main" class="shell visit-shell">${toolsNav('prospecting',{prospecting:true})}
    <div class="title-row"><h1>Planejar visitas</h1><a class="button secondary" href="/prospeccao">Voltar à Prospecção</a></div>
    <p class="visit-status" id="visit-status" role="status">Carregando clientes e roteiros…</p>
    <section class="panel visit-panel" aria-labelledby="visit-saved"><h2 id="visit-saved">Meus roteiros</h2>
      <div class="visit-actions"><label class="visit-wide">Retomar roteiro<select id="visit-routes"><option value="">Selecione uma rota</option></select></label><button type="button" class="button secondary" data-act="new">Novo roteiro</button></div>
    </section>
    <section class="panel visit-panel visit-next" id="visit-next" aria-live="polite" hidden></section>
    <div class="visit-grid" id="visit-editor" hidden>
      <div><section class="panel visit-panel" aria-labelledby="visit-choose"><h2 id="visit-choose">Selecionar clientes</h2>
        <div class="visit-fields" id="visit-filters">
          <label class="visit-wide">Buscar empresa, endereço ou segmento<input name="search" type="search"></label>
          <label>Cidade<select name="city"></select></label><label>Região<select name="region"></select></label>
          <label>Prioridade<select name="priority"></select></label><label>Etapa<select name="stage"></select></label>
          <label class="visit-wide">Agenda<select name="pending"><option value="">Todas as visitas</option><option value="yes">Visitas pendentes</option></select></label>
        </div>
        <p class="visit-count" id="visit-count"></p><div class="visit-results" id="visit-results"></div>
      </section></div>
      <div><section class="panel visit-panel" aria-labelledby="visit-config"><h2 id="visit-config">Data e percurso</h2>
        <form class="visit-fields" id="visit-form">
          <label>Data da rota<input type="date" name="date" required></label><label>Hora de saída<input type="time" name="depart" required></label>
          <label>Atendimento por cliente (min)<input type="number" name="minutes" min="5" max="240" required></label>
          <label>Primeira parada obrigatória<select name="priority"></select></label>
          <label>Saída<select name="origin"><option value="base">Rocha Pro</option><option value="address">Endereço manual</option><option value="current">Localização atual</option></select></label>
          <label>Chegada<select name="end"><option value="return">Voltar à origem</option><option value="address">Outro endereço</option><option value="last">Último cliente</option></select></label>
          <label class="visit-wide" id="visit-origin-address" hidden>Endereço de saída<input name="originAddress" maxlength="360"></label>
          <label class="visit-wide" id="visit-end-address" hidden>Endereço de chegada<input name="endAddress" maxlength="360"></label>
          <div class="visit-wide" id="visit-gps" hidden><button type="button" class="button secondary" data-act="gps">Usar minha localização</button><small class="visit-note">Se salvar o roteiro, a posição será guardada com a rota para retomada.</small></div>
        </form>
        <p class="visit-note" id="visit-service" hidden></p>
      </section>
      <section class="panel visit-panel" aria-labelledby="visit-order-title"><h2 id="visit-order-title">Ordem das paradas</h2>
        <ol class="visit-order" id="visit-order"></ol>
        <div class="visit-actions"><button type="button" class="button" data-act="estimate">Sugerir sequência</button><button type="button" class="button secondary" data-act="measure">Medir ordem atual</button><button type="button" class="button secondary" data-act="save">Salvar roteiro</button></div>
        <div id="visit-estimate" aria-live="polite"></div><div id="visit-suggestions"></div>
      </section></div>
    </div><section class="panel visit-panel" id="visit-history" hidden></section>
  </main>`;
  return internalDocument('Planejar visitas',head+`<style>${styles}</style>`,body,
    `<script type="module" nonce="${nonce}" src="/prospeccao/visitas/visit-planner-client.mjs"></script>`);
}

import {selectFleetView} from './fleet-domain.mjs';
import {renderFleetSlide} from './fleet-view.mjs';
import {dayInSaoPaulo,shiftDay} from './sales-core.mjs';

// Query only the slide on screen. Each slide retains its own filters while
// rotating. A late response belongs exclusively to its original selection.
export function fleetController(onUpdate) {
  const screens = new Map();
  const screenFor = type => {
    if (!screens.has(type)) screens.set(type, {
      filters:{model:type === 'fleet-detail' ? 'Nissan Frontier' : '', uf:'', sort:'quantity'},
      query:null, options:null, choseModel:false
    });
    return screens.get(type);
  };

  async function load(type, screen, query, params) {
    try {
      const response = await fetch('/api/vendas/frota?' + params, {
        cache:'no-store', redirect:'manual', signal:AbortSignal.timeout(30000)
      });
      if (response.status === 401 || response.status === 403 || response.type === 'opaqueredirect') {
        location.assign('/login');
        return;
      }
      if (!response.ok) throw new Error('FROTA');
      const result = await response.json();
      if (!['ready','pending'].includes(result.state) || result.state === 'ready' && !result.snapshot) throw new Error('FROTA');
      if (screen.query !== query) return;
      query.snapshot = result.snapshot || null;
      query.state = result.state;
      query.refreshError = false;
      if (query.snapshot) {
        screen.options = {available_models:query.snapshot.available_models, available_ufs:query.snapshot.available_ufs};
        if (type === 'fleet-detail' && !screen.choseModel && !screen.options.available_models.includes(screen.filters.model) && screen.options.available_models.length) {
          screen.filters.model = screen.options.available_models[0];
        }
      }
    } catch {
      query.state = query.snapshot ? 'ready' : 'error';
      query.refreshError = Boolean(query.snapshot);
    } finally {
      query.pending = false;
      if (screen.query === query) onUpdate(type);
    }
  }

  function present(type, sales, catalog, map, commercialError) {
    const screen = screenFor(type);
    const detail = type === 'fleet-detail';
    const params = new URLSearchParams();
    if (screen.filters.model) params.set('model', screen.filters.model);
    if (screen.filters.uf) params.set('uf', screen.filters.uf);
    const key = params.toString();
    if (screen.query?.key !== key) screen.query = {key, state:'loading', snapshot:null, checked:0};
    const query = screen.query;
    const demo = sales.mode === 'demo';
    if (!demo && !query.pending && Date.now() - query.checked >= 60000) {
      query.pending = true;
      query.checked = Date.now();
      load(type, screen, query, params);
    }
    const snapshot = demo ? null : query.snapshot;
    const view = selectFleetView(snapshot || screen.options || {}, sales, catalog, screen.filters, detail);
    const month = snapshot?.reference_month;
    const thisMonth = dayInSaoPaulo().slice(0,7);
    const previousMonth = shiftDay(thisMonth+'-01', -1).slice(0,7);
    if (screen.filters.model && !view.options.models.some(option => option.key === screen.filters.model)) {
      view.options.models.push({key:screen.filters.model,label:screen.filters.model});
    }
    const status = {
      state:demo ? 'demo' : query.state, referenceMonth:month, updatedAt:snapshot?.as_of,
      source:'Senatran / RENAVAM', sourceUrl:snapshot?.source,
      stale:Boolean(month && month < previousMonth), refreshError:query.refreshError,
      salesAsOf:sales.asOf, stockAsOf:sales.stockAsOf, commercialError:commercialError || sales.stockError
    };
    return {html:renderFleetSlide(type, view, status, map), view};
  }

  function change(type, field, value) {
    const screen = screenFor(type);
    if (field === 'model') screen.choseModel = true;
    if (['model','uf','sort'].includes(field)) screen.filters[field] = value;
  }
  return {present, change};
}

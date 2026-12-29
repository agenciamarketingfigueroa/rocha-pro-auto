import {
  prospectingStages as stages, prospectingChannels as channels,
  prospectingFields as fields, prospectingViewTools,
} from './prospecting-view.mjs';

function prospectingClient() {
  const view = prospectingViewTools(stages,channels,fields);
  const esc = view.escape;
  const byId = id => document.getElementById('crm-' + id);
  const apiPath = '/api/prospeccao/';
  const leadPath = id => 'leads/' + encodeURIComponent(id);
  const filters = byId('filters');
  const search = byId('search');
  const sort = byId('sort');
  const results = byId('results');
  const dialog = byId('dialog');
  const dialogBody = byId('dialog-content');
  const dialogTabs = byId('dialog-tabs');
  const dialogTitle = byId('dialog-title');
  const dialogStatus = byId('dialog-status');
  const listStatus = byId('status');
  const stageOptions = Object.entries(stages);
  const priorities = [['P1','P1'],['P2','P2'],['P3','P3']];
  const state = {
    leads:[], owners:[], viewer:null, matches:[], revision:0, dialogRequest:0,
    view:matchMedia('(max-width: 685px)').matches ? 'list' : 'kanban',
    ready:false, saving:false, dragging:null, moving:false, detail:null, panel:null, csv:null,
  };

  function status(element,message,error = null) {
    element.textContent = message;
    element.toggleAttribute('data-error',Boolean(error));
    if (error?.status === 401) {
      const link = document.createElement('a');
      link.href = '/login';
      link.textContent = 'Entrar';
      element.append(link);
    }
  }

  async function request(path,method = 'GET',payload) {
    const options = {method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
    if (payload !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(payload);
    }
    const response = await fetch(apiPath + path,options).catch(() => {
      throw new Error('A conexão foi interrompida. Confira a conexão e tente novamente.');
    });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body) {
      const error = new Error(body?.error || 'A prospecção está indisponível. Tente novamente.');
      error.status = response.status;
      throw error;
    }
    return body;
  }

  const ownerName = id => state.owners.find(owner => owner.id === id)?.name || id || '';
  const ownerChoices = () => state.owners.map(owner => [owner.id,owner.name]);
  const options = (values,current) => values.map(([value,label]) =>
    `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`).join('');
  const button = (action,label,extra = '') => `<button type="button" class="crm-link" ${action} ${extra}>${label}</button>`;
  const priority = lead => lead.priority
    ? `<span class="crm-priority" data-priority="${esc(lead.priority)}">${esc(lead.priority)}</span>`
    : '';

  function updateFilterOptions() {
    const values = {
      city:[['','Todos'],...view.choices(state.leads.map(lead => lead.city))],
      priority:[['','Todas'],...priorities,['unassigned','Sem prioridade']],
      segment:[['','Todos'],...view.choices(state.leads.map(lead => lead.segment))],
      brand:[['','Todas'],...view.choices(state.leads.flatMap(view.brands))],
      stage:[['','Todas'],...stageOptions],
      owner:[['','Todos'],...ownerChoices(),['unassigned','Sem responsável']],
    };
    for (const [key,list] of Object.entries(values)) {
      const select = filters.elements[key];
      select.innerHTML = options(list,select.value);
    }
  }

  function renderAgenda() {
    const groups = view.agenda(state.leads,state.viewer,new Date());
    const labels = {overdue:'Vencidos',today:'Hoje',upcoming:'Próximos 7 dias'};
    byId('agenda').innerHTML = Object.entries(groups).map(([key,leads]) => `
      <section class="crm-agenda-group" aria-labelledby="crm-agenda-${key}">
        <h3 id="crm-agenda-${key}">${labels[key]} <span class="crm-stage-count">${leads.length}</span></h3>
        ${leads.length ? `<ul class="crm-items">${leads.map(lead => `<li>
          <button type="button" class="crm-agenda-lead" data-open="${esc(lead.id)}"><strong>${esc(lead.company)}</strong>
            <span>${esc([view.displayDate(lead.next_action_at),lead.next_action].filter(Boolean).join(' · '))}</span>
          </button>${button(`data-contact="${esc(lead.id)}"`,'Registrar',`aria-label="Registrar contato com ${esc(lead.company)}"`)}</li>`).join('')}</ul>`
          : '<p class="crm-empty">Sem compromissos.</p>'}
      </section>`).join('');
  }

  function renderBoard(leads,stageFilter) {
    const today = view.localDate(new Date()).slice(0,10);
    return `<div class="crm-board" tabindex="0" role="region" aria-label="Colunas do funil de prospecção">
      ${stageOptions.filter(([key]) => !stageFilter || key === stageFilter).map(([key,label]) => {
        const lane = leads.filter(lead => lead.stage === key);
        return `<section class="crm-lane" id="crm-lane-${key}" data-lane="${key}" aria-labelledby="crm-stage-${key}">
          <h3 id="crm-stage-${key}">${label} <span class="crm-stage-count">${lane.length}</span></h3>
          ${lane.length ? lane.map(lead => {
            const due = view.displayDate(lead.next_action_at);
            const overdue = due && view.localDate(lead.next_action_at).slice(0,10) < today && !['lost','converted'].includes(lead.stage);
            const description = [lead.city,lead.segment].filter(Boolean).join(' · ');
            return `<article class="crm-card" draggable="true" data-card="${esc(lead.id)}">
              <button type="button" class="crm-card-main" data-open="${esc(lead.id)}"><span>${esc(lead.company)}</span>${priority(lead)}</button>
              <div class="crm-card-meta"><span>${esc(description)}</span>
                ${lead.owner_id ? `<span>${esc(ownerName(lead.owner_id))}</span>` : ''}
                ${due ? `<span${overdue ? ' data-overdue' : ''}>Retorno ${esc(due)}</span>` : ''}
              </div>
            </article>`;
          }).join('') : '<p class="crm-lane-empty">Sem leads</p>'}
        </section>`;
      }).join('')}</div>`;
  }

  function renderList(leads) {
    const label = text => `<span class="crm-mobile-label">${text}</span>`;
    return `<ul class="crm-list" role="list" aria-label="Lista de leads">
      <li aria-hidden="true"><span>Empresa</span><span>Etapa</span><span>Responsável interno</span><span>Próximo retorno</span><span>Ações</span></li>
      ${leads.map(lead => `<li>
        <div class="crm-list-company">
          <button type="button" class="crm-card-main" data-open="${esc(lead.id)}"><span>${esc(lead.company)}</span>${priority(lead)}</button>
          <span class="crm-list-detail">${esc([lead.city,lead.segment,lead.phone].filter(Boolean).join(' · '))}</span>
        </div>
        <span>${label('Etapa')}${esc(stages[lead.stage] || '—')}</span>
        <span>${label('Responsável')}${esc(ownerName(lead.owner_id) || '—')}</span>
        <span>${label('Retorno')}${esc(view.displayDate(lead.next_action_at) || '—')}</span>
        ${button(`data-contact="${esc(lead.id)}"`,'Registrar',`aria-label="Registrar contato com ${esc(lead.company)}"`)}
      </li>`).join('')}</ul>`;
  }

  function renderResults() {
    byId('kanban').setAttribute('aria-pressed',state.view === 'kanban');
    byId('list').setAttribute('aria-pressed',state.view === 'list');
    if (!state.ready) return;
    const filter = Object.fromEntries(new FormData(filters));
    const count = Object.values(filter).filter(Boolean).length;
    const selected = view.filtered(state.leads,{...filter,search:search.value,sort:sort.value});
    const scroll = results.querySelector('.crm-board')?.scrollLeft || 0;
    state.matches = selected;
    byId('filter-count').textContent = count ? `(${count})` : '';
    byId('count').textContent = `${selected.length} ${selected.length === 1 ? 'lead' : 'leads'}`;
    byId('export').disabled = !selected.length;
    byId('lane-control').hidden = state.view !== 'kanban' || Boolean(filter.stage) || !selected.length;
    for (const [key,value] of Object.entries(view.metrics(selected))) {
      document.querySelector(`[data-crm-metric="${key}"]`).textContent = String(value);
    }
    if (!selected.length) {
      results.innerHTML = `<p class="crm-panel crm-empty">${state.leads.length ? 'Nenhum lead para os filtros selecionados.' : 'Nenhum lead cadastrado.'}</p>`;
      return;
    }
    results.innerHTML = state.view === 'kanban' ? renderBoard(selected,filter.stage) : renderList(selected);
    const board = results.querySelector('.crm-board');
    if (board) board.scrollLeft = scroll;
  }

  function renderListData() {
    updateFilterOptions();
    renderAgenda();
    renderResults();
  }

  async function refresh({announce = true} = {}) {
    const revision = state.revision;
    byId('refresh').disabled = true;
    if (announce) status(listStatus,'Consultando a base de prospecção…');
    try {
      const {leads,owners,viewer} = await request('leads');
      if (revision !== state.revision) return;
      Object.assign(state,{leads,owners,viewer,ready:true});
      byId('new').disabled = false;
      if (byId('import')) byId('import').disabled = viewer.role !== 'admin';
      renderListData();
      if (announce) status(listStatus,'');
    } catch (error) {
      if (revision === state.revision) status(listStatus,error.message,error);
    } finally {
      byId('refresh').disabled = false;
    }
  }

  function storeLead(lead) {
    const index = state.leads.findIndex(item => item.id === lead.id);
    if (index >= 0 && state.leads[index].version > lead.version) return;
    ++state.revision;
    if (index < 0) state.leads.push(lead);
    else state.leads[index] = lead;
    renderListData();
  }

  function openWindow(title,panel) {
    dialogTitle.textContent = title;
    dialogTabs.replaceChildren();
    dialogBody.replaceChildren();
    status(dialogStatus,'');
    state.panel = panel;
    dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    dialogTitle.focus({preventScroll:true});
  }

  const detailModes = {overview:'Ficha',interaction:'Registrar contato',history:'Histórico',edit:'Editar ficha'};

  function openDetailTab(mode) {
    state.panel = mode;
    const lead = state.detail.lead;
    dialogTabs.innerHTML = Object.entries(detailModes).map(([key,label]) =>
      button(`data-mode="${key}"`,label,`aria-pressed="${mode === key}"`)).join('');
    if (mode === 'overview') dialogBody.innerHTML = renderDetails(lead);
    if (mode === 'history') dialogBody.innerHTML = renderHistory(state.detail.history);
    if (mode === 'edit') dialogBody.innerHTML = leadForm(lead);
    if (mode === 'interaction') dialogBody.innerHTML = interactionForm(lead);
    dialog.scrollTop = 0;
  }

  async function openLead(id,mode = 'overview',message = '') {
    const ticket = ++state.dialogRequest;
    const cached = state.leads.find(lead => lead.id === id);
    state.detail = null;
    openWindow(cached?.company || 'Ficha do lead','loading');
    status(dialogStatus,'Carregando a ficha…');
    try {
      const detail = await request(leadPath(id));
      if (ticket !== state.dialogRequest || !dialog.open) return;
      state.detail = detail;
      if (!cached || detail.lead.version > cached.version) storeLead(detail.lead);
      dialogTitle.textContent = detail.lead.company;
      openDetailTab(mode);
      status(dialogStatus,message);
    } catch (error) {
      if (ticket === state.dialogRequest && dialog.open) status(dialogStatus,error.message,error);
    }
  }

  function renderDetails(lead) {
    const links = view.contactLinks(lead);
    const external = (url,label,styles = '') => `<a ${styles} href="${esc(url)}"${url.startsWith('https:') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(label)}</a>`;
    const order = [
      'stage','priority','owner_id','contact_name','next_action','next_action_at','first_contact_at','last_contact_at',
      'last_contact_channel','products','notes','loss_reason','city','segment','brands','phone','social','address',
      'starting_point','map_url','additional_source','source_contacted','source_notes',
    ];
    return `${links.length ? `<nav class="crm-contact-links" aria-label="Atalhos de contato">${links.map(([label,url]) => external(url,label,'class="button secondary"')).join('')}</nav>` : ''}
      <dl class="crm-detail">${order.map(key => {
        const value = view.displayValue(key,lead[key],ownerName);
        const url = ['social','map_url','additional_source'].includes(key) ? view.safeUrl(value) : null;
        return `<div><dt>${fields[key]}</dt><dd>${url ? external(url.href,value) : esc(value || '—')}</dd></div>`;
      }).join('')}</dl>`;
  }

  function renderHistory(history) {
    const titles = {created:'Ficha criada',imported:'Lead importado',updated:'Ficha atualizada',interaction:'Contato registrado'};
    if (!history.length) return '<p class="crm-empty">Nenhuma alteração registrada.</p>';
    return `<ol class="crm-timeline">${history.map(event => {
      const occurred = view.displayDate(event.occurred_at || event.created_at);
      const recorded = view.displayDate(event.created_at);
      const times = occurred + (occurred !== recorded ? ` · Registro em ${recorded}` : '');
      const changes = Object.entries(event.changes || {}).filter(([key]) => fields[key]);
      const title = event.kind==='updated'&&event.channel==='visit'?'Visita registrada':titles[event.kind] || 'Alteração registrada';
      return `<li><strong>${title}${event.channel ? ' · ' + esc(channels[event.channel] || event.channel) : ''}</strong>
        <small>${esc(times)} · ${esc(event.actor_name || ownerName(event.actor_id) || 'Usuário')}</small>
        ${event.summary ? `<p>${esc(event.summary)}</p>` : ''}
        ${changes.length ? `<details><summary>Campos alterados (${changes.length})</summary><ul class="crm-timeline-changes">
          ${changes.map(([key,change]) => {
            const before = view.displayValue(key,change?.before,ownerName) || '—';
            const after = view.displayValue(key,change?.after,ownerName) || '—';
            return `<li><strong>${fields[key]}</strong> · ${esc(before)} → ${esc(after)}</li>`;
          }).join('')}
        </ul></details>` : ''}
      </li>`;
    }).join('')}</ol>`;
  }

  const smallFields = new Set(['company','city','segment','contact_name','phone','source_contacted']);
  const longFields = new Set(['source_notes','notes']);
  function editField(key,lead,configuration = {}) {
    const value = lead[key] ?? '';
    const label = configuration.label || fields[key];
    const limits = configuration.limit || (smallFields.has(key) ? 200 : longFields.has(key) ? 12000 : 2000);
    const required = configuration.required ? ' required' : '';
    let field;
    if (configuration.options) field = `<select name="${key}"${required}>${options(configuration.options,value)}</select>`;
    else if (configuration.area || /[\r\n]/.test(value)) field = `<textarea name="${key}" maxlength="${limits}"${required}>${esc(value)}</textarea>`;
    else {
      const type = configuration.type || 'text';
      const formatted = type === 'datetime-local' ? view.localDate(value) : value;
      field = `<input type="${type}" name="${key}" value="${esc(formatted)}"${type === 'datetime-local' ? '' : ` maxlength="${limits}"`}${required}>`;
    }
    return `<label class="crm-field${configuration.wide ? ' crm-span' : ''}">${label}${field}</label>`;
  }

  function dateField(key,lead) {
    const label = key === 'occurred_at' ? 'Data do contato' : fields[key];
    return editField(key,lead,{type:'datetime-local',label:label + ' (Brasília)'});
  }

  function leadForm(lead = {}) {
    const isNew = !lead.id;
    const currentOwners = ownerChoices();
    if (lead.owner_id && !currentOwners.some(([id]) => id === lead.owner_id)) {
      currentOwners.push([lead.owner_id,ownerName(lead.owner_id)]);
    }
    return `<form id="crm-lead-form">
      <div class="crm-form-grid">
        ${editField('company',lead,{required:true,wide:true})}
        ${editField('stage',{...lead,stage:lead.stage || 'new'},{options:stageOptions})}
        ${editField('priority',lead,{options:[['','Sem prioridade'],...priorities]})}
        ${editField('owner_id',lead,{options:[['','Sem responsável'],...currentOwners]})}
        ${editField('contact_name',lead)}
        ${editField('phone',lead,{type:'tel'})}
        ${editField('social',lead,{area:true})}
        ${editField('city',lead)}
        ${editField('segment',lead)}
        ${editField('brands',lead)}
        ${editField('address',lead)}
        ${editField('next_action',lead)}
        ${dateField('next_action_at',lead)}
        ${editField('products',lead,{area:true,wide:true})}
        ${editField('notes',lead,{area:true,wide:true})}
        ${editField('loss_reason',lead,{area:true,wide:true})}
      </div>
      <details class="crm-form-actions"><summary>Origem e dados da planilha</summary>
        <div class="crm-form-grid">
          ${['starting_point','map_url','additional_source','source_contacted'].map(key => editField(key,lead)).join('')}
          ${editField('source_notes',lead,{area:true,wide:true})}
        </div>
      </details>
      <div class="crm-actions crm-form-actions"><button class="button crm-primary" type="submit">${isNew ? 'Cadastrar lead' : 'Salvar alterações'}</button></div>
    </form>`;
  }

  function interactionForm(lead) {
    return `<form id="crm-interaction-form">
      <div class="crm-form-grid">
        ${editField('channel',{channel:lead.stage === 'visit' ? 'visit' : 'phone'},{label:'Canal',options:Object.entries(channels)})}
        ${dateField('occurred_at',{occurred_at:new Date()})}
        ${editField('summary',{}, {label:'Resultado do contato',required:true,wide:true,area:true,limit:4000})}
        ${editField('stage',{stage:lead.stage === 'new' ? 'contacted' : lead.stage},{options:stageOptions})}
        ${editField('next_action',lead)}
        ${dateField('next_action_at',lead)}
      </div>
      <div class="crm-actions crm-form-actions"><button class="button crm-primary" type="submit">Salvar contato</button></div>
    </form>`;
  }

  function openImport() {
    openWindow('Importar base da planilha','import');
    state.csv = null;
    dialogBody.innerHTML = `<form id="crm-import-form">
      <p class="crm-meta">Selecione o CSV da aba Prospecção para conferir os totais antes de importar. As fichas existentes são preservadas.</p>
      <label class="crm-field">Arquivo CSV<input type="file" id="crm-csv-file" accept=".csv,text/csv" required></label>
      <div class="crm-actions crm-form-actions"><button class="button secondary" type="submit">Conferir arquivo</button></div>
    </form><div id="crm-preview"></div>`;
  }

  function renderImportResult(result,preview) {
    const lines = [
      ['Registros no arquivo',result.total],
      ['Prioridade P1',result.priorities.P1],['Prioridade P2',result.priorities.P2],['Prioridade P3',result.priorities.P3],
      ['Sem prioridade',result.priorities.unassigned],
      ['Repetidos no arquivo',result.duplicates],['Já cadastrados',result.existing],
      [preview ? 'Prontos para importação' : 'Importados',preview ? result.eligible : result.inserted],
    ];
    byId('preview').innerHTML = `<section class="crm-preview"><h3>${preview ? 'Conferência do arquivo' : 'Importação concluída'}</h3>
      <dl>${lines.map(([label,value]) => `<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
      ${preview && result.eligible ? '<button type="button" class="button crm-primary" id="crm-confirm-import">Confirmar importação</button>' : ''}
      ${preview && !result.eligible ? '<p>Nenhum registro novo para importar.</p>' : ''}
    </section>`;
  }

  function busy(value) {
    state.saving = value;
    dialog.setAttribute('aria-busy',String(value));
    for (const control of dialog.querySelectorAll('button,input[type=file]')) control.disabled = value;
  }

  async function checkImport() {
    const file = byId('csv-file').files[0];
    if (!file) return;
    state.csv = null;
    byId('preview').replaceChildren();
    if (file.size > 500000) {
      status(dialogStatus,'Use um CSV de até 500 KB.',true);
      return;
    }
    busy(true);
    status(dialogStatus,'Conferindo a base…');
    try {
      const bytes = await file.arrayBuffer();
      let csv;
      try {
        csv = new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      } catch {
        throw new Error('Use um CSV codificado em UTF-8.');
      }
      const preview = await request('importacao','POST',{csv,preview:true});
      state.csv = csv;
      renderImportResult(preview,true);
      status(dialogStatus,'Confira os totais do arquivo.');
    } catch (error) {
      status(dialogStatus,error.message,error);
    } finally {
      busy(false);
    }
  }

  async function commitImport() {
    if (!state.csv || state.saving) return;
    busy(true);
    status(dialogStatus,'Importando os registros novos…');
    try {
      const result = await request('importacao','POST',{csv:state.csv,preview:false});
      state.csv = null;
      renderImportResult(result,false);
      status(dialogStatus,`${result.inserted} ${result.inserted === 1 ? 'lead importado.' : 'leads importados.'}`);
      await refresh({announce:false});
    } catch (error) {
      status(dialogStatus,error.message,error);
    } finally {
      busy(false);
    }
  }

  function mutationValues(form,lead) {
    const values = {};
    for (const [name,raw] of new FormData(form)) {
      const trimmed = raw.trim().replace(/\r\n?/g,'\n');
      let value = trimmed || null;
      let current = lead?.[name] ?? null;
      if (typeof current === 'string') current = current.replace(/\r\n?/g,'\n');
      if (name.endsWith('_at')) {
        current = view.localDate(current) || null;
        if (value === current) continue;
        value = view.toIso(value);
      } else if (value === current && lead) continue;
      if (name === 'occurred_at' && !value) continue;
      values[name] = value;
    }
    return values;
  }

  async function saveForm(form,interaction) {
    const current = state.detail?.lead;
    const isNew = state.panel === 'create';
    let payload;
    try {
      payload = mutationValues(form,current);
      if (!Object.keys(payload).length) {
        status(dialogStatus,'Nenhuma alteração para salvar.');
        return;
      }
    } catch (error) {
      status(dialogStatus,error.message,error);
      return;
    }
    if (current) payload.version = current.version;
    busy(true);
    status(dialogStatus,'Salvando…');
    try {
      const path = isNew ? 'leads' : leadPath(current.id) + (interaction ? '/interacoes' : '');
      const {lead} = await request(path,isNew || interaction ? 'POST' : 'PATCH',payload);
      storeLead(lead);
      const message = interaction ? 'Contato registrado.' : isNew ? 'Lead cadastrado.' : 'Ficha atualizada.';
      await openLead(lead.id,interaction ? 'history' : 'overview',message);
      if (!state.detail) status(listStatus,message);
    } catch (error) {
      status(dialogStatus,error.message,error);
      if (error.status === 409 && current) {
        const reload = document.createElement('button');
        reload.type = 'button';
        reload.className = 'crm-link';
        reload.dataset.reload = current.id;
        reload.textContent = 'Abrir ficha atual';
        dialogStatus.append(' ',reload);
      }
    } finally {
      busy(false);
    }
  }

  function clearDrag() {
    state.dragging = null;
    for (const lane of results.querySelectorAll('[data-drag-over]')) lane.removeAttribute('data-drag-over');
  }

  async function moveLead(id,stage) {
    const lead = state.leads.find(item => item.id === id);
    if (!lead || lead.stage === stage || !Object.hasOwn(stages,stage) || state.moving) return;
    state.moving = true;
    status(listStatus,'Movendo lead…');
    try {
      const result = await request(leadPath(id),'PATCH',{version:lead.version,stage});
      storeLead(result.lead);
      status(listStatus,`${lead.company} · ${stages[stage]}`);
    } catch (error) {
      if (error.status === 409) await refresh({announce:false});
      status(listStatus,error.message,error);
    } finally {
      state.moving = false;
    }
  }

  results.addEventListener('dragstart',event => {
    const card = event.target.closest('[data-card]');
    if (!card || state.moving) return;
    state.dragging = card.dataset.card;
    event.dataTransfer.setData('text/plain',state.dragging);
    event.dataTransfer.effectAllowed = 'move';
  });
  results.addEventListener('dragover',event => {
    const lane = event.target.closest('[data-lane]');
    if (!lane || !state.dragging) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    lane.setAttribute('data-drag-over','');
  });
  results.addEventListener('dragleave',event => {
    const lane = event.target.closest('[data-lane]');
    if (lane && !lane.contains(event.relatedTarget)) lane.removeAttribute('data-drag-over');
  });
  results.addEventListener('dragend',clearDrag);
  results.addEventListener('drop',event => {
    const lane = event.target.closest('[data-lane]');
    const id = state.dragging;
    if (!lane || !id) return;
    event.preventDefault();
    clearDrag();
    void moveLead(id,lane.dataset.lane);
  });

  function download() {
    if (!state.matches.length) return;
    const csv = view.exportCsv(state.matches,ownerName);
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `rochapro-prospeccao-${view.localDate(new Date()).slice(0,10)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),30000);
  }

  for (const mode of ['kanban','list']) byId(mode).addEventListener('click',() => {
    state.view = mode;
    renderResults();
  });
  document.getElementById('main').addEventListener('click',event => {
    const open = event.target.closest('[data-open],[data-contact]');
    if (open) void openLead(open.dataset.open || open.dataset.contact,open.dataset.contact ? 'interaction' : 'overview');
  });
  byId('new').addEventListener('click',() => {
    state.detail = null;
    openWindow('Novo lead','create');
    dialogBody.innerHTML = leadForm();
  });
  byId('import')?.addEventListener('click',openImport);
  byId('export').addEventListener('click',download);
  byId('refresh').addEventListener('click',() => void refresh());
  byId('clear').addEventListener('click',() => {
    filters.reset();
    for (const control of filters.elements) control.value = '';
    renderResults();
  });
  byId('lane-select').addEventListener('change',event => {
    const lane = byId('lane-' + event.target.value);
    const board = results.querySelector('.crm-board');
    if (lane && board) board.scrollLeft = lane.offsetLeft - board.offsetLeft - 2;
    event.target.value = '';
  });
  search.addEventListener('input',renderResults);
  filters.addEventListener('change',renderResults);
  filters.addEventListener('submit',event => event.preventDefault());
  sort.addEventListener('change',renderResults);
  byId('close').addEventListener('click',() => dialog.close());
  dialog.addEventListener('cancel',event => {
    if (state.saving) event.preventDefault();
  });
  dialog.addEventListener('close',() => {
    ++state.dialogRequest;
    state.detail = null;
    state.csv = null;
    dialogBody.replaceChildren();
    dialogTabs.replaceChildren();
  });
  dialog.addEventListener('click',event => {
    const tab = event.target.closest('[data-mode]');
    if (tab && state.detail && !state.saving) {
      openDetailTab(tab.dataset.mode);
      dialogTabs.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      status(dialogStatus,'');
    }
    if (event.target.id === 'crm-confirm-import') void commitImport();
    if (event.target.dataset.reload && !state.saving) void openLead(event.target.dataset.reload,state.panel);
  });
  dialog.addEventListener('change',event => {
    if (event.target.id === 'crm-csv-file') {
      state.csv = null;
      byId('preview').replaceChildren();
      status(dialogStatus,'');
    }
  });
  dialog.addEventListener('submit',event => {
    event.preventDefault();
    if (state.saving) return;
    if (event.target.id === 'crm-import-form') void checkImport();
    if (event.target.id === 'crm-lead-form') void saveForm(event.target,false);
    if (event.target.id === 'crm-interaction-form') void saveForm(event.target,true);
  });
  void refresh();
}

prospectingClient();

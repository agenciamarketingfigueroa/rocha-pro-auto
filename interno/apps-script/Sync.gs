const salesHeaders_ = ['Data e hora','Pedido ML','SKU','Produto','Situação no ML','Qtd.','Bruto','Tarifa ML','Frete','Após tarifas','Líquido ML','Conta no total?','ID estável da linha'];
const stockHeaders_ = ['SKU','ID do anúncio','ID da variação','Saldo disponível','Data e hora da consulta','Fonte'];

function readTab_(id, tab) {
  const range = tab === 'Despacho' ? 'A1:C' : tab === 'Pedidos' ? 'B5:O' : 'B5:G';
  const doc = Sheets.Spreadsheets.get(id, {
    ranges: [tab + '!' + range],
    fields: 'properties(timeZone),sheets(properties(title),data(rowData(values(formattedValue,userEnteredValue,effectiveValue))))'
  });
  if (doc.properties.timeZone !== 'America/Sao_Paulo' || doc.sheets[0].properties.title !== tab) throw Error('ABA_OU_FUSO');
  return doc.sheets[0].data[0].rowData;
}

function prepareDispatch_(grid, observedAt) {
  const headers = ['Data de referência', 'Horário limite de despacho', 'Consultado em'];
  if (headers.some((name,i) => name !== grid[0]?.values?.[i]?.formattedValue)) throw Error('CABECALHO_DESPACHO');
  const rows = [];
  const days = new Set();
  for (const record of grid.slice(1)) {
    const cells = record.values || [];
    if (cells.some(cell => cell.effectiveValue?.errorValue)) throw Error('ERRO_DE_CELULA');
    const cutoff = cells[1]?.formattedValue?.trim();
    // A blank cutoff never erases a previously confirmed time.
    if (!cutoff) continue;
    const day = cells[0]?.formattedValue?.trim() || '';
    const stamp = cells[2]?.formattedValue?.trim() || '';
    const zone = 'America/Sao_Paulo';
    const datePattern = 'dd/MM/yyyy';
    const stampPattern = stamp.length === 19 ? datePattern+' HH:mm:ss' : datePattern+' HH:mm';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cutoff) || days.has(day)) throw Error('HORARIO_DESPACHO');
    const date = Utilities.parseDate(day,zone,datePattern);
    const checked = Utilities.parseDate(stamp,zone,stampPattern);
    if (Utilities.formatDate(date,zone,datePattern)!==day || Utilities.formatDate(checked,zone,stampPattern)!==stamp)
      throw Error('DATA_DESPACHO');
    days.add(day);
    rows.push({day:Utilities.formatDate(date,zone,'yyyy-MM-dd'),cutoff,observed_at:checked.toISOString()});
  }
  return {rows,observed_at:observedAt};
}

function prepareTab_(tab, grid, observedAt) {
  if (tab === 'Despacho') return prepareDispatch_(grid, observedAt);
  const header = grid[0].values.map(cell => cell.formattedValue || '');
  const sales = tab === 'Pedidos';
  const expected = sales ? salesHeaders_ : stockHeaders_;
  if (expected.some((name, i) => name !== header[i]) || (sales && header[13] && header[13] !== 'UF de destino')) throw Error('CABECALHO');
  const rows = [];
  let stockDate;
  for (const record of grid.slice(1)) {
    const cells = record.values || [];
    if (!cells.some(cell => cell.effectiveValue || cell.userEnteredValue)) continue;
    if (cells.some(cell => cell.effectiveValue?.errorValue)) throw Error('ERRO_DE_CELULA');
    const value = i => cells[i]?.formattedValue || '';
    const textId = i => {
      const raw = cells[i]?.userEnteredValue?.stringValue;
      if (!raw || raw !== value(i)) throw Error('ID_NAO_TEXTO');
      return raw;
    };
    if (sales) {
      textId(1);
      textId(12);
      const row = Array.from({length: header[13] ? 14 : 13}, (_, i) => value(i));
      if (!header[13] && value(13)) throw Error('CABECALHO_UF');
      for (let i = 6; i <= 10; i++) {
        const amount = cells[i]?.effectiveValue?.numberValue;
        if (amount === undefined) continue;
        const exact = amount.toFixed(2);
        if (Number(exact) !== amount) throw Error('CENTAVOS_INEXATOS');
        row[i] = 'R$ ' + exact.replace('.', ',');
      }
      const quantity = cells[5]?.effectiveValue?.numberValue;
      if (quantity !== undefined) row[5] = String(quantity);
      // A numeric date carries seconds even when the sheet displays only minutes.
      const serial = cells[0]?.effectiveValue?.numberValue;
      if (serial !== undefined) {
        const date = new Date(Date.UTC(1899,11,30) + Math.round(serial * 86400000));
        row[0] = Utilities.formatDate(date, 'UTC', 'dd/MM/yyyy HH:mm:ss');
      }
      rows.push(row);
    } else {
      const listing = textId(1);
      const variation = value(2) ? textId(2) : null;
      const quantity = cells[3]?.effectiveValue?.numberValue ?? value(3);
      const stamp = value(4);
      if (!value(0) || !/^Mercado Livre(?:\s*[·-]|$)/i.test(value(5)) || !stamp ||
          (stockDate && stockDate !== stamp)) throw Error('CAPTURA_ESTOQUE');
      if (quantity !== '' && !/^\d+$/.test(String(quantity))) throw Error('SALDO_INVALIDO');
      stockDate = stamp;
      rows.push({listing_id:listing, variation_id:variation?.startsWith('MLBU') ? null : variation,
        user_product_id:variation?.startsWith('MLBU') ? variation : null, sku:value(0), product:value(0),
        quantity:quantity === '' ? null : Number(quantity), status:'unknown', components:null});
    }
  }
  if (sales) return normalizeSales_(rows, observedAt);
  const pattern = 'dd/MM/yyyy HH:mm:ss';
  const date = Utilities.parseDate(stockDate, 'America/Sao_Paulo', pattern);
  if (Utilities.formatDate(date, 'America/Sao_Paulo', pattern) !== stockDate) throw Error('DATA_ESTOQUE');
  return normalizeStock_(rows, date.toISOString());
}

function sheetRpc_(config) {
  const url = config.SUPABASE_URL;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !config.SUPABASE_API_KEY ||
      !config.SUPABASE_SYNC_EMAIL || !config.SUPABASE_SYNC_PASSWORD) throw Error('CONFIGURACAO_SUPABASE');
  const post = (path, body, headers) => UrlFetchApp.fetch(url + path, {
    method:'post', contentType:'application/json', followRedirects:false, muteHttpExceptions:true,
    headers:Object.assign({apikey:config.SUPABASE_API_KEY}, headers), payload:JSON.stringify(body)
  });
  const login = post('/auth/v1/token?grant_type=password',
    {email:config.SUPABASE_SYNC_EMAIL, password:config.SUPABASE_SYNC_PASSWORD}, {});
  if (login.getResponseCode() !== 200) throw Error('SUPABASE_LOGIN_' + login.getResponseCode());
  const token = JSON.parse(login.getContentText()).access_token;
  if (!token) throw Error('SUPABASE_LOGIN');
  return (rpc, body) => {
    const result = post('/rest/v1/rpc/'+rpc, body, {Authorization:'Bearer ' + token});
    if (result.getResponseCode() !== 200) {
      const message = JSON.parse(result.getContentText()).message;
      if (message === 'Incomplete stock coverage') throw Error('COBERTURA_ESTOQUE');
      if (/^FROTA_[A-Z_]+$/.test(message)) throw Error(message);
      throw Error('SUPABASE_HTTP_' + result.getResponseCode());
    }
    return JSON.parse(result.getContentText());
  };
}

function sendBatch_(config, tab, batch) {
  const dispatch = tab === 'Despacho';
  const rpc = dispatch ? 'rocha_import_dispatch_deadlines' : 'rocha_sheet_sync';
  const data = sheetRpc_(config)(rpc, dispatch ? {p_rows:batch.rows} : {p_tab:tab,p_batch:batch});
  if (!Number.isSafeInteger(data.applied) || typeof data.replayed !== 'boolean') throw Error('RESPOSTA_SUPABASE');
}

function importTab_(props, config, tab, apply) {
  const batch = prepareTab_(tab, readTab_(config.SPREADSHEET_ID, tab), new Date().toISOString());
  if (!apply) {
    console.log(tab + ' validado: ' + batch.rows.length + ' linhas.');
    return;
  }
  const key = 'SYNC_' + tab;
  const state = JSON.parse(props.getProperty(key) || '{}');
  const content = JSON.stringify([config.SPREADSHEET_ID, config.SUPABASE_URL, tab === 'Estoque' ? batch.observed_at : '', batch.rows]);
  const digest = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, content, Utilities.Charset.UTF_8));
  if (state.done === digest && !state.pending && state.observedAt) return state.observedAt;
  if (state.pending === digest) batch.observed_at = state.observedAt;
  props.setProperty(key, JSON.stringify({done:state.done, pending:digest, observedAt:batch.observed_at}));
  sendBatch_(config, tab, batch);
  props.setProperty(key, JSON.stringify({done:digest, observedAt:batch.observed_at, importedAt:new Date().toISOString()}));
  return batch.observed_at;
}

function syncError_(error) {
  return String(error.message).match(/^(?:Linha \d+: )?([A-Z_0-9]+)$/)?.[1] || 'FALHA_NA_IMPORTACAO';
}

function runImport_(apply) {
  const deadline = Date.now()+240000;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) throw Error('IMPORTACAO_EM_ANDAMENTO');
  try {
    const props = PropertiesService.getScriptProperties();
    const config = props.getProperties();
    if (!config.SPREADSHEET_ID) throw Error('CONFIGURAR_PLANILHA');
    const errors = [];
    for (const tab of ['Pedidos','Estoque','Despacho']) {
      try {
        importTab_(props, config, tab, apply);
      } catch (error) {
        errors.push(tab + ' — ' + syncError_(error));
      }
    }
    try {
      syncFleet_(props, config, apply, deadline);
    } catch (error) {
      const code = String(error.message).match(/^([A-Z_0-9]+)$/);
      errors.push('Frota — ' + (code ? code[1] : 'FALHA_NA_IMPORTACAO'));
    }
    if (errors.length) throw Error(errors.join(' / '));
  } finally {
    lock.releaseLock();
  }
}

function simularImportacao() { runImport_(false); }
function importarPlanilha() { runImport_(true); }
function ativarImportacao() {
  try {
    importarPlanilha();
  } catch (error) {
    // Sales awaiting review and a fleet-only failure leave the independent
    // stock/dispatch jobs eligible for their existing time trigger.
    const failures=String(error.message).split(' / ');
    if (!failures.every(failure => failure==='Pedidos — STATUS_REVIEW' || failure.startsWith('Frota — '))) throw error;
    console.warn(error.message);
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const exists = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'importarPlanilha');
    if (!exists) ScriptApp.newTrigger('importarPlanilha').timeBased().everyMinutes(15).create();
  } finally {
    lock.releaseLock();
  }
}

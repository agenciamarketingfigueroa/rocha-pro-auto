// Sheet IDs and row-one headers were inspected in the private workbook.
// Titles may change; column order/meaning cannot change silently.
const fleetGeneralHeaders_ = ['Modelo','UF','Estado','Frota registrada UF','Rank UF','Frota nacional modelo (não somar)','Participação UF','Vendas diretas Brasil (não somar)','Mês frota','Fonte','Observações'];
const fleetDetailHeaders_ = ['Modelo','UF','Estado','Município (fonte)','Frota registrada município','Rank Brasil modelo','Rank na UF','Frota UF modelo','Participação na UF','Mês frota'];
const fleetStates_ = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO S/I'.split(' '));
const fleetPageSize_ = 2000;

function fleetHash_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,text,Utilities.Charset.UTF_8)
    .map(byte => ((byte+256)%256).toString(16).padStart(2,'0')).join('');
}

function fleetSheet_(id) {
  const metadata = Sheets.Spreadsheets.get(id,{fields:'sheets(properties(sheetId,title,gridProperties(rowCount)))'});
  const properties = metadata.sheets.map(s => s.properties);
  function locate(sheetId) {
    const item = properties.find(s => s.sheetId === sheetId);
    if (!item) throw Error('FROTA_ABAS');
    return {name:"'"+item.title.replace(/'/g,"''")+"'!",rows:item.gridProperties.rowCount};
  }
  const general = locate(977355716);
  const detail = locate(653257242);
  const values = (tab,range) => Sheets.Spreadsheets.Values.get(id,tab.name+range,{valueRenderOption:'UNFORMATTED_VALUE'}).values || [];
  function checkHeader(tab,expected) {
    const header = values(tab,'1:1')[0];
    if (JSON.stringify(header)!==JSON.stringify(expected)) throw Error('FROTA_CABECALHO');
  }
  checkHeader(general,fleetGeneralHeaders_);
  checkHeader(detail,fleetDetailHeaders_);
  return {
    general:values(general,'A2:K'),
    detailRows:detail.rows-1,
    detailPage(page) {
      const start = 2+page*fleetPageSize_;
      return values(detail,'A'+start+':J'+Math.min(start+fleetPageSize_-1,detail.rows));
    }
  };
}

function fleetControls_(general) {
  if (!general.length || general.length>10000) throw Error('FROTA_CONTROLE_NACIONAL');
  const groups = new Map(), countries = new Map(), modelLabels = new Map();
  const month=general[0][8], source=general[0][9];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !/^https:\/\/(dados\.transportes\.gov\.br|www\.gov\.br)\/\S+$/.test(source)) throw Error('FROTA_REFERENCIA');
  for (const r of general) {
    const [model,uf,state,quantity,,national]=r;
    const key=JSON.stringify([model,uf]);
    if (typeof model!=='string' || !model.trim() || typeof state!=='string' || !state.trim() ||
        !fleetStates_.has(uf) || !Number.isSafeInteger(quantity) || quantity<0 || !Number.isSafeInteger(national) ||
        national<0 || groups.has(key) || r[8]!==month || r[9]!==source || r.length>11) throw Error('FROTA_CONTROLE_NACIONAL');
    const identity=model.trim().toLowerCase().replace(/[\s/-]+/g,'');
    if (modelLabels.has(identity) && modelLabels.get(identity)!==model) throw Error('FROTA_MODELO_AMBIGUO');
    modelLabels.set(identity,model);
    const country=countries.get(model) || {sum:0,national};
    if (national!==country.national) throw Error('FROTA_CONTROLE_NACIONAL');
    country.sum+=quantity;
    countries.set(model,country);
    groups.set(key,{state,quantity,sum:0});
  }
  if ([...countries.values()].some(c => c.sum!==c.national)) throw Error('FROTA_CONTROLE_NACIONAL');
  return {month,groups};
}

function validateFleetPage_(rows,controls,seen) {
  for (const r of rows) {
    const [model,uf,state,city,quantity,,,ufTotal]=r;
    const group=controls.groups.get(JSON.stringify([model,uf]));
    if (!group || r.length!==10 || r[9]!==controls.month || state!==group.state || ufTotal!==group.quantity ||
        !Number.isSafeInteger(quantity) || quantity<0 || typeof city!=='string' || !city.trim() ||
        (uf==='S/I' && city.trim().toUpperCase()!=='SEM INFORMAÇÃO')) throw Error('FROTA_LINHA');
    if (seen) {
      const key=JSON.stringify([model.trim(),uf,city.trim().replace(/\s+/g,' ').toUpperCase()]);
      if (seen.has(key)) throw Error('FROTA_MUNICIPIO_DUPLICADO');
      seen.add(key);
      group.sum+=quantity;
    }
  }
}

function syncFleet_(props,config,apply,deadline) {
  if (apply && Date.now()>=deadline) return;
  const sheet=fleetSheet_(config.SPREADSHEET_ID);
  const controls=fleetControls_(sheet.general);
  const pages=Math.ceil(sheet.detailRows/fleetPageSize_);
  const key='SYNC_FROTA';
  const snapshot=fleetHash_(JSON.stringify([config.SPREADSHEET_ID,config.SUPABASE_URL,sheet.general,sheet.detailRows]));
  if (!apply) {
    const seen=new Set();
    for (let page=0;page<pages;page++) validateFleetPage_(sheet.detailPage(page),controls,seen);
    if (!seen.size || [...controls.groups.values()].some(c=>c.sum!==c.quantity)) throw Error('FROTA_CONTROLE_UF');
    console.log('Frota validada: '+seen.size+' registros municipais.');
    return;
  }

  // Re-read a complete, unchanged month daily, including city-only corrections.
  // A changed control sheet triggers a fresh pass immediately. A bounded number
  // of requests per trigger leaves room for the other tabs and Sheets read quotas.
  let state=JSON.parse(config[key] || '{}');
  if (state.snapshot===snapshot && state.completed && Date.now()-state.completed < 86400000) return;
  if (state.snapshot!==snapshot || state.completed) {
    state={snapshot,phase:'stage',page:0,started:new Date().toISOString()};
    props.setProperty(key,JSON.stringify(state));
  }
  const pageKey=page=>'SYNC_FROTA_CHUNK_'+page;
  let rpc;
  function call(name,body) {
    if (!rpc) rpc=sheetRpc_(config);
    return rpc(name,body);
  }
  for (let requests=0;state.page<pages && requests<18 && Date.now()<deadline;requests++) {
    const rows=sheet.detailPage(state.page);
    validateFleetPage_(rows,controls);
    const payload=JSON.stringify(rows);
    const digest=rows.length ? fleetHash_(payload) : '';
    const stored=props.getProperty(pageKey(state.page));
    if (state.phase==='verify') {
      if (stored!==digest) {
        props.deleteProperty(key);
        throw Error('FROTA_ALTERADA_DURANTE_LEITURA');
      }
    } else {
      // The database computes the digest independently and makes this write idempotent.
      if (rows.length) {
        const staged=call('rocha_stage_fleet_chunk',{p_payload:payload});
        if (staged.chunk!==digest) throw Error('FROTA_RESPOSTA');
      }
      props.setProperty(pageKey(state.page),digest);
    }
    state.page++;
    props.setProperty(key,JSON.stringify(state));
  }
  if (state.page<pages) return;
  const chunks=[];
  for (let page=0;page<pages;page++) {
    const digest=props.getProperty(pageKey(page));
    if (digest===null) throw Error('FROTA_PAGINAS');
    if (digest) chunks.push(digest);
  }
  if (!chunks.length) throw Error('FROTA_VAZIA');
  const manifest=fleetHash_(JSON.stringify([snapshot,chunks]));
  if (state.phase==='stage' && config.SYNC_FROTA_DONE!==manifest) {
    state.phase='verify';
    state.page=0;
    props.setProperty(key,JSON.stringify(state));
    return;
  }
  // The second read confirmed every changed manifest against the live workbook.
  // The DB verifies all city, UF and model totals before its single atomic publish.
  const reread=fleetSheet_(config.SPREADSHEET_ID);
  if (reread.detailRows!==sheet.detailRows || JSON.stringify(reread.general)!==JSON.stringify(sheet.general)) {
    props.deleteProperty(key);
    throw Error('FROTA_ALTERADA_DURANTE_LEITURA');
  }
  const result=call('rocha_publish_fleet',{p_general:sheet.general,p_chunks:chunks,p_observed_at:state.started});
  if (typeof result.version!=='string' || typeof result.replayed!=='boolean') throw Error('FROTA_RESPOSTA');
  props.setProperty('SYNC_FROTA_DONE',manifest);
  props.setProperty(key,JSON.stringify({snapshot,completed:Date.now()}));
}

// Fleet-only entry points let an operator validate or resume without writing to
// any other tab or invoking its import RPC. Production uses the existing trigger.
function runFleetOnly_(apply) {
  const lock=LockService.getScriptLock();
  if (!lock.tryLock(2000)) throw Error('IMPORTACAO_EM_ANDAMENTO');
  try {
    const props=PropertiesService.getScriptProperties();
    syncFleet_(props,props.getProperties(),apply,Date.now()+240000);
  } finally { lock.releaseLock(); }
}
function simularFrota() { runFleetOnly_(false); }
function importarFrota() { runFleetOnly_(true); }

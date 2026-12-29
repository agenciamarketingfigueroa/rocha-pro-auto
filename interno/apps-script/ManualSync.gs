const manualSyncStateKey_ = 'SYNC_MANUAL_JOBS';
const manualSyncId_ = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function manualSyncSigned_(request, secret, now) {
  if (!/^[a-f0-9]{64}$/.test(secret || '') || !request || !['start','status'].includes(request.action) ||
      typeof request.id!=='string' || !manualSyncId_.test(request.id) || !Number.isSafeInteger(request.at) || Math.abs(now-request.at)>60000 ||
      typeof request.signature!=='string' || !/^[a-f0-9]{64}$/.test(request.signature)) return false;
  const message = ['rocha-sales-sync-v1',request.action,request.id,request.at].join('\n');
  const expected = Utilities.computeHmacSha256Signature(message,secret,Utilities.Charset.UTF_8)
    .map(byte => ((byte+256)%256).toString(16).padStart(2,'0')).join('');
  let difference = 0;
  for (let index=0;index<expected.length;index++) difference |= expected.charCodeAt(index)^request.signature.charCodeAt(index);
  return difference===0;
}

function manualSyncJobs_(props) {
  return JSON.parse(props.getProperty(manualSyncStateKey_) || '[]');
}

function manualSyncExisting_(jobs,id,now) {
  const job = jobs.find(item => item.id===id);
  // An execution terminated by Apps Script cannot retain the script lock, but
  // its persisted receipt must never be reported as completed.
  if (job?.state==='running' && now-job.startedAt>360000) return {id,state:'failed',reason:'interrupted'};
  return job;
}

function manualSyncRequest_(request,props,now) {
  if (!manualSyncSigned_(request,props.getProperty('SALES_SYNC_SHARED_SECRET'),now)) return {state:'denied'};
  const respond = state => ({id:request.id,state});
  const existing = manualSyncExisting_(manualSyncJobs_(props),request.id,now);
  if (existing || request.action==='status') return existing || respond('unknown');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(300)) return respond('busy');
  try {
    const jobs = manualSyncJobs_(props);
    const previous = manualSyncExisting_(jobs,request.id,now);
    if (previous) return previous;
    if (jobs.some(job => now-job.startedAt<60000)) return respond('cooldown');
    const config = props.getProperties();
    const job = {id:request.id,state:'running',startedAt:now};
    jobs.unshift(job);
    jobs.length = Math.min(jobs.length,12);
    const save = () => props.setProperty(manualSyncStateKey_,JSON.stringify(jobs));
    save();
    const marks = {};
    const errors = {};
    for (const [tab,key] of [['Pedidos','sales'],['Estoque','stock']]) {
      try {
        if (!config.SPREADSHEET_ID) throw Error('CONFIGURAR_PLANILHA');
        marks[key] = importTab_(props,config,tab,true);
      } catch (error) {
        errors[key] = syncError_(error);
      }
    }
    job.completedAt = new Date().toISOString();
    if (Object.keys(errors).length) {
      job.state = 'failed';
      job.errors = errors;
      console.warn(Object.entries(errors).map(([key,code])=>key+' '+code).join(' / '));
    } else {
      job.state = 'succeeded';
      job.salesAsOf = marks.sales;
      job.stockAsOf = marks.stock;
    }
    save();
    return job;
  } finally {
    lock.releaseLock();
  }
}

function doPost(event) {
  let result = {state:'denied'};
  const body = event?.postData?.contents;
  if (typeof body==='string' && body.length<=512 && !Object.keys(event.parameter || {}).length) {
    try {
      result = manualSyncRequest_(JSON.parse(body),PropertiesService.getScriptProperties(),Date.now());
    } catch {
      result = {state:'unavailable'};
    }
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

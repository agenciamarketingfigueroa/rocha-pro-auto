// Deadline for read-only dependencies. Eventual results cannot alter the reply.
// Existing upstream RPCs also have their own AbortSignal deadlines.
export async function boundedScannerRead(operation,milliseconds=8000,fallback) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('SCANNER_READ_TIMEOUT')),milliseconds);
    })]);
  } catch(error) {
    if(arguments.length>=3)return fallback;
    throw error;
  } finally {clearTimeout(timer);}
}

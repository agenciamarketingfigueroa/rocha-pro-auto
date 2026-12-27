// Deadlines release the interface even when a browser permission prompt, image
// decoder or GPU call never settles. Late values are not allowed to update UI.
export function deadline(operation,ms,message,{onLate=()=>{},onTimeout=()=>{}}={}) {
  const controller=new AbortController();
  return new Promise((resolve,reject)=>{
    let finished=false;
    const timer=setTimeout(()=>{
      if(finished)return;
      finished=true;controller.abort();onTimeout();
      const error=new Error(message);error.code='SCANNER_TIMEOUT';reject(error);
    },ms);
    Promise.resolve().then(()=>operation(controller.signal)).then(value=>{
      if(finished){try{onLate(value);}catch{}return;}
      finished=true;clearTimeout(timer);resolve(value);
    },error=>{
      if(finished)return;
      finished=true;clearTimeout(timer);reject(error);
    });
  });
}

// Never queue images behind an unresolved GPU call. A timeout ends the user's
// wait, while the lock stays held until the underlying call has actually ended.
export function createInferenceGate({timeout=20000}={}) {
  let pending=null;
  return {
    get busy(){return pending!==null;},
    async run(task) {
      if(pending){const error=new Error('O processamento anterior ainda está encerrando. Aguarde ou recarregue a página para tentar novamente.');error.code='SCANNER_BUSY';throw error;}
      const work=Promise.resolve().then(task);pending=work;
      void work.finally(()=>{if(pending===work)pending=null;}).catch(()=>{});
      return deadline(()=>work,timeout,'A análise demorou demais neste aparelho. Recorte a peça e tente novamente, ou consulte pelo código.');
    }
  };
}

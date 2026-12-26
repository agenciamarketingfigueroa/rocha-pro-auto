// A classic deferred script on the authenticated purchase page. Capture the exact
// draft used to open the supplier conversation, even if the operator edits it later.
(() => {
  const panel=document.getElementById('sent-history');if(!panel)return;
  const prefix='rochapro-purchase-awaiting:', memory=new Map(), stamp=d=>d.split('-').reverse().join('/');
  let offset=0;
  const get=id=>document.getElementById(id);
  const msg=s=>{get('history-msg').textContent=s;};
  const node=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;return e;};
  function pending(){
    try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(prefix))memory.set(k.slice(prefix.length),JSON.parse(localStorage.getItem(k)));}}catch{}
    return [...memory];
  }
  function remove(id){memory.delete(id);try{localStorage.removeItem(prefix+id);}catch{}}
  function renderPending(){
    const list=get('pending-purchases');list.replaceChildren();
    for(const [id,draft] of pending()){
      const box=node('div','');box.className='candidate';
      box.append(node('p','Borrachas Rocha · '+stamp(draft.date)),node('p',draft.order.map(p=>p.code+' · '+p.quantity+' '+p.unit).join(' / ')));
      const confirm=node('button','Confirmar envio ao fornecedor'),dismiss=node('button','Não enviei');dismiss.className='secondary';
      dismiss.onclick=()=>{remove(id);renderPending();};
      confirm.onclick=async()=>{
        confirm.disabled=true;dismiss.disabled=true;
        try{
          const r=await fetch('/api/compras/pedidos',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,draft,confirmed:true})});
          if(!r.ok)throw Error();remove(id);renderPending();msg('Envio registrado. O pedido já aparece na consulta da peça.');
          if(get('history-details').open)await history(true);
        }catch{msg('Não foi possível confirmar. Tente novamente com este pedido.');confirm.disabled=false;dismiss.disabled=false;}
      };
      box.append(confirm,dismiss);list.append(box);
    }
  }
  async function history(reset){
    if(reset){offset=0;get('sent-list').replaceChildren();}
    try{
      const r=await fetch('/api/compras/pedidos?offset='+offset,{cache:'no-store'});if(!r.ok)throw Error();
      const page=await r.json();offset+=page.orders.length;get('older-orders').hidden=!page.more;
      for(const o of page.orders){
        const a=node('button',stamp(o.date)+' · '+o.supplier);a.className='secondary';a.type='button';
        a.onclick=()=>{
          get('history-title').textContent=stamp(o.date)+' · '+o.supplier;
          const text=node('pre',purchaseGroupMessage(o.draft));text.className='preview';
          get('history-content').replaceChildren(text);get('history-dialog').showModal();
        };get('sent-list').append(a);
      }
      if(!offset)get('sent-list').append(node('p','Nenhum envio confirmado.'));
    }catch{msg('Histórico indisponível. Abra novamente para tentar a leitura.');}
  }
  get('send-order').addEventListener('click',event=>{
    if(event.defaultPrevented||get('send-order').getAttribute('aria-disabled')==='true')return;
    const draft=JSON.parse(JSON.stringify(currentDraft()));
    if(!validPurchaseDate(draft.date)){msg('Informe a data do pedido para registrá-lo no histórico.');return;}
    if(!pending().some(([,d])=>JSON.stringify(d)===JSON.stringify(draft))){
      const id=crypto.randomUUID();memory.set(id,draft);
      try{localStorage.setItem(prefix+id,JSON.stringify(draft));}catch{msg('Confirme o envio nesta aba. O aparelho não conseguiu guardar a pendência.');}
    }
    renderPending();
  });
  get('history-details').ontoggle=()=>{if(get('history-details').open)void history(true);};
  get('close-history').onclick=()=>get('history-dialog').close();
  get('older-orders').onclick=()=>history(false);panel.hidden=false;renderPending();
})();

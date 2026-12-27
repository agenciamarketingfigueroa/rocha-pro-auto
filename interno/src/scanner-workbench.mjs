import {requiredAssemblyCounts,planAssembly} from './scanner-planning.mjs';

const node=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const key=row=>JSON.stringify([row.code,row.unit,row.supplier||'']);
const quantityInput=()=>{const n=node('input');n.type='number';n.min='0';n.max='999999';n.step='1';n.inputMode='numeric';return n;};

// Counts stay only in this open form. They are explicitly physical quantities,
// separate from announced balances and never sent to an inventory endpoint.
export function assemblyWorkbench(container,kits){
  const panel=node('details','','assembly-planner');panel.append(node('summary','Planejar montagem com contagem física'));
  panel.append(node('p','Sem contagem física dos componentes avulsos, a quantidade montável é desconhecida. Preencha apenas os saldos conferidos; deixe os demais em branco.','hint'));
  const form=node('form'),requests=node('div'),counts=node('div');
  const desired=new Map(),balances=new Map();
  form.append(node('h3','Kits desejados · ordem desta simulação'));
  form.append(node('p','Esta ordem foi registrada ao abrir a peça. Se atualizar o saldo, reabra a peça para iniciar um planejamento com a nova prioridade.','hint'));
  for(const kit of kits){
    const label=node('label',kit.sku+' · '+(kit.name||''),'planner-row'),input=quantityInput();input.value='0';input.setAttribute('aria-label','Quantidade desejada de '+kit.sku);
    desired.set(kit.sku,input);label.append(input);requests.append(label);
  }
  form.append(requests,node('h3','Componentes contados'));
  const rows=requiredAssemblyCounts(kits);
  for(const row of rows){
    const label=node('label',row.code+' · '+row.unit+' · '+(row.supplier||'fornecedor não informado'),'planner-row'),input=quantityInput();input.placeholder='Não contado';input.setAttribute('aria-label','Contagem física '+row.code+' '+row.unit+' '+(row.supplier||''));
    balances.set(key(row),input);label.append(input);counts.append(label);
  }
  form.append(counts);
  const verification=node('label','', 'check'),checked=node('input');checked.type='checkbox';verification.append(checked,document.createTextNode('Conferi fisicamente as contagens preenchidas, nas unidades e fornecedores indicados.'));
  const calculate=node('button','Calcular montagem','button secondary');calculate.type='submit';
  const output=node('div','','planner-output');output.setAttribute('role','status');
  form.append(verification,calculate,output);panel.append(form);container.append(panel);
  form.addEventListener('input',event=>{
    output.replaceChildren();
    if([...balances.values()].includes(event.target))checked.checked=false;
  });
  form.onsubmit=event=>{
    event.preventDefault();output.replaceChildren();
    if(!checked.checked){output.append(node('p','Confirme a contagem física antes de calcular.','hint'));return;}
    const all=[...desired.values(),...balances.values()];
    if(all.some(input=>!input.validity.valid||input.value!==''&&!Number.isSafeInteger(input.valueAsNumber))){output.append(node('p','Use quantidades inteiras de zero a 999.999.','hint'));return;}
    const wanted=kits.filter(kit=>desired.get(kit.sku).valueAsNumber>0).map(kit=>({...kit,wanted:desired.get(kit.sku).valueAsNumber}));
    if(!wanted.length){output.append(node('p','Informe quantos kits deseja montar.','hint'));return;}
    const available=rows.filter(row=>balances.get(key(row)).value!=='').map(row=>({...row,quantity:balances.get(key(row)).valueAsNumber}));
    try{
      const result=planAssembly(wanted,available);
      output.append(node('p','Simulação nesta ordem de prioridade. Os componentes usados em um kit são descontados antes do próximo. Nenhum saldo foi alterado.','hint'));
      for(const row of result){
        output.append(node('p',row.sku+' · '+(row.buildable===null?'montagem não calculável: composição ou contagem pendente':row.buildable+' kit(s) completos de '+desired.get(row.sku).value+' desejado(s)')));
        for(const item of row.missing||[])output.append(node('p',item.code+' · '+item.unit+' · '+(item.quantity===null?'contagem pendente':'faltam '+item.quantity)+' · '+(item.supplier||'fornecedor não informado'),'hint'));
      }
    }catch(error){output.append(node('p',error.message,'hint'));}
  };
}

export function printPartLabel(part){
  let label=document.getElementById('scanner-print-label');
  if(!label){label=node('section','','scanner-print-label');label.id='scanner-print-label';document.body.append(label);}
  label.replaceChildren(node('span','ROCHAPRO · EXPEDIÇÃO'),node('h1',part.code),
    node('p',part.spec?.description||part.description||'Peça avulsa'),
    node('p',part.spec?.material||part.material||''),node('small','Código confirmado pela equipe · '+new Date().toLocaleDateString('pt-BR')));
  // Same document printing keeps the label available on Safari without a popup
  // or an external service. Text nodes preserve the exact registered code.
  window.addEventListener('afterprint',()=>label.remove(),{once:true});
  window.print();
}

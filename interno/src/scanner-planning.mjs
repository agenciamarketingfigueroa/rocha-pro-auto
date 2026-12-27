// Read-only planning. Counts live only in the caller and never change inventory.
const validCode=code=>typeof code==='string'&&/^[A-Z0-9][A-Z0-9._-]*$/.test(code)&&!/^0+$/.test(code)&&!/^KIT\d+$/i.test(code);
const validAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=999999;
const validLine=p=>p&&validCode(p.code)&&validAmount(p.quantity)&&['PC','PAR','KIT'].includes(p.unit)&&
  (p.supplier==null||typeof p.supplier==='string'&&p.supplier.length<=240);

// Exact codes, physical units and recorded suppliers are distinct identities.
// An unidentified supplier never silently matches a named supplier.
export const assemblyCountKey=part=>JSON.stringify([part.code,part.unit,part.supplier||'']);

export function requiredAssemblyCounts(requests) {
  const required=new Map();
  for(const request of requests){
    const wanted=request.wanted??1;
    if(!validAmount(wanted))throw Error('Quantidade de kits inválida.');
    for(const part of request.lines||[]){
      if(!validLine(part))continue;
      const key=assemblyCountKey(part),row=required.get(key)||{key,code:part.code,unit:part.unit,supplier:part.supplier||'',required:0,kits:[]};
      const total=row.required+part.quantity*wanted;
      if(!Number.isSafeInteger(total))throw Error('Quantidade fora de alcance.');
      row.required=total;
      if(!row.kits.includes(request.sku))row.kits.push(request.sku);
      required.set(key,row);
    }
  }
  return [...required.values()];
}

export function planAssembly(requests,available) {
  const stock=new Map();
  for(const part of available){
    if(!validCode(part.code)||!['PC','PAR','KIT'].includes(part.unit)||!Number.isSafeInteger(part.quantity)||part.quantity<0||
      (part.supplier!=null&&(typeof part.supplier!=='string'||part.supplier.length>240))||stock.has(assemblyCountKey(part)))
      throw Error('Saldo avulso inválido ou repetido.');
    stock.set(assemblyCountKey(part),part.quantity);
  }
  return requests.map(({sku,lines,wanted})=>{
    if(!validAmount(wanted))throw Error('Quantidade de kits inválida.');
    if(!Array.isArray(lines)||!lines.length||!lines.every(validLine))return {sku,buildable:null,missing:[],unverified:true};
    const needed=new Map();
    for(const part of lines){
      const id=assemblyCountKey(part),quantity=(needed.get(id)?.quantity||0)+part.quantity;
      if(!Number.isSafeInteger(quantity*wanted))throw Error('Quantidade fora de alcance.');
      needed.set(id,{code:part.code,unit:part.unit,supplier:part.supplier||'',quantity});
    }
    const missing=[];
    let buildable=wanted,unverified=false;
    for(const [id,part] of needed){
      const count=stock.get(id);
      if(count===undefined)unverified=true;
      else buildable=Math.min(buildable,Math.floor(count/part.quantity));
      if(count===undefined||count<wanted*part.quantity)
        missing.push({...part,quantity:count===undefined?null:wanted*part.quantity-count});
    }
    // Every confirmed component is reserved once, in the requested priority.
    // Incomplete counts allocate nothing: a possible kit is never a commitment.
    if(!unverified)for(const [id,part] of needed)stock.set(id,stock.get(id)-buildable*part.quantity);
    return {sku,buildable:unverified?null:buildable,missing,unverified};
  });
}

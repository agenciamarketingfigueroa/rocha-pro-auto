// Unknown legacy angles are never invented or counted toward a guided set.
export const scannerViews=Object.freeze([
  {key:'front',label:'Vista frontal',required:true,hint:'Mostre a frente e, quando possível, a peça inteira.'},
  {key:'side',label:'Vista lateral',required:true,hint:'Mostre a lateral e, quando possível, a peça inteira.'},
  {key:'oblique',label:'Vista inclinada a 45°',required:true,hint:'Mostre frente e lateral, mantendo a peça inteira quando possível.'},
  {key:'detail',label:'Furo, interior ou característica',required:true,hint:'Aproxime a característica que diferencia esta peça.'},
  {key:'extra',label:'Vista adicional',required:false,hint:'Use a quinta foto para outro ângulo da peça inteira ou um detalhe que ajude a reconhecê-la.'}
]);
export const viewKeys=scannerViews.map(view=>view.key);
export const canShowWholePiece=angle=>viewKeys.includes(angle)&&angle!=='detail';
export function scopeForAngle(angle,wholePiece){
  if(angle==='detail'||wholePiece===false||angle==='extra'&&wholePiece!==true)return 'detail';
  return 'full';
}
export const isDetailReference=ref=>ref.wholePiece===false||ref.scope==='detail'||scopeForAngle(ref.angle,ref.wholePiece)==='detail';
export const emptyViewAngles=()=>Object.fromEntries(viewKeys.map(key=>[key,{status:'pending'}]));
const validId=id=>typeof id==='string'&&/^(?:seed-[a-f0-9]{24}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.test(id);

export function normalizeViewAngles(value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!viewKeys.includes(key)))return null;
  const angles=emptyViewAngles(),ids=new Set();
  for(const key of viewKeys){
    const row=value[key]||{status:'pending'};
    if(!row||typeof row!=='object'||Array.isArray(row)||!['pending','photo','na'].includes(row.status))return null;
    if(row.status==='photo'){
      if(!validId(row.id)||ids.has(row.id))return null;
      ids.add(row.id);angles[key]={status:'photo',id:row.id,...(typeof row.wholePiece==='boolean'?{wholePiece:row.wholePiece}:{})};
    }else if(row.status==='na'){
      if(typeof row.reason!=='string'||row.reason.trim().length<2||row.reason.length>160)return null;
      angles[key]={status:'na',reason:row.reason.trim()};
    }
  }
  return angles;
}

export function projectPhotoSet(code,records,references){
  const saved=(records||[]).find(row=>row.kind==='views'&&row.code===code);
  const angles=normalizeViewAngles(saved?.angles)||emptyViewAngles();
  const active=new Map((references||[]).filter(ref=>ref.active!==false&&ref.code===code).map(ref=>[ref.id,ref]));
  for(const key of viewKeys)if(angles[key].status==='photo'){
    const ref=active.get(angles[key].id);
    if(!ref||ref.angle!==key||ref.scope!==scopeForAngle(key,ref.wholePiece))angles[key]={status:'pending'};
  }
  return {code,revision:saved?.revision||0,angles,updatedAt:saved?.updatedAt||null,
    responsible:saved?.responsible||'',confirmedBy:saved?.confirmedBy||'',proof:saved?.proof||''};
}

export function viewProgress(set){
  const required=scannerViews.filter(view=>view.required),angles=set?.angles||emptyViewAngles();
  const photos=required.filter(view=>angles[view.key]?.status==='photo').length;
  const notApplicable=required.filter(view=>angles[view.key]?.status==='na').length;
  return {required:required.length,photos,notApplicable,completed:photos+notApplicable,
    pending:required.length-photos-notApplicable,complete:photos+notApplicable===required.length&&(photos>0||angles.extra?.status==='photo'),
    extra:angles.extra?.status==='photo',unclassified:0};
}

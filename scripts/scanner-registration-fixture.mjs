// Browser-only fixture for behavioral testing, never a recognition benchmark.
import {createRegistration} from '/scanner-de-pecas/scanner-registration.mjs';
import {emptyViewAngles} from '/scanner-de-pecas/scanner-views.mjs';
const parts=new Map(['1023','0012PU'].map(code=>[code,{code,description:'Peça sintética '+code,spec:{material:'Borracha',dimensions:{outer:{value:37}}},suppliers:['BORRACHAS ROCHA']}]));
const stores=new Map(),operations=new Map();window.registrationQA={payloads:[],commits:0,descriptors:[],catalogRefreshes:0};
const state=code=>{if(!stores.has(code))stores.set(code,{part:parts.get(code),personalRegistration:new URLSearchParams(location.search).has('personal'),references:[],views:{code,revision:0,angles:emptyViewAngles()},specRevision:0,kits:[{sku:'KIT10544',name:'Kit fixture'}]});return stores.get(code);};
function frame(source,w,h,rect=[0,0,w,h],max=1600){const [x,y,cw,ch]=rect,s=Math.min(1,max/Math.max(cw,ch)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(cw*s));c.height=Math.max(1,Math.round(ch*s));c.getContext('2d').drawImage(source,x,y,cw,ch,0,0,c.width,c.height);return c;}
const embedding=btoa('x'.repeat(512));
let cameraNumber=0;
// Desktop WebKit can omit MediaDevices on loopback HTTP. The fixture's denied
// camera/gallery tests still need a mock surface; this does not enable a device.
if(!navigator.mediaDevices)Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{}});
Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
  if(window.registrationQADeny){const e=new Error();e.name='NotAllowedError';throw e;}
  const c=document.createElement('canvas');c.width=1200;c.height=900;const x=c.getContext('2d');x.fillStyle='#f8f8f8';x.fillRect(0,0,1200,900);x.fillStyle='#191919';x.fillRect(350,220,450,450);x.fillStyle='#f8f8f8';x.beginPath();x.arc(575,445,100,0,Math.PI*2);x.fill();x.fillStyle='rgb('+(70+(++cameraNumber)*20)+',10,10)';x.fillRect(360,230,50,50);const s=c.captureStream(5);window.registrationQATrack=s.getVideoTracks()[0];return s;
}});
window.registrationController=createRegistration({root:document.querySelector('#registration-panel'),getParts:()=>parts,getReferences:()=>[...stores.values()].flatMap(s=>s.references),
  api:async(path,body)=>{
    if(!body)return structuredClone(state(new URLSearchParams(path.split('?')[1]).get('codigo')));
    window.registrationQA.payloads.push(structuredClone(body));if(operations.has(body.operationId))return structuredClone(operations.get(body.operationId));
    if(window.registrationQAConflict){const error=new Error('A referência foi alterada.');error.status=409;throw error;}
    const s=state(body.code);if(body.revision!==s.views.revision){const e=new Error('A referência foi alterada.');e.status=409;throw e;}
    s.part.spec=body.spec;s.views={code:body.code,revision:body.revision+1,angles:body.angles};s.specRevision=body.specRevision+1;
    for(const {photo,...ref} of body.photos)s.references.push({...ref,code:body.code,revision:s.views.revision});
    for(const change of body.reclassifications){const ref=s.references.find(r=>r.id===change.id);Object.assign(ref,change,{scope:change.wholePiece?'full':'detail',revision:s.views.revision});}
    window.registrationQA.commits++;
    const result={version:s.views.revision,revision:s.views.revision,specRevision:s.specRevision,complete:Object.values(body.angles).slice(0,4).every(a=>a.status!=='pending')};operations.set(body.operationId,result);
    if(window.registrationQA.commits===1&&!window.registrationQARetried){window.registrationQARetried=true;throw Error('A conexão foi interrompida depois da confirmação.');}
    return structuredClone(result);
  },
  loadCatalog:async()=>{window.registrationQA.catalogRefreshes++;return true;},
  fileCanvas:async file=>{const url=URL.createObjectURL(file),img=new Image();try{img.src=url;await img.decode();return frame(img,img.naturalWidth,img.naturalHeight);}finally{URL.revokeObjectURL(url);}},frame,
  descriptorsFor:async(canvas,current,options)=>{window.registrationQA.descriptors.push({w:canvas.width,h:canvas.height,detail:options.detail});return {embedding,objectEmbedding:options.detail?null:embedding};},onClose:()=>{window.registrationQA.closed=true;}
});
window.registrationController.open();

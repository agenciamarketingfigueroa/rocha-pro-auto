// Read-only audit of the two reported scanner regressions. No index is changed.
// Writes documentary evidence to an ignored private report for human review.
import {readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readKits} from '../interno/src/scanner-catalog.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=file=>readFile(path.join(root,file));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const exists=file=>stat(path.join(root,file)).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;});
const kits=readKits((await read('private/expedicao.html')).toString());
const supplier=JSON.parse(await read('private/scanner-rocha.json'));
const index=JSON.parse(await read('.tmp/interno-assets/scanner-index.json'));
const byKit=code=>kits.find(kit=>kit.codigo===code);
const photographs=[];
for(const kitCode of ['KIT10116','KIT10117','KIT10544']){
  const kit=byKit(kitCode);
  for(const file of kit.imagens)photographs.push({kit:kitCode,composition:kit.composicao,file,sha256:sha(await read(file))});
}
const duplicates=[];
for(const photo of photographs.filter(p=>p.kit==='KIT10116')){
  const same=photographs.filter(p=>p.kit!==photo.kit&&p.sha256===photo.sha256);
  if(same.length)duplicates.push({file:photo.file,sha256:photo.sha256,also:same.map(({kit,composition,file})=>({kit,composition,file}))});
}
const box=(file,pixels,note)=>({file,dimensions:[900,900],pixelBoxFormat:'left, top, right, bottom',pixelBox:pixels,
  box:pixels.map(value=>Number((value/900).toFixed(6))),boxFormat:'left, top, right, bottom; normalized 0..1',note,
  sha256:photographs.find(p=>p.file===file).sha256});
const report={
  generatedAt:new Date().toISOString(),
  scope:'Diagnostic only. Images were visually reviewed. No crop, manifest, vector or index was imported.',
  kits:['KIT10116','KIT10117','KIT10544'].map(code=>byKit(code)),
  historicalManifestExists:await exists('private/scanner-referencias.json'),
  historicalEvaluationExists:await exists('private/scanner-avaliacao.json'),
  currentReferenceTotal:index.references.length,
  currentRelevantReferences:supplier.references.filter(r=>['1023','0912','0912A','0912PU','0912APU','3056','3058','9028'].includes(r.code))
    .map(({id,code,proof,source,sharedCodes,vector,embedding})=>({id,code,proof,source,sharedCodes,hasShape:!!vector,hasEmbedding:!!embedding})),
  duplicates,
  reviewedCandidates:[
    {code:'1023',kit:'KIT10544',status:'proposed; awaiting parent review',
      ...box('private/fotos/kit544-03.webp',[245,212,665,807],
        'One complete individual part, two studs, plain light background. The kit composition contains only 1023, 02 PC. A useful frontal view that differs from the single supplier angle.')},
    {code:'1023',kit:'KIT10544',status:'proposed; awaiting parent review',
      ...box('private/fotos/kit544-05.webp',[125,35,570,465],
        'Isolates the upper complete part. The lower part begins below the crop; no second component is included. Alternative oblique/top view of the same single-code kit.')},
    {codes:['0912','0912A'],kit:'KIT10116',status:'do not import as exclusive 0912; physical/material validation needed',
      ...box('private/fotos/kit116-06.webp',[320,330,575,580],
        'One front-facing bushing held by fingers. Entire original is reused byte-for-byte by KIT10117, whose composition is 0912A 41.5 mm rather than 0912 37 mm. The visible blue insert also differs from the black rubber supplier photograph. Do not infer precise code, size or material from this gallery.')}
  ],
  findings:[
    'All six KIT10116 photographs are byte-for-byte duplicates of KIT10117 photographs, even though their compositions differ (0912 vs 0912A).',
    'Supplier photograph BR_0912 e 0912A.png is identical by source hash to 3056, 3058 and 9028, and this ambiguity is already recorded in sharedCodes.',
    'The current prepared index has one supplier reference for 1023 and one for 0912. There are no recovered historical kit crops in this checkout.',
    'The original supplier 1023 photograph and KIT10544 have compatible visible geometry (curved rectangular rubber pad with two studs).',
    'Source photos alone cannot prove the cause of the reported real-camera failure. Two independently captured validation photos per part are needed to measure recovery without testing on training images.'
  ]
};
const destination='private/scanner-casos-10544-10116-auditoria.json';
await writeFile(path.join(root,destination),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({report:destination,references:index.references.length,duplicatePairs:duplicates.length,
  proposedCrops:report.reviewedCandidates.filter(c=>c.code==='1023').map(({file,box})=>({file,box})),
  historicalManifestExists:report.historicalManifestExists},null,2));

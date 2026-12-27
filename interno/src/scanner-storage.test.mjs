import test from 'node:test';
import assert from 'node:assert/strict';
import {estimatePhotoCatalog,storageIndicator,scannerManagement} from './scanner-storage.mjs';

const id=n=>'seed-'+n.toString(16).padStart(24,'0');
const part=code=>({code,description:'Peça '+code,spec:{dimensions:{}}});
const ref=(code,angle,n,patch={})=>({id:id(n),code,angle,scope:['detail','extra'].includes(angle)?'detail':'full',active:true,...patch});
const views=(code,references)=>({kind:'views',code,angles:Object.fromEntries(references.map(r=>[r.angle,{status:'photo',id:r.id}]))});

test('four and five-photo projections include JPEG bounds, vectors, metadata and SQLite reserve',()=>{
  const four=estimatePhotoCatalog(1073,4),five=estimatePhotoCatalog(1073,5);
  assert.equal(four.photos,4292);assert.equal(four.imageBytes,439500800);assert.equal(four.estimatedBytes,572230042);
  assert.equal(five.photos,5365);assert.equal(five.imageBytes,549376000);assert.equal(five.estimatedBytes,714628301);
  assert.equal(four.estimatedBytes,four.subtotalBytes+four.reserveBytes);
  assert.equal(estimatePhotoCatalog(0,4).estimatedBytes,0);
  for(const args of [[-1,4],[1073,3],[1.5,5],[Number.MAX_SAFE_INTEGER,5]])assert.throws(()=>estimatePhotoCatalog(...args));
});

test('unknown plan and missing real usage stay unknown, with a labeled conservative budget',()=>{
  const missing=storageIndicator();
  assert.equal(missing.plan,'unknown');assert.equal(missing.databaseBytes,null);assert.equal(missing.ratio,null);assert.equal(missing.level,'unknown');
  assert.equal(missing.limitKind,'conservative-budget');assert.equal(missing.limitBytes,1000000000);assert.equal(missing.accountUsageBytes,null);
  assert.equal(storageIndicator({databaseBytes:0}).databaseBytes,0);
  assert.equal(storageIndicator({databaseBytes:-1}).databaseBytes,null);
  assert.equal(storageIndicator(null,{SCANNER_STORAGE_PLAN:'paid'}).plan,'unknown','plan name without verification date is not evidence');
});

test('real measured usage warns at 80 and 90 percent and accepts the historical asOf timestamp',()=>{
  const at='2026-12-26T20:00:00Z';
  assert.equal(storageIndicator({databaseBytes:799999999}).level,'ok');
  assert.equal(storageIndicator({databaseBytes:800000000}).level,'warning');
  assert.equal(storageIndicator({databaseBytes:900000000,asOf:at}).level,'critical');
  assert.equal(storageIndicator({databaseBytes:900000000,asOf:at}).measuredAt,at);
  const paid=storageIndicator({databaseBytes:800000000},{SCANNER_STORAGE_PLAN:'paid',SCANNER_STORAGE_PLAN_VERIFIED_AT:at});
  assert.equal(paid.plan,'paid');assert.equal(paid.limitBytes,10000000000);assert.equal(paid.accountUsageBytes,null);
  const budget=storageIndicator({databaseBytes:90},{SCANNER_STORAGE_BUDGET_BYTES:'100'});
  assert.equal(budget.limitKind,'configured');assert.equal(budget.level,'critical');
});

test('angle coverage preserves legacy uncertainty, optional extra and physically justified NA',()=>{
  const full=['front','side','oblique','detail','extra'].map((angle,i)=>ref('0012PU',angle,i+1));
  const legacy={id:id(6),code:'0012',active:true};
  const na={kind:'views',code:'0012A',angles:Object.fromEntries(['front','side','oblique','detail'].map(angle=>[angle,{status:'na',reason:'Não se aplica à geometria conferida'}]))};
  const result=scannerManagement({parts:[part('0012PU'),part('0012'),part('0012A')],references:[...full,legacy],records:[views('0012PU',full),na]});
  const [a,b,c]=result.rows;
  assert.equal(a.completed,4);assert.equal(a.photoCount,5);assert.equal(a.complete,true);
  assert.equal(b.completed,0);assert.equal(b.complete,false);assert.equal(b.legacyReferences,1);
  assert.equal(c.completed,4);assert.equal(c.notApplicable,4);assert.equal(c.complete,false,'all NA does not invent photographs');
  assert.equal(result.summary.complete,1);assert.equal(result.summary.withoutPhotos,1);assert.equal(result.summary.incomplete,1);
});

test('retired, wrongly scoped and mismatched-code photos cannot complete an angle',()=>{
  const refs=[ref('0012','front',1),ref('0012','side',2,{active:false}),ref('0012','detail',3,{scope:'full'}),ref('0012A','oblique',4)];
  const record=views('0012',refs);
  const result=scannerManagement({parts:[part('0012')],references:refs,records:[record]}).rows[0];
  assert.equal(result.completed,1);assert.equal(result.angles.front.status,'photo');
  assert.equal(result.angles.side.status,'pending');assert.equal(result.angles.oblique.status,'pending');assert.equal(result.angles.detail.status,'pending');
});

test('restock filters use unique kit SKUs and deduplicated announced balances, without changing inputs',()=>{
  const a={sku:'KIT1',lines:[]},b={sku:'KIT2',lines:[]},unknown={sku:'KIT3',lines:[]};
  const stock={mode:'live',stockAsOf:'2026-12-26T20:00:00Z',stock:[
    {sku:'KIT1',quantity:0,status:'active'},{sku:'KIT1',quantity:0,status:'active'},
    {sku:'KIT2',quantity:3,status:'active'},{sku:'KIT2',quantity:3,status:'active'}]};
  const before=JSON.stringify(stock);
  const result=scannerManagement({parts:[part('0012'),part('0012PU')],byPart:new Map([['0012',[a,a,b]],['0012PU',[unknown]]]),stock});
  assert.deepEqual(result.rows[0].restock,[{sku:'KIT1',level:'zero',quantity:0},{sku:'KIT2',level:'low',quantity:3}]);
  assert.equal(result.rows[0].restockLevel,'zero');assert.equal(result.rows[1].restock.length,0);assert.equal(result.rows[0].kitCount,2);
  assert.equal(JSON.stringify(stock),before);
});

test('documented quarantine is counted separately from merely shared appearance and seed assets',()=>{
  const refs=[{id:id(1),code:'0012',sharedCodes:['0012','0012A']}];
  const data={quarantine:[{codes:['0012A'],reason:'Foto em fornecedores conflitantes'},{codes:['0012A'],reason:'Foto em fornecedores conflitantes'}],storage:{imageCount:608,imageBytes:10490488,referenceMetadataBytes:1087925}};
  const result=scannerManagement({parts:[part('0012'),part('0012A')],references:refs,data,usage:{databaseBytes:57344,imageBytes:1024,imageCount:3}});
  assert.equal(result.rows[0].sharedAppearance,true);assert.equal(result.rows[0].conflict,false);
  assert.equal(result.rows[1].conflict,true);assert.equal(result.rows[1].conflictReasons.length,1);assert.equal(result.summary.conflicts,1);
  assert.equal(result.storage.databaseBytes,57344);assert.equal(result.storage.seedAssets.imageBytes,10490488);
});

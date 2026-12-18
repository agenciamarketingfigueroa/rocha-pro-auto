import test from 'node:test';
import assert from 'node:assert/strict';
import {kitInventoryRows,kitNeedsTvRestock,kitProductRanking} from './sales-core.mjs';
const end='2026-12-18';
const stock=(sku,id,quantity)=>({sku,id,key:id+':',variation:null,title:'Kit '+sku,quantity,status:'active',components:null});
const order=(sku,id,quantity,patch={})=>({id,day:end,status:'paid',currency:'BRL',gross:100,items:[{sku,id:'AD-'+id,title:'Kit '+sku,quantity,unitPrice:100/quantity}],...patch});

test('shared KIT balances are counted once, with conflicts or missing values left unknown',()=>{
  const rows=kitInventoryRows([stock('KIT-A','MLB1',5),stock('KIT-A','MLB2',5),stock('KIT-B','MLB3',0),stock('KIT-B','MLB4',2),stock('KIT-C','MLB5',1),stock('KIT-C','MLB6',null)],[],end);
  assert.equal(rows.length,3);
  const a=rows.find(r=>r.sku==='KIT-A');assert.equal(a.quantity,5);assert.equal(a.listingCount,2);
  for(const sku of ['KIT-B','KIT-C']){const r=rows.find(r=>r.sku===sku);assert.equal(r.quantity,null);assert.equal(r.balanceConflict,true);assert.equal(kitNeedsTvRestock(r),false);}
});

test('TV includes every zero kit and one-unit champions, with paid sales aggregated across ad IDs',()=>{
  const orders=[order('KIT-A','1',8),order('KIT-A','2',2),order('KIT-B','3',4),order('KIT-D','4',12),order('KIT-C','return',99,{status:'returned'}),order('KIT-C','old',99,{day:'2026-10-01'})];
  const raw=[stock('KIT-A','MLB1',0),stock('KIT-A','MLB2',0),stock('KIT-B','MLB3',1),stock('KIT-B','MLB4',1),stock('KIT-C','MLB5',1),stock('KIT-D','MLB6',2),stock('KIT-E','MLB7',0)];
  const rows=kitInventoryRows(raw,orders,end);
  assert.deepEqual(rows.filter(kitNeedsTvRestock).map(r=>r.sku),['KIT-A','KIT-B','KIT-E']);
  assert.equal(rows.find(r=>r.sku==='KIT-A').sold,10);assert.equal(rows.find(r=>r.sku==='KIT-A').priority,true);
  assert.equal(rows.find(r=>r.sku==='KIT-D').champion,true);assert.equal(kitNeedsTvRestock(rows.find(r=>r.sku==='KIT-D')),false);
  assert.equal(kitProductRanking(orders,'2026-11-19',end).find(r=>r.sku==='KIT-A').units,10);
});

test('champion set is restricted to the twelve best selling kits in thirty days',()=>{
  const orders=Array.from({length:13},(_,i)=>order('KIT-'+i,'ORDER-'+i,20-i));
  const rows=kitInventoryRows(orders.map((o,i)=>stock('KIT-'+i,'MLB'+i,1)),orders,end);
  assert.equal(rows.filter(r=>r.champion).length,12);
  assert.equal(rows.filter(kitNeedsTvRestock).length,12);
  assert.equal(rows.find(r=>r.sku==='KIT-12').champion,false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {tvSlides,tvPage} from './sales-tv.mjs';
import {demoSales} from './sales-core.mjs';

test('TV contains distinct content screens and includes every restock priority across pages',()=>{
  const demo=demoSales('2026-12-02');
  demo.stock=Array.from({length:17},(_,i)=>({key:`DEMO-${i}:`,id:`DEMO-${i}`,title:`Produto ${i}`,quantity:0,status:'active'}));
  const slides=tvSlides(demo,7);
  assert.ok(slides.some(slide=>slide.type==='overview'));assert.ok(slides.some(slide=>slide.type==='history'));assert.ok(slides.some(slide=>slide.type==='products'));assert.ok(slides.some(slide=>slide.type==='stock'));
  const restock=slides.filter(slide=>slide.type==='restock');
  assert.equal(restock.length,3);assert.equal(restock.flatMap(slide=>slide.items).length,17);assert.ok(restock.every(slide=>slide.items.length<=6));
  const compact=tvSlides(demo,7,3,3).filter(slide=>slide.type==='restock');
  assert.equal(compact.length,6);assert.equal(compact.flatMap(slide=>slide.items).length,17);assert.ok(compact.every(slide=>slide.items.length<=3));
});

test('TV disconnected state preserves unavailable metrics and the embedded client parses',()=>{
  assert.equal(tvSlides({mode:'disconnected',orders:null,stock:null}).filter(slide=>slide.type==='restock')[0].items.length,0);
  const html=tvPage('','test-tv-nonce');
  assert.match(html,/SOMENTE PRODUTOS ROCHAPRO/);assert.match(html,/20 segundos/);assert.match(html,/Conexão/);
  new vm.Script(html.match(/<script nonce="test-tv-nonce">([\s\S]*)<\/script>/)[1]);
});

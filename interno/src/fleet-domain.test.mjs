import test from 'node:test';
import assert from 'node:assert/strict';
import {selectFleetView, fleetFamilies} from './fleet-domain.mjs';
import {salesCatalog} from './sales-catalog.mjs';

const frontier = 'Nissan Frontier';
const tr4 = 'Mitsubishi Pajero TR4';
const f100 = 'Ford F100';
const f1000 = 'Ford F1000';
const vw = 'VW comerciais 8/9 (seleção)';

// Small synthetic RPC responses. Model units and ranks are not copied from
// repeated state/national source fields or summed through catalog relationships.
function response(model = frontier) {
  return {
    total:12, national_total:30, state_count:1, city_count:2,
    available_models:[frontier,tr4,f100,f1000,vw],
    states:[{uf:'SP',quantity:12}],
    cities:[{uf:'SP',city:'Cidade B',quantity:3},{uf:'SP',city:'Cidade A',quantity:9}],
    models:[{model,quantity:12}],
    unknown_uf_quantity:0, unknown_city_quantity:0,
  };
}
function line(sku,title,quantity,uf='SP',status='paid') {
  return {currency:'BRL',status,destinationState:uf,items:[{sku,title,quantity}]};
}
function saleData(orders=[],stock=[]) {
  return {mode:'live',source:'supabase',orders,stock};
}

test('Frontier e Pajero TR4 reconciliam cards, UF, cidades e modelos sob o mesmo recorte',()=>{
  const data=saleData([line('KIT10116','Bucha Frontier 37mm',2),line('KIT10117','Bucha Frontier 41,5mm',1),line('KIT10427','Bucha Pajero TR4',1)]);
  for(const [model,sales] of [[frontier,3],[tr4,1]]) {
    for(const sort of ['quantity','share']) {
      const v=selectFleetView(response(model),data,salesCatalog,{model,uf:'SP',sort},true);
      for(const group of [v.models,v.states,v.cities]) assert.equal(group.reduce((sum,r)=>sum+r.quantity,0),v.total);
      assert.equal(v.models[0].sales,sales);
      assert.equal(v.kits.length>1,true);
      assert.deepEqual(v.cities.map(r=>r.share),[75,25]);
      assert.deepEqual(v.recommendations.map(r=>r.share),[30,10]);
      assert.deepEqual(v.years,[]);
      assert.deepEqual(v.options.yearBands,[]);
      assert.equal(v.unknownYearQuantity,12);
    }
  }
});

test('separa venda direta por título pago, histórico do SKU compartilhado e saldo físico atual',()=>{
  const data=saleData([
    line('KIT10025','Kit F100 / F1000',3),
    line('KIT10020','Kit tirante dianteiro F1000',2),
    line('KIT10020','Kit tirante dianteiro F1000',8,'SP','returned'),
    line('KIT10020','Kit tirante dianteiro F1000',4,'SP','refunded'),
    line('KIT10020','Kit tirante dianteiro F1000',2,'SP','cancelled'),
    {...line('KIT10020','Kit tirante dianteiro F1000',3),currency:'USD'},
  ],[
    {sku:'KIT10025',quantity:4},{sku:'KIT10025',quantity:4},
    {sku:'KIT10020',quantity:0},{sku:'KIT10020',quantity:5,status:'closed'},
  ]);
  const v=selectFleetView(response(f1000),data,salesCatalog,{model:f1000},true);
  assert.equal(v.models[0].sales,2);
  assert.equal(v.unassignedSales,3);
  const shared=v.kits.find(r=>r.code==='KIT10025');
  assert.deepEqual([shared.sales,shared.stock,shared.application],[3,4,'Aplicação a confirmar']);
  assert.equal(v.kits.filter(r=>r.code==='KIT10020').length,1);
  assert.equal(v.kits.find(r=>r.code==='KIT10020').stock,0);
  assert.equal(v.kits.some(r=>r.code==='KIT10018'),true); // explicit F1000 application, F4000 title
  assert.equal(selectFleetView(response(f100),data,salesCatalog,{model:f100},true).models[0].sales,0);
});

test('vínculo no histórico pode diferir do catálogo e família genérica fica sem atribuição',()=>{
  const data=saleData([
    line('KIT10607','Bucha para ASX',2),
    line('KIT10001','Kit Nissan Frontier / Xterra',3),
    line('KIT10966','Kit VW 8.120 / 8.140',1),
    line('KIT10544','Batente do feixe traseiro VW',4),
    line('KIT10223','Bucha para ônibus VW',1),
    line('KIT10363','Buchas traseiras Troller',1),
    line('KIT10363','Buchas traseiras Troller T4',2),
  ]);
  const v=selectFleetView(response(vw),data,salesCatalog,{model:vw},true);
  assert.equal(v.models[0].sales,1);
  assert.equal(v.unassignedSales,9);
  assert.equal(selectFleetView(response('Troller T4'),data,salesCatalog).models[0].sales,2);
  assert.equal(v.kits.find(r=>r.code==='KIT10544').sales,4); // units of the SKU, not attributed to this fleet
  assert.equal(v.kits.find(r=>r.code==='KIT10966').stock,null);
  const asx=selectFleetView(response('Mitsubishi ASX'),data,salesCatalog,{model:'Mitsubishi ASX'},true);
  assert.equal(asx.models[0].sales,2);
  assert.equal(asx.kits.find(r=>r.code==='KIT10607').application,'Aplicação a confirmar');
  assert.deepEqual(fleetFamilies('barra Outlander'),[]);
  assert.deepEqual(fleetFamilies('L200 GL / GLS'),[]);
  assert.deepEqual(fleetFamilies('Bucha Pajero Sport'),[]);
});

test('ausência de UF/captura, cobertura parcial e divergência de saldo permanecem visíveis',()=>{
  const data=saleData([
    line('KIT10116','Frontier 37mm',2,null),
    line('KIT10117','Frontier 41,5mm',1,'SC'),
    line('KIT10117','Frontier 41,5mm',1,'SP','pending'),
  ],[{sku:'KIT10116',quantity:4},{sku:'KIT10116',quantity:2}]);
  const scoped=uf=>selectFleetView(response(),data,salesCatalog,{model:frontier,uf},true);
  assert.equal(scoped('SP').salesPartial,true);
  assert.equal(scoped('SP').unknownDestinationSales,2);
  assert.equal(scoped('SP').models[0].sales,null);
  assert.equal(scoped('SC').models[0].sales,1);
  assert.equal(scoped('').models[0].sales,3);
  const k=scoped('SP').kits.find(r=>r.code==='KIT10116');
  assert.equal(k.stock,null);
  assert.equal(k.sales,null);
  const empty=selectFleetView({...response(),total:null,cities:[],states:[],models:[]},data,salesCatalog,{model:frontier,uf:'AC'},true);
  assert.deepEqual([empty.total,empty.stateCount,empty.cityCount],[null,null,null]);
  assert.equal(empty.options.ufs.includes('AC'),true);
  for(const source of [{mode:'demo',orders:[],stock:[]},{mode:'disconnected',orders:null,stock:null},null]) {
    const v=selectFleetView(response(),source,salesCatalog,{model:frontier},true);
    assert.equal(v.models[0].sales,null);
    assert.equal(v.kits.find(r=>r.code==='KIT10116').stock,null);
  }
});

test('S/I integra o total geral sem criar UF ou município e cobertura sem catálogo fica identificada',()=>{
  const raw={...response(),total:15,national_total:15,unknown_uf_quantity:3,unknown_city_quantity:3,
    models:[{model:frontier,quantity:10},{model:'Segmento novo',quantity:5}]};
  const v=selectFleetView(raw,saleData(),salesCatalog);
  assert.deepEqual(v.states.map(r=>r.key),['SP']);
  assert.equal(v.states[0].share,80);
  assert.equal(v.states[0].quantity+v.unknownUfQuantity,v.total);
  assert.equal(v.cities.reduce((sum,r)=>sum+r.quantity,0)+v.unknownCityQuantity,v.total);
  assert.deepEqual(v.unmapped,{quantity:5,variants:['Segmento novo']});
});

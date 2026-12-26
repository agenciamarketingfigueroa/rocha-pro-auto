import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {sourceCatalog,rochaCode,documentedDimensions,declaredPhotoFamilies} from './import_scanner_rocha.mjs';
import {scannerCatalog} from '../interno/src/scanner-catalog.mjs';

test('catálogo Rocha preserva zeros, material e sufixos sem executar JavaScript da fonte',()=>{
  const rubber=[{code:'BR-0001A',name:'Peça'}],pu=[{code:'0001A PU',name:'Outra peça'}];
  const source="const RUBBER_PAYLOAD = '"+gzipSync(JSON.stringify(rubber)).toString('base64')+"';\nconst PU_PRODUCTS = "+JSON.stringify(pu)+";\nconst state = {}; throw new Error('não executar');";
  const products=sourceCatalog(source);
  assert.deepEqual(products.map(item=>rochaCode(item.code)),['0001A','0001APU']);
  assert.throws(()=>sourceCatalog('const PU_PRODUCTS = []'));
});
test('medidas importadas distinguem diâmetros e ignoram modelos, anos e alternativas',()=>{
  assert.deepEqual(documentedDimensions('Daily 35S14 2008 | Comprimento: 70 mm | Diâmetro externo: 40 mm | Interno do furo: 16 mm'),{inner:{value:16},outer:{value:40},length:{value:70}});
  assert.deepEqual(documentedDimensions('Furo: 20 mm ou 22 mm | Altura: 35 / 40 mm | Olhal: 40 mm'),{});
  assert.deepEqual(documentedDimensions('Furo: 20,5 mm | Diâmetro externo: 50 mm | Diâmetro externo: 55 mm'),{inner:{value:20.5}});
  assert.deepEqual(documentedDimensions('Bucha Externo ø 37,0mm Interno ø 14,2mm'),{inner:{value:14.2},outer:{value:37}});
  assert.deepEqual(documentedDimensions('Aplicação externa 37mm; comprimento: 20mm'),{length:{value:20}});
});
test('peças do fornecedor sem kit entram na consulta sem criar vínculo de composição',()=>{
  const html='const KITS = '+JSON.stringify([{codigo:'KIT10001',composicao:'0001A: 2 PC',imagens:[]}])+';';
  const result=scannerCatalog(html,{catalogParts:[{code:'0001APU',description:'Peça individual PU',material:'PU'}]});
  assert(result.parts.some(item=>item.code==='0001APU'&&item.description==='Peça individual PU'));
  assert.equal(result.byPart.has('0001APU'),false);
  assert.deepEqual(result.byPart.get('0001A').map(kit=>kit.sku),['KIT10001']);
});
test('foto declarada compartilhada não vira evidência para separar variantes',()=>{
  const codes=new Set(['0616PU','0616APU']);
  assert.deepEqual(declaredPhotoFamilies('BR 0616 PU usa exatamente a mesma imagem da BR 0616A PU.',codes),[['0616PU','0616APU']]);
  assert.deepEqual(declaredPhotoFamilies('',codes),[]);
});

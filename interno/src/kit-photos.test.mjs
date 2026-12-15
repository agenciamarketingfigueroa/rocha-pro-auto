import test from 'node:test';
import assert from 'node:assert/strict';
import {kitPhotoIndex,selectedKitPhotos} from './kit-photos.mjs';
const html=kits=>'const KITS = '+JSON.stringify(kits)+';';
test('only exact unambiguous kit SKUs receive authenticated local photo paths',async()=>{
  const kits=[{codigo:'KIT10001',imagens:['private/fotos/kit1-01.webp'],pastas_fotos:['one']},{codigo:'KIT10002',imagens:['private/fotos/a.webp'],pastas_fotos:['one','two']},{codigo:'KIT10003',imagens:['https://evil.test/a.webp'],pastas_fotos:['one']},{codigo:'KIT10004',imagens:['private/fotos/a.webp'],pastas_fotos:['one']},{codigo:'KIT10004',imagens:['private/fotos/b.webp'],pastas_fotos:['one']}];
  assert.deepEqual({...kitPhotoIndex(html(kits))},{KIT10001:'/fotos/kit1-01.webp'});
  const env={PRIVATE_ASSETS:{fetch:async()=>new Response(html(kits))}};
  assert.deepEqual(await selectedKitPhotos(env,{orders:[{items:[{sku:'kit10001'},{sku:'10001'},{sku:'KIT10004'}]}],stock:[]}),{KIT10001:'/fotos/kit1-01.webp'});
  assert.deepEqual(await selectedKitPhotos({PRIVATE_ASSETS:{fetch:async()=>new Response('',{status:404})}},{orders:[]}),{});
});

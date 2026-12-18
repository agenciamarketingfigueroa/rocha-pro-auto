import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {salesClientModule} from '../../scripts/build_sales_clients.mjs';

test('client sources are current before bundling the Worker',async()=>{
  assert.equal(await readFile(new URL('./sales-client-sources.generated.mjs',import.meta.url),'utf8'),await salesClientModule());
});

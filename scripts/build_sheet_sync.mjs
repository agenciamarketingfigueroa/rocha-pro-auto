// Build a standalone Apps Script project with the same validators as the Node importers.
import {readFile, writeFile, mkdir, copyFile} from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const out = new URL('.tmp/sheet-sync/', root);
await mkdir(out, {recursive:true});
async function moduleBody(file) {
  const source = await readFile(new URL('interno/src/' + file, root), 'utf8');
  // Google's editor rejects numeric separators and BigInt literal notation.
  return source.replace(/^import .*;\n/gm, '').replace(/^export /gm, '')
    .replace('10_000_000', '10000000').replace(/\b(0|100)n\b/g, 'BigInt($1)');
}
const sales = await moduleBody('sales-import.mjs');
const sheet = await moduleBody('sheets-sales.mjs');
const stock = await moduleBody('stock-import.mjs');
const fleet = await readFile(new URL('interno/apps-script/Fleet.gs', root), 'utf8');
const runner = await readFile(new URL('interno/apps-script/Sync.gs', root), 'utf8');
const manual = await readFile(new URL('interno/apps-script/ManualSync.gs', root), 'utf8');
await writeFile(new URL('Code.gs', out), [
  'const normalizeSales_ = (() => {',
  'const normalizeBatch = (() => {', sales, 'return normalizeBatch; })();',
  sheet, 'return normalizeSheetSales; })();',
  'const normalizeStock_ = (() => {', stock, 'return normalizeStockBatch; })();',
  fleet, runner, manual
].join('\n'));
await copyFile(new URL('interno/apps-script/appsscript.json', root), new URL('appsscript.json', out));

import {mkdir,readFile,writeFile} from 'node:fs/promises';

// Keep scanner modules in the same Worker version as their API. A code-only
// release can preserve the current private catalog, photos and model assets.
const source=new URL('../interno/src/',import.meta.url);
const output=new URL('../.tmp/',import.meta.url);
const modules=['client','embedding','hybrid','live','management','object','planning','registration','runtime','views','vision','workbench'];
const files=[...modules.map(name=>'scanner-'+name+'.mjs'),'scanner.css','scanner-management.css','scanner-registration.css'];
const assets=Object.fromEntries(await Promise.all(files
  .map(async name=>['/scanner-ui/'+name,await readFile(new URL(name,source),'utf8')])));
await mkdir(output,{recursive:true});
await writeFile(new URL('worker.mjs',output),`import worker from '../interno/src/worker.mjs';
export * from '../interno/src/worker.mjs';

const scannerAssets = ${JSON.stringify(assets)};
export default {
  fetch(request, env, context) {
    const assets = {
      fetch(assetRequest) {
        const path = new URL(assetRequest.url).pathname;
        if (Object.hasOwn(scannerAssets, path)) return new Response(scannerAssets[path]);
        return env.PRIVATE_ASSETS.fetch(assetRequest);
      },
    };
    return worker.fetch(request, {...env, PRIVATE_ASSETS: assets}, context);
  },
};
`);

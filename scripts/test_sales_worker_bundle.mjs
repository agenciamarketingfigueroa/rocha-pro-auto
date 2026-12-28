// End-to-end regression against the same Wrangler bundle used in production.
// Uses only the synthetic preview; requires local Wrangler, Playwright and Chrome.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const bundler=resolve(root,'.tmp/cloudflare-tools/node_modules/wrangler/bin/wrangler.js');
const output=resolve(root,'.tmp/sales-runtime-bundle');
execFileSync(process.execPath,[bundler,'deploy','--dry-run','--keep-vars','--config',resolve(root,'interno/wrangler.jsonc'),'--outdir',output],{cwd:root,stdio:'inherit'});
execFileSync(process.execPath,[resolve(root,'scripts/test_private_sales_browser.mjs')],{
  cwd:root,stdio:'inherit',env:{...process.env,ROCHA_BUNDLED_WORKER:resolve(output,'worker.js')},
});
execFileSync(process.execPath,[resolve(root,'scripts/test_dispatch_browser.mjs')],{
  cwd:root,stdio:'inherit',env:{...process.env,ROCHA_BUNDLED_WORKER:resolve(output,'worker.js')},
});
execFileSync(process.execPath,[resolve(root,'scripts/test_fleet_browser.mjs')],{
  cwd:root,stdio:'inherit',env:{...process.env,ROCHA_BUNDLED_WORKER:resolve(output,'worker.js')},
});

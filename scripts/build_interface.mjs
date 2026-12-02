import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {interfaceStyles,interfaceVersion} from '../content/interface.mjs';
fs.writeFileSync(fileURLToPath(new URL('../assets/interface.css',import.meta.url)),interfaceStyles.trimEnd()+'\n');
const catalog=fileURLToPath(new URL('../catalogo.html',import.meta.url));
const html=fs.readFileSync(catalog,'utf8').replace(/(href="assets\/interface\.css\?v=)[^"]+/,(_match,prefix)=>prefix+interfaceVersion);
fs.writeFileSync(catalog,html);

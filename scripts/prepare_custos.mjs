import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
async function optional(path) {
  try { return await read(path); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}
function embedded(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c');
}

export async function buildCosts(kits, { partial = false, local = false } = {}) {
  const [template, core, costs, source] = await Promise.all([
    read('interno/custos.html'), read('interno/src/purchase-core.mjs'),
    read('interno/src/custos.mjs'), optional('private/orcamentos-borrachas-rocha.json')
  ]);
  if (local && !source) throw new Error('Falta private/orcamentos-borrachas-rocha.json.');
  const quotes = source ? JSON.parse(source) : [];
  for (const q of quotes) {
    if (!q.codigo || !q.documento || !['UN','KIT'].includes(q.unidade) ||
        !Number.isSafeInteger(q.centavos) || q.centavos <= 0 ||
        !Number.isSafeInteger(q.quantidadeCotada) || q.quantidadeCotada <= 0 ||
        q.centavos * q.quantidadeCotada !== q.totalCotadoCentavos) {
      throw new Error('Linha de orçamento inválida: ' + q.codigo);
    }
  }
  const markers = new Map([
    ['/*__CORE__*/', core.replace(/^export /gm, '')],
    ['/*__COSTS__*/', costs.replace(/^import .*;\r?\n/m, '').replace(/^export /gm, '')],
    ['/*__QUOTES__*/ []', embedded(quotes)],
    ['/*__KITS__*/ []', embedded(kits.map(({codigo, descricao, composicao}) => ({codigo, descricao, composicao})))],
    ['/*__PARTIAL__*/ true', String(partial)]
  ]);
  let html = template;
  for (const [marker, value] of markers) html = html.replace(marker, () => value);
  if (local) {
    const logo = await read('assets/identidade-visual/01-marca/logo-horizontal-claro.svg');
    html = html.replace('../assets/identidade-visual/01-marca/logo-horizontal-claro.svg',
      'data:image/svg+xml;base64,' + Buffer.from(logo).toString('base64'));
  }
  return html;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const source = await optional('private/expedicao.html');
  let kits;
  if (source !== null) {
    const match = source.match(/const KITS = (\[[^\n]*\]);/);
    if (!match) throw new Error('Arquivo de expedição sem base de kits.');
    kits = JSON.parse(match[1]);
  } else {
    kits = JSON.parse(await read('private/composicoes-conferidas.json'));
  }
  const html = await buildCosts(kits, {partial: source === null, local: true});
  await writeFile(new URL('private/consulta-custos.html', root), html);
  console.log('Consulta local gerada em private/consulta-custos.html.');
}

#!/usr/bin/env node
// Versão em cada ficheiro JavaScript do frontend, na construção da imagem do Nginx.
//
//   node scripts/versoes.mjs <pasta>      (altera a pasta: usar numa cópia, como faz o nginx/Dockerfile)
//
// Porquê: o Cloudflare guarda os .js até 4 h e o service worker guarda-os para
// funcionar sem rede. Se o endereço de um ficheiro não muda quando o conteúdo muda,
// o browser pode juntar um módulo novo com outro antigo. Por isso cada ficheiro passa
// a ser pedido como «/lib/html.js?v=<impressão do conteúdo>».
//
// O que faz, por esta ordem:
//  1. Nos módulos, cada import relativo («./html.js») ganha a versão do ficheiro
//     importado. Os ficheiros são tratados dos importados para os que importam, por
//     isso mudar lib/html.js muda também a versão da ponte que o importa.
//  2. No index.html, cada <script src="/….js"> ganha a versão.
//  3. No sw.js, a lista SHELL_FILES ganha as versões e o nome da cache passa a
//     depender de todas elas: uma instalação nova apaga a cache da anterior.
// Falha (código 1) se algum ficheiro pedido não existir ou houver imports em círculo.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const IMPORT = /(\b(?:from|import)\s*\(?\s*)(['"])((?:\.{1,2})?\/[^'"?#]+\.js)\2/g;
const impressao = (txt) => crypto.createHash('sha256').update(txt).digest('hex').slice(0, 10);

export function versionar(pasta) {
  const ler = (rel) => fs.readFileSync(path.join(pasta, rel), 'utf8');
  const existe = (rel) => fs.existsSync(path.join(pasta, rel));
  const relDe = (de, spec) => path.posix.normalize(spec.startsWith('/') ? spec.slice(1) : path.posix.join(path.posix.dirname(de), spec));

  // Os scripts que o index.html carrega, e tudo o que eles importam.
  const index = ler('index.html');
  const raizes = [...index.matchAll(/<script\b[^>]*\bsrc="\/([^"?#]+\.js)"/g)].map((m) => m[1]);
  if (!raizes.length) throw new Error('o index.html não carrega nenhum script');
  const versao = new Map(), aVisitar = new Set();
  const visitar = (rel) => {
    if (versao.has(rel)) return versao.get(rel);
    if (aVisitar.has(rel)) throw new Error(`imports em círculo: ${[...aVisitar, rel].join(' → ')}`);
    if (!existe(rel)) throw new Error(`${rel} não existe`);
    aVisitar.add(rel);
    const novo = ler(rel).replace(IMPORT, (_, antes, aspas, spec) => `${antes}${aspas}${spec}?v=${visitar(relDe(rel, spec))}${aspas}`);
    fs.writeFileSync(path.join(pasta, rel), novo);
    aVisitar.delete(rel);
    versao.set(rel, impressao(novo));
    return versao.get(rel);
  };
  raizes.forEach(visitar);

  // index.html
  fs.writeFileSync(path.join(pasta, 'index.html'),
    index.replace(/(<script\b[^>]*\bsrc="\/)([^"?#]+\.js)"/g, (_, antes, rel) => `${antes}${rel}?v=${versao.get(rel)}"`));

  // sw.js: versões na lista e nome da cache
  let sw = ler('sw.js');
  const lista = sw.match(/const SHELL_FILES = \[([^\]]*)\]/);
  if (!lista) throw new Error('sw.js sem SHELL_FILES');
  for (const m of lista[1].matchAll(/'([^']+\.js)'/g)) if (!versao.has(m[1])) throw new Error(`o sw.js guarda ${m[1]}, que o index.html não carrega`);
  for (const rel of versao.keys()) if (!lista[1].includes(`'${rel}'`)) throw new Error(`${rel} falta na lista SHELL_FILES do sw.js (sem ele a app não abre sem rede)`);
  sw = sw.replace(lista[0], lista[0].replace(/'([^']+\.js)'/g, (_, rel) => `'${rel}?v=${versao.get(rel)}'`));
  const cache = /const CACHE_NAME = '([^']+)'/;
  if (!cache.test(sw)) throw new Error('sw.js sem CACHE_NAME');
  sw = sw.replace(cache, (_, nome) => `const CACHE_NAME = '${nome}-${impressao([...versao].join())}'`);
  fs.writeFileSync(path.join(pasta, 'sw.js'), sw);
  return versao;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const pasta = process.argv[2];
  if (!pasta) { console.error('uso: node scripts/versoes.mjs <pasta do frontend>'); process.exit(2); }
  try {
    for (const [rel, v] of versionar(pasta)) console.log(`${rel}?v=${v}`);
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}

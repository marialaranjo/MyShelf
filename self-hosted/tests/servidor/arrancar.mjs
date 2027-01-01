// Arranca um PocketBase DESCARTÁVEL para os testes (porta 8095).
// - Usa a mesma versão da produção (pocketbase/Dockerfile) e as migrações e hooks do repositório.
// - Apaga os dados de teste a cada arranque. Nunca toca em dados reais.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, chmodSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, '../..');
const cache = join(aqui, '..', '.cache');
const dados = join(cache, 'pb_data');
const versao = (readFileSync(join(raiz, 'pocketbase/Dockerfile'), 'utf8').match(/PB_VERSION=([\d.]+)/) || [])[1];
if (!versao) throw new Error('Não encontrei PB_VERSION no pocketbase/Dockerfile');
// Linux, macOS ou Windows; Intel/AMD ou ARM (ex.: Surface com Snapdragon).
const so = { linux: 'linux', darwin: 'darwin', win32: 'windows' }[process.platform];
const cpu = { x64: 'amd64', arm64: 'arm64' }[process.arch];
if (!so || !cpu) throw new Error(`Sistema não suportado nos testes: ${process.platform}/${process.arch}`);
const exe = so === 'windows' ? '.exe' : '';
const python = so === 'windows' ? 'python' : 'python3';
const bin = join(cache, `pocketbase-${versao}-${so}-${cpu}${exe}`);

mkdirSync(cache, { recursive: true });
if (!existsSync(bin)) {
  const zip = join(cache, 'pb.zip');
  const url = `https://github.com/pocketbase/pocketbase/releases/download/v${versao}/pocketbase_${versao}_${so}_${cpu}.zip`;
  console.log(`[testes] a descarregar PocketBase ${versao}…`);
  execFileSync('curl', ['-sSfL', '-o', zip, url]);
  execFileSync(python, ['-c', `import zipfile;zipfile.ZipFile(${JSON.stringify(zip)}).extract('pocketbase${exe}',${JSON.stringify(cache)})`]);
  renameSync(join(cache, `pocketbase${exe}`), bin);
  rmSync(zip, { force: true });
  if (!exe) chmodSync(bin, 0o755);
}

rmSync(dados, { recursive: true, force: true });
const comum = [`--dir=${dados}`, `--migrationsDir=${join(raiz, 'pocketbase/pb_migrations')}`, `--hooksDir=${join(raiz, 'pocketbase/pb_hooks')}`];
execFileSync(bin, ['migrate', 'up', ...comum], { stdio: 'inherit' });
execFileSync(bin, ['admin', 'create', 'admin@teste.local', 'Teste-admin-12345', `--dir=${dados}`], { stdio: 'inherit' });

const pb = spawn(bin, ['serve', '--http=127.0.0.1:8095', ...comum, `--publicDir=${join(raiz, 'frontend')}`], { stdio: 'inherit' });
const parar = () => { pb.kill(); process.exit(0); };
process.on('SIGTERM', parar);
process.on('SIGINT', parar);

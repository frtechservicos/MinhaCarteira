// Carrega os módulos de js/core/ na mesma ordem do index.html e devolve window.Fluxo.
// Os arquivos são scripts comuns do navegador (sem import/export); aqui rodam no contexto
// do próprio Node, então objetos e arrays são do mesmo "realm" que os testes.
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

process.env.TZ = 'America/Sao_Paulo';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const coreFiles = () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  return [...html.matchAll(/<script src="(js\/core\/[^"?]+)/g)].map(m => m[1]);
};

let loaded = null;
export function loadFluxo(){
  if (loaded) return loaded;
  delete globalThis.Fluxo;
  for (const f of coreFiles()) vm.runInThisContext(readFileSync(join(ROOT, f), 'utf8'), { filename: f });
  loaded = globalThis.Fluxo;
  return loaded;
}

export const fixture = () => JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'synthetic-backup.json'), 'utf8'));

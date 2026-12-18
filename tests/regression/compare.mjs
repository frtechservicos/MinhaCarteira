// Teste de regressão de telas: abre a versão de referência (por padrão, a main) e a versão
// atual do Fluxo no navegador, carrega o mesmo backup sintético, executa o mesmo roteiro
// (todos os meses, pessoas, abas, filtros, cartões, investimentos e ações que alteram dados)
// e compara, passo a passo, o HTML renderizado e o que ficou gravado no localStorage.
//
// Uso:
//   node tests/regression/compare.mjs                   # compara com origin/main
//   node tests/regression/compare.mjs --base <ref>      # outro commit/branch como referência
//   node tests/regression/compare.mjs --old-dir <pasta> # referência já extraída numa pasta
// Variável CHROME_PATH: navegador a usar (padrão: o Chromium do Playwright).
//
// Relógio fixo (18/12/2026 12:00, America/Sao_Paulo) e UUIDs sequenciais deixam as duas
// execuções determinísticas. Sai com código 1 se houver qualquer diferença.
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIXTURE = join(ROOT, 'tests', 'fixtures', 'synthetic-backup.json');
const NOW = new Date('2026-12-18T12:00:00-03:00');

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const baseRef = opt('--base', 'origin/main');
let oldDir = opt('--old-dir', null);
const newDir = resolve(opt('--new-dir', ROOT));
let tmp = null;
if (!oldDir){
  tmp = mkdtempSync(join(tmpdir(), 'fluxo-base-'));
  execSync(`git -C "${ROOT}" archive "${baseRef}" | tar -x -C "${tmp}"`, { stdio: 'inherit', shell: '/bin/bash' });
  oldDir = tmp;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
function serve(dir){
  return new Promise((ok) => {
    const srv = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = join(dir, path === '/' ? 'index.html' : path);
      if (!file.startsWith(dir) || !existsSync(file)){ res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'));
const KEYMAP = { transactions: 'transactions', targets: 'budget_targets', categories: 'categories', accounts: 'accounts', investments: 'investments', people: 'people', cards: 'cards' };

async function runScenario(browser, url, label){
  const context = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(() => {
    let n = 0;
    Object.defineProperty(crypto, 'randomUUID', { value: () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0'), configurable: true });
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  const downloads = [];
  page.on('download', async (d) => {
    const p = await d.path();
    downloads.push({ name: d.suggestedFilename(), content: p ? readFileSync(p, 'utf8') : null });
  });

  const snaps = [];
  const warnings = [];
  const snap = async (name) => {
    await page.waitForTimeout(20);
    const s = await page.evaluate(() => {
      const app = document.getElementById('app').cloneNode(true);
      const t = app.querySelector('#toast');
      const toast = t ? t.textContent : '';
      if (t) t.remove();
      const ls = {};
      Object.keys(localStorage).filter(k => k.startsWith('fluxo_')).sort().forEach(k => { ls[k] = localStorage.getItem(k); });
      return { html: app.innerHTML, toast, ls: JSON.stringify(ls) };
    });
    snaps.push({ name, ...s });
  };
  const step = async (name, fn) => {
    try{ await fn(); }
    catch(e){ warnings.push(`${name}: ${String(e.message || e).split('\n')[0]}`); }
    await snap(name);
  };
  const clickText = (selector, text) => page.locator(selector, { hasText: text }).first().click({ timeout: 3000 });
  const choose = (text) => clickText('#chooseBtns button', text);

  const reset = async () => {
    await page.goto(url);
    await page.evaluate(({ fx, map }) => {
      localStorage.clear();
      Object.entries(map).forEach(([k, key]) => localStorage.setItem('fluxo_v2_' + key, JSON.stringify(fx[k])));
    }, { fx: fixture, map: KEYMAP });
    await page.reload();
    await page.waitForFunction(() => document.getElementById('monthLabel').textContent !== '—');
  };
  const tab = (t) => page.click(`.sidebar [data-tab="${t}"]`);
  const months = async (n) => { const sel = n < 0 ? '#prevMonth' : '#nextMonth'; for (let i = 0; i < Math.abs(n); i++) await page.click(sel); };
  const person = (pid) => page.click(`#personSwitch [data-person="${pid}"]`);
  const openFilters = async () => { if (!(await page.locator('#filterPanel').isVisible())) await page.click('#filterToggle'); };
  const txnId = (pred) => fixture.transactions.find(pred).id;

  /* ---------- telas, só leitura ---------- */
  await reset();
  await snap('inicial');
  for (const pid of ['all', 'p1', 'p2', 'p3']){
    await person(pid);
    await months(-11); // janeiro/2026
    for (let i = 0; i < 24; i++){
      await snap(`pessoa ${pid} · mês +${i}`);
      if (i < 23) await months(1);
    }
    await months(-12); // volta para dezembro/2026
  }
  await person('all');
  for (const t of ['resumo', 'extrato', 'cartoes', 'projecao', 'investimentos', 'metas']){
    await step(`aba ${t}`, () => tab(t));
  }

  // Extrato: filtros
  await tab('extrato');
  await openFilters();
  const chips = [['scope', 'all'], ['cards', 'itemized'], ['type', 'receita'], ['type', 'despesa'], ['type', 'invest'], ['type', 'all'],
    ['owner', 'p1'], ['owner', 'shared'], ['owner', 'all'], ['kind', 'recurring'], ['kind', 'installment'], ['kind', 'single'], ['kind', 'all'],
    ['essential', 'yes'], ['essential', 'no'], ['essential', 'all'], ['cards', 'consolidated'], ['scope', 'month']];
  for (const [k, v] of chips){
    await step(`filtro ${k}=${v}`, () => page.click(`[data-f="${k}"][data-v="${v}"]`));
  }
  await step('filtro categoria Mercado', () => page.selectOption('[data-fsel="category"]', 'Mercado'));
  await step('filtro conta Banco X', () => page.selectOption('[data-fsel="account"]', 'Banco X'));
  await step('filtro pagamento pix', () => page.selectOption('[data-fsel="pay"]', 'pix'));
  await step('filtros limpos', async () => {
    await page.selectOption('[data-fsel="category"]', '');
    await page.selectOption('[data-fsel="account"]', '');
    await page.selectOption('[data-fsel="pay"]', '');
  });
  await step('busca "mercado"', () => page.fill('#fQuery', 'mercado'));
  await step('busca com acento "farmacia"', () => page.fill('#fQuery', 'farmacia'));
  await step('busca limpa', () => page.fill('#fQuery', ''));
  await step('extrato: abrir fatura', () => page.locator('#extratoList [data-card-open]').first().click());

  // Cartões
  await tab('cartoes');
  for (const c of fixture.cards){
    await step(`cartão ${c.account}`, () => page.click(`[data-card-pick="${c.account}"]`));
    await step(`cartão ${c.account} · mês seguinte`, () => months(1));
    await step(`cartão ${c.account} · volta`, () => months(-1));
  }
  for (const pid of ['p1', 'p2', 'p3', 'all']) await step(`cartões pessoa ${pid}`, () => person(pid));

  // Investimentos
  await tab('investimentos');
  for (const p of ['dia', 'semana', 'mes', 'trimestre', 'semestre', 'ano', 'inicio']){
    await step(`investimentos período ${p}`, () => page.click(`[data-period="${p}"]`));
  }
  await step('investimentos: histórico', () => page.locator('[data-inv-hist-toggle]').first().click());
  await step('investimentos: nova posição', async () => {
    await page.click('#toggleAddInvestBtn');
    await page.fill('#newInvName', 'CDB teste');
    await page.fill('#newInvValue', '1.500,75');
    await page.click('#saveNewInvBtn');
  });

  /* ---------- ações que alteram dados ---------- */
  await reset();
  await step('novo: compra parcelada 10x a partir da 3ª, dividida', async () => {
    await page.click('#sideAdd');
    await page.fill('#fAmount', '1.234,56');
    await page.fill('#fDesc', 'TV (1/1)');
    await page.click('[data-pay="credito"]');
    await page.fill('#fDate', '2026-12-25');
    await page.selectOption('#fCategory', 'Casa');
    await page.selectOption('#fAccount', 'Cartão Azul');
    await page.click('[data-owner="shared"]');
    await page.fill('[data-split-pid="p1"]', '40');
    await page.fill('[data-split-pid="p2"]', '35');
    await page.fill('[data-split-pid="p3"]', '25');
    await page.click('[data-freq="installment"]');
    await page.fill('#fInstallments', '10');
    await page.fill('#fInstStart', '3');
    await page.click('#saveBtn');
  });
  await step('novo: receita recorrente 6 meses', async () => {
    await page.click('#sideAdd');
    await page.click('#typeIncomeBtn');
    await page.fill('#fAmount', '2500');
    await page.fill('#fDesc', 'Aluguel recebido');
    await page.fill('#fDate', '2027-01-31');
    await page.click('[data-freq="recurring"]');
    await page.fill('#fRecurringMonths', '6');
    await page.click('#saveBtn');
  });
  await step('novo: despesa única essencial e investimento', async () => {
    await page.click('#sideAdd');
    await page.fill('#fAmount', '89,9');
    await page.fill('#fDate', '2026-12-18');
    await page.selectOption('#fCategory', 'Mercado');
    await page.click('#fEssential');
    await page.click('#saveBtn');
    await page.click('#sideAdd');
    await page.fill('#fAmount', '300');
    await page.fill('#fDate', '2026-12-18');
    await page.click('#fInvestment');
    await page.click('#saveBtn');
  });
  await step('novo: valor inválido', async () => {
    await page.click('#sideAdd');
    await page.fill('#fAmount', '0');
    await page.click('#saveBtn');
    await page.click('#cancelBtn');
  });

  // editar parcela: "este e os próximos", mudando data e valor
  await step('editar parcela: este e os próximos', async () => {
    await tab('extrato');
    await openFilters();
    await page.click('[data-f="scope"][data-v="all"]');
    await page.click('[data-f="cards"][data-v="itemized"]');
    await page.click(`[data-edit="${txnId(t => t.description === 'Notebook (5/12)')}"] .info`);
    await page.fill('#fAmount', '400');
    await page.fill('#fDesc', 'Notebook novo (5/12)');
    await page.fill('#fDate', '2026-12-20');
    await page.click('#saveBtn');
    await choose('Este e os próximos');
  });
  await step('editar recorrente: toda a série', async () => {
    await page.click(`[data-edit="${txnId(t => t.description === 'Streaming' && t.recurring.index === 4)}"] .info`);
    await page.fill('#fAmount', '59,9');
    await page.click('#saveBtn');
    await choose('Toda a série');
  });
  await step('editar avulso', async () => {
    await page.click(`[data-edit="${txnId(t => t.description === 'Presente')}"] .info`);
    await page.fill('#fAmount', '480');
    await page.click('[data-owner="p2"]');
    await page.click('#saveBtn');
  });
  await step('excluir aluguel: toda a série', async () => {
    await page.click(`[data-del="${txnId(t => t.description === 'Aluguel' && t.recurring.index === 12)}"]`);
    await choose('Toda a série');
  });
  await step('desfazer exclusão', () => page.click('#undoBtn'));
  await step('excluir salário: este e os próximos', async () => {
    await page.click(`[data-del="${txnId(t => t.description === 'Salário' && t.owner === 'p3' && t.recurring.index === 20)}"]`);
    await choose('Este e os próximos');
  });
  await step('excluir avulso', async () => {
    await page.click(`[data-del="${txnId(t => t.description === 'Reembolso')}"]`);
    await choose('Excluir');
  });

  // Ajustes: categorias, contas, pessoas
  await tab('metas');
  await step('renomear categoria Mercado → Supermercado (CONFORTO)', async () => {
    await page.click('[data-cat-edit="Mercado"]');
    await page.fill('.manage-edit-row .cat-edit-name', 'Supermercado');
    await page.selectOption('.manage-edit-row .cat-edit-bucket', 'CONFORTO');
    await page.click('[data-cat-edit-save="Mercado"]');
  });
  await step('renomear conta Cartão Verde → Cartão Lima', async () => {
    await page.click('[data-acc-edit="Cartão Verde"]');
    await page.fill('.manage-edit-row .acc-edit-name', 'Cartão Lima');
    await page.click('[data-acc-edit-save="Cartão Verde"]');
  });
  await step('excluir categoria Viagem', () => page.click('[data-cat-del="Viagem"]'));
  await step('excluir conta Cartão Roxo', () => page.click('[data-acc-del="Cartão Roxo"]'));
  await step('remover pessoa Carla → Ana', async () => {
    await page.click('[data-person-remove="p3"]');
    await choose('Ana');
  });
  for (const t of ['resumo', 'extrato', 'cartoes', 'projecao']) await step(`depois das ações · aba ${t}`, () => tab(t));

  // Importação
  const importFile = join(tmpdir(), `fluxo-import-${label}.json`);
  const extra = JSON.parse(JSON.stringify(fixture));
  extra.transactions = extra.transactions.slice(0, 40).map((t, i) => ({ ...t, id: 'imp-' + i }));
  extra.transactions.push({ type: 'despesa', amount: 'abc', date: '2026-12-01' }, { type: 'x', amount: 1, date: '2026-12-01' }, { type: 'receita', amount: 5, date: '31/12/2026' });
  extra.transactions.push({ id: 'imp-sem-dono', type: 'despesa', amount: 12.34, date: '2026-12-09', description: 'Sem dono', category: 'Diversos', account: 'Conta importada', paymentMethod: 'pix',
    installment: { index: 1, total: 2, groupId: 'gx' } });
  extra.categories['Importada'] = 'METAS';
  writeFileSync(importFile, JSON.stringify(extra));
  await tab('metas');
  await step('importar: adicionar aos atuais', async () => {
    await page.setInputFiles('#importFile', importFile);
    await choose('Importar os válidos');
    await choose('Adicionar aos atuais');
    await choose('Bruno');
  });
  await step('importar: substituir tudo', async () => {
    await page.setInputFiles('#importFile', FIXTURE);
    await choose('Substituir tudo');
    await choose('Ana'); // o backup tem um lançamento sem dono
  });
  await step('importar: arquivo inválido', async () => {
    const bad = join(tmpdir(), `fluxo-bad-${label}.json`);
    writeFileSync(bad, JSON.stringify({ transactions: [], people: { people: [{ id: 'a b' }] } }));
    await page.setInputFiles('#importFile', bad);
    await choose('Entendi');
  });
  await step('exportar', () => page.click('#exportBtn'));
  await step('restaurar de fábrica', () => page.click('#factoryResetBtn'));
  for (const t of ['resumo', 'extrato', 'cartoes', 'projecao', 'investimentos', 'metas']) await step(`depois de restaurar · aba ${t}`, () => tab(t));

  await page.waitForTimeout(300);
  await context.close();
  return { snaps, errors, warnings, downloads };
}

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const [srvOld, srvNew] = await Promise.all([serve(oldDir), serve(newDir)]);
const urlOf = (s) => `http://127.0.0.1:${s.address().port}/`;
let failed = false;
try{
  const a = await runScenario(browser, urlOf(srvOld), 'base');
  const b = await runScenario(browser, urlOf(srvNew), 'atual');
  console.log(`Referência: ${tmp ? baseRef : oldDir}`);
  console.log(`Passos: ${a.snaps.length} (referência) · ${b.snaps.length} (atual)`);
  if (a.snaps.length !== b.snaps.length){ failed = true; console.log('Número de passos diferente.'); }
  let diffs = 0;
  const n = Math.min(a.snaps.length, b.snaps.length);
  for (let i = 0; i < n; i++){
    const x = a.snaps[i], y = b.snaps[i];
    for (const k of ['html', 'ls', 'toast']){
      if (x[k] !== y[k]){
        diffs++;
        if (diffs <= 10){
          let j = 0; while (j < x[k].length && x[k][j] === y[k][j]) j++;
          console.log(`✗ ${x.name} · ${k} difere na posição ${j}:\n  referência: …${x[k].slice(Math.max(0, j - 80), j + 120)}\n  atual:      …${y[k].slice(Math.max(0, j - 80), j + 120)}`);
        }
      }
    }
  }
  const dl = (r) => JSON.stringify(r.downloads);
  if (dl(a) !== dl(b)){ diffs++; console.log('✗ arquivos baixados diferem'); }
  if (a.warnings.join() !== b.warnings.join()){ diffs++; console.log('✗ passos com falha diferentes'); }
  for (const [nm, r] of [['referência', a], ['atual', b]]){
    if (r.errors.length){ console.log(`Erros de JavaScript (${nm}):\n  ` + r.errors.join('\n  ')); }
    if (r.warnings.length){ console.log(`Passos que não completaram (${nm}):\n  ` + r.warnings.join('\n  ')); }
  }
  if (b.errors.length) failed = true;
  console.log(`Downloads: ${b.downloads.map(d => d.name).join(', ') || 'nenhum'}`);
  if (args.includes('--verbose')) b.snaps.forEach(s => console.log(`  · ${s.name}${s.toast ? ' → ' + s.toast : ''}`));
  if (diffs){ failed = true; console.log(`${diffs} diferença(s).`); }
  else console.log(`OK: ${n} passos idênticos (HTML das telas, dados gravados, avisos e arquivos baixados).`);
} finally {
  await browser.close();
  srvOld.close(); srvNew.close();
  if (tmp) rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);

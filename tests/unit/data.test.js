import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFluxo, fixture } from './load.js';

const F = loadFluxo();

/* ---------- filtros do extrato ---------- */
test('filtros do extrato', () => {
  const { DEFAULT_FILTERS, applyFilters, activeFilterCount } = F.filters;
  const P = [{ id: 'p1' }, { id: 'p2' }];
  const list = [
    { id: 'a', type: 'receita', description: 'Salário', category: 'Fixa', account: 'Banco', recurring: { index: 1 } },
    { id: 'b', type: 'despesa', description: 'Farmácia', category: 'Saúde', account: 'Banco', paymentMethod: 'pix', essential: true, owner: 'p2' },
    { id: 'c', type: 'despesa', description: 'TV (1/2)', category: 'Casa', account: 'Cartão', paymentMethod: 'credito', installment: { index: 1 }, owner: 'shared' },
    { id: 'd', type: 'despesa', description: 'Aporte', category: 'Investimento', investment: true }
  ];
  const ids = (f) => applyFilters(list, { ...DEFAULT_FILTERS, ...f }, P).map(t => t.id).join('');
  assert.equal(ids({}), 'abcd');
  assert.equal(ids({ type: 'receita' }), 'a');
  assert.equal(ids({ type: 'despesa' }), 'bc');
  assert.equal(ids({ type: 'invest' }), 'd');
  assert.equal(ids({ owner: 'p1' }), 'ad');
  assert.equal(ids({ owner: 'shared' }), 'c');
  assert.equal(ids({ kind: 'recurring' }), 'a');
  assert.equal(ids({ kind: 'installment' }), 'c');
  assert.equal(ids({ kind: 'single' }), 'bd');
  assert.equal(ids({ essential: 'yes' }), 'b');
  assert.equal(ids({ essential: 'no' }), 'cd');
  assert.equal(ids({ pay: 'credito' }), 'c');
  assert.equal(ids({ account: 'Banco' }), 'ab');
  assert.equal(ids({ category: 'Casa' }), 'c');
  assert.equal(ids({ q: 'FARMACIA' }), 'b');
  assert.equal(ids({ q: 'cartão' }), 'c');
  assert.equal(activeFilterCount(DEFAULT_FILTERS), 0);
  assert.equal(activeFilterCount({ ...DEFAULT_FILTERS, scope: 'all', type: 'receita', pay: 'pix', q: 'x' }), 3);
});

/* ---------- categorias e contas ---------- */
test('renomear categoria atualiza nome e orçamento dos lançamentos', () => {
  const { renameCategory, deleteCategory, categoryInUseCount } = F.catalog;
  const data = { categories: { Mercado: 'FIXA', Casa: 'CONFORTO' }, transactions: [{ category: 'Mercado', bucket: 'FIXA' }, { category: 'Casa', bucket: 'CONFORTO' }] };
  assert.equal(categoryInUseCount(data, 'Mercado'), 1);
  renameCategory(data, 'Mercado', 'Supermercado', 'CONFORTO');
  assert.deepEqual(data.categories, { Casa: 'CONFORTO', Supermercado: 'CONFORTO' });
  assert.deepEqual(data.transactions[0], { category: 'Supermercado', bucket: 'CONFORTO' });
  // só o orçamento mudou
  renameCategory(data, 'Casa', 'Casa', 'FIXA');
  assert.deepEqual(data.transactions[1], { category: 'Casa', bucket: 'FIXA' });
  deleteCategory(data, 'Casa');
  assert.equal('Casa' in data.categories, false);
  assert.equal(data.transactions[1].category, 'Casa'); // histórico mantém o nome
});

test('renomear e excluir conta', () => {
  const { renameAccount, deleteAccount, accountInUseCount, missingAccounts } = F.catalog;
  const data = { accounts: ['Banco', 'Cartão'], cards: [{ account: 'Cartão', dueDay: 25 }], transactions: [{ account: 'Cartão' }, { account: 'Banco' }] };
  assert.equal(accountInUseCount(data, 'Cartão'), 1);
  renameAccount(data, 'Cartão', 'Cartão Novo');
  assert.deepEqual(data.accounts, ['Banco', 'Cartão Novo']);
  assert.equal(data.cards[0].account, 'Cartão Novo');
  assert.equal(data.transactions[0].account, 'Cartão Novo');
  deleteAccount(data, 'Cartão Novo');
  assert.deepEqual(data.accounts, ['Banco']);
  assert.deepEqual(data.cards, []);
  assert.equal(data.transactions[0].account, 'Cartão Novo');
  const old = { accounts: ['Banco X'], transactions: [{ account: 'banco x' }, { account: 'Carteira' }, { account: 'carteira' }, { account: '' }, {}] };
  assert.deepEqual(missingAccounts(old), ['Carteira']);
});

/* ---------- investimentos ---------- */
test('oscilação de investimentos por período', () => {
  const I = F.investments;
  const pos = { history: [{ date: '2026-12-18', value: 1100 }, { date: '2026-11-18', value: 1000 }, { date: '2026-12-11', value: 1050 }, { date: '2025-12-01', value: 800 }] };
  assert.equal(I.valueAsOf(pos.history, '2026-12-11'), 1050);
  assert.equal(I.valueAsOf(pos.history, '2025-01-01'), null);
  assert.ok(Math.abs(I.positionOscillation(pos, 'mes') - 10) < 1e-9);
  assert.ok(Math.abs(I.positionOscillation(pos, 'semana') - (50 / 1050 * 100)) < 1e-9);
  assert.equal(I.positionOscillation(pos, 'dia'), (1100 - 1050) / 1050 * 100);
  assert.equal(I.positionOscillation(pos, 'inicio'), 37.5);
  assert.equal(I.positionOscillation({ history: [{ date: '2026-01-01', value: 5 }] }, 'inicio'), null);
  assert.equal(I.positionOscillation({ history: [] }, 'mes'), null);
  assert.equal(I.pctChange(10, 0), null);
  assert.equal(I.periodRefDate('2026-12-18', 'trimestre'), '2026-09-18');
  assert.equal(I.periodRefDate('2026-12-18', 'inicio'), null);
  const other = { history: [{ date: '2026-12-01', value: 500 }] };
  assert.equal(I.groupCurrentTotal([pos, other, { history: [] }]), 1600);
  // mês: 1000 (pos) + nada para "other" (sem valor em 18/11) → (1600 − 1000) / 1000
  assert.ok(Math.abs(I.groupOscillation([pos, other], 'mes') - 60) < 1e-9);
  assert.equal(I.groupOscillation([{ history: [] }], 'mes'), null);
  assert.equal(I.investmentsByCategory([{ category: 'A' }, { category: 'B' }], 'A').length, 1);
  assert.equal(I.investmentsByCategory([{ category: 'A' }, { category: 'B' }], '').length, 2);
});

/* ---------- backup ---------- */
test('backup: payload, nome do arquivo e validação de um arquivo válido', () => {
  const B = F.backup;
  const fx = fixture();
  const payload = B.backupPayload(fx);
  assert.deepEqual(Object.keys(payload), ['version', 'people', 'cards', 'transactions', 'targets', 'categories', 'accounts', 'investments']);
  assert.equal(payload.version, 2);
  assert.equal(B.backupFileName('', '2026-12-18'), 'fluxo-backup-2026-12-18.json');
  assert.equal(B.backupFileName('antes-de-importar', '2026-12-18'), 'fluxo-backup-antes-de-importar-2026-12-18.json');
  const r = B.validateBackup(JSON.parse(JSON.stringify(payload)));
  assert.equal(r.ok, true);
  assert.equal(r.skipped.length, 0);
  assert.deepEqual(r.data.transactions, fx.transactions); // arquivo do próprio Fluxo importa sem mudança
  assert.deepEqual(r.data.people, fx.people);
});

test('backup: recusa estruturas corrompidas', () => {
  const v = (d) => F.backup.validateBackup(d);
  assert.equal(v(null).ok, false);
  assert.equal(v([]).ok, false);
  assert.equal(v({}).ok, false);
  assert.equal(v({ transactions: [], people: { people: [{ id: 'a b' }] } }).ok, false);
  assert.equal(v({ transactions: [], people: [] }).ok, false);
  assert.equal(v({ transactions: [], cards: [{ dueDay: 3 }] }).ok, false);
  assert.equal(v({ transactions: [], categories: [] }).ok, false);
  assert.equal(v({ transactions: [], accounts: 'x' }).ok, false);
  assert.equal(v({ transactions: [], targets: 3 }).ok, false);
  assert.equal(v({ transactions: [], investments: [{ id: 'i1', history: [{ date: '01/01/2026', value: 1 }] }] }).ok, false);
});

test('backup: separa lançamentos incompletos e corrige campos', () => {
  const r = F.backup.validateBackup({
    transactions: [
      { id: 'ok', type: 'despesa', amount: '12.5', date: '2026-12-01' },
      { id: 'semvalor', type: 'despesa', amount: 'abc', date: '2026-12-01' },
      { id: 'semtipo', amount: 1, date: '2026-12-01' },
      { id: 'semdata', type: 'receita', amount: 1, date: '01/12/2026' },
      'texto',
      { id: '<script>', type: 'receita', amount: 1, date: '2026-12-01', owner: 'x y', installment: 'quebrado' }
    ],
    cards: [{ account: 'C', dueDay: '40', holder: 'a b' }, { account: 'D' }],
    categories: { '  ': 'FIXA', Casa: 3 },
    accounts: ['A', '', 7],
    targets: { FIXA: '40', LAZER: 'x' },
    investments: [{ id: 'i1', history: [{ date: '2026-01-01', value: '10' }] }]
  }, { uid: () => 'novo-id' });
  assert.equal(r.ok, true);
  assert.equal(r.skipped.length, 4);
  assert.equal(r.data.transactions[0].amount, 12.5);
  const fixed = r.data.transactions[1];
  assert.equal(fixed.id, 'novo-id');
  assert.equal('owner' in fixed, false);
  assert.equal(fixed.installment, null);
  assert.deepEqual(r.data.cards, [{ account: 'C', dueDay: 31, holder: undefined }, { account: 'D', dueDay: 25, holder: undefined }]);
  assert.deepEqual(r.data.categories, { Casa: 'CONFORTO' });
  assert.deepEqual(r.data.accounts, ['A']);
  assert.deepEqual(r.data.targets, { FIXA: 40, LAZER: 0 });
  assert.deepEqual(r.data.investments[0], { id: 'i1', name: '', category: '', history: [{ date: '2026-01-01', value: 10 }] });
});

/* ---------- armazenamento ---------- */
function fakeLocal(fail){
  const m = new Map();
  return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => { if (fail) throw fail; m.set(k, String(v)); }, _m: m };
}

test('storage grava e lê JSON no localStorage', async () => {
  const host = { localStorage: fakeLocal() };
  const S = F.storage.createStorage({ host });
  assert.equal(await S.get('k'), null);
  assert.equal(await S.set('k', { a: [1, 2] }), true);
  assert.deepEqual(await S.get('k'), { a: [1, 2] });
  host.localStorage.setItem('ruim', '{x');
  assert.equal(await S.get('ruim'), null);
});

test('storage avisa quando não consegue gravar', async () => {
  const quota = Object.assign(new Error('cheio'), { name: 'QuotaExceededError' });
  const errors = [];
  const S = F.storage.createStorage({ host: { localStorage: fakeLocal(quota) }, onSaveError: (e) => errors.push(e) });
  assert.equal(await S.set('k', 1), false);
  assert.equal(errors.length, 1);
  assert.ok(F.storage.isQuotaError(errors[0]));
  assert.ok(F.storage.isQuotaError({ code: 22 }));
  assert.ok(!F.storage.isQuotaError(new Error('x')));
  assert.ok(!F.storage.isQuotaError(null));
});

test('storage usa window.storage quando existe', async () => {
  const kv = new Map();
  const host = { localStorage: fakeLocal(), storage: {
    get: async (k) => kv.has(k) ? { value: kv.get(k) } : null,
    set: async (k, v) => { kv.set(k, v); return true; }
  } };
  const S = F.storage.createStorage({ host });
  await S.set('k', [1]);
  assert.equal(kv.get('k'), '[1]');
  assert.equal(host.localStorage.getItem('k'), null);
  assert.deepEqual(await S.get('k'), [1]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFluxo, fixture } from './load.js';

const F = loadFluxo();
const { cardByAccount, isCardTxn, faturaItems, dueDateFor, txnsForMonth, monthTotals, projectionRows, listTotals, consolidateFaturas } = F.finance;

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const people = { people: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Bruno' }] };
const cards = [{ account: 'Cartão', dueDay: 31, holder: 'p1' }];
const categories = { 'Mercado': 'FIXA', 'Cinema': 'LAZER' };
const t = (o) => ({ type: 'despesa', amount: 0, date: '2026-12-10', category: 'Mercado', account: 'Conta', paymentMethod: 'pix', ...o });

const data = {
  people, cards, categories,
  transactions: [
    t({ type: 'receita', amount: 5000, owner: 'p1', category: 'Fixa', paymentMethod: null }),
    t({ type: 'receita', amount: 3000, owner: 'p2', category: 'Fixa', paymentMethod: null }),
    t({ amount: 1000, owner: 'shared', splits: { p1: 50, p2: 50 }, bucket: 'FIXA', essential: true }),
    t({ amount: 200, owner: 'p2', category: 'Cinema' }),                          // sem bucket: usa o da categoria
    t({ amount: 80, owner: 'p1', category: 'Sem categoria' }),                    // sem bucket nem categoria: CONFORTO
    t({ amount: 600, owner: 'p1', investment: true }),                            // fora do saldo
    t({ amount: 300, owner: 'p1', paymentMethod: 'credito', account: 'Cartão' }), // fatura
    t({ amount: 50, owner: 'p1', date: '2027-01-05' })
  ]
};

test('monthTotals: receita, despesa, saldo, investido, essencial e orçamentos', () => {
  const m = monthTotals(data, '2026-12', 'all');
  assert.equal(m.income, 8000);
  assert.equal(m.expense, 1580);
  assert.equal(m.saldo, 6420);
  assert.equal(m.invested, 600);
  assert.equal(m.essential, 1000);
  assert.equal(m.nonEssential, 580);
  assert.equal(m.byBucket.FIXA, 1300);   // 1000 com bucket + 300 do cartão pela categoria Mercado
  assert.equal(m.byBucket.LAZER, 200);
  assert.equal(m.byBucket.CONFORTO, 80);
  assert.deepEqual(Object.keys(m.byBucket), F.defaults.BUCKETS);
});

test('monthTotals por pessoa conta só a parte dela', () => {
  const a = monthTotals(data, '2026-12', 'p1');
  const b = monthTotals(data, '2026-12', 'p2');
  assert.equal(a.income, 5000);
  assert.equal(a.expense, 500 + 80 + 300);
  assert.equal(a.invested, 600);
  assert.equal(b.income, 3000);
  assert.equal(b.expense, 500 + 200);
  assert.equal(a.expense + b.expense, monthTotals(data, '2026-12', 'all').expense);
});

test('txnsForMonth filtra pelo mês da data e pela pessoa', () => {
  assert.equal(txnsForMonth(data, '2026-12', 'all').length, 7);
  assert.equal(txnsForMonth(data, '2026-12', 'p2').length, 3);
  assert.equal(txnsForMonth(data, '2027-01', 'p1').length, 1);
  assert.equal(txnsForMonth(data, '2027-01', 'p2').length, 0);
});

test('compra de cartão: despesa no crédito, conta marcada como cartão, não investimento', () => {
  assert.ok(cardByAccount(cards, 'Cartão'));
  assert.equal(cardByAccount(cards, ''), null);
  assert.ok(isCardTxn(t({ paymentMethod: 'credito', account: 'Cartão' }), cards));
  assert.ok(!isCardTxn(t({ paymentMethod: 'debito', account: 'Cartão' }), cards));
  assert.ok(!isCardTxn(t({ paymentMethod: 'credito', account: 'Conta' }), cards));
  assert.ok(!isCardTxn(t({ paymentMethod: 'credito', account: 'Cartão', investment: true }), cards));
  assert.ok(!isCardTxn(t({ type: 'receita', paymentMethod: 'credito', account: 'Cartão' }), cards));
});

test('fatura do mês e vencimento', () => {
  assert.equal(faturaItems(data, 'Cartão', '2026-12', 'all').length, 1);
  assert.equal(faturaItems(data, 'Cartão', '2026-12', 'p2').length, 0);
  assert.equal(faturaItems(data, 'Cartão', '2027-01', 'all').length, 0);
  assert.equal(dueDateFor({ dueDay: 31 }, '2027-02'), '2027-02-28');
  assert.equal(dueDateFor({ dueDay: 31 }, '2028-02'), '2028-02-29');
  assert.equal(dueDateFor({ dueDay: 10 }, '2026-12'), '2026-12-10');
  assert.equal(dueDateFor({}, '2026-12'), '2026-12-25');
});

test('projeção acumula saldo e desconta déficit do guardado', () => {
  const d = { people, cards: [], categories, transactions: [
    t({ type: 'receita', amount: 1000, date: '2026-10-05', owner: 'p1' }),
    t({ amount: 500, date: '2026-10-06', owner: 'p1', investment: true }),
    // novembro sem lançamentos
    t({ amount: 300, date: '2026-12-01', owner: 'p1' }), // déficit de 300
    t({ type: 'receita', amount: 200, date: '2027-01-05', owner: 'p1' })
  ] };
  const rows = projectionRows(d, 'all', '2026-12');
  assert.deepEqual(rows.map(r => r.mk), ['2026-10', '2026-11', '2026-12', '2027-01']);
  assert.deepEqual(rows.map(r => r.saldo), [1000, 0, -300, 200]);
  assert.deepEqual(rows.map(r => r.acumulado), [1000, 1000, 700, 900]);
  assert.deepEqual(rows.map(r => r.deficit), [0, 0, 300, 0]);
  assert.deepEqual(rows.map(r => r.investidoAcum), [500, 500, 200, 200]);
  assert.deepEqual(rows.map(r => r.isCurrent), [false, false, true, false]);
  assert.deepEqual(rows.map(r => r.isFuture), [false, false, false, true]);
  assert.equal(rows[0].label, 'Outubro de 2026');
  assert.deepEqual(projectionRows({ ...d, transactions: [] }, 'all', '2026-12'), []);
});

test('totais de uma lista do extrato e consolidação das faturas', () => {
  const list = data.transactions.filter(x => x.date.startsWith('2026-12'));
  const tot = listTotals(list, 'all', people.people);
  assert.equal(tot.income, 8000);
  assert.equal(tot.expense, 1580);
  assert.equal(tot.invested, 600);
  const extra = t({ amount: 20, owner: 'p1', paymentMethod: 'credito', account: 'Cartão', date: '2026-12-31' });
  const shown = consolidateFaturas([...list, extra], cards);
  const fat = shown.filter(x => x.fatura);
  assert.equal(fat.length, 1);
  assert.equal(fat[0].items.length, 2);
  assert.equal(fat[0].date, '2026-12-31'); // data mais recente da fatura
  assert.equal(shown[0], fat[0]);           // ordem decrescente de data
  assert.equal(shown.length, list.length - 1 + 1);
});

test('backup sintético: em todo mês, a soma das pessoas é o total', () => {
  const fx = fixture();
  const ids = fx.people.people.map(p => p.id);
  const months = [...new Set(fx.transactions.map(x => x.date.slice(0, 7)))];
  assert.ok(months.length >= 24);
  for (const mk of months){
    const all = monthTotals(fx, mk, 'all');
    for (const k of ['income', 'expense', 'invested', 'saldo', 'essential', 'nonEssential']){
      close(ids.reduce((s, pid) => s + monthTotals(fx, mk, pid)[k], 0), all[k]);
    }
    close(all.expense, all.essential + all.nonEssential);
    close(Object.values(all.byBucket).reduce((s, v) => s + v, 0), all.expense);
  }
  const rows = projectionRows(fx, 'all', '2026-12');
  close(rows[rows.length - 1].acumulado, rows.reduce((s, r) => s + r.saldo, 0));
});

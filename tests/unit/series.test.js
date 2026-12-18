import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFluxo } from './load.js';

const F = loadFluxo();
const { baseDescription, normalizePlan, buildEntries, seriesOf, editGroupOf, applySeriesEdit } = F.series;

const seq = () => { let n = 0; return { uid: () => 'id' + (++n), now: () => 1700000000000 }; };
const fields = { type: 'despesa', amount: 412.33, description: 'Notebook', category: 'Educação', bucket: 'EDUCAÇÃO', account: 'Cartão',
  paymentMethod: 'credito', owner: 'p1', splits: null, splitPct: null, essential: false, investment: false };

test('parcelada começando na 3ª de 12 cria 10 parcelas mês a mês', () => {
  const out = buildEntries(fields, { date: '2026-10-31', freq: 'installment', installments: 12, instStart: 3 }, seq());
  assert.equal(out.length, 10);
  assert.equal(out[0].description, 'Notebook (3/12)');
  assert.equal(out[9].description, 'Notebook (12/12)');
  assert.deepEqual(out.map(t => t.date).slice(0, 4), ['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31']);
  assert.deepEqual(out[0].installment, { index: 3, total: 12, groupId: 'id1' });
  assert.ok(out.every(t => t.installment.groupId === 'id1' && t.recurring === null && t.amount === 412.33));
  assert.deepEqual(out.map(t => t.id).slice(0, 2), ['id2', 'id3']);
  assert.deepEqual(Object.keys(out[0]), ['id', 'type', 'amount', 'date', 'description', 'category', 'bucket', 'account',
    'paymentMethod', 'owner', 'splits', 'splitPct', 'installment', 'recurring', 'essential', 'investment', 'createdAt']);
});

test('descrição com sufixo antigo "(i/N)" não duplica; sem descrição usa a categoria', () => {
  const a = buildEntries({ ...fields, description: 'TV (1/1)' }, { date: '2026-12-25', freq: 'installment', installments: 2, instStart: 1 }, seq());
  assert.deepEqual(a.map(t => t.description), ['TV (1/2)', 'TV (2/2)']);
  const b = buildEntries({ ...fields, description: '' }, { date: '2026-12-25', freq: 'installment', installments: 2, instStart: 1 }, seq());
  assert.equal(b[0].description, 'Educação (1/2)');
  assert.equal(baseDescription('', 'Casa'), 'Casa');
});

test('recorrente cria N meses com índice; única cria um lançamento sem série', () => {
  const r = buildEntries({ ...fields, paymentMethod: 'pix' }, { date: '2027-01-31', freq: 'recurring', recurringMonths: 6 }, seq());
  assert.equal(r.length, 6);
  assert.deepEqual(r.map(t => t.recurring.index), [1, 2, 3, 4, 5, 6]);
  assert.equal(r[1].date, '2027-02-28');
  assert.equal(r[0].description, 'Notebook');
  const u = buildEntries(fields, { date: '2026-12-18', freq: 'single' }, seq());
  assert.equal(u.length, 1);
  assert.equal(u[0].installment, null);
  assert.equal(u[0].recurring, null);
  assert.equal(u[0].id, 'id1'); // sem groupId
});

test('plano: valores vazios ou fora do intervalo são corrigidos', () => {
  assert.deepEqual(normalizePlan({ freq: 'installment', installments: NaN, instStart: NaN }),
    { isInstallment: true, isRecurring: false, installments: 1, instStart: 1, recurringMonths: 1, occurrences: 1 });
  assert.equal(normalizePlan({ freq: 'installment', installments: 5, instStart: 9 }).occurrences, 1);
  assert.equal(normalizePlan({ freq: 'recurring', recurringMonths: 0 }).occurrences, 1);
  assert.equal(normalizePlan({ freq: 'single', installments: 10 }).occurrences, 1);
  // 1 parcela: lançamento único, sem installment
  const one = buildEntries(fields, { date: '2026-12-25', freq: 'installment', installments: 1, instStart: 1 }, seq());
  assert.equal(one[0].installment, null);
  assert.equal(one[0].description, 'Notebook');
});

const serie = () => buildEntries(fields, { date: '2026-09-25', freq: 'installment', installments: 6, instStart: 1 }, seq());

test('seriesOf e editGroupOf encontram a série', () => {
  const s = serie();
  const shuffled = [s[3], { id: 'x', date: '2026-01-01' }, s[0], s[5], s[1], s[2], s[4]];
  const r = seriesOf(shuffled, s[2]);
  assert.equal(r.kind, 'installment');
  assert.deepEqual(r.items.map(t => t.id), s.map(t => t.id)); // ordenada por data
  assert.equal(seriesOf(shuffled, { id: 'x' }), null);
  const g = editGroupOf(shuffled, s[2]);
  assert.equal(g.kind, 'installment');
  assert.equal(g.items.length, 6);
  assert.deepEqual(editGroupOf(shuffled, { id: 'x' }), { kind: null, items: [] });
});

test('editar "este e os próximos" com nova data desloca as parcelas seguintes', () => {
  const s = serie();
  const original = s[2]; // 3/6 em 2026-11-25
  const shared = { ...fields, amount: 400, description: 'Notebook novo (3/6)' };
  const r = applySeriesEdit(s, original, 'installment', s, 'next', '2026-11-30', shared);
  assert.equal(r.count, 4);
  assert.deepEqual(r.transactions.map(t => t.date), ['2026-09-25', '2026-10-25', '2026-11-30', '2026-12-30', '2027-01-30', '2027-02-28']);
  assert.deepEqual(r.transactions.map(t => t.amount), [412.33, 412.33, 400, 400, 400, 400]);
  assert.equal(r.transactions[3].description, 'Notebook novo (4/6)');
  assert.equal(r.transactions[0].description, 'Notebook (1/6)');
  assert.equal(s[3].amount, 412.33); // lista original intacta
});

test('editar "toda a série" sem mudar a data mantém as datas', () => {
  const s = buildEntries({ ...fields, paymentMethod: 'pix' }, { date: '2026-01-10', freq: 'recurring', recurringMonths: 3 }, seq());
  const r = applySeriesEdit(s, s[1], 'recurring', s, 'all', s[1].date, { ...fields, amount: 59.9, description: 'Streaming' });
  assert.equal(r.count, 3);
  assert.deepEqual(r.transactions.map(t => t.date), ['2026-01-10', '2026-02-10', '2026-03-10']);
  assert.ok(r.transactions.every(t => t.amount === 59.9 && t.description === 'Streaming'));
});

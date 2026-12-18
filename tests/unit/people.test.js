import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFluxo } from './load.js';

const F = loadFluxo();
const { firstPersonId, ownerOf, equalSplits, splitsOf, shareOf, sumShare, personUseCount, reassignPerson, normalizePeople } = F.people;

const P = [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Bruno' }, { id: 'p3', name: 'Carla' }];

test('divisão igual soma 100 e dá a sobra às primeiras pessoas', () => {
  assert.deepEqual(equalSplits(['a']), { a: 100 });
  assert.deepEqual(equalSplits(['a', 'b']), { a: 50, b: 50 });
  assert.deepEqual(equalSplits(['a', 'b', 'c']), { a: 34, b: 33, c: 33 });
  assert.deepEqual(equalSplits(['a', 'b', 'c', 'd', 'e', 'f']), { a: 17, b: 17, c: 17, d: 17, e: 16, f: 16 });
  for (let n = 1; n <= 8; n++){
    const ids = Array.from({ length: n }, (_, i) => 'x' + i);
    assert.equal(Object.values(equalSplits(ids)).reduce((s, v) => s + v, 0), 100);
  }
});

test('lançamento sem dono é da primeira pessoa', () => {
  assert.equal(firstPersonId(P), 'p1');
  assert.equal(firstPersonId([]), 'p1');
  assert.equal(ownerOf({}, P), 'p1');
  assert.equal(ownerOf({ owner: 'p2' }, P), 'p2');
  assert.equal(ownerOf({}, [{ id: 'z9' }]), 'z9');
});

test('splitsOf: splits, formato antigo splitPct e divisão igual', () => {
  assert.deepEqual(splitsOf({ owner: 'shared', splits: { p1: 60, p3: 40 } }, P), { p1: 60, p3: 40 });
  assert.deepEqual(splitsOf({ owner: 'shared', splitPct: 70 }, P), { p1: 70, p2: 30 });
  assert.deepEqual(splitsOf({ owner: 'shared' }, P), { p1: 34, p2: 33, p3: 33 });
});

test('shareOf: fração do lançamento de cada pessoa', () => {
  const t = { owner: 'shared', splits: { p1: 60, p3: 40 } };
  assert.equal(shareOf(t, 'all', P), 1);
  assert.equal(shareOf(t, undefined, P), 1);
  assert.equal(shareOf(t, 'p1', P), 0.6);
  assert.equal(shareOf(t, 'p2', P), 0);
  assert.equal(shareOf(t, 'p3', P), 0.4);
  assert.equal(shareOf({ owner: 'p2' }, 'p2', P), 1);
  assert.equal(shareOf({ owner: 'p2' }, 'p1', P), 0);
  assert.equal(shareOf({}, 'p1', P), 1);
});

test('soma das partes de todas as pessoas é o valor inteiro', () => {
  const items = [
    { amount: 100, owner: 'shared', splits: { p1: 50, p2: 25, p3: 25 } },
    { amount: 999.99, owner: 'shared', splitPct: 70 },
    { amount: 450, owner: 'shared' },
    { amount: 10, owner: 'p3' },
    { amount: 7 }
  ];
  const total = items.reduce((s, t) => s + t.amount, 0);
  const parts = P.reduce((s, p) => s + sumShare(items, p.id, P), 0);
  assert.ok(Math.abs(parts - total) < 1e-9);
  assert.equal(sumShare(items, 'all', P), total);
});

test('personUseCount conta dono e participação em divisões', () => {
  const txns = [{ owner: 'p2' }, { owner: 'shared', splits: { p1: 50, p2: 50 } }, { owner: 'shared', splits: { p1: 100, p2: 0 } }, {}];
  assert.equal(personUseCount(txns, 'p2', P), 2);
  assert.equal(personUseCount(txns, 'p1', P), 3);
  assert.equal(personUseCount(txns, 'p3', P), 0);
});

test('remover pessoa passa os lançamentos e a parte dela para outra', () => {
  const txns = [
    { owner: 'p3' },
    { owner: 'shared', splits: { p1: 50, p3: 50 } },
    { owner: 'shared', splits: { p1: 40, p2: 30, p3: 30 } },
    { owner: 'shared', splits: { p1: 50, p2: 50 }, splitPct: 50 }
  ];
  reassignPerson(txns, 'p3', 'p1', P);
  assert.deepEqual(txns[0], { owner: 'p1' });
  // sobrou só uma pessoa na divisão: vira lançamento dela
  assert.deepEqual(txns[1], { owner: 'p1', splits: null, splitPct: null });
  assert.deepEqual(txns[2], { owner: 'shared', splits: { p1: 70, p2: 30 }, splitPct: null });
  assert.deepEqual(txns[3], { owner: 'shared', splits: { p1: 50, p2: 50 }, splitPct: null });
});

test('normalizePeople corta nomes e troca cores inválidas', () => {
  const out = normalizePeople([{ id: 'p1', name: 'x'.repeat(30), color: 'red' }, { id: 'p2', color: '#123456' }]);
  assert.equal(out[0].name.length, 24);
  assert.equal(out[0].color, F.defaults.PERSON_COLORS[0]);
  assert.equal(out[1].name, 'Pessoa 2');
  assert.equal(out[1].color, '#123456');
});

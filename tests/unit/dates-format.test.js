import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadFluxo } from './load.js';

const F = loadFluxo();
const { addMonths, addDays, monthKey, monthLabel, firstOfMonth, fmtDateBR, isISODate } = F.dates;
const { fmtBRL, parseDecimal, escapeHtml, isSafeColor, isSafeId, norm, uid } = F.format;

test('addMonths mantém o dia e limita ao último dia do mês', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29'); // bissexto
  assert.equal(addMonths('2026-03-31', 1), '2026-04-30');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15'); // virada de ano
  assert.equal(addMonths('2026-01-10', -1), '2025-12-10');
  assert.equal(addMonths('2026-05-31', -3), '2026-02-28');
  assert.equal(addMonths('2026-01-31', 12), '2027-01-31');
  assert.equal(addMonths('2026-08-25', 0), '2026-08-25');
});

test('parcela de dia 31 não "estoura" de mês ao longo da série', () => {
  const datas = Array.from({ length: 4 }, (_, i) => addMonths('2026-10-31', i));
  assert.deepEqual(datas, ['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31']);
});

test('addDays atravessa meses e anos', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2026-12-18', -7), '2026-12-11');
});

test('monthKey, firstOfMonth e monthLabel', () => {
  const d = new Date(2026, 11, 31);
  assert.equal(monthKey(d), '2026-12');
  assert.equal(firstOfMonth(d).getDate(), 1);
  assert.equal(monthKey(firstOfMonth(d)), '2026-12');
  assert.equal(monthLabel(new Date(2026, 2, 1)), 'Março de 2026');
});

test('fmtDateBR e isISODate', () => {
  assert.equal(fmtDateBR('2026-12-18'), '18/12/2026');
  assert.equal(fmtDateBR(''), '—');
  assert.equal(fmtDateBR(null), '—');
  assert.ok(isISODate('2026-02-28'));
  assert.ok(!isISODate('28/02/2026'));
  assert.ok(!isISODate('2026-2-8'));
  assert.ok(!isISODate(20260228));
  assert.ok(!isISODate('2026-13-01'));
});

test('parseDecimal aceita vírgula ou ponto e separador de milhar', () => {
  assert.equal(parseDecimal('1.234,56'), 1234.56);
  assert.equal(parseDecimal('1,234.56'), 1234.56);
  assert.equal(parseDecimal('12,5'), 12.5);
  assert.equal(parseDecimal('12.5'), 12.5);
  assert.equal(parseDecimal(' 89,90 '), 89.9);
  assert.equal(parseDecimal(42), 42);
  assert.ok(Number.isNaN(parseDecimal('')));
  assert.ok(Number.isNaN(parseDecimal(null)));
  assert.ok(Number.isNaN(parseDecimal(undefined)));
  assert.ok(Number.isNaN(parseDecimal('abc')));
});

test('fmtBRL formata em reais e trata vazio como zero', () => {
  assert.equal(fmtBRL(1234.5), 'R$\u00a01.234,50');
  assert.equal(fmtBRL(-10), '-R$\u00a010,00');
  assert.equal(fmtBRL(undefined), 'R$\u00a00,00');
  assert.equal(fmtBRL(NaN), 'R$\u00a00,00');
});

test('escapeHtml escapa tags e aspas', () => {
  assert.equal(escapeHtml('<b>"Rex" & \'cia\'</b>'), '&lt;b&gt;&quot;Rex&quot; &amp; &#39;cia&#39;&lt;/b&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(0), '0');
});

test('validadores de cor e id', () => {
  assert.ok(isSafeColor('#C9A24B'));
  assert.ok(isSafeColor('#fff'));
  assert.ok(!isSafeColor('red'));
  assert.ok(!isSafeColor('#fff;background:url(x)'));
  assert.ok(isSafeId('p1'));
  assert.ok(isSafeId('a-b_C9'));
  assert.ok(!isSafeId('a b'));
  assert.ok(!isSafeId(''));
  assert.ok(!isSafeId('x'.repeat(65)));
});

test('norm remove acentos e caixa', () => {
  assert.equal(norm('Farmácia ÇÃO'), 'farmacia cao');
  assert.equal(norm(null), '');
});

test('uid gera ids únicos e seguros para atributos', () => {
  const a = uid(), b = uid();
  assert.notEqual(a, b);
  assert.ok(isSafeId(a));
});

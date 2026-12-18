// Gera tests/fixtures/synthetic-backup.json: um backup v2 com dados inventados, determinístico
// (mesma saída a cada execução), que cobre as regras do app: pessoas, divisões (inclusive o
// formato antigo splitPct e lançamentos sem dono), cartões com vencimento 10, 25 e 31,
// parcelas começando no meio, recorrências, investimentos, meses com déficit, contas que
// só existem nos lançamentos e categorias com aspas.
//
// Nenhum dado real. Uso: node tests/fixtures/make-synthetic-backup.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

let seed = 20261218;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const money = (min, max) => Math.round((min + rand() * (max - min)) * 100) / 100;

let idn = 0;
const id = (prefix = 't') => `${prefix}-${String(++idn).padStart(5, '0')}`;
const pad = (n) => String(n).padStart(2, '0');
function addMonths(iso, n){
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  const dt = new Date(Date.UTC(y, m - 1 + n, Math.min(d, last)));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
const createdBase = Date.UTC(2026, 0, 1);
let createdN = 0;
const createdAt = () => createdBase + (++createdN) * 60000;

const people = { people: [
  { id: 'p1', name: 'Ana', color: '#6FA3D8' },
  { id: 'p2', name: 'Bruno', color: '#D08AB8' },
  { id: 'p3', name: 'Carla', color: '#7FBF8E' }
] };
const cards = [
  { account: 'Cartão Azul', dueDay: 25, holder: 'p2' },
  { account: 'Cartão Verde', dueDay: 31, holder: 'p1' },
  { account: 'Cartão Roxo', dueDay: 10, holder: 'p3' }
];
const categories = {
  'Aluguel': 'FIXA', 'Moradia': 'FIXA', 'Energia': 'FIXA', 'Gás': 'FIXA', 'Saúde': 'FIXA',
  'Cartão de Crédito': 'CONFORTO', 'Casa': 'CONFORTO', 'Diversos': 'CONFORTO', 'Entretenimento': 'CONFORTO',
  'Educação': 'EDUCAÇÃO', 'Mercado': 'FIXA', 'Viagem': 'PRAZERES', 'Restaurante': 'LAZER',
  'Pet "Rex"': 'LAZER', 'Assinaturas': 'CONFORTO', 'Investimento': 'LIBERDADE FINANCEIRA', 'Curso <online>': 'EDUCAÇÃO'
};
const accounts = ['Conta corrente', 'Banco X', 'Dinheiro', 'Cartão Azul', 'Cartão Verde', 'Cartão Roxo'];
const targets = { 'FIXA': 45, 'LAZER': 10, 'PRAZERES': 5, 'CONFORTO': 10, 'METAS': 5, 'EDUCAÇÃO': 5, 'LIBERDADE FINANCEIRA': 20 };

const transactions = [];
const base = (o) => ({
  id: id(), type: 'despesa', amount: 0, date: '2026-01-05', description: '', category: 'Diversos',
  bucket: null, account: 'Conta corrente', paymentMethod: 'pix', owner: 'p1', splits: null, splitPct: null,
  installment: null, recurring: null, essential: false, investment: false, createdAt: createdAt(), ...o
});
const despesa = (o) => base({ bucket: categories[o.category || 'Diversos'] || null, ...o });

// receitas recorrentes (salários) por 24 meses
for (const [owner, amount, day, acc] of [['p1', 7350.4, '05', 'Conta corrente'], ['p2', 5120, '06', 'Banco X'], ['p3', 2890.15, '10', 'Banco X']]){
  const groupId = id('g');
  for (let i = 0; i < 24; i++){
    transactions.push(base({ type: 'receita', amount, date: addMonths(`2026-01-${day}`, i), description: 'Salário', category: 'Fixa',
      account: acc, paymentMethod: null, owner, recurring: { index: i + 1, total: 24, groupId } }));
  }
}
// receita avulsa e receita sem dono (conta para a 1ª pessoa)
transactions.push(base({ type: 'receita', amount: 1500, date: '2026-07-20', description: 'Freela', category: 'Variável', paymentMethod: null, owner: 'p2' }));
const ownerless = base({ type: 'receita', amount: 320.5, date: '2026-12-02', description: 'Reembolso', category: 'Variável', paymentMethod: null });
delete ownerless.owner;
transactions.push(ownerless);

// aluguel dividido 50/50, recorrente 24 meses, essencial
{
  const groupId = id('g');
  for (let i = 0; i < 24; i++){
    transactions.push(despesa({ amount: 3200, date: addMonths('2026-01-08', i), description: 'Aluguel', category: 'Aluguel', owner: 'shared',
      splits: { p1: 50, p2: 50 }, essential: true, recurring: { index: i + 1, total: 24, groupId } }));
  }
}
// energia dividida em 3 (34/33/33), débito
for (let i = 0; i < 18; i++){
  transactions.push(despesa({ amount: money(180, 420), date: addMonths('2026-01-15', i), description: 'Conta de luz', category: 'Energia',
    paymentMethod: 'debito', owner: 'shared', splits: { p1: 34, p2: 33, p3: 33 }, essential: true }));
}
// formato antigo: splitPct (owner shared sem splits) e shared sem splits (divide igual entre todos)
transactions.push(despesa({ amount: 999.99, date: '2026-11-11', description: 'Geladeira (formato antigo)', category: 'Casa', owner: 'shared', splitPct: 70 }));
transactions.push(despesa({ amount: 450, date: '2026-12-12', description: 'Presente', category: 'Diversos', owner: 'shared' }));
// despesa sem categoria mapeada e sem bucket: cai em CONFORTO
transactions.push(base({ amount: 77.7, date: '2026-12-03', description: 'Sem orçamento', category: 'Categoria removida', bucket: null, owner: 'p2' }));
// despesas avulsas variadas
const descs = ['Mercado', 'Restaurante', 'Farmácia', 'Padaria', 'Uber', 'Cinema', 'Pet shop', 'Livraria'];
const cats = ['Mercado', 'Restaurante', 'Saúde', 'Mercado', 'Diversos', 'Entretenimento', 'Pet "Rex"', 'Educação'];
for (let i = 0; i < 160; i++){
  const k = Math.floor(rand() * descs.length);
  const month = Math.floor(rand() * 14); // jan/2026 a fev/2027
  const day = 1 + Math.floor(rand() * 28);
  const pm = pick(['pix', 'debito', 'pix']);
  const owner = pick(['p1', 'p2', 'p3', 'p1', 'shared']);
  transactions.push(despesa({ amount: money(8, 380), date: addMonths(`2026-01-${pad(day)}`, month), description: descs[k], category: cats[k],
    paymentMethod: pm, account: pick(['Conta corrente', 'Banco X', 'Dinheiro']), owner,
    splits: owner === 'shared' ? { p1: 60, p3: 40 } : null, essential: rand() < 0.4 }));
}
// compras no cartão: à vista (data = vencimento da fatura)
for (let i = 0; i < 90; i++){
  const card = pick(cards);
  const month = Math.floor(rand() * 13);
  const due = addMonths(`2026-01-${pad(card.dueDay > 28 ? 28 : card.dueDay)}`, month);
  const k = Math.floor(rand() * descs.length);
  const owner = rand() < 0.75 ? card.holder : 'shared';
  transactions.push(despesa({ amount: money(15, 650), date: due, description: descs[k] + ' (cartão)', category: cats[k],
    paymentMethod: 'credito', account: card.account, owner, splits: owner === 'shared' ? { p1: 50, p2: 25, p3: 25 } : null, essential: rand() < 0.3 }));
}
// parcelados: 12x começando na 3ª, 10x completo, 6x dividido
const parcelado = (desc, category, card, total, start, firstDue, amount, owner, splits) => {
  const groupId = id('g');
  for (let i = 0; i <= total - start; i++){
    transactions.push(despesa({ amount, date: addMonths(firstDue, i), description: `${desc} (${start + i}/${total})`, category,
      paymentMethod: 'credito', account: card, owner, splits, installment: { index: start + i, total, groupId } }));
  }
};
parcelado('Notebook', 'Educação', 'Cartão Azul', 12, 3, '2026-09-25', 412.33, 'p2', null);
parcelado('Sofá', 'Casa', 'Cartão Verde', 10, 1, '2026-10-31', 289.9, 'shared', { p1: 50, p2: 50 });
parcelado('Passagens', 'Viagem', 'Cartão Roxo', 6, 1, '2026-12-10', 655.5, 'p3', null);
parcelado('Curso', 'Curso <online>', 'Cartão Verde', 4, 2, '2027-01-31', 199, 'p1', null);
// parcelado no crédito com conta que não é cartão: aparece item por item
parcelado('Bicicleta', 'Diversos', 'Banco X', 5, 1, '2026-08-15', 330, 'p1', null);
// assinatura recorrente no cartão (24 meses)
{
  const groupId = id('g');
  for (let i = 0; i < 24; i++){
    transactions.push(despesa({ amount: 55.9, date: addMonths('2026-01-25', i), description: 'Streaming', category: 'Assinaturas',
      paymentMethod: 'credito', account: 'Cartão Azul', owner: 'p2', recurring: { index: i + 1, total: 24, groupId } }));
  }
}
// investimento mensal (fora do saldo) e um investimento no crédito (não entra na fatura)
for (let i = 0; i < 20; i++){
  transactions.push(despesa({ amount: 800, date: addMonths('2026-01-07', i), description: 'Aporte', category: 'Investimento',
    owner: pick(['p1', 'p2']), investment: true }));
}
transactions.push(despesa({ amount: 250, date: '2026-12-25', description: 'Aporte no cartão', category: 'Investimento', paymentMethod: 'credito', account: 'Cartão Azul', owner: 'p2', investment: true }));
// meses com déficit (desconta do guardado na Projeção)
transactions.push(despesa({ amount: 21000, date: '2026-04-18', description: 'Reforma', category: 'Casa', owner: 'shared', splits: { p1: 50, p2: 50 } }));
transactions.push(despesa({ amount: 16500, date: '2027-03-18', description: 'Carro', category: 'Diversos', owner: 'p1' }));
// conta que só existe nos lançamentos (versões antigas) e com outra caixa
transactions.push(despesa({ amount: 42, date: '2026-12-01', description: 'Feira', category: 'Mercado', account: 'Carteira antiga', owner: 'p3' }));
transactions.push(despesa({ amount: 13.5, date: '2026-12-01', description: 'Café', category: 'Restaurante', account: 'banco x', owner: 'p3' }));
// descrição com HTML
transactions.push(despesa({ amount: 10, date: '2026-12-04', description: '<b>Teste</b> & "aspas"', category: 'Diversos', owner: 'p1' }));

const investments = [
  { id: 'inv-1', name: 'Tesouro Selic', category: 'Renda Fixa', createdAt: createdAt(), history: [
    { date: '2025-12-01', value: 10000 }, { date: '2026-06-01', value: 10620.55 }, { date: '2026-09-15', value: 10980.1 },
    { date: '2026-11-18', value: 11210.4 }, { date: '2026-12-11', value: 11290 }, { date: '2026-12-17', value: 11302.75 }, { date: '2026-12-18', value: 11305.2 } ] },
  { id: 'inv-2', name: 'Ações BR', category: 'Renda Variável', createdAt: createdAt(), history: [
    { date: '2026-03-10', value: 5000 }, { date: '2026-12-18', value: 4720.3 }, { date: '2026-08-10', value: 5400 } ] },
  { id: 'inv-3', name: 'Reserva', category: 'Reserva de Emergência', createdAt: createdAt(), history: [ { date: '2026-12-01', value: 20000 } ] },
  { id: 'inv-4', name: 'CDB vazio', category: 'Renda Fixa', createdAt: createdAt(), history: [] }
];

const backup = { version: 2, people, cards, transactions, targets, categories, accounts, investments };
const out = join(dirname(fileURLToPath(import.meta.url)), 'synthetic-backup.json');
writeFileSync(out, JSON.stringify(backup, null, 2) + '\n');
console.log(`${out}: ${transactions.length} lançamentos`);

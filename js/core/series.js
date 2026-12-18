/* Fluxo · lançamentos em série: parcelados (cartão) e recorrentes
   • Única: um lançamento só (no crédito, "À vista").
   • Parcelada: só no Crédito. Um lançamento por parcela, mês a mês, com a descrição "X (i/N)"
     e installment = { index, total, groupId }. Dá pra começar no meio (ex.: 3 de 9).
   • Recorrente: qualquer forma de pagamento e também receitas. Série mensal com
     recurring = { index, total, groupId }. */
(function (Fluxo) {
  "use strict";

  const { addMonths } = Fluxo.dates;

  const SUFFIX_RE = /\s*\(\d+\/\d+\)\s*$/;
  // descrição sem o sufixo "(i/N)" (se não houver descrição, usa a categoria)
  const baseDescription = (description, category) => (description || category).replace(SUFFIX_RE, '');

  // Normaliza o plano digitado no formulário: quantas parcelas, a partir de qual, quantos meses.
  function normalizePlan(plan){
    const isInstallment = plan.freq === 'installment';
    const isRecurring = plan.freq === 'recurring';
    const installments = isInstallment ? Math.max(1, plan.installments || 1) : 1;
    const instStart = isInstallment ? Math.min(installments, Math.max(1, plan.instStart || 1)) : 1;
    const recurringMonths = isRecurring ? Math.max(1, plan.recurringMonths || 1) : 1;
    const occurrences = isInstallment ? (installments - instStart + 1) : recurringMonths;
    return { isInstallment, isRecurring, installments, instStart, recurringMonths, occurrences };
  }

  // Cria os lançamentos de um novo registro.
  // fields: { type, amount, description, category, bucket, account, paymentMethod, owner, splits, splitPct, essential, investment }
  // plan:   { date, freq: 'single'|'installment'|'recurring', installments, instStart, recurringMonths }
  function buildEntries(fields, plan, deps){
    const uid = (deps && deps.uid) || Fluxo.format.uid;
    const now = (deps && deps.now) || Date.now;
    const p = normalizePlan(plan);
    const baseDesc = baseDescription(fields.description, fields.category);
    const groupId = p.occurrences > 1 ? uid() : null;
    const out = [];
    for (let i = 0; i < p.occurrences; i++){
      out.push({
        id: uid(),
        type: fields.type,
        amount: fields.amount,
        date: addMonths(plan.date, i),
        description: (p.isInstallment && p.installments > 1) ? `${baseDesc} (${p.instStart + i}/${p.installments})` : fields.description,
        category: fields.category, bucket: fields.bucket, account: fields.account,
        paymentMethod: fields.paymentMethod, owner: fields.owner, splits: fields.splits, splitPct: fields.splitPct,
        installment: (p.isInstallment && p.installments > 1) ? { index: p.instStart + i, total: p.installments, groupId } : null,
        recurring: (p.isRecurring && p.recurringMonths > 1) ? { index: i + 1, total: p.recurringMonths, groupId } : null,
        essential: fields.essential,
        investment: fields.investment,
        createdAt: now()
      });
    }
    return out;
  }

  // Série de um lançamento para exclusão: { kind, items } ordenada por data, ou null se for avulso.
  function seriesOf(transactions, txn){
    const g = (txn.recurring && txn.recurring.groupId) ? ['recurring', txn.recurring.groupId]
            : (txn.installment && txn.installment.groupId) ? ['installment', txn.installment.groupId] : null;
    if (!g) return null;
    const [k, gid] = g;
    const items = transactions.filter(t => t[k] && t[k].groupId === gid).sort((a, b) => a.date.localeCompare(b.date));
    return items.length > 1 ? { kind: k, items } : null;
  }

  // Série de um lançamento para edição: { kind, items } (items na ordem em que estão gravados).
  function editGroupOf(transactions, txn){
    const kind = (txn.recurring && txn.recurring.groupId) ? 'recurring' : ((txn.installment && txn.installment.groupId) ? 'installment' : null);
    const groupId = kind ? txn[kind].groupId : null;
    const items = kind ? transactions.filter(t => t[kind] && t[kind].groupId === groupId) : [];
    return { kind, items };
  }

  // Lançamentos afetados por "Este e os próximos" (a partir da data do original) ou "Toda a série".
  function scopeTargets(items, original, scope){
    return items.filter(t => scope === 'all' || t.date >= original.date);
  }

  // Aplica uma edição a vários lançamentos da série. Se a data mudou, cada um é deslocado
  // pela distância (em parcelas/ocorrências) até o original. Parcelas mantêm o sufixo "(i/N)".
  // Retorna { transactions, count } sem alterar a lista recebida.
  function applySeriesEdit(transactions, original, kind, items, scope, date, sharedFields){
    const dateChanged = date !== original.date;
    const baseDesc = baseDescription(sharedFields.description, sharedFields.category);
    const targets = new Set(scopeTargets(items, original, scope).map(t => t.id));
    const next = transactions.map(t => {
      if (!targets.has(t.id)) return t;
      const newDate = dateChanged ? addMonths(date, t[kind].index - original[kind].index) : t.date;
      const desc = kind === 'installment' ? `${baseDesc} (${t.installment.index}/${t.installment.total})` : sharedFields.description;
      return { ...t, ...sharedFields, description: desc, date: newDate };
    });
    return { transactions: next, count: targets.size };
  }

  Fluxo.series = { baseDescription, normalizePlan, buildEntries, seriesOf, editGroupOf, scopeTargets, applySeriesEdit };
})(globalThis.Fluxo = globalThis.Fluxo || {});

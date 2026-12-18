/* Fluxo · regras financeiras: totais do mês, cartões e faturas, projeção
   As funções recebem "data", um objeto com o mesmo formato do estado do app e do backup:
     { transactions, people: { people: [...] }, cards, categories }
   e "pid", a pessoa vista ('all' = todas). Nada aqui grava ou desenha a tela.

   Cartões: uma conta marcada como cartão de crédito. Toda despesa no "Crédito" com essa
   conta faz parte da fatura do mês da sua data (a data do lançamento = vencimento da fatura).
   Extrato, Resumo e Projeção mostram só a soma da fatura. */
(function (Fluxo) {
  "use strict";

  const { shareOf } = Fluxo.people;
  const { monthKey, monthLabel } = Fluxo.dates;
  const { BUCKETS, FALLBACK_BUCKET, DEFAULT_DUE_DAY } = Fluxo.defaults;

  const peopleOf = (data) => data.people.people;
  const monthOf = (t) => t.date.slice(0, 7);

  /* ---------- cartões ---------- */
  const cardByAccount = (cards, acc) => acc ? cards.find(c => c.account === acc) : null;
  const isCardTxn = (t, cards) => t.type === 'despesa' && t.paymentMethod === 'credito' && !t.investment && !!cardByAccount(cards, t.account);

  // itens da fatura de um cartão num mês, só os que têm parte da pessoa pid
  function faturaItems(data, acc, mk, pid){
    const list = peopleOf(data);
    return data.transactions.filter(t => t.account === acc && isCardTxn(t, data.cards) && monthOf(t) === mk && shareOf(t, pid, list) > 0);
  }

  // data de vencimento da fatura do mês mk (dia do cartão, limitado ao último dia do mês)
  function dueDateFor(card, mk){
    const [y, m] = mk.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return mk + '-' + String(Math.min(card.dueDay || DEFAULT_DUE_DAY, last)).padStart(2, '0');
  }

  /* ---------- totais do mês ---------- */
  function txnsForMonth(data, mk, pid){
    const list = peopleOf(data);
    return data.transactions.filter(t => monthOf(t) === mk && shareOf(t, pid, list) > 0);
  }

  // Receita, despesa e saldo do mês na visão da pessoa pid (cada lançamento conta pela parte dela).
  // Despesa marcada como investimento fica fora do saldo e do orçamento ("invested").
  function monthTotals(data, mk, pid){
    const list = peopleOf(data);
    const items = txnsForMonth(data, mk, pid).map(t => ({ ...t, amount: t.amount * shareOf(t, pid, list) }));
    let income = 0, expense = 0, essential = 0, nonEssential = 0, invested = 0;
    const byBucket = {};
    BUCKETS.forEach(c => byBucket[c] = 0);
    items.forEach(t => {
      if (t.type === 'receita'){
        income += t.amount;
      } else if (t.investment){
        invested += t.amount;
      } else {
        expense += t.amount;
        const bucket = t.bucket || data.categories[t.category] || FALLBACK_BUCKET;
        byBucket[bucket] = (byBucket[bucket] || 0) + t.amount;
        if (t.essential) essential += t.amount; else nonEssential += t.amount;
      }
    });
    return { income, expense, saldo: income - expense, byBucket, essential, nonEssential, invested };
  }

  /* ---------- projeção ----------
     Um registro por mês, do primeiro ao último mês com lançamentos. O saldo acumula mês a mês.
     Mês com saldo negativo (receita − despesa < 0): o déficit é descontado do que foi guardado/investido. */
  function projectionRows(data, pid, todayMk){
    if (!data.transactions.length) return [];
    const months = data.transactions.map(monthOf).sort();
    const [minY, minM] = months[0].split('-').map(Number);
    const [maxY, maxM] = months[months.length - 1].split('-').map(Number);

    const rows = [];
    let cursor = new Date(minY, minM - 1, 1);
    const end = new Date(maxY, maxM - 1, 1);
    let acumulado = 0;
    let investidoAcum = 0;
    while (cursor <= end){
      const mk = monthKey(cursor);
      const t = monthTotals(data, mk, pid);
      acumulado += t.saldo;
      const deficit = t.saldo < 0 ? -t.saldo : 0;
      investidoAcum += t.invested - deficit;
      rows.push({ mk, label: monthLabel(cursor), income: t.income, expense: t.expense, saldo: t.saldo, acumulado, invested: t.invested, deficit, investidoAcum, isFuture: mk > todayMk, isCurrent: mk === todayMk });
      cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    }
    return rows;
  }

  /* ---------- extrato ---------- */
  // entradas, saídas e guardado de uma lista, pela parte da pessoa pid
  function listTotals(items, pid, list){
    let income = 0, expense = 0, invested = 0;
    items.forEach(t => {
      const v = t.amount * shareOf(t, pid, list);
      if (t.type === 'receita') income += v; else if (t.investment) invested += v; else expense += v;
    });
    return { income, expense, invested };
  }

  // Compras de cartão viram uma linha por fatura (cartão + mês). A linha fica na data mais
  // recente das compras. Os demais lançamentos passam como estão. Resultado em ordem decrescente de data.
  function consolidateFaturas(items, cards){
    const fat = {};
    const display = [];
    items.forEach(t => {
      if (!isCardTxn(t, cards)) { display.push(t); return; }
      const key = t.account + '|' + monthOf(t);
      if (!fat[key]){ fat[key] = { fatura: true, account: t.account, mk: monthOf(t), date: t.date, items: [] }; display.push(fat[key]); }
      fat[key].items.push(t);
      if (t.date > fat[key].date) fat[key].date = t.date;
    });
    display.sort((a, b) => b.date.localeCompare(a.date));
    return display;
  }

  Fluxo.finance = { cardByAccount, isCardTxn, faturaItems, dueDateFor, txnsForMonth, monthTotals, projectionRows, listTotals, consolidateFaturas };
})(globalThis.Fluxo = globalThis.Fluxo || {});

/* Fluxo · filtros do Extrato */
(function (Fluxo) {
  "use strict";

  const { norm } = Fluxo.format;
  const { ownerOf } = Fluxo.people;

  const DEFAULT_FILTERS = { q: '', scope: 'month', type: 'all', owner: 'all', category: '', account: '', pay: '', kind: 'all', essential: 'all', cards: 'consolidated' };

  function activeFilterCount(f){
    return ['type', 'owner', 'kind', 'essential'].filter(k => f[k] !== 'all').length
      + ['category', 'account', 'pay'].filter(k => f[k]).length
      + (f.scope === 'all' ? 1 : 0);
  }

  // list: lançamentos; f: filtros; peopleList: state.people.people (para o dono padrão)
  function applyFilters(list, f, peopleList){
    const q = norm(f.q).trim();
    return list.filter(t => {
      if (f.type === 'receita' && t.type !== 'receita') return false;
      if (f.type === 'despesa' && !(t.type === 'despesa' && !t.investment)) return false;
      if (f.type === 'invest' && !t.investment) return false;
      if (f.owner !== 'all' && ownerOf(t, peopleList) !== f.owner) return false;
      if (f.category && t.category !== f.category) return false;
      if (f.account && (t.account || '') !== f.account) return false;
      if (f.pay && t.paymentMethod !== f.pay) return false;
      if (f.kind === 'recurring' && !t.recurring) return false;
      if (f.kind === 'installment' && !t.installment) return false;
      if (f.kind === 'single' && (t.recurring || t.installment)) return false;
      if (f.essential === 'yes' && !t.essential) return false;
      if (f.essential === 'no' && (t.essential || t.type !== 'despesa')) return false;
      if (q && !norm([t.description, t.category, t.account].join(' ')).includes(q)) return false;
      return true;
    });
  }

  Fluxo.filters = { DEFAULT_FILTERS, activeFilterCount, applyFilters };
})(globalThis.Fluxo = globalThis.Fluxo || {});

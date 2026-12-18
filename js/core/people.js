/* Fluxo · pessoas e divisão de despesas
   Cada lançamento tem "owner":
     '<id da pessoa>' → é 100% daquela pessoa
     'shared'         → despesa dividida; "splits" = { idPessoa: % } somando 100
   Compatibilidade: lançamentos antigos com "splitPct" (2 pessoas) viram { p1: splitPct, p2: 100 - splitPct }.
   Receitas são sempre de uma pessoa só. Lançamento sem owner conta para a 1ª pessoa.

   As funções recebem a lista de pessoas (state.people.people) em vez de ler o estado. */
(function (Fluxo) {
  "use strict";

  const firstPersonId = (list) => (list[0] || { id: 'p1' }).id;

  const ownerOf = (t, list) => t.owner || firstPersonId(list);

  // divide 100% em partes inteiras; a sobra vai para as primeiras pessoas (3 pessoas: 34/33/33)
  function equalSplits(ids){
    const n = ids.length || 1, base = Math.floor(100 / n), out = {};
    ids.forEach((id, i) => { out[id] = base + (i < 100 - base * n ? 1 : 0); });
    return out;
  }

  function splitsOf(t, list){
    if (t.splits && typeof t.splits === 'object') return t.splits;
    if (typeof t.splitPct === 'number') return { p1: t.splitPct, p2: 100 - t.splitPct };
    return equalSplits(list.map(p => p.id));
  }

  // fração do lançamento que pertence à pessoa pid ('all' = tudo)
  function shareOf(t, pid, list){
    if (!pid || pid === 'all') return 1;
    const o = ownerOf(t, list);
    if (o === 'shared') return (Number(splitsOf(t, list)[pid]) || 0) / 100;
    return o === pid ? 1 : 0;
  }

  // soma da parte da pessoa pid em uma lista de lançamentos
  const sumShare = (items, pid, list) => items.reduce((s, t) => s + t.amount * shareOf(t, pid, list), 0);

  // quantos lançamentos envolvem a pessoa (dona ou com parte na divisão)
  function personUseCount(transactions, id, list){
    return transactions.filter(t => ownerOf(t, list) === id || (ownerOf(t, list) === 'shared' && (Number(splitsOf(t, list)[id]) || 0) > 0)).length;
  }

  // Remove a pessoa id dos lançamentos, passando o que era dela para target.
  // Altera os lançamentos no lugar (mesmo comportamento da versão de arquivo único).
  function reassignPerson(transactions, id, target, list){
    transactions.forEach(t => {
      if (ownerOf(t, list) === id){ t.owner = target; return; }
      if (ownerOf(t, list) === 'shared'){
        const sp = { ...splitsOf(t, list) };
        if (sp[id]){ sp[target] = (Number(sp[target]) || 0) + Number(sp[id]); }
        delete sp[id];
        const ids = Object.keys(sp).filter(k => sp[k] > 0);
        if (ids.length === 1){ t.owner = ids[0]; t.splits = null; } else { t.splits = sp; }
        t.splitPct = null;
      }
    });
  }

  // nomes até 24 caracteres e cores válidas (dados podem vir de backups importados)
  function normalizePeople(list){
    const { isSafeColor } = Fluxo.format;
    const { PERSON_COLORS } = Fluxo.defaults;
    return list.map((p, i) => ({ ...p, name: String(p.name || ('Pessoa ' + (i + 1))).slice(0, 24),
      color: isSafeColor(p.color) ? p.color : PERSON_COLORS[i % PERSON_COLORS.length] }));
  }

  Fluxo.people = { firstPersonId, ownerOf, equalSplits, splitsOf, shareOf, sumShare, personUseCount, reassignPerson, normalizePeople };
})(globalThis.Fluxo = globalThis.Fluxo || {});

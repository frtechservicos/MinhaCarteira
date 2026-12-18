/* Fluxo · backup (formato v2, o mesmo do Exportar) e validação da importação
   A validação não altera regras: só garante que cada registro tem o formato que o app espera.
   Lançamentos inválidos são separados (o usuário decide); estruturas inválidas
   (pessoas, cartões, investimentos) recusam o arquivo inteiro. */
(function (Fluxo) {
  "use strict";

  const BACKUP_VERSION = 2;

  function backupPayload(data){
    return { version: BACKUP_VERSION, people: data.people, cards: data.cards, transactions: data.transactions, targets: data.targets, categories: data.categories, accounts: data.accounts, investments: data.investments };
  }

  // nome do arquivo: fluxo-backup-[motivo-]AAAA-MM-DD.json
  const backupFileName = (suffix, today) => 'fluxo-backup-' + (suffix ? suffix + '-' : '') + today + '.json';

  function validateBackup(data, deps){
    const { isSafeId } = Fluxo.format;
    const { isISODate } = Fluxo.dates;
    const uid = (deps && deps.uid) || Fluxo.format.uid;
    const fail = (error) => ({ ok: false, error });
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('O arquivo não tem o formato de backup do Fluxo.');
    if (!Array.isArray(data.transactions)) return fail('O arquivo não tem a lista de lançamentos ("transactions").');
    const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);

    const out = { ...data };
    if (data.people !== undefined){
      const list = isObj(data.people) && Array.isArray(data.people.people) ? data.people.people : null;
      if (!list || list.some(p => !isObj(p) || !isSafeId(p.id))) return fail('A lista de pessoas do arquivo está corrompida.');
      out.people = { people: list };
    }
    if (data.categories !== undefined){
      if (!isObj(data.categories)) return fail('As categorias do arquivo estão corrompidas.');
      out.categories = {};
      Object.entries(data.categories).forEach(([k, v]) => { if (k.trim()) out.categories[k] = typeof v === 'string' ? v : 'CONFORTO'; });
    }
    if (data.accounts !== undefined){
      if (!Array.isArray(data.accounts)) return fail('As contas do arquivo estão corrompidas.');
      out.accounts = data.accounts.filter(a => typeof a === 'string' && a.trim());
    }
    if (data.targets !== undefined){
      if (!isObj(data.targets)) return fail('As metas do arquivo estão corrompidas.');
      out.targets = {};
      Object.entries(data.targets).forEach(([k, v]) => { const n = Number(v); out.targets[k] = Number.isFinite(n) ? n : 0; });
    }
    if (data.cards !== undefined){
      if (!Array.isArray(data.cards) || data.cards.some(c => !isObj(c) || typeof c.account !== 'string')) return fail('Os cartões do arquivo estão corrompidos.');
      out.cards = data.cards.map(c => ({ ...c, dueDay: Math.min(31, Math.max(1, parseInt(c.dueDay, 10) || 25)), holder: isSafeId(c.holder) ? c.holder : undefined }));
    }
    if (data.investments !== undefined){
      const okInv = Array.isArray(data.investments) && data.investments.every(i => isObj(i) && isSafeId(i.id) && Array.isArray(i.history)
        && i.history.every(h => isObj(h) && isISODate(h.date) && Number.isFinite(Number(h.value))));
      if (!okInv) return fail('Os investimentos do arquivo estão corrompidos.');
      out.investments = data.investments.map(i => ({ ...i, name: String(i.name || ''), category: String(i.category || ''), history: i.history.map(h => ({ date: h.date, value: Number(h.value) })) }));
    }

    const valid = [], skipped = [];
    data.transactions.forEach(t => {
      const amount = isObj(t) ? Number(t.amount) : NaN;
      if (!isObj(t) || (t.type !== 'despesa' && t.type !== 'receita') || !isISODate(t.date) || !Number.isFinite(amount)){
        skipped.push(t); return;
      }
      const txn = { ...t, amount };
      // id vai para atributos HTML: se vier fora do padrão, ganha um novo (não é referenciado por outros registros)
      if (!isSafeId(txn.id)) txn.id = uid();
      if (txn.owner !== undefined && txn.owner !== null && txn.owner !== 'shared' && !isSafeId(txn.owner)) delete txn.owner;
      ['installment', 'recurring'].forEach(k => { if (txn[k] && !isObj(txn[k])) txn[k] = null; });
      valid.push(txn);
    });
    out.transactions = valid;
    return { ok: true, data: out, skipped };
  }

  Fluxo.backup = { BACKUP_VERSION, backupPayload, backupFileName, validateBackup };
})(globalThis.Fluxo = globalThis.Fluxo || {});

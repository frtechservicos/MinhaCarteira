/* Fluxo · categorias e contas: contar uso, renomear, excluir
   As funções alteram "data" (o estado do app) no lugar, como a versão de arquivo único fazia.
   Quem chama é responsável por gravar. */
(function (Fluxo) {
  "use strict";

  function categoryInUseCount(data, name){
    return data.transactions.filter(t => t.category === name).length;
  }

  // Renomear ou trocar o orçamento de uma categoria atualiza os lançamentos dela.
  function renameCategory(data, oldName, newName, newBucket){
    const bucketChanged = data.categories[oldName] !== newBucket;
    if (oldName !== newName) delete data.categories[oldName];
    data.categories[newName] = newBucket;
    if (oldName !== newName || bucketChanged){
      data.transactions.forEach(t => {
        if (t.category === oldName){
          t.category = newName;
          t.bucket = newBucket;
        }
      });
    }
  }

  // Excluir só tira da lista: lançamentos antigos mantêm o nome da categoria.
  function deleteCategory(data, name){
    delete data.categories[name];
  }

  function accountInUseCount(data, name){
    return data.transactions.filter(t => t.account === name).length;
  }

  // Renomear uma conta atualiza o cartão ligado a ela e os lançamentos.
  function renameAccount(data, oldName, newName){
    data.accounts = data.accounts.map(a => a === oldName ? newName : a);
    data.cards.forEach(c => { if (c.account === oldName) c.account = newName; });
    if (oldName !== newName){
      data.transactions.forEach(t => { if (t.account === oldName) t.account = newName; });
    }
  }

  // Excluir uma conta desmarca o cartão dela. Lançamentos antigos mantêm o nome da conta.
  function deleteAccount(data, name){
    data.accounts = data.accounts.filter(a => a !== name);
    data.cards = data.cards.filter(c => c.account !== name);
  }

  // Contas usadas em lançamentos (texto livre de versões antigas) que faltam na lista.
  // Comparação sem diferenciar maiúsculas. Retorna as contas que precisam ser adicionadas.
  function missingAccounts(data){
    const used = new Set(data.transactions.map(t => t.account).filter(Boolean));
    const missing = [];
    used.forEach(a => {
      const known = data.accounts.concat(missing);
      if (!known.some(x => x.toLowerCase() === a.toLowerCase())) missing.push(a);
    });
    return missing;
  }

  Fluxo.catalog = { categoryInUseCount, renameCategory, deleteCategory, accountInUseCount, renameAccount, deleteAccount, missingAccounts };
})(globalThis.Fluxo = globalThis.Fluxo || {});

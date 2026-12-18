/* Fluxo · adaptador de armazenamento
   Usa window.storage quando existe (só dentro de Artifacts do Claude); senão, localStorage.
   Cada chave guarda um JSON regravado inteiro a cada alteração.
   Quando a gravação falha (cota cheia, modo privado, erro do navegador), chama onSaveError
   em vez de fingir que salvou. */
(function (Fluxo) {
  "use strict";

  function createStorage(options){
    const opts = options || {};
    const host = opts.host || globalThis;
    const onSaveError = opts.onSaveError || (() => {});
    const local = () => host.localStorage;
    return {
      async get(key){
        try{
          if (host.storage){
            const r = await host.storage.get(key);
            return r ? JSON.parse(r.value) : null;
          }
        }catch(e){ /* não encontrado ou sem suporte: segue para o localStorage */ }
        try{
          const v = local().getItem(key);
          return v ? JSON.parse(v) : null;
        }catch(e){ return null; }
      },
      // Retorna true se gravou.
      async set(key, value){
        try{
          if (host.storage){
            const r = await host.storage.set(key, JSON.stringify(value));
            if (r) return true;
          }
        }catch(e){ /* segue para o localStorage */ }
        try{
          local().setItem(key, JSON.stringify(value));
          return true;
        }catch(e){
          onSaveError(e);
          return false;
        }
      }
    };
  }

  // erro de cota cheia, nos nomes e códigos usados por cada navegador
  const isQuotaError = (err) => !!(err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014));

  Fluxo.storage = { createStorage, isQuotaError };
})(globalThis.Fluxo = globalThis.Fluxo || {});

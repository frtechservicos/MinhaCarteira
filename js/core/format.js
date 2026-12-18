/* Fluxo · formatação, conversão de valores e segurança de saída
   Funções puras. Tudo que vai para innerHTML passa por escapeHtml. */
(function (Fluxo) {
  "use strict";

  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const fmtBRL = (n) => BRL.format(n || 0);

  // Aceita valores digitados com vírgula OU ponto como separador decimal
  // (o teclado numérico do Android costuma mostrar vírgula, que o <input type="number"> nativo rejeita).
  function parseDecimal(input){
    if (input === null || input === undefined) return NaN;
    let str = String(input).trim();
    if (str === '') return NaN;
    const hasComma = str.includes(',');
    const hasDot = str.includes('.');
    if (hasComma && hasDot){
      // o separador que aparece por último é o decimal; o outro é separador de milhar e é descartado
      if (str.lastIndexOf(',') > str.lastIndexOf('.')){
        str = str.replace(/\./g, '').replace(',', '.');
      } else {
        str = str.replace(/,/g, '');
      }
    } else if (hasComma){
      str = str.replace(',', '.');
    }
    return Number(str);
  }

  // Escapa também aspas: o resultado é usado dentro de atributos (value="…", data-*="…").
  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => HTML_ESC[c]);
  }
  // cores vêm de dados (inclusive de backups importados) e vão para atributos style
  const isSafeColor = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c);
  // ids vão para atributos data-*: só letras, números, _ e -
  const isSafeId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);

  // texto para busca: sem acento e em minúsculas
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  const uid = () => {
    const c = globalThis.crypto;
    return (c && c.randomUUID) ? c.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  };

  Fluxo.format = { fmtBRL, parseDecimal, escapeHtml, isSafeColor, isSafeId, norm, uid };
})(globalThis.Fluxo = globalThis.Fluxo || {});

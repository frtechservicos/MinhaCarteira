/* Fluxo · datas
   Funções puras de data. Datas de lançamento são strings locais "AAAA-MM-DD";
   meses são "AAAA-MM". Nada aqui lê o estado do app. */
(function (Fluxo) {
  "use strict";

  const pad2 = (n) => String(n).padStart(2, '0');
  const toISO = (dt) => dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());

  // sempre o dia 1 do mês: com o dia de hoje (29–31), setMonth() pulava meses
  function firstOfMonth(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }

  const monthKey = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1);

  const monthLabel = (d) => {
    const s = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  // data local (antes usava UTC, o que gravava o dia seguinte depois das 21h no Brasil)
  const todayISO = () => toISO(new Date());

  // Soma n meses mantendo o dia; se o mês de destino for mais curto, usa o último dia dele
  // (31/01 + 1 mês = 28/02 ou 29/02), sem "estourar" para o mês seguinte.
  const addMonths = (isoDate, n) => {
    const [y, m, d] = isoDate.split('-').map(Number);
    const targetMonthIndex = (m - 1) + n;
    const lastDayOfTargetMonth = new Date(y, targetMonthIndex + 1, 0).getDate();
    const safeDay = Math.min(d, lastDayOfTargetMonth);
    return toISO(new Date(y, targetMonthIndex, safeDay));
  };

  const addDays = (isoDate, n) => {
    const [y, m, d] = isoDate.split('-').map(Number);
    return toISO(new Date(y, m - 1, d + n));
  };

  const fmtDateBR = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  };

  const isISODate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T00:00:00'));

  Fluxo.dates = { firstOfMonth, monthKey, monthLabel, todayISO, addMonths, addDays, fmtDateBR, isISODate };
})(globalThis.Fluxo = globalThis.Fluxo || {});

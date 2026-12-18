/* Fluxo · investimentos: valor atual e oscilação em %
   Cada posição tem history: [{ date, value }]. O valor atual é o registro mais recente;
   a oscilação compara com o último valor registrado até a data de referência do período. */
(function (Fluxo) {
  "use strict";

  const { addDays, addMonths } = Fluxo.dates;

  function periodRefDate(latestDate, periodKey){
    if (periodKey === 'dia') return addDays(latestDate, -1);
    if (periodKey === 'semana') return addDays(latestDate, -7);
    if (periodKey === 'mes') return addMonths(latestDate, -1);
    if (periodKey === 'trimestre') return addMonths(latestDate, -3);
    if (periodKey === 'semestre') return addMonths(latestDate, -6);
    if (periodKey === 'ano') return addMonths(latestDate, -12);
    return null; // 'inicio' é tratado à parte
  }
  function sortHistory(history){
    return [...(history || [])].sort((a, b) => a.date < b.date ? -1 : (a.date > b.date ? 1 : 0));
  }
  function valueAsOf(history, targetDate){
    let val = null;
    for (const h of sortHistory(history)){
      if (h.date <= targetDate) val = h.value; else break;
    }
    return val;
  }
  function pctChange(current, past){
    if (past === null || past === undefined || past === 0) return null;
    return ((current - past) / past) * 100;
  }
  function positionOscillation(position, periodKey){
    const hist = sortHistory(position.history);
    if (!hist.length) return null;
    const latest = hist[hist.length - 1];
    let past;
    if (periodKey === 'inicio'){
      if (hist.length < 2) return null;
      past = hist[0].value;
    } else {
      past = valueAsOf(hist, periodRefDate(latest.date, periodKey));
    }
    return pctChange(latest.value, past);
  }
  function investmentsByCategory(investments, category){
    return investments.filter(p => !category || p.category === category);
  }
  function groupCurrentTotal(positions){
    return positions.reduce((sum, p) => {
      const hist = sortHistory(p.history);
      return sum + (hist.length ? hist[hist.length - 1].value : 0);
    }, 0);
  }
  function groupOscillation(positions, periodKey){
    const withHist = positions.filter(p => p.history && p.history.length);
    if (!withHist.length) return null;
    let currentTotal = 0, pastTotal = 0;
    withHist.forEach(p => {
      const hist = sortHistory(p.history);
      const latest = hist[hist.length - 1];
      currentTotal += latest.value;
      const refDate = periodKey === 'inicio' ? hist[0].date : periodRefDate(latest.date, periodKey);
      const past = valueAsOf(hist, refDate);
      if (past !== null) pastTotal += past;
    });
    return pctChange(currentTotal, pastTotal);
  }

  Fluxo.investments = { periodRefDate, sortHistory, valueAsOf, pctChange, positionOscillation, investmentsByCategory, groupCurrentTotal, groupOscillation };
})(globalThis.Fluxo = globalThis.Fluxo || {});

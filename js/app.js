/* Fluxo · interface
   Telas, formulário e eventos. As regras de negócio ficam em js/core/ (carregados antes deste
   arquivo no index.html) e são usadas aqui por funções curtas que passam o estado atual. */
(function(){
  "use strict";

  const F = window.Fluxo;
  const { firstOfMonth, monthKey, monthLabel, todayISO, addMonths, fmtDateBR } = F.dates;
  const { fmtBRL, parseDecimal, escapeHtml, norm, uid } = F.format;
  const {
    DB_PREFIX, KEYS, PERSON_COLORS, DEFAULT_PEOPLE, DEFAULT_TARGETS, BUCKETS, INCOME_CATS,
    DEFAULT_CATEGORIES, PAY_LABELS, DEFAULT_ACCOUNTS, INVESTMENT_CATEGORIES, OSC_PERIODS
  } = F.defaults;
  const { positionOscillation, sortHistory, groupCurrentTotal, groupOscillation } = F.investments;

  /* ---------------- armazenamento ---------------- */
  const Storage = F.storage.createStorage({ onSaveError: reportSaveError });

  /* ---------------- falha de gravação: aviso que não é encoberto ---------------- */
  let saveErrorUntil = 0;
  function reportSaveError(err){
    try{ console.error('[Fluxo] Falha ao salvar no navegador:', err); }catch(e){}
    const msg = F.storage.isQuotaError(err)
      ? 'Não foi possível salvar: o armazenamento do navegador está cheio. Exporte um backup em Ajustes.'
      : 'Não foi possível salvar no navegador. Exporte um backup em Ajustes antes de continuar.';
    saveErrorUntil = Date.now() + 8000;
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show', 'error');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { t.classList.remove('show', 'error'); }, 8000);
  }

  const TXN_KEY = KEYS.transactions;
  const TARGET_KEY = KEYS.targets;
  const CATEGORY_KEY = KEYS.categories;
  const ACCOUNT_KEY = KEYS.accounts;
  const INVESTMENT_KEY = KEYS.investments;
  const UI_KEY = KEYS.ui;
  const PEOPLE_KEY = KEYS.people;
  const CARDS_KEY = KEYS.cards;

  const ICON_EDIT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
  const ICON_DEL = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>`;

  // Sem dados de exemplo: o app começa vazio.
  const SEED_TRANSACTIONS = [];

  let state = {
    transactions: [],
    targets: {...DEFAULT_TARGETS},
    categories: {...DEFAULT_CATEGORIES},
    accounts: [...DEFAULT_ACCOUNTS],
    investments: [],
    currentMonth: firstOfMonth(new Date()),
    activeTab: 'resumo',
    formType: 'despesa',
    paymentMethod: 'pix',
    editingId: null,
    editingCategoryName: null,
    editingAccountName: null,
    investPeriod: 'mes',
    editingInvestmentId: null,
    updatingInvestmentId: null,
    expandedInvestmentId: null,
    showAddInvestment: false,
    people: JSON.parse(JSON.stringify(DEFAULT_PEOPLE)),
    cards: [],            // [{ account, dueDay, holder }]
    cardView: null,       // conta do cartão aberto na aba Cartões
    viewPerson: 'all',
    formOwner: 'p1',
    formSplits: {}
  };

  /* ---------------- pessoas (regras em core/people.js) ---------------- */
  const people = () => state.people.people;
  const firstPersonId = () => F.people.firstPersonId(people());
  const multiPeople = () => people().length > 1;
  const personById = (id) => people().find(p => p.id === id) || { id, name: '(removida)', color: 'var(--text-muted)' };
  const ownerOf = (t) => F.people.ownerOf(t, people());
  const equalSplits = (ids) => F.people.equalSplits(ids || people().map(p => p.id));
  const splitsOf = (t) => F.people.splitsOf(t, people());
  const shareOf = (t, pid) => F.people.shareOf(t, pid, people());
  const normalizePeople = F.people.normalizePeople;
  function ownerTagHtml(t){
    const o = ownerOf(t);
    if (o === 'shared'){
      const sp = splitsOf(t);
      const ids = Object.keys(sp).filter(k => sp[k] > 0);
      const txt = ids.length <= 3 ? ids.map(k => sp[k]).join('/') : ids.length + ' pessoas';
      const who = ids.map(k => personById(k).name + ' ' + sp[k] + '%').join(' · ');
      return `<span class="owner-tag" style="color:var(--shared)" title="${escapeHtml(who)}">Dividido ${txt}</span>`;
    }
    const p = personById(o);
    return `<span class="owner-tag" style="color:${p.color}">${escapeHtml(p.name)}</span>`;
  }

  /* ---------------- investimentos (cálculos em core/investments.js) ---------------- */
  const investmentsByCategory = (category) => F.investments.investmentsByCategory(state.investments, category);
  function oscBadgeHtml(pct){
    if (pct === null || pct === undefined || Number.isNaN(pct)){
      return `<span class="osc-badge neutral">—</span>`;
    }
    const sign = pct > 0 ? '+' : '';
    const cls = pct > 0 ? 'up' : (pct < 0 ? 'down' : 'neutral');
    return `<span class="osc-badge ${cls}">${sign}${pct.toFixed(2)}%</span>`;
  }

  function toast(msg){
    // um aviso de falha ao salvar não pode ser encoberto por "Lançamento salvo"
    if (Date.now() < saveErrorUntil) return;
    const t = document.getElementById('toast');
    t.classList.remove('error');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(()=>t.classList.remove('show'), 1800);
  }

  /* ---------------- data load/save ---------------- */
  async function loadAll(){
    const txns = await Storage.get(TXN_KEY);
    const targets = await Storage.get(TARGET_KEY);
    const categories = await Storage.get(CATEGORY_KEY);
    const accounts = await Storage.get(ACCOUNT_KEY);
    const investments = await Storage.get(INVESTMENT_KEY);
    const people = await Storage.get(PEOPLE_KEY);
    const cards = await Storage.get(CARDS_KEY);
    state.cards = Array.isArray(cards) ? cards : [];
    if (people && Array.isArray(people.people) && people.people.length >= 1) state.people = { people: normalizePeople(people.people) };
    state.targets = targets && typeof targets === 'object' ? targets : {...DEFAULT_TARGETS};
    state.categories = categories && typeof categories === 'object' ? categories : {...DEFAULT_CATEGORIES};
    state.accounts = Array.isArray(accounts) ? accounts : [...DEFAULT_ACCOUNTS];
    state.investments = Array.isArray(investments) ? investments : [];
    if (Array.isArray(txns)){
      // já existe uma chave salva (mesmo vazia, ex: depois de "Apagar tudo") — respeita como está
      state.transactions = txns;
    } else {
      // nunca foi salvo antes: primeiro uso
      state.transactions = SEED_TRANSACTIONS.map(t => ({...t}));
      await saveTxns();
    }
    // migração: garante que contas já usadas em lançamentos antigos (texto livre) apareçam na lista gerenciável
    const missing = F.catalog.missingAccounts(state);
    if (missing.length){
      state.accounts.push(...missing);
      await saveAccounts();
    }
  }
  async function saveTxns(){ await Storage.set(TXN_KEY, state.transactions); }
  async function saveTargets(){ await Storage.set(TARGET_KEY, state.targets); }
  async function saveCategories(){ await Storage.set(CATEGORY_KEY, state.categories); }
  async function saveAccounts(){ await Storage.set(ACCOUNT_KEY, state.accounts); }
  async function saveInvestments(){ await Storage.set(INVESTMENT_KEY, state.investments); }
  async function savePeople(){ await Storage.set(PEOPLE_KEY, state.people); }
  async function saveCards(){ await Storage.set(CARDS_KEY, state.cards); }

  /* ---------------- cartões (regras em core/finance.js) ---------------- */
  const cardByAccount = (acc) => F.finance.cardByAccount(state.cards, acc);
  // itens da fatura de um cartão num mês (já respeitando o seletor de pessoa)
  const faturaItems = (acc, mk, pid) => F.finance.faturaItems(state, acc, mk, pid === undefined ? state.viewPerson : pid);
  const sumShare = (items, pid) => F.people.sumShare(items, pid === undefined ? state.viewPerson : pid, people());
  const dueDateFor = F.finance.dueDateFor;

  /* ---------------- categorias / contas (regras em core/catalog.js) ---------------- */
  const categoryInUseCount = (name) => F.catalog.categoryInUseCount(state, name);
  const renameCategory = (oldName, newName, newBucket) => F.catalog.renameCategory(state, oldName, newName, newBucket);
  const deleteCategoryByName = (name) => F.catalog.deleteCategory(state, name);
  const accountInUseCount = (name) => F.catalog.accountInUseCount(state, name);
  function renameAccountByName(oldName, newName){
    F.catalog.renameAccount(state, oldName, newName);
    saveCards();
  }
  function deleteAccountByName(name){
    F.catalog.deleteAccount(state, name);
    saveCards();
  }

  /* ---------------- totais (regras em core/finance.js) ---------------- */
  const txnsForMonth = (mk, pid) => F.finance.txnsForMonth(state, mk, pid === undefined ? state.viewPerson : pid);
  const monthTotals = (mk, pid) => F.finance.monthTotals(state, mk, pid === undefined ? state.viewPerson : pid);

  /* ---------------- rendering: blocos por pessoa ---------------- */
  function personCardsHtml(mk){
    if (state.viewPerson !== 'all' || !multiPeople()) return '';
    const cards = people().map(p => {
      const t = monthTotals(mk, p.id);
      return `<div class="person-card" style="--pc:${p.color}" data-goto-person="${p.id}" title="Ver só ${escapeHtml(p.name)}">
        <p class="pname">${escapeHtml(p.name)}</p>
        <div class="prow"><span>Receita</span><b>${fmtBRL(t.income)}</b></div>
        <div class="prow"><span>Despesa</span><b>${fmtBRL(t.expense)}</b></div>
        <p class="psaldo ${t.saldo >= 0 ? 'pos' : 'neg'}">${fmtBRL(t.saldo)}</p>
      </div>`;
    }).join('');
    const shared = txnsForMonth(mk, 'all').filter(t => t.type === 'despesa' && !t.investment && ownerOf(t) === 'shared');
    const sharedTotal = shared.reduce((s, t) => s + t.amount, 0);
    const note = sharedTotal > 0
      ? `<p class="shared-note">Inclui ${fmtBRL(sharedTotal)} em despesas divididas, rateadas conforme o % de cada lançamento.</p>` : '';
    return `<div class="person-cards">${cards}</div>${note}`;
  }
  function viewBannerHtml(){
    if (state.viewPerson === 'all') return '';
    const p = personById(state.viewPerson);
    return `<p class="view-banner"><span class="pdot" style="background:${p.color}"></span>Mostrando só a parte de <strong>${escapeHtml(p.name)}</strong> (despesas divididas entram proporcionalmente).</p>`;
  }

  /* ---------------- rendering: Resumo ---------------- */
  function renderResumo(){
    const mk = monthKey(state.currentMonth);
    const totals = monthTotals(mk);
    const el = document.getElementById('view-resumo');

    if (state.transactions.length === 0){
      el.classList.remove('has-data');
      el.innerHTML = `<div class="empty-state">
        <p class="big">Nenhum lançamento ainda</p>
        <p>Use “Novo lançamento” (ou o botão “+” no celular) para registrar sua primeira receita ou despesa e começar a acompanhar seu mês.</p>
      </div>`;
      return;
    }

    const saldoClass = totals.saldo >= 0 ? 'pos' : 'neg';

    let barsHtml = '';
    if (totals.income > 0){
      barsHtml = BUCKETS.map(cat => {
        const spent = totals.byBucket[cat] || 0;
        const targetPct = state.targets[cat] || 0;
        const realPct = totals.income > 0 ? (spent / totals.income) * 100 : 0;
        const over = realPct > targetPct;
        const fillPct = Math.min(realPct, 100);
        return `<div class="budget-item">
          <div class="row1">
            <span class="cat">${cat}</span>
            <span class="nums"><strong>${fmtBRL(spent)}</strong> · ${realPct.toFixed(0)}% / meta ${targetPct}%</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill ${over ? 'over' : ''}" style="width:${fillPct}%"></div>
            <div class="bar-target" style="left:${Math.min(targetPct,100)}%"></div>
          </div>
        </div>`;
      }).join('');
    } else {
      barsHtml = `<div class="empty-state" style="padding:24px 0;">
        <p>Lance uma receita neste mês para ver o orçamento por categoria comparado com suas metas.</p>
      </div>`;
    }

    el.classList.add('has-data');
    el.innerHTML = `
      <div class="col-left">
      ${viewBannerHtml()}
      <div class="saldo-card">
        <p class="eyebrow">Saldo do mês</p>
        <p class="saldo-value serif ${saldoClass}">${fmtBRL(totals.saldo)}</p>
        <div class="saldo-sub">
          <div>
            <p class="k">Receita</p>
            <p class="v income">${fmtBRL(totals.income)}</p>
          </div>
          <div>
            <p class="k">Despesa</p>
            <p class="v expense">${fmtBRL(totals.expense)}</p>
          </div>
        </div>
      </div>

      ${totals.invested > 0 ? `
      <div class="invested-card">
        <p class="eyebrow">Investido / guardado este mês</p>
        <p class="invested-value serif">${fmtBRL(totals.invested)}</p>
        <p class="invested-note">Separado do saldo acima — esse valor foi direcionado pra investimento/poupança, não é gasto.</p>
      </div>
      ` : ''}

      ${personCardsHtml(mk)}

      <div class="essential-row">
        <div class="essential-chip">
          <p class="k">Essencial</p>
          <p class="v serif">${fmtBRL(totals.essential)}</p>
        </div>
        <div class="essential-chip">
          <p class="k">Não essencial</p>
          <p class="v serif">${fmtBRL(totals.nonEssential)}</p>
        </div>
      </div>

      </div>
      <div class="col-right"><div class="budget-wrap">
      <p class="section-title">Orçamento por categoria</p>
      <div class="budget-list">${barsHtml}</div>
      </div>${faturasResumoHtml(mk)}</div>
    `;
  }

  /* ---------------- rendering: Extrato ---------------- */
  /* ---------------- extrato: filtros ---------------- */
  const DEFAULT_FILTERS = F.filters.DEFAULT_FILTERS;
  state.filters = { ...DEFAULT_FILTERS };
  state.filtersOpen = false;

  const activeFilterCount = () => F.filters.activeFilterCount(state.filters);
  const applyFilters = (list) => F.filters.applyFilters(list, state.filters, people());
  function chipsHtml(key, opts){
    return `<div class="chips">${opts.map(o => `<button type="button" class="chip ${state.filters[key] === o.v ? 'active' : ''}" data-f="${key}" data-v="${o.v}">${o.dot ? `<span class="pdot" style="background:${o.dot}"></span>` : ''}${escapeHtml(o.l)}</button>`).join('')}</div>`;
  }
  function selectOpts(values, cur, allLabel){
    return `<option value="">${allLabel}</option>` + values.map(v => `<option value="${escapeHtml(v)}" ${v === cur ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('');
  }
  function renderFilterPanel(){
    const f = state.filters;
    const allCats = [...new Set([...Object.keys(state.categories), ...INCOME_CATS, ...state.transactions.map(t => t.category).filter(Boolean)])].sort((a,b) => a.localeCompare(b, 'pt-BR'));
    const allAccs = [...new Set([...state.accounts, ...state.transactions.map(t => t.account).filter(Boolean)])].sort((a,b) => a.localeCompare(b, 'pt-BR'));
    const people = state.people.people;
    return `
      <div class="f-group"><span class="f-label">Período</span>${chipsHtml('scope', [{v:'month', l:'Mês selecionado'}, {v:'all', l:'Todos os meses'}])}</div>
      <div class="f-group"><span class="f-label">Compras no cartão</span>${chipsHtml('cards', [{v:'consolidated', l:'Só a fatura (consolidado)'}, {v:'itemized', l:'Item por item'}])}</div>
      <div class="f-group"><span class="f-label">Tipo</span>${chipsHtml('type', [{v:'all', l:'Tudo'}, {v:'receita', l:'Receitas'}, {v:'despesa', l:'Despesas'}, {v:'invest', l:'Investimentos'}])}</div>
      <div class="f-group"><span class="f-label">Responsável</span>${chipsHtml('owner', [{v:'all', l:'Todos'}, ...people.map(p => ({v:p.id, l:'Só ' + p.name, dot:p.color})), {v:'shared', l:'Divididos', dot:'var(--shared)'}])}</div>
      <div class="f-group"><span class="f-label">Frequência</span>${chipsHtml('kind', [{v:'all', l:'Todos'}, {v:'recurring', l:'Recorrentes'}, {v:'installment', l:'Parcelados'}, {v:'single', l:'Avulsos'}])}</div>
      <div class="f-group"><span class="f-label">Essencial</span>${chipsHtml('essential', [{v:'all', l:'Todos'}, {v:'yes', l:'Essenciais'}, {v:'no', l:'Não essenciais'}])}</div>
      <div class="f-group f-selects">
        <select data-fsel="category" aria-label="Categoria">${selectOpts(allCats, f.category, 'Todas as categorias')}</select>
        <select data-fsel="account" aria-label="Conta">${selectOpts(allAccs, f.account, 'Todas as contas')}</select>
        <select data-fsel="pay" aria-label="Pagamento"><option value="">Qualquer pagamento</option>${Object.entries(PAY_LABELS).map(([k,l]) => `<option value="${k}" ${f.pay === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <div class="f-actions">
        <button type="button" class="f-clear" data-fclear>Limpar filtros</button>
        <span style="font-size:11.5px; color:var(--text-muted);">O seletor do topo (Todos / pessoa) também vale aqui.</span>
      </div>`;
  }
  function ensureFilterBar(){
    const el = document.getElementById('view-extrato');
    if (!document.getElementById('extratoFilterBar')){
      el.innerHTML = `
        <div id="extratoBanner"></div>
        <div class="filter-bar" id="extratoFilterBar">
          <div class="filter-top">
            <label class="search-box">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
              <input type="search" id="fQuery" placeholder="Buscar descrição, categoria ou conta…" autocomplete="off">
              <button type="button" class="clear-q" id="fQueryClear" aria-label="Limpar busca">×</button>
            </label>
            <button type="button" class="filter-toggle" id="filterToggle" aria-expanded="false" aria-controls="filterPanel">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
              <span class="ft-txt">Filtros</span><span class="badge" id="filterBadge">0</span>
            </button>
          </div>
          <div class="filter-panel" id="filterPanel"></div>
          <div class="active-filters" id="activeFilters"></div>
        </div>
        <div id="extratoSummary"></div>
        <div id="extratoList"></div>`;
      const qi = document.getElementById('fQuery');
      qi.addEventListener('input', () => { state.filters.q = qi.value; renderExtratoList(); });
      document.getElementById('fQueryClear').addEventListener('click', () => { qi.value = ''; state.filters.q = ''; renderExtratoList(); qi.focus(); });
      document.getElementById('filterToggle').addEventListener('click', () => { state.filtersOpen = !state.filtersOpen; renderExtrato(); });
      const bar = document.getElementById('extratoFilterBar');
      bar.addEventListener('click', (e) => {
        const c = e.target.closest('[data-f]');
        if (c){ state.filters[c.dataset.f] = c.dataset.v; renderExtrato(); return; }
        const rm = e.target.closest('[data-frm]');
        if (rm){ const k = rm.dataset.frm; state.filters[k] = DEFAULT_FILTERS[k]; renderExtrato(); return; }
        if (e.target.closest('[data-fclear]')){ const q = state.filters.q; state.filters = { ...DEFAULT_FILTERS, q }; renderExtrato(); }
      });
      bar.addEventListener('change', (e) => {
        const s = e.target.closest('[data-fsel]');
        if (s){ state.filters[s.dataset.fsel] = s.value; renderExtrato(); }
      });
    }
    // partes que mudam (sem recriar o campo de busca, pra não perder o foco)
    document.getElementById('extratoBanner').innerHTML = viewBannerHtml();
    const panel = document.getElementById('filterPanel');
    panel.classList.toggle('open', state.filtersOpen);
    panel.innerHTML = state.filtersOpen ? renderFilterPanel() : '';
    const tg = document.getElementById('filterToggle');
    tg.setAttribute('aria-expanded', state.filtersOpen);
    const n = activeFilterCount();
    tg.classList.toggle('has', n > 0);
    document.getElementById('filterBadge').textContent = n;
    const qi = document.getElementById('fQuery');
    if (qi.value !== state.filters.q) qi.value = state.filters.q;
    // resumo dos filtros ativos (visível com o painel fechado)
    const f = state.filters, labels = [];
    const TYPE_L = { receita:'Receitas', despesa:'Despesas', invest:'Investimentos' };
    const KIND_L = { recurring:'Recorrentes', installment:'Parcelados', single:'Avulsos' };
    if (f.scope === 'all') labels.push(['scope', 'Todos os meses']);
    if (f.type !== 'all') labels.push(['type', TYPE_L[f.type]]);
    if (f.owner !== 'all') labels.push(['owner', f.owner === 'shared' ? 'Divididos' : 'Só ' + personById(f.owner).name]);
    if (f.kind !== 'all') labels.push(['kind', KIND_L[f.kind]]);
    if (f.essential !== 'all') labels.push(['essential', f.essential === 'yes' ? 'Essenciais' : 'Não essenciais']);
    if (f.category) labels.push(['category', f.category]);
    if (f.account) labels.push(['account', f.account]);
    if (f.pay) labels.push(['pay', PAY_LABELS[f.pay]]);
    document.getElementById('activeFilters').innerHTML = (!state.filtersOpen && labels.length)
      ? labels.map(([k, l]) => `<button type="button" class="chip" data-frm="${k}" title="Remover filtro">${escapeHtml(l)} <b>×</b></button>`).join('') : '';
    if (state.activeTab === 'extrato') document.querySelector('.month-nav').style.display = f.scope === 'all' ? 'none' : 'flex';
  }

  function renderExtrato(){
    ensureFilterBar();
    renderExtratoList();
  }

  function renderExtratoList(){
    const f = state.filters;
    document.getElementById('fQueryClear').style.display = f.q ? 'block' : 'none';
    const pid = state.viewPerson;
    const base = f.scope === 'all'
      ? state.transactions.filter(t => shareOf(t, pid) > 0)
      : txnsForMonth(monthKey(state.currentMonth));
    const list = applyFilters(base).slice().sort((a,b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
    const sumEl = document.getElementById('extratoSummary');
    const listEl = document.getElementById('extratoList');

    if (list.length === 0){
      sumEl.innerHTML = '';
      const filtered = activeFilterCount() > 0 || f.q;
      listEl.innerHTML = `<div class="empty-state">
        <p class="big">${filtered ? 'Nada encontrado' : 'Sem lançamentos neste mês'}</p>
        <p>${filtered ? 'Nenhum lançamento bate com os filtros. Tente limpar algum filtro.' : 'Use o botão “+” para registrar o que entrou ou saiu.'}</p>
      </div>`;
      return;
    }

    const { income: inc, expense: exp, invested: inv } = F.finance.listTotals(list, pid, people());
    sumEl.innerHTML = `<div class="filter-summary">
      <div><p class="k">Lançamentos</p><p class="v">${list.length}</p></div>
      <div><p class="k">Entradas</p><p class="v income">${fmtBRL(inc)}</p></div>
      <div><p class="k">Saídas${inv ? ' (+ ' + fmtBRL(inv) + ' guardado)' : ''}</p><p class="v expense">${fmtBRL(exp)}</p></div>
      <div><p class="k">Resultado</p><p class="v ${inc - exp >= 0 ? 'income' : 'expense'}">${fmtBRL(inc - exp)}</p></div>
    </div>`;

    // limite de segurança pra "todos os meses" não travar o celular
    const MAX = 400;
    // compras de cartão viram 1 linha por fatura (cartão + mês), a menos que esteja buscando ou "item por item"
    let display = list;
    const consolidate = state.cards.length && f.cards !== 'itemized' && !norm(f.q).trim();
    if (consolidate) display = F.finance.consolidateFaturas(list, state.cards);
    const shown = display.slice(0, MAX);
    const groups = {};
    shown.forEach(t => { (groups[t.date] = groups[t.date] || []).push(t); });
    const dOpts = f.scope === 'all' ? {weekday:'short', day:'2-digit', month:'short', year:'numeric'} : {weekday:'short', day:'2-digit', month:'short'};
    const html = Object.keys(groups).sort().reverse().map(date => {
      const dLabel = new Date(date + 'T00:00:00').toLocaleDateString('pt-BR', dOpts);
      const rows = groups[date].map(t => {
        if (t.fatura){
          const mine = sumShare(t.items, pid), total = t.items.reduce((s, x) => s + x.amount, 0);
          const owners = [...new Set(t.items.map(ownerOf))];
          const ownerTxt = owners.length === 1 ? ownerTagHtml(t.items[0]) : `<span class="owner-tag" style="color:var(--shared)">${owners.length > 1 ? 'Vários' : ''}</span>`;
          return `
          <div class="txn fatura-row" data-card-open="${escapeHtml(t.account)}|${t.mk}" title="Abrir fatura">
            <div class="dot"></div>
            <div class="info">
              <p class="desc">Fatura ${escapeHtml(t.account)}</p>
              <p class="meta"><span class="fatura-tag">Cartão</span> ${ownerTxt} ${t.items.length} compra(s) · ${monthLabel(new Date(t.mk + '-01T00:00:00'))}</p>
            </div>
            <div class="amt expense">− ${fmtBRL(mine)}${mine < total - 0.005 ? `<span class="share-note">de ${fmtBRL(total)}</span>` : ''}</div>
            <span class="go" aria-hidden="true">›</span>
          </div>`;
        }
        const sh = shareOf(t, pid);
        const rec = t.recurring ? ` · <span class="rec-tag">↻ ${t.recurring.index}/${t.recurring.total}</span>` : (t.installment && !/\(\d+\/\d+\)/.test(t.description || '') ? ` · <span class="rec-tag">${t.installment.index}/${t.installment.total}</span>` : '');
        return `
        <div class="txn" data-edit="${t.id}">
          <div class="dot ${t.essential ? 'essential' : ''}"></div>
          <div class="info">
            <p class="desc">${escapeHtml(t.description || t.category)}</p>
            <p class="meta">${ownerTagHtml(t)} ${escapeHtml(t.category || '')}${t.paymentMethod ? ' · ' + PAY_LABELS[t.paymentMethod] : ''}${t.account ? ' · ' + escapeHtml(t.account) : ''}${t.investment ? ' · <span class="invest-tag">Investimento</span>' : ''}${rec}</p>
          </div>
          <div class="amt ${t.type === 'receita' ? 'income' : (t.investment ? 'invested' : 'expense')}">${t.type === 'receita' ? '+' : '−'} ${fmtBRL(t.amount * sh)}${sh < 1 ? `<span class="share-note">de ${fmtBRL(t.amount)}</span>` : ''}</div>
          <button class="del" data-del="${t.id}" aria-label="Excluir">×</button>
        </div>`;
      }).join('');
      return `<div class="day-group"><p class="day-label">${dLabel}</p>${rows}</div>`;
    }).join('');
    listEl.innerHTML = html + (list.length > MAX ? `<p class="proj-note" style="text-align:center; margin-top:8px;">Mostrando os ${MAX} mais recentes de ${list.length}. Use os filtros pra refinar.</p>` : '');
  }

  function bucketOptionsHtml(selected){
    return BUCKETS.map(b => `<option value="${b}" ${b === selected ? 'selected' : ''}>${b}</option>`).join('');
  }

  function renderCategoryManageRows(){
    const names = Object.keys(state.categories);
    if (names.length === 0) return `<p class="manage-empty">Nenhuma categoria cadastrada ainda.</p>`;
    return names.map(cat => {
      if (state.editingCategoryName === cat){
        return `
          <div class="manage-edit-row">
            <input type="text" class="cat-edit-name" value="${escapeHtml(cat)}">
            <select class="cat-edit-bucket">${bucketOptionsHtml(state.categories[cat])}</select>
            <div class="edit-actions">
              <button type="button" class="btn btn-ghost btn-small" data-cat-edit-cancel="${escapeHtml(cat)}">Cancelar</button>
              <button type="button" class="btn btn-primary btn-small" data-cat-edit-save="${escapeHtml(cat)}">Salvar</button>
            </div>
          </div>`;
      }
      return `
        <div class="manage-row">
          <span class="name">${escapeHtml(cat)}</span>
          <span class="bucket-tag">${escapeHtml(state.categories[cat])}</span>
          <button type="button" class="icon-btn" data-cat-edit="${escapeHtml(cat)}" aria-label="Editar categoria">${ICON_EDIT}</button>
          <button type="button" class="icon-btn danger" data-cat-del="${escapeHtml(cat)}" aria-label="Excluir categoria">${ICON_DEL}</button>
        </div>`;
    }).join('');
  }

  function renderAccountManageRows(){
    if (state.accounts.length === 0) return `<p class="manage-empty">Nenhuma conta cadastrada ainda.</p>`;
    return state.accounts.map(acc => {
      if (state.editingAccountName === acc){
        return `
          <div class="manage-edit-row">
            <input type="text" class="acc-edit-name" value="${escapeHtml(acc)}">
            <div class="edit-actions">
              <button type="button" class="btn btn-ghost btn-small" data-acc-edit-cancel="${escapeHtml(acc)}">Cancelar</button>
              <button type="button" class="btn btn-primary btn-small" data-acc-edit-save="${escapeHtml(acc)}">Salvar</button>
            </div>
          </div>`;
      }
      return `
        <div class="manage-row">
          <span class="name">${escapeHtml(acc)}</span>
          <button type="button" class="icon-btn" data-acc-edit="${escapeHtml(acc)}" aria-label="Editar conta">${ICON_EDIT}</button>
          <button type="button" class="icon-btn danger" data-acc-del="${escapeHtml(acc)}" aria-label="Excluir conta">${ICON_DEL}</button>
        </div>`;
    }).join('');
  }

  /* ---------------- rendering: Investimentos ---------------- */
  function categoryRowHtml(cat){
    const positions = investmentsByCategory(cat);
    const total = groupCurrentTotal(positions);
    const osc = groupOscillation(positions, state.investPeriod);
    const grandTotal = groupCurrentTotal(state.investments);
    const pctOfTotal = grandTotal > 0 ? (total / grandTotal * 100) : 0;
    return `
      <div class="budget-item">
        <div class="row1">
          <span class="cat">${cat}</span>
          <span class="nums"><strong>${fmtBRL(total)}</strong> · ${pctOfTotal.toFixed(0)}%</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.min(pctOfTotal,100)}%"></div></div>
        <div style="margin-top:8px; display:flex; justify-content:flex-end;">${oscBadgeHtml(osc)}</div>
      </div>`;
  }

  function addPositionFormHtml(){
    return `
      <div class="manage-edit-row" style="margin-bottom:14px;">
        <input type="text" id="newInvName" placeholder="Nome da posição (ex: Tesouro Selic 2029)">
        <select id="newInvCategory">${INVESTMENT_CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join('')}</select>
        <input type="date" id="newInvDate" value="${todayISO()}">
        <input type="text" inputmode="decimal" id="newInvValue" placeholder="Valor inicial">
        <div class="edit-actions">
          <button type="button" class="btn btn-primary btn-small" id="saveNewInvBtn" style="flex:1;">Salvar posição</button>
        </div>
      </div>`;
  }

  function positionRowHtml(position){
    const hist = sortHistory(position.history);
    const latest = hist.length ? hist[hist.length - 1] : null;
    const currentValue = latest ? latest.value : 0;
    const osc = positionOscillation(position, state.investPeriod);

    if (state.editingInvestmentId === position.id){
      return `
        <div class="manage-edit-row">
          <input type="text" class="inv-edit-name" value="${escapeHtml(position.name)}">
          <select class="inv-edit-category">${INVESTMENT_CATEGORIES.map(c => `<option value="${c}" ${c === position.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
          <div class="edit-actions">
            <button type="button" class="btn btn-ghost btn-small" data-inv-edit-cancel="${position.id}">Cancelar</button>
            <button type="button" class="btn btn-primary btn-small" data-inv-edit-save="${position.id}">Salvar</button>
          </div>
        </div>`;
    }

    const updateFormHtml = state.updatingInvestmentId === position.id ? `
      <div class="manage-edit-row">
        <input type="date" class="inv-update-date" value="${todayISO()}">
        <input type="text" inputmode="decimal" class="inv-update-value" placeholder="Novo valor" value="${currentValue || ''}">
        <div class="edit-actions">
          <button type="button" class="btn btn-ghost btn-small" data-inv-update-cancel="${position.id}">Cancelar</button>
          <button type="button" class="btn btn-primary btn-small" data-inv-update-save="${position.id}">Salvar valor</button>
        </div>
      </div>` : '';

    const historyHtml = state.expandedInvestmentId === position.id ? `
      <div class="position-history">
        ${hist.length ? [...hist].reverse().map(h => `
          <div class="history-row">
            <span class="hd">${fmtDateBR(h.date)}</span>
            <span class="hv">${fmtBRL(h.value)}</span>
            <button type="button" class="icon-btn danger" data-inv-hist-del="${position.id}" data-hist-date="${h.date}" aria-label="Excluir registro">${ICON_DEL}</button>
          </div>`).join('') : '<p class="manage-empty">Sem registros.</p>'}
      </div>` : '';

    return `
      <div class="position-card">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
          <span style="font-weight:600; font-size:14px;">${escapeHtml(position.name)}</span>
          <span class="bucket-tag">${escapeHtml(position.category)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:flex-end; gap:8px;">
          <div>
            <div class="serif" style="font-size:19px; font-weight:600;">${fmtBRL(currentValue)}</div>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">Atualizado em ${latest ? fmtDateBR(latest.date) : '—'}</div>
          </div>
          ${oscBadgeHtml(osc)}
        </div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button type="button" class="btn btn-ghost btn-small" data-inv-update-toggle="${position.id}" style="flex:1;">Atualizar valor</button>
          <button type="button" class="icon-btn" data-inv-edit="${position.id}" aria-label="Editar posição">${ICON_EDIT}</button>
          <button type="button" class="icon-btn danger" data-inv-del="${position.id}" aria-label="Excluir posição">${ICON_DEL}</button>
        </div>
        ${updateFormHtml}
        <button type="button" class="hist-toggle" data-inv-hist-toggle="${position.id}">${state.expandedInvestmentId === position.id ? 'Ocultar histórico' : `Ver histórico (${hist.length})`}</button>
        ${historyHtml}
      </div>`;
  }

  function renderInvestimentos(){
    const el = document.getElementById('view-investimentos');
    const total = groupCurrentTotal(state.investments);
    const totalOsc = groupOscillation(state.investments, state.investPeriod);
    const periodLabel = OSC_PERIODS.find(p => p.key === state.investPeriod).label;

    el.innerHTML = `
      <p class="section-title">Carteira de investimentos</p>

      <div class="period-pills">
        ${OSC_PERIODS.map(p => `<button type="button" class="period-pill ${state.investPeriod === p.key ? 'active' : ''}" data-period="${p.key}">${p.label}</button>`).join('')}
      </div>

      <div class="saldo-card">
        <p class="eyebrow">Patrimônio total</p>
        <p class="saldo-value">${fmtBRL(total)}</p>
        <div>${oscBadgeHtml(totalOsc)} <span style="font-size:11.5px; color:var(--text-muted); margin-left:4px;">no período: ${periodLabel}</span></div>
      </div>

      ${state.investments.length === 0 ? '' : `
      <p class="section-title" style="margin-top:26px;">Por tipo</p>
      <div class="budget-list">
        ${INVESTMENT_CATEGORIES.map(cat => categoryRowHtml(cat)).join('')}
      </div>
      `}

      <p class="section-title" style="margin-top:28px;">
        Posições
        <button type="button" class="btn btn-ghost btn-small" id="toggleAddInvestBtn">${state.showAddInvestment ? 'Cancelar' : '+ Nova posição'}</button>
      </p>

      ${state.showAddInvestment ? addPositionFormHtml() : ''}

      ${state.investments.length === 0 ? '<p class="manage-empty">Nenhuma posição cadastrada ainda. Toque em "+ Nova posição" pra começar.</p>' : state.investments.map(p => positionRowHtml(p)).join('')}
    `;
  }

  document.getElementById('view-investimentos').addEventListener('click', async (e) => {
    const periodBtn = e.target.closest('[data-period]');
    if (periodBtn){
      state.investPeriod = periodBtn.getAttribute('data-period');
      renderInvestimentos();
      return;
    }

    const toggleAddBtn = e.target.closest('#toggleAddInvestBtn');
    if (toggleAddBtn){
      state.showAddInvestment = !state.showAddInvestment;
      renderInvestimentos();
      return;
    }
    const saveNewBtn = e.target.closest('#saveNewInvBtn');
    if (saveNewBtn){
      const name = document.getElementById('newInvName').value.trim();
      const category = document.getElementById('newInvCategory').value;
      const date = document.getElementById('newInvDate').value || todayISO();
      const value = parseDecimal(document.getElementById('newInvValue').value);
      if (!name){ toast('Dê um nome pra posição'); return; }
      if (Number.isNaN(value) || value < 0){ toast('Informe um valor inicial válido'); return; }
      state.investments.push({
        id: uid(),
        name,
        category,
        history: [{ date, value }],
        createdAt: Date.now()
      });
      await saveInvestments();
      state.showAddInvestment = false;
      toast('Posição criada');
      renderInvestimentos();
      return;
    }

    const editBtn = e.target.closest('[data-inv-edit]');
    if (editBtn){
      state.editingInvestmentId = editBtn.getAttribute('data-inv-edit');
      state.updatingInvestmentId = null;
      renderInvestimentos();
      return;
    }
    const editCancel = e.target.closest('[data-inv-edit-cancel]');
    if (editCancel){
      state.editingInvestmentId = null;
      renderInvestimentos();
      return;
    }
    const editSave = e.target.closest('[data-inv-edit-save]');
    if (editSave){
      const id = editSave.getAttribute('data-inv-edit-save');
      const row = editSave.closest('.manage-edit-row');
      const name = row.querySelector('.inv-edit-name').value.trim();
      const category = row.querySelector('.inv-edit-category').value;
      if (!name){ toast('Dê um nome pra posição'); return; }
      const pos = state.investments.find(p => p.id === id);
      if (pos){
        pos.name = name;
        pos.category = category;
        await saveInvestments();
      }
      state.editingInvestmentId = null;
      toast('Posição atualizada');
      renderInvestimentos();
      return;
    }

    const delBtn = e.target.closest('[data-inv-del]');
    if (delBtn){
      const id = delBtn.getAttribute('data-inv-del');
      const pos = state.investments.find(p => p.id === id);
      if (!pos) return;
      if (!confirm(`Excluir a posição "${pos.name}"? Todo o histórico dela será perdido.`)) return;
      state.investments = state.investments.filter(p => p.id !== id);
      await saveInvestments();
      toast('Posição excluída');
      renderInvestimentos();
      return;
    }

    const updateToggle = e.target.closest('[data-inv-update-toggle]');
    if (updateToggle){
      const id = updateToggle.getAttribute('data-inv-update-toggle');
      state.updatingInvestmentId = state.updatingInvestmentId === id ? null : id;
      state.editingInvestmentId = null;
      renderInvestimentos();
      return;
    }
    const updateCancel = e.target.closest('[data-inv-update-cancel]');
    if (updateCancel){
      state.updatingInvestmentId = null;
      renderInvestimentos();
      return;
    }
    const updateSave = e.target.closest('[data-inv-update-save]');
    if (updateSave){
      const id = updateSave.getAttribute('data-inv-update-save');
      const row = updateSave.closest('.manage-edit-row');
      const date = row.querySelector('.inv-update-date').value;
      const value = parseDecimal(row.querySelector('.inv-update-value').value);
      if (!date){ toast('Escolha uma data'); return; }
      if (Number.isNaN(value) || value < 0){ toast('Informe um valor válido'); return; }
      const pos = state.investments.find(p => p.id === id);
      if (pos){
        const existing = pos.history.find(h => h.date === date);
        if (existing) existing.value = value;
        else pos.history.push({ date, value });
        await saveInvestments();
      }
      state.updatingInvestmentId = null;
      toast('Valor atualizado');
      renderInvestimentos();
      return;
    }

    const histToggle = e.target.closest('[data-inv-hist-toggle]');
    if (histToggle){
      const id = histToggle.getAttribute('data-inv-hist-toggle');
      state.expandedInvestmentId = state.expandedInvestmentId === id ? null : id;
      renderInvestimentos();
      return;
    }
    const histDel = e.target.closest('[data-inv-hist-del]');
    if (histDel){
      const id = histDel.getAttribute('data-inv-hist-del');
      const date = histDel.getAttribute('data-hist-date');
      const pos = state.investments.find(p => p.id === id);
      if (!pos) return;
      if (pos.history.length <= 1){
        toast('A posição precisa ter ao menos um registro. Pra removê-la de vez, exclua a posição inteira.');
        return;
      }
      if (!confirm('Excluir esse registro do histórico?')) return;
      pos.history = pos.history.filter(h => h.date !== date);
      await saveInvestments();
      toast('Registro excluído');
      renderInvestimentos();
      return;
    }
  });

  /* ---------------- rendering: Metas ---------------- */
  function renderMetas(){
    const el = document.getElementById('view-metas');
    const sum = BUCKETS.reduce((s,c) => s + (Number(state.targets[c]) || 0), 0);
    const rows = BUCKETS.map(cat => `
      <div class="target-item">
        <span class="name">${cat}</span>
        <input type="number" class="pct-input" data-target="${cat}" value="${state.targets[cat]}" min="0" max="100" step="1" inputmode="numeric">
        <span style="color:var(--text-muted); font-size:13px;">%</span>
      </div>
    `).join('');

    el.innerHTML = `
      <p class="section-title">Pessoas</p>
      <p style="font-size:12.5px; color:var(--text-muted); margin:-6px 0 12px; line-height:1.5;">
        Quem participa do controle. Cada lançamento pertence a uma pessoa ou é dividido entre várias. Toque na bolinha para trocar a cor.
      </p>
      ${people().map(p => `<div class="people-row">
          <span class="pdot" style="background:${p.color}" data-person-color="${p.id}" title="Trocar cor"></span>
          <input type="text" data-person-name="${p.id}" value="${escapeHtml(p.name)}" maxlength="24">
          <span class="uses">${personUseCount(p.id)} lançamento(s)</span>
          ${multiPeople() ? `<button type="button" class="rm" data-person-remove="${p.id}">Remover</button>` : ''}
        </div>`).join('')}
      <div class="people-row">
        <input type="text" id="newPersonName" placeholder="Nome da nova pessoa" maxlength="24">
        <button type="button" class="btn btn-primary btn-small" id="addPersonBtn" style="margin:0;">Adicionar</button>
      </div>
      <button class="btn btn-ghost" id="savePeopleBtn" style="margin-bottom:32px;">Salvar nomes</button>

      <p class="section-title">Suas metas de orçamento</p>
      <p style="font-size:12.5px; color:var(--text-muted); margin:-6px 0 16px; line-height:1.5;">
        Percentual ideal da sua receita mensal para cada categoria. É contra isso que o Resumo compara seus gastos reais.
      </p>
      ${rows}
      <div class="target-sum ${sum !== 100 ? 'warn' : ''}" id="targetSumBox">
        <span>Soma das metas</span>
        <strong id="targetSumVal">${sum}%</strong>
      </div>
      <button class="btn btn-primary" id="saveTargetsBtn">Salvar metas</button>

      ${SEED_TRANSACTIONS.length > 0 ? `
      <p class="section-title" style="margin-top:32px;">Base da planilha</p>
      <p style="font-size:12.5px; color:var(--text-muted); margin:-6px 0 12px; line-height:1.5;">
        Carrega os lançamentos previstos de Set/2026 em diante vindos da sua planilha. Pode tocar quantas vezes quiser — o que já foi carregado não duplica.
      </p>
      <button class="btn btn-ghost" id="loadSeedBtn">Carregar base da planilha</button>
      ` : ''}

      <p class="section-title" style="margin-top:32px;">Categorias</p>
      <p style="font-size:12.5px; color:var(--text-muted); margin:-6px 0 12px; line-height:1.5;">
        Crie, renomeie ou exclua categorias de despesa. Excluir uma categoria não altera lançamentos já lançados com ela.
      </p>
      <div class="manage-list" id="catManageList">${renderCategoryManageRows()}</div>
      <div class="manage-add-row">
        <input type="text" id="mNewCatName" placeholder="Nova categoria">
        <select id="mNewCatBucket">${bucketOptionsHtml()}</select>
        <button type="button" class="btn btn-primary btn-small" id="mAddCatBtn">Adicionar categoria</button>
      </div>

      <p class="section-title" style="margin-top:32px;">Contas</p>
      <p style="font-size:12.5px; color:var(--text-muted); margin:-6px 0 12px; line-height:1.5;">
        Crie, renomeie ou exclua as contas usadas nos lançamentos (bancos, cartões, dinheiro etc.).
      </p>
      <div class="manage-list" id="accManageList">${renderAccountManageRows()}</div>
      <div class="manage-add-row">
        <input type="text" id="mNewAccName" placeholder="Nova conta">
        <button type="button" class="btn btn-primary btn-small" id="mAddAccBtn">Adicionar conta</button>
      </div>

      <p class="section-title" style="margin-top:32px;">Seus dados</p>
      <div class="config-row">
        <button class="btn btn-ghost" id="exportBtn">Exportar</button>
        <button class="btn btn-ghost" id="importBtn">Importar</button>
      </div>
      <button class="btn btn-danger" id="resetBtn">Apagar todos os lançamentos</button>
      <button class="btn btn-danger" id="factoryResetBtn">Restaurar de fábrica (apaga tudo)</button>
      <input type="file" id="importFile" accept="application/json" style="display:none;">
    `;

    // --- metas: sem números negativos e a soma nunca passa de 100% ---
    const targetInputs = () => BUCKETS.map(cat => ({ cat, input: el.querySelector(`[data-target="${cat}"]`) }));
    const readPct = (input) => Math.max(0, Math.floor(Number(input.value) || 0));
    const refreshTargetSum = () => {
      const total = targetInputs().reduce((acc, { input }) => acc + readPct(input), 0);
      document.getElementById('targetSumVal').textContent = total + '%';
      document.getElementById('targetSumBox').classList.toggle('warn', total !== 100);
      return total;
    };
    targetInputs().forEach(({ input }) => {
      input.addEventListener('keydown', (e) => {
        if (['-', '+', 'e', 'E', '.', ','].includes(e.key)) e.preventDefault();
      });
      input.addEventListener('input', () => {
        if (input.value === '') { refreshTargetSum(); return; }
        let v = readPct(input);
        const others = targetInputs().filter(t => t.input !== input).reduce((acc, t) => acc + readPct(t.input), 0);
        const maxAllowed = Math.max(0, Math.min(100, 100 - others));
        let clamped = false;
        if (v > maxAllowed) { v = maxAllowed; clamped = true; }
        if (String(v) !== input.value) input.value = v;
        refreshTargetSum();
        if (clamped) toast(`A soma das metas não pode passar de 100% (máximo aqui: ${maxAllowed}%)`);
      });
      input.addEventListener('blur', () => {
        if (input.value === '') input.value = 0;
        refreshTargetSum();
      });
    });

    document.getElementById('addPersonBtn').addEventListener('click', async () => {
      const inp = document.getElementById('newPersonName');
      const name = inp.value.trim();
      if (!name){ toast('Dê um nome pra pessoa'); return; }
      if (people().some(p => p.name.toLowerCase() === name.toLowerCase())){ toast('Já existe uma pessoa com esse nome'); return; }
      const used = new Set(people().map(p => p.color));
      const color = PERSON_COLORS.find(c => !used.has(c)) || PERSON_COLORS[people().length % PERSON_COLORS.length];
      people().push({ id: 'p' + uid().replace(/-/g, '').slice(0, 8), name, color });
      await savePeople();
      toast('Pessoa adicionada');
      renderPersonSwitch();
      renderAll();
    });
    el.querySelectorAll('[data-person-color]').forEach(dot => dot.addEventListener('click', async () => {
      const p = people().find(x => x.id === dot.dataset.personColor);
      p.color = PERSON_COLORS[(PERSON_COLORS.indexOf(p.color) + 1) % PERSON_COLORS.length];
      await savePeople(); renderPersonSwitch(); renderAll();
    }));
    el.querySelectorAll('[data-person-remove]').forEach(b => b.addEventListener('click', () => removePersonFlow(b.dataset.personRemove)));

    document.getElementById('savePeopleBtn').addEventListener('click', async () => {
      el.querySelectorAll('[data-person-name]').forEach(inp => {
        const p = people().find(x => x.id === inp.dataset.personName);
        const v = inp.value.trim();
        if (p && v) p.name = v;
      });
      await savePeople();
      toast('Pessoas salvas');
      renderPersonSwitch();
      renderAll();
    });

    document.getElementById('saveTargetsBtn').addEventListener('click', async () => {
      const values = targetInputs().map(({ cat, input }) => ({ cat, v: readPct(input) }));
      if (values.some(({ v }) => v > 100) || values.reduce((acc, { v }) => acc + v, 0) > 100){
        toast('A soma das metas não pode passar de 100%');
        return;
      }
      values.forEach(({ cat, v }) => { state.targets[cat] = v; });
      await saveTargets();
      toast('Metas salvas');
      renderMetas();
    });

    document.getElementById('mAddCatBtn').addEventListener('click', async () => {
      const nameInput = document.getElementById('mNewCatName');
      const name = nameInput.value.trim();
      const bucket = document.getElementById('mNewCatBucket').value;
      if (!name){
        toast('Dê um nome pra categoria');
        return;
      }
      const dup = Object.keys(state.categories).some(c => c.toLowerCase() === name.toLowerCase());
      if (dup){
        toast('Já existe uma categoria com esse nome');
        return;
      }
      state.categories[name] = bucket;
      await saveCategories();
      toast('Categoria criada');
      renderMetas();
    });

    document.getElementById('mAddAccBtn').addEventListener('click', async () => {
      const nameInput = document.getElementById('mNewAccName');
      const name = nameInput.value.trim();
      if (!name){
        toast('Dê um nome pra conta');
        return;
      }
      const dup = state.accounts.some(a => a.toLowerCase() === name.toLowerCase());
      if (dup){
        toast('Já existe uma conta com esse nome');
        return;
      }
      state.accounts.push(name);
      await saveAccounts();
      toast('Conta criada');
      renderMetas();
    });

    const loadSeedBtn = document.getElementById('loadSeedBtn');
    if (loadSeedBtn){
      loadSeedBtn.addEventListener('click', async () => {
        const existingIds = new Set(state.transactions.map(t => t.id));
        const toAdd = SEED_TRANSACTIONS.filter(t => !existingIds.has(t.id));
        if (toAdd.length === 0){
          toast('A base já está carregada');
          return;
        }
        state.transactions.push(...toAdd.map(t => ({...t})));
        await saveTxns();
        toast(`${toAdd.length} lançamentos carregados`);
        renderAll();
      });
    }

    document.getElementById('exportBtn').addEventListener('click', () => {
      downloadBackup();
      toast('Backup exportado');
    });

    document.getElementById('importBtn').addEventListener('click', () => {
      document.getElementById('importFile').click();
    });

    document.getElementById('importFile').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      let data;
      try{ data = JSON.parse(await file.text()); }
      catch(err){ toast('Arquivo inválido: não é um JSON'); e.target.value = ''; return; }
      e.target.value = '';
      // valida antes de tocar em qualquer dado: um arquivo ruim não pode travar o app
      const checked = validateBackup(data);
      if (!checked.ok){
        await choose({ title: 'Não dá para importar este arquivo', text: checked.error,
          options: [{ label: 'Entendi', value: null, cls: 'btn-ghost' }] });
        return;
      }
      data = checked.data;
      if (checked.skipped.length){
        const go = await choose({
          title: 'Alguns lançamentos têm problema',
          text: `${checked.skipped.length} lançamento(s) do arquivo estão incompletos (sem data, valor ou tipo válidos) e serão ignorados. Os outros ${data.transactions.length} podem ser importados.`,
          options: [{ label: 'Importar os válidos', value: true, cls: 'btn-primary' }, { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }]
        });
        if (!go) return;
      }
      const incoming = data.transactions;

      const mode = await choose({
        title: 'Importar backup',
        text: `${incoming.length} lançamento(s) no arquivo. Você tem ${state.transactions.length} hoje.`,
        options: [
          { label: 'Adicionar aos atuais', value: 'merge', cls: 'btn-primary' },
          { label: 'Substituir tudo', value: 'replace', cls: 'btn-ghost' },
          { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }
        ]
      });
      if (!mode) return;

      // backup antigo (sem pessoa): pergunta de quem são e gera ids novos pra não colidir
      let txns = incoming.map(t => ({...t}));
      const withoutOwner = txns.filter(t => !t.owner);
      if (withoutOwner.length){
        const who = await choose({
          title: 'De quem são esses lançamentos?',
          text: `${withoutOwner.length} lançamento(s) não têm pessoa definida.`,
          options: [
            ...people().map(p => ({ label: p.name, value: p.id, cls: 'btn-ghost' })),
            { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }
          ]
        });
        if (!who) return;
        const gidMap = {};
        withoutOwner.forEach(t => {
          t.owner = who;
          t.id = uid();
          ['installment', 'recurring'].forEach(k => {
            if (t[k] && t[k].groupId){
              gidMap[t[k].groupId] = gidMap[t[k].groupId] || uid();
              t[k] = { ...t[k], groupId: gidMap[t[k].groupId] };
            }
          });
        });
      }

      if (mode === 'replace'){
        // cópia de segurança do que existe hoje, antes de substituir
        downloadBackup('antes-de-importar');
        state.transactions = txns;
        if (data.targets) state.targets = data.targets;
        if (data.categories) state.categories = data.categories;
        if (Array.isArray(data.accounts)) state.accounts = data.accounts;
        if (Array.isArray(data.investments)) state.investments = data.investments;
        if (data.people && Array.isArray(data.people.people) && data.people.people.length) state.people = { people: normalizePeople(data.people.people) };
        if (Array.isArray(data.cards)) state.cards = data.cards;
      } else {
        const ids = new Set(state.transactions.map(t => t.id));
        const fresh = txns.filter(t => !ids.has(t.id));
        state.transactions.push(...fresh);
        Object.entries(data.categories || {}).forEach(([c, b]) => { if (!(c in state.categories)) state.categories[c] = b; });
        (data.accounts || []).forEach(a => { if (!state.accounts.some(x => x.toLowerCase() === String(a).toLowerCase())) state.accounts.push(a); });
        (data.cards || []).forEach(c => { if (!cardByAccount(c.account)) state.cards.push(c); });
        normalizePeople((data.people && data.people.people) || []).forEach(p => { if (!people().some(x => x.id === p.id)) people().push(p); });
        const invIds = new Set(state.investments.map(i => i.id));
        (data.investments || []).forEach(i => { if (!invIds.has(i.id)) state.investments.push(i); });
        txns = fresh;
      }
      // contas usadas nos lançamentos entram na lista
      txns.forEach(t => { if (t.account && !state.accounts.includes(t.account)) state.accounts.push(t.account); });
      await saveTxns(); await saveTargets(); await saveCategories(); await saveAccounts(); await saveInvestments(); await savePeople(); await saveCards();
      toast(mode === 'merge' ? `${txns.length} lançamento(s) adicionados` : 'Dados substituídos');
      renderPersonSwitch();
      renderAll();
    });

    document.getElementById('resetBtn').addEventListener('click', async () => {
      if (confirm('Apagar todos os lançamentos? Antes disso, vamos baixar um backup com tudo o que existe hoje.')){
        downloadBackup('antes-de-apagar');
        state.transactions = [];
        await saveTxns();
        toast('Lançamentos apagados');
        renderAll();
      }
    });
  }

  /* ---------------- backup: arquivo JSON (formato v2, o mesmo do Exportar) ---------------- */
  const backupPayload = () => F.backup.backupPayload(state);
  // suffix vazio = Exportar manual; com suffix = cópia automática antes de uma ação destrutiva
  function downloadBackup(suffix){
    try{
      const data = JSON.stringify(backupPayload(), null, 2);
      const blob = new Blob([data], {type:'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = F.backup.backupFileName(suffix, todayISO());
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    }catch(err){
      console.error('[Fluxo] Falha ao gerar backup:', err);
      return false;
    }
  }

  /* ---------------- importação: validação do arquivo (regras em core/backup.js) ---------------- */
  const validateBackup = (data) => F.backup.validateBackup(data);

  /* ---------------- reset completo da base ---------------- */
  document.addEventListener('click', async (e) => {
    if (!e.target.closest('#factoryResetBtn')) return;
    if (!confirm('Apagar TUDO (lançamentos, investimentos, categorias, contas e metas) e voltar ao padrão? Antes disso, vamos baixar um backup com tudo o que existe hoje.')) return;
    downloadBackup('antes-de-restaurar');
    state.transactions = [];
    state.investments = [];
    state.targets = {...DEFAULT_TARGETS};
    state.categories = {...DEFAULT_CATEGORIES};
    state.accounts = [...DEFAULT_ACCOUNTS];
    state.people = JSON.parse(JSON.stringify(DEFAULT_PEOPLE));
    state.cards = []; await saveCards();
    await savePeople();
    await saveTxns(); await saveInvestments(); await saveTargets(); await saveCategories(); await saveAccounts();
    toast('Base de dados restaurada');
    renderAll();
  });

  /* ---------------- pessoas: uso e remoção ---------------- */
  const personUseCount = (id) => F.people.personUseCount(state.transactions, id, people());
  async function removePersonFlow(id){
    const p = personById(id);
    const others = people().filter(x => x.id !== id);
    if (!others.length) return;
    const uses = personUseCount(id);
    let target = null;
    if (uses){
      target = await choose({
        title: `Remover ${p.name}?`,
        text: `${p.name} aparece em ${uses} lançamento(s). Para quem passam esses lançamentos (e a parte dessa pessoa nas despesas divididas)?`,
        options: [...others.map(o => ({ label: o.name, value: o.id, cls: 'btn-ghost' })), { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }]
      });
      if (!target) return;
    } else {
      const ok = await choose({ title: `Remover ${p.name}?`, text: 'Não há lançamentos dessa pessoa.',
        options: [{ label: 'Remover', value: true, cls: 'btn-danger' }, { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }] });
      if (!ok) return;
    }
    if (target){
      F.people.reassignPerson(state.transactions, id, target, people());
      await saveTxns();
    }
    state.cards.forEach(c => { if (c.holder === id) c.holder = target || others[0].id; });
    await saveCards();
    state.people.people = others;
    await savePeople();
    if (state.viewPerson === id) state.viewPerson = 'all';
    toast(`${p.name} foi removido(a)`);
    renderPersonSwitch();
    renderAll();
  }

  /* ---------------- rendering: Projeção ---------------- */
  function renderProjecao(){
    const el = document.getElementById('view-projecao');
    if (state.transactions.length === 0){
      el.innerHTML = `<div class="empty-state">
        <p class="big">Sem dados ainda</p>
        <p>Assim que você tiver lançamentos, essa aba mostra o saldo acumulado mês a mês, inclusive parcelas futuras já lançadas.</p>
      </div>`;
      return;
    }

    // um registro por mês com saldo acumulado (regras em core/finance.js)
    const rows = F.finance.projectionRows(state, state.viewPerson, monthKey(new Date()));

    const totalInvestido = rows.length ? rows[rows.length-1].investidoAcum : 0;
    const hasInvested = rows.some(r => r.invested > 0);
    const realizedRows = rows.filter(r => !r.isFuture);
    const investidoAteHoje = realizedRows.length ? realizedRows[realizedRows.length-1].investidoAcum : 0;
    const lastLabel = rows.length ? rows[rows.length-1].label : '';

    const rowsHtml = rows.map(r => `
      <div class="proj-row ${r.isCurrent ? 'current' : ''}">
        <div class="pm">
          <p class="lbl">${r.label}</p>
          <p class="sub">${r.isFuture ? 'previsto' : 'realizado'} · receita ${fmtBRL(r.income)} · despesa ${fmtBRL(r.expense)}${r.invested > 0 ? ` · <span class="inv-tag">guardado ${fmtBRL(r.invested)}</span>` : ''}${hasInvested && r.deficit > 0 ? ` · <span class="inv-tag">−${fmtBRL(r.deficit)} descontado do guardado</span>` : ''}</p>
        </div>
        <div class="pv">
          <p class="acc ${r.acumulado >= 0 ? 'pos' : 'neg'}">${fmtBRL(r.acumulado)}</p>
          <p class="delta">${r.saldo >= 0 ? '+' : ''}${fmtBRL(r.saldo)} no mês</p>
          ${hasInvested ? `<p class="inv">${fmtBRL(r.investidoAcum)} guardado no total</p>` : ''}
        </div>
      </div>
    `).join('');

    const investedCardHtml = hasInvested ? `
      <div class="invested-card">
        <p class="eyebrow">Investido/poupado (acumulado)</p>
        <p class="invested-value">${fmtBRL(totalInvestido)}</p>
        <p class="invested-note">Até hoje: ${fmtBRL(investidoAteHoje)} · projetado até ${lastLabel} com os lançamentos já feitos. Meses com saldo negativo (receita − despesa) têm o déficit descontado desse total.</p>
      </div>` : '';

    el.innerHTML = `
      ${viewBannerHtml()}
      ${investedCardHtml}
      <p class="section-title">Saldo acumulado</p>
      <p class="proj-note">Cada mês soma o saldo do mês anterior. Meses futuros já refletem parcelas de cartão e recorrências que você lançou.</p>
      ${rowsHtml}
    `;
  }

  /* ---------------- aba Cartões ---------------- */
  function faturasResumoHtml(mk){
    const rows = state.cards.map(c => ({ c, items: faturaItems(c.account, mk) })).filter(r => r.items.length);
    if (!rows.length) return '';
    return `<div class="faturas-resumo"><p class="section-title">Faturas deste mês</p>${rows.map(r =>
      `<button type="button" data-card-open="${escapeHtml(r.c.account)}|${mk}"><span>${escapeHtml(r.c.account)} · ${r.items.length} compra(s)</span><b>${fmtBRL(sumShare(r.items))}</b></button>`).join('')}</div>`;
  }
  function openCardFatura(acc, mk){
    state.cardView = acc;
    const [y, m] = mk.split('-').map(Number);
    state.currentMonth = new Date(y, m - 1, 1);
    renderAll();
    setTab('cartoes');
  }
  function renderCartoes(){
    const el = document.getElementById('view-cartoes');
    const mk = monthKey(state.currentMonth);
    const cardAccounts = state.cards.map(c => c.account);
    const freeAccounts = state.accounts.filter(a => !cardAccounts.includes(a));
    const manageHtml = `
      <p class="section-title" style="margin-top:28px;">Gerenciar cartões</p>
      <p class="proj-note" style="margin-top:-6px;">Um cartão é uma conta marcada como cartão de crédito. Toda despesa no <b>Crédito</b> com essa conta entra na fatura do mês da data do lançamento (use a data de vencimento).</p>
      ${state.cards.map(c => `<div class="card-manage-row">
          <span class="name">${escapeHtml(c.account)}</span>
          <label>Vence dia <input type="number" min="1" max="31" value="${c.dueDay || 25}" data-card-due="${escapeHtml(c.account)}"></label>
          <label>Titular <select data-card-holder="${escapeHtml(c.account)}">${state.people.people.map(p => `<option value="${p.id}" ${c.holder === p.id ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}</select></label>
          <button type="button" class="btn btn-danger btn-small" data-card-remove="${escapeHtml(c.account)}" style="padding:7px 12px;">Desmarcar</button>
        </div>`).join('')}
      <div class="manage-add-row" style="margin-top:8px;">
        <select id="newCardAcc">${freeAccounts.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('')}<option value="__new__">+ Nova conta…</option></select>
        <input type="text" id="newCardName" placeholder="Nome do novo cartão" style="display:${freeAccounts.length ? 'none' : 'block'};">
        <input type="number" id="newCardDue" min="1" max="31" value="25" placeholder="Dia de vencimento" style="max-width:150px;">
        <button type="button" class="btn btn-primary btn-small" id="addCardBtn">Marcar como cartão</button>
      </div>`;

    if (!state.cards.length){
      el.innerHTML = `<div class="empty-state" style="padding:30px 10px;">
        <p class="big">Nenhum cartão ainda</p>
        <p>Marque uma conta como cartão de crédito. As compras dela passam a aparecer agrupadas numa fatura por mês, e o Extrato, o Resumo e a Projeção mostram só o total da fatura.</p>
      </div>${manageHtml}`;
      bindCartoes(el);
      return;
    }
    if (!state.cardView || !cardByAccount(state.cardView)) state.cardView = state.cards[0].account;
    const card = cardByAccount(state.cardView);

    const chips = state.cards.map(c => {
      const its = faturaItems(c.account, mk);
      return `<button type="button" class="card-chip ${c.account === card.account ? 'active' : ''}" data-card-pick="${escapeHtml(c.account)}">
        <p class="cn">${CARD_SVG}${escapeHtml(c.account)}</p>
        <p class="cv">${fmtBRL(sumShare(its))}</p>
        <p class="cs">${its.length} compra(s) · vence ${String(c.dueDay || 25).padStart(2,'0')}</p>
      </button>`;
    }).join('');

    const items = faturaItems(card.account, mk).sort((a,b) => (a.description || '').localeCompare(b.description || ''));
    const total = sumShare(items);
    const all = faturaItems(card.account, mk, 'all');
    const splitHtml = state.viewPerson === 'all' && all.length && multiPeople() ? `<div class="fatura-split">${state.people.people.map(p =>
      `<div>${escapeHtml(p.name)}<b>${fmtBRL(sumShare(all, p.id))}</b></div>`).join('')}</div>` : '';
    const dueTxt = items.length ? fmtDateBR(items.reduce((d, t) => t.date > d ? t.date : d, items[0].date)) : fmtDateBR(dueDateFor(card, mk));

    const rows = items.map(t => {
      const sh = shareOf(t, state.viewPerson);
      return `<div class="txn" data-edit="${t.id}">
        <div class="dot ${t.essential ? 'essential' : ''}"></div>
        <div class="info">
          <p class="desc">${escapeHtml(t.description || t.category)}</p>
          <p class="meta">${ownerTagHtml(t)} ${escapeHtml(t.category || '')}${t.recurring ? ' · <span class="rec-tag">↻ recorrente</span>' : ''}${!t.installment && !t.recurring ? ' · à vista' : ''}${t.note ? ' · <span class="rec-tag">' + escapeHtml(t.note) + '</span>' : ''}</p>
        </div>
        <div class="amt expense">${fmtBRL(t.amount * sh)}${sh < 1 ? `<span class="share-note">de ${fmtBRL(t.amount)}</span>` : ''}</div>
        <button class="del" data-del="${t.id}" aria-label="Excluir">×</button>
      </div>`;
    }).join('');

    // próximas 6 faturas (compromissos já lançados)
    const next = [];
    for (let i = 1; i <= 6; i++){
      const d = new Date(state.currentMonth.getFullYear(), state.currentMonth.getMonth() + i, 1);
      const k = monthKey(d);
      next.push({ k, label: d.toLocaleDateString('pt-BR', {month:'long', year:'numeric'}), v: sumShare(faturaItems(card.account, k)) });
    }
    const maxV = Math.max(1, ...next.map(n => n.v));

    el.innerHTML = `
      ${viewBannerHtml()}
      <div class="card-chips">${chips}</div>
      <div class="fatura-head">
        <p class="eyebrow">Fatura ${escapeHtml(card.account)} · ${monthLabel(state.currentMonth)}</p>
        <p class="fv">${fmtBRL(total)}</p>
        <p class="fsub">Vence em ${dueTxt} · ${items.length} compra(s)</p>
        ${splitHtml}
      </div>
      <button type="button" class="btn btn-ghost" id="addCardPurchase" style="margin:0 0 18px;">+ Nova compra neste cartão</button>
      <p class="section-title">Lançamentos desta fatura</p>
      ${rows || '<p class="manage-empty">Nenhuma compra nesta fatura.</p>'}
      <p class="section-title" style="margin-top:26px;">Próximas faturas (já comprometido)</p>
      <div class="next-faturas">${next.map(n => `<button type="button" data-card-open="${escapeHtml(card.account)}|${n.k}"><span>${n.label}</span><span class="bar"><i style="width:${(n.v / maxV) * 100}%"></i></span><span>${fmtBRL(n.v)}</span></button>`).join('')}</div>
      ${manageHtml}`;
    bindCartoes(el, card, mk);
  }
  const CARD_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>';

  function bindCartoes(el, card, mk){
    const accSel = document.getElementById('newCardAcc');
    const nameIn = document.getElementById('newCardName');
    accSel.addEventListener('change', () => { nameIn.style.display = accSel.value === '__new__' ? 'block' : 'none'; });
    document.getElementById('addCardBtn').addEventListener('click', async () => {
      let acc = accSel.value;
      if (acc === '__new__'){
        acc = nameIn.value.trim();
        if (!acc){ toast('Dê um nome pro cartão'); return; }
        if (!state.accounts.some(a => a.toLowerCase() === acc.toLowerCase())){ state.accounts.push(acc); await saveAccounts(); }
      }
      if (!acc || cardByAccount(acc)) return;
      const due = Math.min(31, Math.max(1, parseInt(document.getElementById('newCardDue').value, 10) || 25));
      state.cards.push({ account: acc, dueDay: due, holder: state.viewPerson !== 'all' ? state.viewPerson : firstPersonId() });
      state.cardView = acc;
      await saveCards();
      toast('Cartão adicionado');
      renderAll();
    });
    if (card){
      document.getElementById('addCardPurchase').addEventListener('click', () => {
        openSheet(null, { paymentMethod: 'credito', account: card.account, date: dueDateFor(card, mk), owner: card.holder });
      });
    }
  }
  document.getElementById('view-cartoes').addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-card-pick]');
    if (pick){ state.cardView = pick.dataset.cardPick; renderCartoes(); return; }
    const op = e.target.closest('[data-card-open]');
    if (op){ const [acc, mk] = op.dataset.cardOpen.split('|'); openCardFatura(acc, mk); return; }
    const rm = e.target.closest('[data-card-remove]');
    if (rm){
      const ok = await choose({ title: 'Desmarcar cartão?', text: `"${rm.dataset.cardRemove}" volta a ser uma conta comum e as compras dela voltam a aparecer item por item no Extrato. Nenhum lançamento é apagado.`,
        options: [{ label: 'Desmarcar', value: true, cls: 'btn-danger' }, { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }] });
      if (!ok) return;
      state.cards = state.cards.filter(c => c.account !== rm.dataset.cardRemove);
      await saveCards(); renderAll(); return;
    }
    const delId = e.target.getAttribute('data-del');
    if (delId){ const txn = state.transactions.find(t => t.id === delId); if (txn) await deleteTxnFlow(txn); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed){ const txn = state.transactions.find(t => t.id === ed.dataset.edit); if (txn) openSheet(txn); }
  });
  document.getElementById('view-cartoes').addEventListener('change', async (e) => {
    const due = e.target.closest('[data-card-due]');
    const hold = e.target.closest('[data-card-holder]');
    if (due){ const c = cardByAccount(due.dataset.cardDue); c.dueDay = Math.min(31, Math.max(1, parseInt(due.value, 10) || 25)); }
    else if (hold){ const c = cardByAccount(hold.dataset.cardHolder); c.holder = hold.value; }
    else return;
    await saveCards(); toast('Cartão atualizado');
  });
  document.getElementById('view-resumo').addEventListener('click', (e) => {
    const op = e.target.closest('[data-card-open]');
    if (op){ const [acc, mk] = op.dataset.cardOpen.split('|'); openCardFatura(acc, mk); }
  });

  /* ---------------- tab / month controls ---------------- */
  function renderAll(){
    document.getElementById('monthLabel').textContent = monthLabel(state.currentMonth);
    renderResumo();
    renderExtrato();
    renderCartoes();
    renderProjecao();
    renderInvestimentos();
    renderMetas();
  }

  /* ---------------- diálogo de escolha genérico ---------------- */
  function choose({ title, text, options }){
    return new Promise((resolve) => {
      const dlg = document.getElementById('chooseDialog');
      const bd = document.getElementById('chooseBackdrop');
      document.getElementById('chooseTitle').textContent = title;
      document.getElementById('chooseText').textContent = text || '';
      const box = document.getElementById('chooseBtns');
      box.innerHTML = '';
      const done = (v) => { dlg.classList.remove('show'); bd.classList.remove('show'); bd.onclick = null; resolve(v); };
      options.forEach((o, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ' + (o.cls || 'btn-ghost');
        if (i === 0) b.style.marginTop = '16px';
        if (o.muted) { b.style.borderColor = 'transparent'; b.style.color = 'var(--text-muted)'; }
        b.textContent = o.label;
        b.onclick = () => done(o.value);
        box.appendChild(b);
      });
      bd.onclick = () => done(null);
      dlg.classList.add('show'); bd.classList.add('show');
    });
  }

  /* ---------------- seletor de pessoa (Todos / Pessoa 1 / Pessoa 2) ---------------- */
  function renderPersonSwitch(){
    const box = document.getElementById('personSwitch');
    if (state.viewPerson !== 'all' && !people().some(p => p.id === state.viewPerson)) state.viewPerson = 'all';
    box.style.display = multiPeople() ? '' : 'none';
    const opts = [{ id:'all', name:'Todos', color:null }, ...state.people.people];
    box.innerHTML = opts.map(p => `<button type="button" role="tab" data-person="${p.id}" class="${state.viewPerson === p.id ? 'active' : ''}" aria-selected="${state.viewPerson === p.id}">
      ${p.color ? `<span class="pdot" style="background:${p.color}"></span>` : ''}${escapeHtml(p.name)}</button>`).join('');
  }
  function setViewPerson(pid){
    state.viewPerson = pid;
    saveUi({...loadUi(), viewPerson: pid});
    renderPersonSwitch();
    renderAll();
  }
  document.getElementById('personSwitch').addEventListener('click', (e) => {
    const b = e.target.closest('[data-person]');
    if (b) setViewPerson(b.dataset.person);
  });
  document.getElementById('view-resumo').addEventListener('click', (e) => {
    const c = e.target.closest('[data-goto-person]');
    if (c) setViewPerson(c.dataset.gotoPerson);
  });

  /* ---------------- sidebar: gaveta (mobile) e recolher (desktop) ---------------- */
  const TAB_TITLES = { resumo:'Resumo', extrato:'Extrato', cartoes:'Cartões', projecao:'Projeção', investimentos:'Investimentos', metas:'Ajustes' };
  const mqMobile = window.matchMedia('(max-width:768px)');
  const mqTablet = window.matchMedia('(min-width:769px) and (max-width:1100px)');
  function openSidebar(){
    document.body.classList.add('sb-open');
    document.getElementById('menuBtn').setAttribute('aria-expanded', 'true');
  }
  function closeSidebar(){
    document.body.classList.remove('sb-open');
    const mb = document.getElementById('menuBtn');
    if (mb) mb.setAttribute('aria-expanded', 'false');
  }
  document.getElementById('menuBtn').addEventListener('click', () => {
    document.body.classList.contains('sb-open') ? closeSidebar() : openSidebar();
  });
  document.getElementById('sidebarScrim').addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.body.classList.contains('sb-open')) closeSidebar();
    else if (sheet.classList.contains('show')) closeSheet();
  });
  // gesto: arrastar a gaveta pra esquerda fecha
  (function(){
    const sb = document.getElementById('sidebar');
    let x0 = null;
    sb.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, {passive:true});
    sb.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      if (e.changedTouches[0].clientX - x0 < -60) closeSidebar();
      x0 = null;
    }, {passive:true});
  })();
  function loadUi(){ try{ return JSON.parse(localStorage.getItem(UI_KEY)) || {}; }catch(e){ return {}; } }
  function saveUi(ui){ try{ localStorage.setItem(UI_KEY, JSON.stringify(ui)); }catch(e){} }
  if (loadUi().collapsed) document.body.classList.add('sb-collapsed');
  document.getElementById('collapseBtn').addEventListener('click', () => {
    const c = document.body.classList.toggle('sb-collapsed');
    document.getElementById('collapseBtn').querySelector('.label-txt').textContent = c ? 'Expandir menu' : 'Recolher menu';
    saveUi({...loadUi(), collapsed:c});
  });
  mqMobile.addEventListener('change', (e) => { if (!e.matches) closeSidebar(); });

  function setTab(tab){
    state.activeTab = tab;
    document.querySelectorAll('.side-nav button').forEach(b => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    document.getElementById('pageTitle').textContent = TAB_TITLES[tab] || '';
    closeSidebar();
    window.scrollTo({top:0});
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById('view-' + tab).classList.add('active');
    const monthIrrelevant = (tab === 'metas' || tab === 'investimentos') || (tab === 'extrato' && state.filters.scope === 'all');
    document.querySelector('.month-nav').style.display = monthIrrelevant ? 'none' : 'flex';
    document.getElementById('fabAdd').style.display = (tab === 'investimentos') ? 'none' : 'flex';
  }

  document.querySelectorAll('.side-nav button').forEach(b => {
    b.addEventListener('click', () => setTab(b.dataset.tab));
  });

  function shiftMonth(delta){
    const d = state.currentMonth;
    state.currentMonth = new Date(d.getFullYear(), d.getMonth() + delta, 1);
    renderAll();
  }
  document.getElementById('prevMonth').addEventListener('click', () => shiftMonth(-1));
  document.getElementById('nextMonth').addEventListener('click', () => shiftMonth(1));

  /* ---------------- extrato: editar / excluir ---------------- */
  document.getElementById('view-extrato').addEventListener('click', async (e) => {
    const fo = e.target.closest('[data-card-open]');
    if (fo){
      const [acc, mk] = fo.getAttribute('data-card-open').split('|');
      openCardFatura(acc, mk);
      return;
    }
    const delId = e.target.getAttribute('data-del');
    if (delId){
      const txn = state.transactions.find(t => t.id === delId);
      if (!txn) return;
      await deleteTxnFlow(txn);
      return;
    }
    const editId = e.target.closest('[data-edit]') ? e.target.closest('[data-edit]').getAttribute('data-edit') : null;
    if (editId){
      const txn = state.transactions.find(t => t.id === editId);
      if (txn) openSheet(txn);
    }
  });

  /* ---------------- excluir: só este / este e os próximos / série inteira ---------------- */
  const seriesOf = (txn) => F.series.seriesOf(state.transactions, txn);
  async function deleteTxnFlow(txn){
    const label = `"${txn.description || txn.category}" (${fmtBRL(txn.amount)})`;
    const series = seriesOf(txn);
    let ids;
    if (!series){
      const ok = await choose({ title: 'Excluir lançamento?', text: `${label} será excluído. Essa ação não pode ser desfeita.`,
        options: [{ label: 'Excluir', value: 'one', cls: 'btn-danger' }, { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }] });
      if (!ok) return false;
      ids = new Set([txn.id]);
    } else {
      const word = series.kind === 'installment' ? 'parcelas' : 'ocorrências';
      const nextItems = series.items.filter(t => t.date >= txn.date);
      const pos = series.items.findIndex(t => t.id === txn.id) + 1;
      const choice = await choose({
        title: series.kind === 'installment' ? 'Excluir parcela' : 'Excluir lançamento recorrente',
        text: `${label} é a ${pos}ª de ${series.items.length} ${word} (${fmtDateBR(series.items[0].date)} a ${fmtDateBR(series.items[series.items.length-1].date)}). O que você quer excluir?`,
        options: [
          { label: 'Só este lançamento', value: 'one', cls: 'btn-ghost' },
          ...(nextItems.length > 1 && nextItems.length < series.items.length ? [{ label: `Este e os próximos (${nextItems.length})`, value: 'next', cls: 'btn-ghost' }] : []),
          { label: `Toda a série (${series.items.length} ${word})`, value: 'all', cls: 'btn-danger' },
          { label: 'Cancelar', value: null, cls: 'btn-ghost', muted: true }
        ]
      });
      if (!choice) return false;
      ids = new Set((choice === 'one' ? [txn] : choice === 'next' ? nextItems : series.items).map(t => t.id));
    }
    const removed = state.transactions.filter(t => ids.has(t.id));
    state.transactions = state.transactions.filter(t => !ids.has(t.id));
    await saveTxns();
    renderAll();
    undoToast(removed.length > 1 ? `${removed.length} lançamentos excluídos` : 'Lançamento excluído', async () => {
      state.transactions.push(...removed);
      await saveTxns();
      renderAll();
      toast('Exclusão desfeita');
    });
    return true;
  }
  // toast com botão "Desfazer" (5s)
  function undoToast(msg, onUndo){
    if (Date.now() < saveErrorUntil) return;
    const t = document.getElementById('toast');
    t.classList.remove('error');
    t.innerHTML = `${escapeHtml(msg)} · <button type="button" id="undoBtn" style="background:none;border:none;color:var(--accent);font-weight:600;cursor:pointer;font-family:inherit;font-size:inherit;padding:0;">Desfazer</button>`;
    t.style.pointerEvents = 'auto';
    t.classList.add('show');
    clearTimeout(toast._t);
    document.getElementById('undoBtn').onclick = () => { clearTimeout(toast._t); t.classList.remove('show'); t.style.pointerEvents = ''; onUndo(); };
    toast._t = setTimeout(() => { t.classList.remove('show'); t.style.pointerEvents = ''; }, 5000);
  }

  /* ---------------- metas: gerenciar categorias / contas ---------------- */
  document.getElementById('view-metas').addEventListener('click', async (e) => {
    const catEditBtn = e.target.closest('[data-cat-edit]');
    if (catEditBtn){
      state.editingCategoryName = catEditBtn.getAttribute('data-cat-edit');
      renderMetas();
      return;
    }
    const catEditCancel = e.target.closest('[data-cat-edit-cancel]');
    if (catEditCancel){
      state.editingCategoryName = null;
      renderMetas();
      return;
    }
    const catEditSave = e.target.closest('[data-cat-edit-save]');
    if (catEditSave){
      const orig = catEditSave.getAttribute('data-cat-edit-save');
      const row = catEditSave.closest('.manage-edit-row');
      const newName = row.querySelector('.cat-edit-name').value.trim();
      const newBucket = row.querySelector('.cat-edit-bucket').value;
      if (!newName){
        toast('Dê um nome pra categoria');
        return;
      }
      const dup = Object.keys(state.categories).some(c => c.toLowerCase() === newName.toLowerCase() && c !== orig);
      if (dup){
        toast('Já existe uma categoria com esse nome');
        return;
      }
      renameCategory(orig, newName, newBucket);
      await saveCategories();
      await saveTxns();
      state.editingCategoryName = null;
      toast('Categoria atualizada');
      renderAll();
      return;
    }
    const catDelBtn = e.target.closest('[data-cat-del]');
    if (catDelBtn){
      const name = catDelBtn.getAttribute('data-cat-del');
      const uses = categoryInUseCount(name);
      const note = uses > 0 ? ` ${uses} lançamento(s) já usam essa categoria e vão manter o nome no histórico.` : '';
      if (!confirm(`Excluir a categoria "${name}"?${note}`)) return;
      deleteCategoryByName(name);
      await saveCategories();
      toast('Categoria excluída');
      renderMetas();
      return;
    }

    const accEditBtn = e.target.closest('[data-acc-edit]');
    if (accEditBtn){
      state.editingAccountName = accEditBtn.getAttribute('data-acc-edit');
      renderMetas();
      return;
    }
    const accEditCancel = e.target.closest('[data-acc-edit-cancel]');
    if (accEditCancel){
      state.editingAccountName = null;
      renderMetas();
      return;
    }
    const accEditSave = e.target.closest('[data-acc-edit-save]');
    if (accEditSave){
      const orig = accEditSave.getAttribute('data-acc-edit-save');
      const row = accEditSave.closest('.manage-edit-row');
      const newName = row.querySelector('.acc-edit-name').value.trim();
      if (!newName){
        toast('Dê um nome pra conta');
        return;
      }
      const dup = state.accounts.some(a => a.toLowerCase() === newName.toLowerCase() && a !== orig);
      if (dup){
        toast('Já existe uma conta com esse nome');
        return;
      }
      renameAccountByName(orig, newName);
      await saveAccounts();
      await saveTxns();
      state.editingAccountName = null;
      toast('Conta atualizada');
      renderAll();
      return;
    }
    const accDelBtn = e.target.closest('[data-acc-del]');
    if (accDelBtn){
      const name = accDelBtn.getAttribute('data-acc-del');
      const uses = accountInUseCount(name);
      const note = uses > 0 ? ` ${uses} lançamento(s) já usam essa conta e vão manter o nome no histórico.` : '';
      if (!confirm(`Excluir a conta "${name}"?${note}`)) return;
      deleteAccountByName(name);
      await saveAccounts();
      toast('Conta excluída');
      renderMetas();
      return;
    }
  });

  /* ---------------- add-transaction sheet ---------------- */
  const sheet = document.getElementById('sheet');
  const backdrop = document.getElementById('backdrop');

  function populateCategorySelect(selectValue){
    const sel = document.getElementById('fCategory');
    const cats = state.formType === 'despesa' ? Object.keys(state.categories) : INCOME_CATS;
    let html = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    if (state.formType === 'despesa'){
      html += `<option value="__new__">+ Nova categoria…</option>`;
    }
    sel.innerHTML = html;
    if (selectValue) sel.value = selectValue;
    document.getElementById('catAddRow').style.display = sel.value === '__new__' ? 'block' : 'none';
  }

  function populateBucketSelect(){
    const sel = document.getElementById('fNewCatBucket');
    sel.innerHTML = BUCKETS.map(b => `<option value="${b}">${b}</option>`).join('');
  }

  document.getElementById('fCategory').addEventListener('change', (e) => {
    document.getElementById('catAddRow').style.display = e.target.value === '__new__' ? 'block' : 'none';
  });

  document.getElementById('addCatBtn').addEventListener('click', async () => {
    const name = document.getElementById('fNewCatName').value.trim();
    const bucket = document.getElementById('fNewCatBucket').value;
    if (!name){
      toast('Dê um nome pra categoria');
      return;
    }
    // não sobrescreve o orçamento de uma categoria que já existe: só a seleciona
    const existing = Object.keys(state.categories).find(c => c.toLowerCase() === name.toLowerCase());
    if (existing){
      document.getElementById('fNewCatName').value = '';
      populateCategorySelect(existing);
      toast(`"${existing}" já existe e foi selecionada`);
      return;
    }
    state.categories[name] = bucket;
    await saveCategories();
    document.getElementById('fNewCatName').value = '';
    populateCategorySelect(name);
    toast('Categoria criada');
  });

  function populateAccountSelect(selectValue){
    const sel = document.getElementById('fAccount');
    let html = `<option value="">— Nenhuma —</option>`;
    html += state.accounts.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
    html += `<option value="__new__">+ Nova conta…</option>`;
    sel.innerHTML = html;
    sel.value = (selectValue && state.accounts.includes(selectValue)) ? selectValue : (selectValue === '__new__' ? '__new__' : '');
    document.getElementById('accAddRow').style.display = sel.value === '__new__' ? 'block' : 'none';
  }

  document.getElementById('fAccount').addEventListener('change', (e) => {
    document.getElementById('accAddRow').style.display = e.target.value === '__new__' ? 'block' : 'none';
    // escolheu um cartão numa compra nova: já sugere crédito + vencimento da próxima fatura
    const card = cardByAccount(e.target.value);
    if (card && !state.editingId && state.formType === 'despesa'){
      if (state.paymentMethod !== 'credito'){
        state.paymentMethod = 'credito';
        document.querySelectorAll('.pay-btn').forEach(b => b.classList.toggle('active', b.dataset.pay === 'credito'));
      }
      const cur = document.getElementById('fDate').value || todayISO();
      let mk = cur.slice(0,7);
      if (Number(cur.slice(8,10)) > (card.dueDay || 25)) mk = monthKey(new Date(Number(mk.slice(0,4)), Number(mk.slice(5,7)), 1));
      document.getElementById('fDate').value = dueDateFor(card, mk);
      renderFreq();
    }
  });

  document.getElementById('addAccBtn').addEventListener('click', async () => {
    const name = document.getElementById('fNewAccName').value.trim();
    if (!name){
      toast('Dê um nome pra conta');
      return;
    }
    const dup = state.accounts.some(a => a.toLowerCase() === name.toLowerCase());
    if (!dup){
      state.accounts.push(name);
      await saveAccounts();
    }
    document.getElementById('fNewAccName').value = '';
    populateAccountSelect(name);
    toast(dup ? 'Conta selecionada' : 'Conta criada');
  });

  function renderOwnerToggle(){
    const isDespesa = state.formType === 'despesa';
    document.getElementById('ownerField').style.display = multiPeople() ? 'block' : 'none';
    if (!multiPeople()) state.formOwner = firstPersonId();
    if (!isDespesa && state.formOwner === 'shared') state.formOwner = firstPersonId();
    if (state.formOwner !== 'shared' && !people().some(p => p.id === state.formOwner)) state.formOwner = firstPersonId();
    const opts = people().map(p => ({ id: p.id, label: p.name, color: p.color }));
    if (isDespesa && multiPeople()) opts.push({ id: 'shared', label: 'Dividido', color: 'var(--shared)' });
    document.getElementById('ownerLabel').textContent = isDespesa ? 'Quem paga' : 'De quem é a receita';
    document.getElementById('ownerToggle').innerHTML = opts.map(o => {
      const on = state.formOwner === o.id;
      return `<button type="button" data-owner="${o.id}" class="${on ? 'active' : ''}" style="${on ? 'color:' + o.color : ''}">${escapeHtml(o.label)}</button>`;
    }).join('');
    const shared = state.formOwner === 'shared';
    document.getElementById('splitExtra').style.display = shared ? 'block' : 'none';
    if (shared) renderSplitRows();
  }
  function renderSplitRows(){
    const sp = state.formSplits;
    people().forEach(p => { if (!(p.id in sp)) sp[p.id] = 0; });
    document.getElementById('splitRows').innerHTML = people().map(p => `
      <div class="split-row">
        <span class="pdot" style="background:${p.color}"></span>
        <span class="sn">${escapeHtml(p.name)}</span>
        <input type="number" min="0" max="100" step="1" inputmode="numeric" data-split-pid="${p.id}" value="${sp[p.id] || 0}">
        <span class="sv" data-split-val="${p.id}"></span>
      </div>`).join('');
    updateSplitPreview();
  }
  function updateSplitPreview(){
    if (state.formOwner !== 'shared') return;
    const amt = parseDecimal(document.getElementById('fAmount').value) || 0;
    let sum = 0;
    people().forEach(p => {
      const v = Number(state.formSplits[p.id]) || 0; sum += v;
      const el = document.querySelector(`[data-split-val="${p.id}"]`);
      if (el) el.textContent = amt ? fmtBRL(amt * v / 100) : '';
    });
    const foot = document.getElementById('splitFoot');
    foot.classList.toggle('warn', Math.round(sum) !== 100);
    foot.innerHTML = `<span>Total: ${Math.round(sum * 100) / 100}%${Math.round(sum) !== 100 ? ' — precisa somar 100%' : ''}</span><button type="button" id="splitEqualBtn">Dividir igualmente</button>`;
    document.getElementById('splitEqualBtn').onclick = () => { state.formSplits = equalSplits(); renderSplitRows(); };
  }
  document.getElementById('splitRows').addEventListener('input', (e) => {
    const inp = e.target.closest('[data-split-pid]');
    if (!inp) return;
    state.formSplits[inp.dataset.splitPid] = Math.max(0, Math.min(100, Number(inp.value) || 0));
    updateSplitPreview();
  });
  document.getElementById('ownerToggle').addEventListener('click', (e) => {
    const b = e.target.closest('[data-owner]');
    if (!b) return;
    state.formOwner = b.dataset.owner;
    renderOwnerToggle();
  });
  document.getElementById('fAmount').addEventListener('input', updateSplitPreview);

  function setFormType(type){
    state.formType = type;
    document.getElementById('typeExpenseBtn').classList.toggle('active', type === 'despesa');
    document.getElementById('typeIncomeBtn').classList.toggle('active', type === 'receita');
    document.getElementById('essentialRow').style.display = type === 'despesa' ? 'flex' : 'none';
    document.getElementById('investmentRow').style.display = type === 'despesa' ? 'flex' : 'none';
    document.getElementById('investmentHint').style.display = type === 'despesa' ? 'block' : 'none';
    document.getElementById('payMethodField').style.display = type === 'despesa' ? 'block' : 'none';
    if (type !== 'despesa') document.getElementById('catAddRow').style.display = 'none';
    populateCategorySelect();
    renderOwnerToggle();
    renderFreq();
  }

  document.getElementById('typeExpenseBtn').addEventListener('click', () => setFormType('despesa'));
  document.getElementById('typeIncomeBtn').addEventListener('click', () => setFormType('receita'));

  document.querySelectorAll('.pay-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.paymentMethod = btn.dataset.pay;
      document.querySelectorAll('.pay-btn').forEach(b => b.classList.toggle('active', b === btn));
      renderFreq();
    });
  });

  const essSwitch = document.getElementById('fEssential');
  essSwitch.addEventListener('click', () => essSwitch.classList.toggle('on'));

  const investSwitch = document.getElementById('fInvestment');
  investSwitch.addEventListener('click', () => investSwitch.classList.toggle('on'));

  /* ---------------- repetição: única / parcelada (cartão) / recorrente ----------------
     • Única: um lançamento só (no crédito, "À vista").
     • Parcelada: só no Crédito. Cria as parcelas (n/N) mês a mês; dá pra começar no meio (ex.: 3 de 9).
     • Recorrente: qualquer forma de pagamento (PIX, débito/débito automático, crédito tipo assinatura)
       e também receitas. Cria uma série mensal "↻". */
  function freqOptions(){
    if (state.formType === 'receita') return [{v:'single', l:'Única'}, {v:'recurring', l:'Recorrente'}];
    if (state.paymentMethod === 'credito') return [{v:'single', l:'À vista'}, {v:'installment', l:'Parcelada'}, {v:'recurring', l:'Recorrente'}];
    return [{v:'single', l:'Única'}, {v:'recurring', l:'Recorrente'}];
  }
  function renderFreq(){
    const editing = !!state.editingId;
    document.getElementById('freqField').style.display = editing ? 'none' : 'block';
    const opts = freqOptions();
    if (!opts.some(o => o.v === state.formFreq)) state.formFreq = 'single';
    document.getElementById('freqToggle').innerHTML = opts.map(o =>
      `<button type="button" data-freq="${o.v}" class="${state.formFreq === o.v ? 'active' : ''}">${o.l}</button>`).join('');
    const f = editing ? 'single' : state.formFreq;
    document.getElementById('creditExtra').style.display = f === 'installment' ? 'block' : 'none';
    document.getElementById('recurringExtra').style.display = f === 'recurring' ? 'block' : 'none';
    const isCredit = state.formType === 'despesa' && state.paymentMethod === 'credito';
    document.getElementById('fDateLabel').textContent =
      f === 'installment' ? 'Vencimento da fatura' : (f === 'recurring' ? (isCredit ? '1ª fatura' : '1ª ocorrência') : (isCredit ? 'Vencimento da fatura' : 'Data'));
    const pm = PAY_LABELS[state.paymentMethod] || '';
    document.getElementById('recurringHint').textContent = state.formType === 'receita'
      ? 'Lançamos essa receita todo mês, no mesmo dia, a partir da data acima.'
      : `Despesa fixa mensal${pm ? ' no ' + pm.toLowerCase() : ''} (ex.: débito automático, assinatura, mensalidade). Lançamos todo mês, no mesmo dia, a partir da data acima.`;
    updateFreqPreview();
  }
  function updateFreqPreview(){
    const date = document.getElementById('fDate').value || todayISO();
    const amt = parseDecimal(document.getElementById('fAmount').value) || 0;
    const total = Math.max(1, parseInt(document.getElementById('fInstallments').value, 10) || 1);
    const start = Math.min(total, Math.max(1, parseInt(document.getElementById('fInstStart').value, 10) || 1));
    const n = total - start + 1;
    document.getElementById('instPreview').textContent =
      `Serão criadas ${n} parcela(s): ${start}/${total} em ${fmtDateBR(date)} até ${total}/${total} em ${fmtDateBR(addMonths(date, n - 1))}` + (amt ? ` · total restante ${fmtBRL(amt * n)}` : '');
    const m = Math.max(1, parseInt(document.getElementById('fRecurringMonths').value, 10) || 1);
    document.getElementById('recPreview').textContent =
      `De ${fmtDateBR(date)} até ${fmtDateBR(addMonths(date, m - 1))} (${m} meses)` + (amt ? ` · ${fmtBRL(amt * m)} no período` : '');
  }
  document.getElementById('freqToggle').addEventListener('click', (e) => {
    const b = e.target.closest('[data-freq]');
    if (!b) return;
    state.formFreq = b.dataset.freq;
    if (state.formFreq === 'installment' && (parseInt(document.getElementById('fInstallments').value, 10) || 1) < 2) document.getElementById('fInstallments').value = 2;
    renderFreq();
  });
  ['fInstallments', 'fInstStart', 'fRecurringMonths', 'fDate', 'fAmount'].forEach(id =>
    document.getElementById(id).addEventListener('input', updateFreqPreview));

  function openSheet(txn, preset){
    state.editingId = txn ? txn.id : null;
    document.getElementById('sheetTitle').textContent = txn ? 'Editar lançamento' : 'Novo lançamento';
    document.getElementById('saveBtn').textContent = txn ? 'Salvar alterações' : 'Salvar lançamento';
    document.getElementById('sheetDelBtn').style.display = txn ? 'block' : 'none';

    document.getElementById('fAmount').value = txn ? txn.amount : '';
    document.getElementById('fDesc').value = txn ? (txn.description || '') : '';
    document.getElementById('fDate').value = txn ? txn.date : todayISO();
    document.getElementById('fInstallments').value = 2;
    document.getElementById('fInstStart').value = 1;
    document.getElementById('fRecurringMonths').value = 12;
    state.formFreq = 'single';
    document.getElementById('creditExtra').style.display = 'none';
    document.getElementById('catAddRow').style.display = 'none';
    document.getElementById('accAddRow').style.display = 'none';
    document.getElementById('fNewAccName').value = '';
    document.getElementById('recurringExtra').style.display = 'none';
    document.getElementById('fDateLabel').textContent = 'Data';
    populateAccountSelect(txn ? (txn.account || '') : ((preset && preset.account) || ''));
    if (!txn && preset && preset.date) document.getElementById('fDate').value = preset.date;

    if (txn && txn.essential){ essSwitch.classList.add('on'); } else if (txn){ essSwitch.classList.remove('on'); } else { essSwitch.classList.add('on'); }
    if (txn && txn.investment){ investSwitch.classList.add('on'); } else { investSwitch.classList.remove('on'); }

    state.formOwner = txn ? ownerOf(txn) : (state.viewPerson !== 'all' ? state.viewPerson : firstPersonId());
    state.formSplits = txn && ownerOf(txn) === 'shared' ? { ...splitsOf(txn) } : equalSplits();
    state.paymentMethod = txn ? (txn.paymentMethod || 'pix') : ((preset && preset.paymentMethod) || 'pix');
    if (!txn && preset && preset.owner) state.formOwner = preset.owner;
    document.querySelectorAll('.pay-btn').forEach(b => b.classList.toggle('active', b.dataset.pay === state.paymentMethod));
    populateBucketSelect();
    setFormType(txn ? txn.type : 'despesa');
    if (txn) populateCategorySelect(txn.category);

    backdrop.classList.add('show');
    sheet.classList.add('show');
  }
  function closeSheet(){
    backdrop.classList.remove('show');
    sheet.classList.remove('show');
    state.editingId = null;
  }

  document.getElementById('fabAdd').addEventListener('click', () => openSheet());
  document.getElementById('sideAdd').addEventListener('click', () => { closeSidebar(); openSheet(); });
  document.getElementById('cancelBtn').addEventListener('click', closeSheet);
  document.getElementById('sheetDelBtn').addEventListener('click', async () => {
    const txn = state.transactions.find(t => t.id === state.editingId);
    if (!txn) return;
    if (await deleteTxnFlow(txn)) closeSheet();
  });
  backdrop.addEventListener('click', closeSheet);

  /* ---------------- escolha: só este / recorrência inteira ---------------- */
  function askRecurringScope(txn, kind, items){
    const word = kind === 'installment' ? 'parcelas' : 'ocorrências';
    const pos = txn[kind].index;
    const nextN = items.filter(t => t.date >= txn.date).length;
    return choose({
      title: kind === 'installment' ? 'Editar compra parcelada' : 'Editar lançamento recorrente',
      text: `Este é ${kind === 'installment' ? 'a parcela' : 'a ocorrência'} ${pos} de ${txn[kind].total} (${items.length} ${word} no app). Aplicar as alterações em quê?`,
      options: [
        { label: 'Só este lançamento', value: 'one', cls: 'btn-ghost' },
        ...(nextN > 1 && nextN < items.length ? [{ label: `Este e os próximos (${nextN})`, value: 'next', cls: 'btn-ghost' }] : []),
        { label: `Toda a série (${items.length})`, value: 'all', cls: 'btn-primary' },
        { label: 'Voltar', value: null, cls: 'btn-ghost', muted: true }
      ]
    });
  }

  document.getElementById('saveBtn').addEventListener('click', async () => {
    const amount = parseDecimal(document.getElementById('fAmount').value);
    const date = document.getElementById('fDate').value || todayISO();
    const description = document.getElementById('fDesc').value.trim();
    const category = document.getElementById('fCategory').value;
    const account = document.getElementById('fAccount').value;
    const essential = essSwitch.classList.contains('on');
    const isInvestment = investSwitch.classList.contains('on');

    if (!amount || amount <= 0){
      toast('Informe um valor válido');
      return;
    }
    if (category === '__new__'){
      toast('Preencha e adicione a categoria nova primeiro');
      return;
    }
    if (account === '__new__'){
      toast('Preencha e adicione a conta nova primeiro');
      return;
    }

    const isDespesa = state.formType === 'despesa';
    const owner = (!isDespesa && state.formOwner === 'shared') ? firstPersonId() : state.formOwner;
    let splits = null;
    if (owner === 'shared'){
      splits = {};
      people().forEach(p => { const v = Number(state.formSplits[p.id]) || 0; if (v > 0) splits[p.id] = v; });
      const sum = Object.values(splits).reduce((a, b) => a + b, 0);
      if (Math.round(sum * 100) !== 10000){ toast('A divisão precisa somar 100%'); return; }
    }
    const splitPct = null;
    const bucket = isDespesa ? (state.categories[category] || 'CONFORTO') : null;
    const paymentMethod = isDespesa ? state.paymentMethod : null;

    if (state.editingId){
      const idx = state.transactions.findIndex(t => t.id === state.editingId);
      if (idx === -1){
        toast('Lançamento não encontrado');
        closeSheet();
        return;
      }
      const original = state.transactions[idx];
      const sharedFields = {
        type: state.formType,
        amount, description, category, bucket, account,
        paymentMethod, owner, splits, splitPct,
        essential: isDespesa ? essential : false,
        investment: isDespesa ? isInvestment : false
      };

      // lançamento recorrente: pergunta se vale só para este ou para a recorrência inteira
      let scope = 'one';
      const { kind: gk, items } = F.series.editGroupOf(state.transactions, original);
      let groupSize = items.length;
      if (groupSize > 1){
        scope = await askRecurringScope(original, gk, items);
        if (!scope) return; // voltou: mantém o formulário aberto
      }

      if (scope === 'all' || scope === 'next'){
        const res = F.series.applySeriesEdit(state.transactions, original, gk, items, scope, date, sharedFields);
        state.transactions = res.transactions;
        groupSize = res.count;
      } else {
        state.transactions[idx] = { ...original, ...sharedFields, date };
      }
      await saveTxns();
      closeSheet();
      toast(scope !== 'one' ? `${groupSize} lançamentos atualizados` : 'Alterações salvas');
      const entryMonth = date.slice(0,7);
      if (entryMonth !== monthKey(state.currentMonth)){
        const [y,m] = entryMonth.split('-').map(Number);
        state.currentMonth = new Date(y, m-1, 1);
      }
      renderAll();
      return;
    }

    const freq = freqOptions().some(o => o.v === state.formFreq) ? state.formFreq : 'single';
    const intField = (id) => parseInt(document.getElementById(id).value, 10);
    const newTxns = F.series.buildEntries({
      type: state.formType,
      amount, description, category, bucket, account,
      paymentMethod, owner, splits, splitPct,
      essential: isDespesa ? essential : false,
      investment: isDespesa ? isInvestment : false
    }, {
      date, freq,
      installments: intField('fInstallments'),
      instStart: intField('fInstStart'),
      recurringMonths: intField('fRecurringMonths')
    });
    const occurrences = newTxns.length;
    state.transactions.push(...newTxns);
    await saveTxns();
    closeSheet();
    toast(occurrences > 1 ? `${occurrences} lançamentos criados` : 'Lançamento salvo');

    // jump to the month of the first entry if different from current view
    const entryMonth = date.slice(0,7);
    if (entryMonth !== monthKey(state.currentMonth)){
      const [y,m] = entryMonth.split('-').map(Number);
      state.currentMonth = new Date(y, m-1, 1);
    }
    renderAll();
  });

  /* ---------------- init ---------------- */
  (async function init(){
    await loadAll();
    const ui = loadUi();
    if (ui.viewPerson && (ui.viewPerson === 'all' || state.people.people.some(p => p.id === ui.viewPerson))) state.viewPerson = ui.viewPerson;
    renderPersonSwitch();
    renderAll();
    setTab(state.activeTab);
    requestPersistentStorage();
    watchOtherTabs();
  })();

  /* ---------------- armazenamento persistente ----------------
     Pede ao navegador para não apagar os dados do Fluxo por falta de espaço ou
     limpeza automática. O navegador pode recusar; nada muda para o usuário. */
  async function requestPersistentStorage(){
    try{
      if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())){
        await navigator.storage.persist();
      }
    }catch(e){ /* não suportado */ }
  }

  /* ---------------- várias abas abertas ----------------
     Cada aba guarda uma cópia dos dados na memória e regrava a coleção inteira ao salvar.
     Quando outra aba salva, recarregamos daqui para não sobrescrever o que ela fez. */
  function watchOtherTabs(){
    let reloadTimer = null, warned = false;
    const warnOnce = () => {
      if (warned) return;
      warned = true;
      toast('O Fluxo está aberto em outra aba. Mantemos as duas em dia.');
    };
    window.addEventListener('storage', (e) => {
      if (!e.key || !e.key.startsWith(DB_PREFIX) || e.key === UI_KEY) return;
      clearTimeout(reloadTimer);
      // várias chaves mudam juntas numa importação: recarrega uma vez só
      reloadTimer = setTimeout(async () => {
        await loadAll();
        renderPersonSwitch();
        renderAll();
        if (state.editingId && !state.transactions.some(t => t.id === state.editingId)){
          closeSheet();
          toast('Este lançamento foi excluído em outra aba');
        } else {
          toast('Dados atualizados com as alterações da outra aba');
        }
        warned = true;
      }, 150);
    });
    try{
      const bc = new BroadcastChannel('fluxo-tabs');
      bc.onmessage = (ev) => {
        if (ev.data === 'hello') bc.postMessage('here');
        if (ev.data === 'hello' || ev.data === 'here') warnOnce();
      };
      bc.postMessage('hello');
    }catch(e){ /* BroadcastChannel indisponível: o evento storage ainda sincroniza */ }
  }

})();

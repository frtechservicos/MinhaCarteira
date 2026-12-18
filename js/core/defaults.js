/* Fluxo · constantes e valores padrão
   Chaves do localStorage, orçamentos, categorias e contas iniciais. */
(function (Fluxo) {
  "use strict";

  // Base de dados limpa: novo "namespace" (v2). Os dados da versão antiga
  // continuam salvos nas chaves 'fluxo_*' do navegador e podem ser trazidos
  // via Exportar (no arquivo antigo) → Importar (aqui).
  const DB_PREFIX = 'fluxo_v2_';
  const KEYS = {
    transactions: DB_PREFIX + 'transactions',
    targets: DB_PREFIX + 'budget_targets',
    categories: DB_PREFIX + 'categories',
    accounts: DB_PREFIX + 'accounts',
    investments: DB_PREFIX + 'investments',
    ui: DB_PREFIX + 'ui',
    people: DB_PREFIX + 'people',
    cards: DB_PREFIX + 'cards'
  };

  const PERSON_COLORS = ['#6FA3D8', '#D08AB8', '#7FBF8E', '#E0A458', '#A792E0', '#E07A7A', '#5FC4C4', '#C9B458'];
  const DEFAULT_PEOPLE = { people: [ { id: 'p1', name: 'Pessoa 1', color: PERSON_COLORS[0] } ] };

  const DEFAULT_TARGETS = {
    'FIXA': 40, 'LAZER': 10, 'PRAZERES': 10, 'CONFORTO': 5,
    'METAS': 5, 'EDUCAÇÃO': 5, 'LIBERDADE FINANCEIRA': 25
  };
  const BUCKETS = Object.keys(DEFAULT_TARGETS);
  // orçamento usado quando a categoria não tem um
  const FALLBACK_BUCKET = 'CONFORTO';
  const INCOME_CATS = ['Fixa', 'Variável', 'Vale/Benefícios'];

  // Categoria -> orçamento (bucket) — lista inicial genérica, editável em Ajustes
  const DEFAULT_CATEGORIES = {
    'Aluguel': 'FIXA',
    'Moradia': 'FIXA',
    'Energia': 'FIXA',
    'Gás': 'FIXA',
    'Saúde': 'FIXA',
    'Cartão de Crédito': 'CONFORTO',
    'Casa': 'CONFORTO',
    'Diversos': 'CONFORTO',
    'Entretenimento': 'CONFORTO',
    'Educação': 'EDUCAÇÃO'
  };
  const PAY_LABELS = { pix: 'PIX', debito: 'Débito', credito: 'Crédito' };

  // Contas usadas para marcar de onde saiu/entrou o dinheiro
  const DEFAULT_ACCOUNTS = ['Conta corrente', 'Cartão de crédito', 'Dinheiro'];

  // Investimentos: categorias e janelas de tempo pra oscilação em %
  const INVESTMENT_CATEGORIES = ['Renda Fixa', 'Renda Variável', 'Reserva de Emergência'];
  const OSC_PERIODS = [
    { key: 'dia', label: 'Dia' },
    { key: 'semana', label: 'Semana' },
    { key: 'mes', label: 'Mês' },
    { key: 'trimestre', label: 'Trimestre' },
    { key: 'semestre', label: 'Semestre' },
    { key: 'ano', label: 'Ano' },
    { key: 'inicio', label: 'Início' }
  ];

  // Vencimento padrão de um cartão sem dia informado
  const DEFAULT_DUE_DAY = 25;

  Fluxo.defaults = {
    DB_PREFIX, KEYS, PERSON_COLORS, DEFAULT_PEOPLE, DEFAULT_TARGETS, BUCKETS, FALLBACK_BUCKET,
    INCOME_CATS, DEFAULT_CATEGORIES, PAY_LABELS, DEFAULT_ACCOUNTS, INVESTMENT_CATEGORIES, OSC_PERIODS,
    DEFAULT_DUE_DAY
  };
})(globalThis.Fluxo = globalThis.Fluxo || {});

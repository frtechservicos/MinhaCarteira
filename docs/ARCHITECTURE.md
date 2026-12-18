# Arquitetura

Última revisão: 2026-12-18 (etapa 2: módulos e testes).

## Visão geral (atual)

O Fluxo é uma aplicação web estática, servida pelo GitHub Pages, sem backend e sem etapa de build. O navegador baixa os arquivos como estão no repositório.

| Camada | Implementação | Onde |
| --- | --- | --- |
| Hospedagem | GitHub Pages, branch `main`, raiz do repositório | repositório |
| Marcação | Casca fixa: sidebar, topbar, seis seções `view-*` preenchidas por JS, formulário de lançamento (sheet) e dois diálogos | `index.html` |
| Estilo | Variáveis (`--bg`, `--surface`, `--accent`…) e media queries para celular (≤768 px), tablet (769–1100 px) e desktop | `css/app.css` |
| Regras de negócio | Funções puras, sem DOM, agrupadas por assunto em `window.Fluxo` | `js/core/*.js` |
| Interface | Uma IIFE com `"use strict"`, estado global `state`, renderização por `innerHTML` com template strings e eventos delegados por atributos `data-*` | `js/app.js` |
| Persistência | Adaptador assíncrono: usa `window.storage` (só existe dentro de Artifacts do Claude) ou `localStorage` | `js/core/storage.js` |
| Dependências | Google Fonts (Fraunces e IBM Plex Sans). Nenhuma biblioteca JavaScript no app | `index.html` |
| Testes | `node --test` (regras) e Playwright (comparação de telas). Só para desenvolvimento, não são carregados pelo app | `tests/`, `package.json` |

### Arquivos

```
index.html            marcação + <link> do CSS + <script> de cada módulo, nesta ordem
css/app.css           todo o estilo
js/core/defaults.js   chaves do localStorage, orçamentos, categorias, contas e cores padrão
js/core/dates.js      datas locais AAAA-MM-DD: addMonths, addDays, monthKey, monthLabel…
js/core/format.js     fmtBRL, parseDecimal, escapeHtml, validadores de id e cor, norm, uid
js/core/people.js     dono, divisão (splits, splitPct antigo), parte de cada pessoa, remoção de pessoa
js/core/finance.js    totais do mês, cartões e faturas, vencimento, projeção, totais e faturas do extrato
js/core/filters.js    filtros do Extrato
js/core/series.js     criação de parcelas e recorrências, série de um lançamento, edição em série
js/core/catalog.js    categorias e contas: uso, renomear, excluir, contas que faltam na lista
js/core/investments.js valor atual e oscilação por período
js/core/backup.js     formato do Exportar (version 2), nome do arquivo, validação da importação
js/core/storage.js    adaptador window.storage / localStorage e aviso de falha ao gravar
js/app.js             telas, formulário, diálogos, eventos e init()
```

Os módulos são scripts comuns (não `type="module"`): cada um registra suas funções em `window.Fluxo.<assunto>`. Assim o app continua abrindo direto do arquivo (`file://`) e no GitHub Pages sem build, e os testes carregam os mesmos arquivos no Node. Motivo em [DECISIONS.md](DECISIONS.md) (D-005).

As funções de `js/core/` recebem os dados por parâmetro. A maioria recebe `data`, um objeto com o formato do estado e do backup (`{ transactions, people: { people }, cards, categories }`), e `pid`, a pessoa vista (`'all'` = todas). Em `js/app.js`, funções curtas com os nomes antigos (`monthTotals(mk)`, `shareOf(t, pid)`, `faturaItems(acc, mk)`…) passam o estado atual e a pessoa selecionada.

### Ciclo de execução

1. `init()` chama `loadAll()`, que lê as chaves `fluxo_v2_*` e monta `state`.
2. `renderAll()` redesenha as seis abas (Resumo, Extrato, Cartões, Projeção, Investimentos, Ajustes).
3. Cada ação altera `state`, chama o `save*()` da coleção (que regrava a coleção inteira) e `renderAll()`.
4. `watchOtherTabs()` escuta o evento `storage`. Quando outra aba grava, os dados são recarregados para evitar sobrescrita.

### Cache

O GitHub Pages manda o navegador guardar os arquivos por cerca de 10 minutos. Para que uma publicação não misture `index.html` novo com CSS ou JS antigos, cada `<link>` e `<script>` do `index.html` tem `?v=AAAAMMDD`. **Ao mudar qualquer arquivo de `css/` ou `js/`, atualize esse número em todas as linhas do `index.html`.**

### Testes

| Comando | O que faz |
| --- | --- |
| `npm test` | Testes das regras de negócio (`tests/unit/`), com `node --test`. Não precisa instalar nada |
| `npm install` e `npm run test:regression` | Abre a versão de referência (padrão: `origin/main`) e a atual no Chromium, carrega o backup sintético e executa o mesmo roteiro nas duas: 24 meses × 4 visões de pessoa, todas as abas, filtros, cartões, investimentos, criação, edição e exclusão de lançamentos, Ajustes, importação, exportação e restauração. Compara o HTML de cada passo, o `localStorage`, os avisos e os arquivos baixados. Qualquer diferença falha |
| `npm run fixture` | Regera `tests/fixtures/synthetic-backup.json` (dados inventados, sempre iguais) |

O backup sintético nunca deve ser trocado por dados reais. O GitHub Actions (`.github/workflows/testes.yml`) roda os testes em todo pull request e em todo push na `main`. A regressão roda só em pull requests, comparando com a branch de destino. Quando uma mudança altera a tela de propósito, a regressão aponta a diferença, que deve ser conferida e explicada no pull request.

## Limitações conhecidas

- Dados presos ao navegador de um aparelho. Não há conta, login nem sincronização.
- O Safari apaga o `localStorage` de sites sem visita por 7 dias de uso do navegador. Apps adicionados à Tela de Início não são afetados.
- Todo site em `frtechservicos.github.io` compartilha a mesma origem e, portanto, o mesmo `localStorage`.
- `js/app.js` ainda concentra todas as telas (cerca de 2.200 linhas). A importação (mesclar ou substituir) e os formulários de Ajustes ainda têm regra misturada com tela.
- Sem `manifest.json` nem service worker: não abre offline.

## Arquitetura alvo

Offline-first com banco central. O app continua estático no GitHub Pages. Cada aparelho mantém uma cópia local (IndexedDB) e uma fila de alterações. O Supabase (Auth + PostgreSQL com RLS) é a fonte central, e um backup diário fica fora do Supabase.

```
Celular / Computador (PWA)            Supabase
  ├─ app (GitHub Pages)                 ├─ Auth: login, cadastro, recuperação de senha
  ├─ IndexedDB (cópia local)  ⇄ sync ⇄  ├─ PostgreSQL + RLS (dados por usuário)
  └─ fila de alterações                 └─ snapshots (backup no app)
                                        GitHub Actions: pg_dump diário → local privado
```

Detalhes do modelo em [DATABASE.md](DATABASE.md). As etapas estão em [ROADMAP.md](ROADMAP.md) e os motivos em [DECISIONS.md](DECISIONS.md).

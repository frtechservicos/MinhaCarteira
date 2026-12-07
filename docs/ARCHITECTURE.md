# Arquitetura

Última revisão: 2026-12-07.

## Visão geral (atual)

O Fluxo é uma aplicação web estática de página única, servida pelo GitHub Pages, sem backend.

| Camada | Implementação | Onde |
| --- | --- | --- |
| Hospedagem | GitHub Pages, branch padrão, `index.html` na raiz | repositório |
| Estilo | CSS no `<style>` com variáveis (`--bg`, `--surface`, `--accent`…) e media queries para celular (≤768 px), tablet (769–1100 px) e desktop | início do `index.html` |
| Marcação | Casca fixa: sidebar, topbar, seis seções `view-*` preenchidas por JS, formulário de lançamento (sheet) e dois diálogos | `<body>` |
| Lógica | Uma IIFE com `"use strict"`, estado global `state`, renderização por `innerHTML` com template strings e eventos delegados por atributos `data-*` | `<script>` |
| Persistência | Adaptador `Storage` assíncrono: usa `window.storage` (só existe dentro de Artifacts do Claude) ou `localStorage` | `Storage` |
| Dependências | Google Fonts (Fraunces e IBM Plex Sans). Nenhuma biblioteca JavaScript | `<head>` |

### Ciclo de execução

1. `init()` chama `loadAll()`, que lê 7 chaves `fluxo_v2_*` e monta `state`.
2. `renderAll()` redesenha as seis abas (Resumo, Extrato, Cartões, Projeção, Investimentos, Ajustes).
3. Cada ação altera `state`, chama o `save*()` da coleção (que regrava a coleção inteira) e `renderAll()`.
4. `watchOtherTabs()` escuta o evento `storage`. Quando outra aba grava, os dados são recarregados para evitar sobrescrita.

### Módulos lógicos (dentro do `index.html`)

| Bloco | Funções principais |
| --- | --- |
| Pessoas e divisão | `ownerOf`, `splitsOf`, `shareOf`, `equalSplits`, `removePersonFlow` |
| Totais do mês | `txnsForMonth`, `monthTotals` |
| Cartões | `cardByAccount`, `isCardTxn`, `faturaItems`, `dueDateFor`, `renderCartoes` |
| Datas | `todayISO`, `addMonths`, `addDays`, `monthKey`, `firstOfMonth` |
| Investimentos | `positionOscillation`, `groupOscillation`, `valueAsOf` |
| Formulário | `openSheet`, `renderFreq`, salvar (único, parcelado, recorrente), `askRecurringScope` |
| Séries | `seriesOf`, `deleteTxnFlow`, `undoToast` |
| Dados | `loadAll`, `save*`, `downloadBackup`, `validateBackup`, importação |
| Segurança de saída | `escapeHtml`, `isSafeColor`, `isSafeId`, `normalizePeople` |

## Limitações conhecidas

- Dados presos ao navegador de um aparelho. Não há conta, login nem sincronização.
- O Safari apaga o `localStorage` de sites sem visita por 7 dias de uso do navegador. Apps adicionados à Tela de Início não são afetados.
- Todo site em `frtechservicos.github.io` compartilha a mesma origem e, portanto, o mesmo `localStorage`.
- Arquivo único de cerca de 190 KB, sem testes automatizados no repositório.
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

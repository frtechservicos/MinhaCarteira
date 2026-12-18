# Dados

Última revisão: 2026-12-18.

## Formato atual (navegador)

Oito chaves no `localStorage`, cada uma com um JSON regravado inteiro a cada alteração.

| Chave | Conteúdo | Formato |
| --- | --- | --- |
| `fluxo_v2_transactions` | Lançamentos | array (abaixo) |
| `fluxo_v2_people` | Pessoas | `{ people: [{ id, name, color }] }` |
| `fluxo_v2_cards` | Cartões | `[{ account, dueDay, holder }]` |
| `fluxo_v2_categories` | Categoria → orçamento | `{ "Aluguel": "FIXA", … }` |
| `fluxo_v2_accounts` | Contas | `["Conta corrente", …]` |
| `fluxo_v2_budget_targets` | Meta % por orçamento | `{ "FIXA": 40, … }` |
| `fluxo_v2_investments` | Posições | `[{ id, name, category, history: [{ date, value }], createdAt }]` |
| `fluxo_v2_ui` | Preferências de tela | `{ collapsed, viewPerson }` |

As chaves e os valores padrão estão em `js/core/defaults.js`. A leitura e a gravação passam por `js/core/storage.js`.

Versões até 01/10/2026 usavam chaves `fluxo_*` sem `v2`. A versão atual não as lê. Os dados antigos só entram por Exportar (no arquivo antigo) e Importar.

### Lançamento

| Campo | Tipo | Regra |
| --- | --- | --- |
| `id` | string | UUID (`crypto.randomUUID`) |
| `type` | `despesa` \| `receita` | |
| `amount` | número | > 0, em reais (ponto flutuante) |
| `date` | `AAAA-MM-DD` | define o mês. No cartão, é o vencimento da fatura |
| `description` | string | parcelas recebem o sufixo `(i/N)` |
| `category` | string | nome da categoria (não é id) |
| `bucket` | string \| null | orçamento da categoria no momento do lançamento |
| `account` | string | nome da conta (não é id) |
| `paymentMethod` | `pix` \| `debito` \| `credito` \| null | null em receitas |
| `owner` | id da pessoa \| `shared` | ausente = primeira pessoa |
| `splits` | `{ idPessoa: % }` \| null | soma 100 quando `owner = shared` |
| `splitPct` | número \| null | legado (2 pessoas): `{p1: splitPct, p2: 100 − splitPct}` |
| `installment` | `{ index, total, groupId }` \| null | só no crédito |
| `recurring` | `{ index, total, groupId }` \| null | |
| `essential` | boolean | só despesas |
| `investment` | boolean | despesa que vai para investimento, fora do saldo |
| `createdAt` | número (ms) | |

### Arquivo de backup (Exportar)

`fluxo-backup-AAAA-MM-DD.json`:

```json
{ "version": 2, "people": {…}, "cards": […], "transactions": […], "targets": {…},
  "categories": {…}, "accounts": […], "investments": […] }
```

Backups automáticos usam o mesmo formato, com o motivo no nome: `fluxo-backup-antes-de-importar-…`, `…-antes-de-apagar-…`, `…-antes-de-restaurar-…`.

Na importação, `validateBackup()` (`js/core/backup.js`) exige `transactions` como array. Pessoas, cartões e investimentos, quando presentes, precisam ter estrutura válida, senão o arquivo é recusado. Lançamentos sem `type`, `date` ou `amount` válidos são ignorados, e o usuário é avisado.

## Modelo proposto (PostgreSQL / Supabase)

Ainda não implementado. Tudo pertence a um espaço (`workspace`), para permitir no futuro que mais de um login compartilhe as mesmas finanças. As "pessoas" continuam sendo rótulos dentro do espaço.

| Tabela | Campos principais | Origem |
| --- | --- | --- |
| `workspaces` | id, nome | novo |
| `workspace_members` | workspace_id, user_id → `auth.users`, papel | novo |
| `people` | id, workspace_id, nome, cor, ordem | `fluxo_v2_people` |
| `accounts` | id, workspace_id, nome, tipo, saldo_inicial (nulo por ora) | `fluxo_v2_accounts` |
| `cards` | account_id, dia_vencimento, titular_person_id | `fluxo_v2_cards` |
| `categories` | id, workspace_id, nome, bucket | `fluxo_v2_categories` |
| `budget_targets` | workspace_id, bucket, percentual | `fluxo_v2_budget_targets` |
| `series` | id, workspace_id, tipo (recorrente \| parcelado), total | `groupId` |
| `transactions` | id, workspace_id, tipo, valor_centavos, data, descrição, category_id, bucket, account_id, forma_pagamento, owner, splits (jsonb), series_id, índice, essencial, investimento | `fluxo_v2_transactions` |
| `investments` / `investment_history` | id, nome, tipo / data, valor | `fluxo_v2_investments` |
| `snapshots` | workspace_id, criado_em, motivo, conteúdo (jsonb no formato do backup v2) | novo |

Colunas comuns: `created_at`, `updated_at` (gravado pelo servidor), `deleted_at` (exclusão lógica) e `version` (detecção de conflito). Os UUIDs atuais são mantidos, o que torna a migração repetível sem duplicar registros.

RLS em todas as tabelas: uma linha só é visível ou alterável por membros do seu `workspace_id`.

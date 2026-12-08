# Roadmap

Última revisão: 2026-12-07. Cada etapa é entregue em um branch com pull request. Nada vai para produção sem aprovação. Nenhuma regra financeira muda sem autorização explícita.

| Etapa | Entrega | Status |
| --- | --- | --- |
| 0. Ponto seguro | Branch `backup/v2.1-baseline` (ponto de restauração), README, CHANGELOG, `docs/`, `.gitignore` | Em revisão |
| 1. Blindagem local | Aviso de falha ao salvar, validação da importação, backup automático antes de ações destrutivas, sincronização entre abas, correção do mês, escape de HTML, categoria duplicada, armazenamento persistente | Em revisão |
| 2. Organização e testes | Separar CSS e módulos JS sem mudar comportamento; testes automatizados das regras de negócio; comparação de telas com a versão anterior | Pendente |
| 3. PWA | `manifest.json`, service worker, instalação e uso offline no iPhone e Android | Pendente |
| 4. Supabase e login | Projeto, tabelas, RLS, testes de isolamento entre usuários, login, cadastro e recuperação de senha. O app continua funcionando sem login | Pendente (depende da criação da conta no Supabase) |
| 5. Migração e sincronização | Backup antes, envio dos dados locais, conferência de contagem e totais, fila de sincronização, resolução de conflitos | Pendente |
| 6. Evoluções de produto | Saldo por conta, transferências, recorrência sem fim, fechamento do cartão, espaço compartilhado | Pendente (cada item precisa de aprovação) |

## Problemas conhecidos

- Dados só no navegador. Sem sincronização entre aparelhos (etapas 4 e 5).
- Contas não têm saldo nem transferência (etapa 6).
- Recorrência é pré-gerada por N meses e some da projeção depois disso (etapa 6).
- Cartão não tem dia de fechamento: a fatura é definida pela data de vencimento informada (etapa 6).
- Valores em ponto flutuante (migrar para centavos na etapa 5).
- Interruptores "Gasto essencial" e "É investimento" não são acessíveis por teclado (etapa 2).
- Sem uso offline (etapa 3).

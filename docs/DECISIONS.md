# Decisões técnicas

Registro no formato: contexto, decisão, consequências. As mais recentes ficam no topo.

## D-005 · Módulos como scripts comuns, sem build (2026-12-18)

**Contexto:** a etapa 2 separa o arquivo único em partes testáveis. ES modules (`type="module"`) exigiriam servidor (não abrem por `file://`) e, para testar no Node, um formato duplo ou um bundler. D-001 descarta etapa de build.
**Decisão:** cada arquivo de `js/core/` é um script comum que registra funções puras em `window.Fluxo.<assunto>`. `js/app.js` continua uma IIFE e usa essas funções por meio de funções curtas com os nomes antigos. Os testes carregam os mesmos arquivos no Node (`vm.runInThisContext`), na ordem do `index.html`. Cada `<script>` e `<link>` tem `?v=AAAAMMDD` para o cache do GitHub Pages não misturar versões.
**Consequências:** o app continua sem build e sem dependências, abre por `file://` e no GitHub Pages. A ordem dos `<script>` importa. Quem muda um arquivo de `css/` ou `js/` precisa atualizar o `?v=`. O service worker da etapa 3 terá de listar esses arquivos.

## D-004 · Backup por download antes de ações destrutivas (2026-12-07)

**Contexto:** "Substituir tudo", "Apagar todos os lançamentos" e "Restaurar de fábrica" apagavam dados só com um `confirm()`. Guardar uma cópia no próprio `localStorage` dobraria o espaço usado e se perderia junto com ele.
**Decisão:** baixar um arquivo JSON no formato do Exportar (`version: 2`) antes de executar essas ações.
**Consequências:** o usuário ganha uma cópia fora do navegador, restaurável pelo Importar. No celular, o navegador pode mostrar a confirmação de download.

## D-003 · Validar a importação em vez de confiar no arquivo (2026-12-07)

**Contexto:** um lançamento sem `date` gravado pela importação quebrava o `init()` e deixava o app em branco em toda abertura. Textos do arquivo iam direto para o HTML.
**Decisão:** `validateBackup()` recusa arquivos estruturalmente inválidos, separa lançamentos incompletos (o usuário decide se importa o resto), normaliza cores e troca ids fora do padrão. `escapeHtml()` passou a escapar aspas.
**Consequências:** nenhuma regra financeira mudou. Arquivos válidos exportados pelo próprio Fluxo importam exatamente como antes.

## D-002 · Supabase como backend recomendado (2026-12-07)

**Contexto:** o objetivo principal é sincronizar entre aparelhos com login, recuperação de senha e isolamento por usuário, mantendo o app estático no GitHub Pages.
**Decisão (proposta, aguardando a etapa 4):** Supabase (Auth + PostgreSQL + RLS), offline-first com IndexedDB e fila de sincronização. Alternativas avaliadas: Firebase (banco de documentos dificulta somas), PocketBase/Appwrite (servidor próprio), Cloudflare D1 (auth a construir).
**Consequências:** o plano grátis pausa após 7 dias sem atividade e não tem backup automático. O plano prevê snapshots no app e `pg_dump` diário via GitHub Actions. A chave pública (anon) fica no front-end, protegida por RLS. A chave `service_role` nunca vai para o repositório.

## D-001 · Evoluir sem reescrever (2026-12-07)

**Contexto:** o Fluxo já tem muitas funcionalidades e regras financeiras validadas no uso.
**Decisão:** manter HTML, CSS e JavaScript sem framework nem build. Mudanças estruturais acontecem por extração gradual, comparando as telas com a versão anterior para garantir os mesmos valores.
**Consequências:** o branch `backup/v2.1-baseline` (commit `7fbbce6`) é o ponto de restauração. Cada etapa é entregue por pull request.

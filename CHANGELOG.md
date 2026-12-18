# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Datas no formato AAAA-MM-DD.

## [Não publicado]

Etapa 2 do roadmap: organização do código e testes automáticos. Nada muda para quem usa o app.

### Alterado
- O `index.html` (antes com cerca de 200 KB, tudo junto) foi dividido em `index.html` (marcação), `css/app.css` (estilo), `js/core/` (11 módulos com as regras de negócio, sem acesso à tela) e `js/app.js` (telas e eventos). Detalhes em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Cálculos que estavam dentro das telas passaram para funções testáveis: projeção mês a mês, totais e faturas consolidadas do Extrato, criação de parcelas e recorrências, edição de uma série, remoção de pessoa, renomear/excluir categoria e conta.
- Cada arquivo CSS e JS é carregado com `?v=20261218`, para o navegador não misturar arquivos de versões diferentes depois de uma publicação.

### Adicionado
- 44 testes das regras de negócio (`npm test`, com o `node --test`): datas e parcelas no fim do mês, conversão de valores, divisão entre pessoas, totais do mês, orçamentos, faturas e vencimentos, projeção com déficit, filtros, séries, categorias e contas, investimentos, validação de backup e gravação.
- Teste de regressão de telas (`npm run test:regression`): abre a versão anterior e a nova no navegador com o mesmo backup sintético e compara 182 passos (HTML das telas, dados gravados, avisos e arquivos baixados).
- Backup sintético para testes (`tests/fixtures/`), com dados inventados. Dados reais nunca vão para o repositório.
- GitHub Actions roda os testes em pull requests e na `main`. Não publica nada.
- `package.json`, usado só pelos testes. O app continua sem dependências e sem build.

### Sem mudança
- Regras de cálculo, telas, textos, formato do Exportar/Importar (`version: 2`) e chaves do `localStorage`. A comparação com a versão em produção (`main`, merge `ea73027`) deu 182 de 182 passos idênticos.
- O app continua abrindo direto do arquivo (`file://`) e no GitHub Pages.

## [Etapas 0 e 1] - 2026-12-08

Publicado pelo merge do PR #1 na `main`.

### Adicionado
- Backup automático (download de um JSON no formato do Exportar) antes de "Substituir tudo" na importação, "Apagar todos os lançamentos" e "Restaurar de fábrica".
- Validação do arquivo importado. Arquivos sem a estrutura do Fluxo são recusados com uma mensagem clara. Lançamentos sem data, valor ou tipo válidos são listados e ignorados, e os demais podem ser importados.
- Aviso de erro quando o navegador não consegue gravar (por exemplo, armazenamento cheio). Antes o app mostrava "salvo" mesmo assim.
- Sincronização entre abas: quando o Fluxo está aberto em mais de uma aba, uma recarrega os dados quando a outra salva, e as alterações deixam de se sobrescrever.
- Pedido de armazenamento persistente ao navegador (`navigator.storage.persist()`).
- Documentação: `README.md`, `CHANGELOG.md`, `docs/` e `.gitignore`.

### Corrigido
- Navegação de mês pulava um mês quando o dia de hoje era 29, 30 ou 31. Por exemplo, em 31/12, "mês anterior" ia para dezembro em vez de novembro.
- Nome de categoria com aspas quebrava botões e listas: o escape de HTML não tratava aspas.
- Textos vindos de backups importados (nomes de categoria, tipo de investimento e cor de pessoa) podiam injetar HTML na página. Agora são escapados ou validados.
- Criar pelo formulário uma categoria com nome já existente trocava, sem aviso, o orçamento da categoria. Agora a existente é selecionada.

### Sem mudança
- Nenhuma regra de cálculo foi alterada. Com o mesmo conjunto de dados, Resumo, Extrato, Cartões, Projeção e Investimentos exibem exatamente os mesmos valores da versão `v2.1-baseline` (152 telas comparadas).
- Formato do Exportar e do Importar continua o mesmo (`version: 2`).

## [v2.1-baseline] - 2026-11-08

Versão em produção no início desta fase (commit `7fbbce6`). Aplicação de arquivo único com Resumo, Extrato com filtros, Cartões e faturas, Projeção, Investimentos, metas por categoria, pessoas e divisão de despesas, lançamentos recorrentes e parcelados, importação e exportação. Dados no `localStorage` com prefixo `fluxo_v2_`.

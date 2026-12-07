# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Datas no formato AAAA-MM-DD.

## [Não publicado]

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

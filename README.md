# Fluxo

Controle e planejamento financeiro pessoal: receitas e despesas do mês, extrato com filtros, projeção do saldo, metas de orçamento por categoria, cartões de crédito e faturas, investimentos e divisão de despesas entre pessoas.

**App publicado:** https://frtechservicos.github.io/MinhaCarteira/

## Como funciona hoje

- Aplicação web estática: um único `index.html` com HTML, CSS e JavaScript, sem framework, sem etapa de build e sem dependências além das fontes do Google.
- Interface em português, tema escuro com detalhes dourados, responsiva (desktop, tablet e celular).
- **Os dados ficam só no navegador** (`localStorage`) do aparelho em que você usa o app. Ainda não há sincronização entre dispositivos. Ela é a prioridade do [roadmap](docs/ROADMAP.md).

## Proteja seus dados

Enquanto não houver sincronização em nuvem:

1. Use **Ajustes → Exportar** com frequência e guarde o arquivo `fluxo-backup-AAAA-MM-DD.json` fora do navegador (Drive, iCloud etc.).
2. No iPhone, adicione o Fluxo à **Tela de Início** (Compartilhar → Adicionar à Tela de Início). Assim o Safari não apaga os dados após 7 dias sem uso do site.
3. Para levar os dados a outro aparelho: Exportar no aparelho antigo → Importar no novo.

O app baixa um backup automaticamente antes de "Substituir tudo" (importação), "Apagar todos os lançamentos" e "Restaurar de fábrica".

## Publicação

O GitHub Pages publica o `index.html` da branch padrão. Qualquer merge nela vai para o ar em alguns minutos. Por isso, toda mudança passa por um branch e um pull request revisado antes do merge.

Para rodar localmente, basta abrir o `index.html` no navegador ou servir a pasta:

```sh
python3 -m http.server 8000
# abra http://localhost:8000
```

## Documentação

| Documento | Conteúdo |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Como o app é organizado hoje e a arquitetura alvo |
| [docs/DATABASE.md](docs/DATABASE.md) | Formato atual dos dados e modelo de banco proposto |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Etapas de evolução, o que está pronto e o que está pendente |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisões técnicas e seus motivos |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de mudanças |

## Ponto de restauração

O branch `backup/v2.1-baseline` guarda a versão anterior a qualquer mudança desta fase de evolução (commit `7fbbce6`, 08/11/2026). Para voltar a ela, basta publicar o `index.html` desse branch. Ele não deve receber commits.

<p align="center">
  <sub>
    <a href="https://github.com/campfirium/foliole/blob/dev/README.md">English</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.de.md">Deutsch</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.es.md">Español</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.fr.md">Français</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.hi.md">हिन्दी</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.it.md">Italiano</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.ja.md">日本語</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.ko.md">한국어</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.pl.md">Polski</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.pt.md">Português</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.ru.md">Русский</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.zh.md">简体中文</a> ·
    <a href="https://github.com/campfirium/foliole/blob/dev/docs/i18n/readme/README.zh-Hant.md">繁體中文</a>
  </sub>
</p>

# Foliole

Faça a leitura realmente chegar ao fim.<br>
Um app acessível de leitura incremental.

O Foliole está em fase beta e está disponível para macOS, Windows, Linux (experimental), iOS e Android.<br>
Você também pode explorar o Foliole com a [demo online](https://foliole.app/en/demo/).

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## Demo online

[Abrir demo online](https://foliole.app/en/demo/)

Uma demo interativa local no navegador para experimentar o Foliole sem instalação.

## Demo

[Assista à demo no YouTube](https://youtu.be/Cp-EaCVS-Ds)

## Princípios de design

### Código aberto

O código-fonte é aberto sob a licença GNU AGPL-3.0-only. Qualquer pessoa pode revisar a implementação e compilar o Foliole a partir do código-fonte.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### Dados abertos

O Foliole usa um banco de dados SQLite e fornece um espelho em Markdown, tornando os materiais mais fáceis de ler, migrar e reutilizar.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### Local first

Sem sistema de contas. Sem sincronização central na nuvem. Todos os dados permanecem nos seus dispositivos pessoais; os dispositivos sincronizam pela rede local.

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## Recursos principais

### Leitura incremental nativa

O Foliole é construído em torno das ideias de leitura incremental de Piotr Woźniak, com um fluxo nativo para extrair trechos, criar cloze deletions e refinar materiais sem sair do fluxo de leitura.

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### Agendamento FSRS integrado

O Foliole integra o FSRS (Free Spaced Repetition Scheduler), um algoritmo aberto e eficiente de agendamento de revisões.

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### Reúna materiais de leitura

O Foliole lida com materiais de leitura de diferentes fontes, sejam arquivos locais, documentos da web, notas gerenciadas no Obsidian, materiais exportados do Readwise Reader ou texto selecionado em outros aplicativos.

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### Indexe documentos externos

O Foliole indexa outras pastas locais no seu computador sem copiar ou mover os arquivos originais, criando uma biblioteca externa de documentos que pode ser pesquisada, visualizada e usada nos clientes compatíveis.

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### Suporte a conteúdo complexo

O Foliole oferece suporte a Markdown, PDF, EPUB, fórmulas LaTeX, blocos de código e outras necessidades de renderização de conteúdo.

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### Fluxos de trabalho na linha de comando e com agentes

Permite que o Terminal e agentes locais leiam, escrevam e organizem materiais no Foliole, enquanto o Foliole Aide leva o Codex diretamente ao aplicativo usando a franquia incluída no seu plano ChatGPT.

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### Publique temas em evolução

Transforma temas em evolução em conteúdo que você pode continuar atualizando no seu próprio site, WordPress ou Discourse.

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## Agradecimentos

Agradecimentos especiais a Piotr Woźniak e Jarrett Ye. Sem o SuperMemo, a leitura incremental e o FSRS, o Foliole não existiria.

Muito obrigado também aos seguintes projetos e componentes de código aberto:

- better-sqlite3
- Capacitor
- CodeMirror 6
- Drizzle ORM
- Electron
- React
- SQLite
- TypeScript
- Vite

## Licença

O Foliole é um software de código aberto licenciado sob a **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. Consulte [`LICENSE`](../../../LICENSE) para ver os termos completos.

- **Código-fonte público e GitHub Releases**: Licenciados sob `AGPL-3.0-only`. Versões compiladas a partir do código-fonte podem ser construídas e usadas livremente sob `AGPL-3.0-only`.
- **Distribuições oficiais em lojas de aplicativos**: As versões oficiais publicadas pela Campfirium Ltd. na Apple App Store, Mac App Store e Google Play são licenciadas separadamente em termos compatíveis com cada loja, em vez da AGPL-3.0, com os mesmos recursos da base de código aberto. Consulte [`STORE-LICENSE.md`](../../../STORE-LICENSE.md).
- **Código e versões anteriores**: Todo o código e todas as versões publicados antes do commit de alteração de licença (`d393c5ea9d71`) permanecem sob a Apache License 2.0.
- **Marcas registradas**: O nome Foliole, o logotipo e os ícones oficiais pertencem à Campfirium Ltd. e não são licenciados sob a AGPL-3.0.
- **Contribuições**: O Foliole não aceita pull requests externos (incluindo código, documentação e traduções). Relatos de bugs, ideias e dúvidas são bem-vindos no GitHub Issues e Discussions; consulte [`CONTRIBUTING.md`](../../../CONTRIBUTING.md).

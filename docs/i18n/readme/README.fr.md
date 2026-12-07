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

Faire que la lecture aille vraiment jusqu'au bout.<br>
Une application accessible de lecture incrémentale.

Foliole est en version bêta et disponible sur macOS, Windows, Linux (expérimental), iOS et Android.<br>
Vous pouvez aussi découvrir Foliole grâce à la [démo en ligne](https://foliole.app/en/demo/).

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## Démo en ligne

[Ouvrir la démo en ligne](https://foliole.app/en/demo/)

Une démo interactive locale dans le navigateur pour essayer Foliole sans installation.

## Démo

[Voir la démo sur YouTube](https://youtu.be/Cp-EaCVS-Ds)

## Principes de conception

### Open source

Le code source est open source sous licence GNU AGPL-3.0-only. Chacun peut examiner l'implémentation et compiler Foliole depuis les sources.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### Données ouvertes

Foliole utilise une base de données SQLite et fournit un miroir Markdown, afin de rendre les contenus plus faciles à lire, migrer et réutiliser.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### Local first

Pas de système de compte. Pas de synchronisation cloud centralisée. Toutes les données restent sur vos appareils personnels ; les appareils se synchronisent sur le réseau local.

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## Fonctionnalités principales

### Lecture incrémentale native

Foliole s'appuie sur les idées de lecture incrémentale de Piotr Woźniak, avec un flux natif pour extraire des passages, créer des textes à trous et retravailler les contenus sans quitter le fil de lecture.

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### Planification FSRS intégrée

Foliole intègre FSRS (Free Spaced Repetition Scheduler), un algorithme ouvert et efficace de planification des révisions.

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### Rassembler les supports de lecture

Foliole gère des supports de lecture provenant de sources variées, qu'il s'agisse de fichiers locaux, de documents web, de notes gérées dans Obsidian, de contenus exportés depuis Readwise Reader ou de texte sélectionné dans d’autres applications.

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### Indexer des documents externes

Foliole indexe d'autres dossiers locaux sur votre ordinateur sans copier ni déplacer les fichiers originaux, créant une bibliothèque externe consultable, recherchable et utilisable sur les clients compatibles.

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### Prise en charge des contenus complexes

Foliole prend en charge Markdown, PDF, EPUB, les formules LaTeX, les blocs de code et d'autres besoins de rendu de contenu.

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### Flux de travail en ligne de commande et avec des agents

Permet au Terminal et aux agents locaux de lire, écrire et organiser des contenus dans Foliole, tandis que Foliole Aide intègre Codex directement à l’application en utilisant le quota inclus dans votre abonnement ChatGPT.

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### Publier des thèmes en évolution

Transforme les thèmes en évolution en contenus que vous pouvez continuer à mettre à jour sur votre propre site, WordPress ou Discourse.

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## Remerciements

Merci tout particulièrement à Piotr Woźniak et Jarrett Ye. Sans SuperMemo, la lecture incrémentale et FSRS, Foliole n'existerait pas.

Merci également aux projets et composants open source suivants :

- better-sqlite3
- Capacitor
- CodeMirror 6
- Drizzle ORM
- Electron
- React
- SQLite
- TypeScript
- Vite

## Licence

Foliole est un logiciel open source publié sous la **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. Voir [`LICENSE`](../../../LICENSE) pour les conditions complètes.

- **Code source public et GitHub Releases** : Sous licence `AGPL-3.0-only`. Les versions compilées depuis les sources peuvent être créées et utilisées librement selon `AGPL-3.0-only`.
- **Distributions officielles sur les boutiques d'applications** : Les versions officielles publiées par Campfirium Ltd. sur l'Apple App Store, le Mac App Store et Google Play font l'objet d'une licence distincte compatible avec chaque boutique plutôt que de l'AGPL-3.0, avec les mêmes fonctionnalités que le code open source. Voir [`STORE-LICENSE.md`](../../../STORE-LICENSE.md).
- **Code et versions historiques** : L'ensemble du code et des versions publiés avant le commit de changement de licence (`d393c5ea9d71`) restent sous licence Apache 2.0.
- **Marques** : Le nom Foliole, le logo et les icônes officielles appartiennent à Campfirium Ltd. et ne sont pas concédés sous AGPL-3.0.
- **Contributions** : Foliole n'accepte pas de pull requests externes (y compris le code, la documentation et les traductions). Les signalements de bugs, idées et questions sont les bienvenus dans GitHub Issues et Discussions ; voir [`CONTRIBUTING.md`](../../../CONTRIBUTING.md).

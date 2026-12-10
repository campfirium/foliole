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

Make reading actually complete.<br>
An approachable incremental reading app.

Foliole is in beta, available for macOS, Windows, Linux (experimental), iOS, and Android.<br>
You can also explore Foliole with the [online demo](https://foliole.app/en/demo/).

<p align="center">
  <img src="assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## Online Demo

[Open the online demo](https://foliole.app/en/demo/)

An interactive local browser demo for trying Foliole without installation.

## Demo Clip

[Watch the demo clip on YouTube](https://youtu.be/Cp-EaCVS-Ds)

## Design Principles

### Open Source

The source code is open source under GNU AGPL-3.0-only. Anyone can inspect the implementation and build Foliole from source.

<p align="center">
  <img src="assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### Open Data

Uses a SQLite database and provides a Markdown mirror, making materials easier to read, migrate, and reuse.

<p align="center">
  <img src="assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### Local First

Foliole works without a Foliole account. Your library lives on your devices and syncs over the local network. Optional [Cloud Fetching](docs/cloud-fetching/README.md) sends eligible subscription URLs to your own Cloudflare account and temporarily stores new posts there.

<p align="center">
  <img src="assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## Core Features

### Native Incremental Reading

Built around Piotr Woźniak’s incremental reading ideas, with a native workflow for extracting passages, creating cloze deletions, and refining materials without leaving the reading flow.

<p align="center">
  <img src="assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### Integrated FSRS Scheduling

Integrates FSRS (Free Spaced Repetition Scheduler), an open and efficient review scheduling algorithm.

<p align="center">
  <img src="assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### Bring Reading Materials Together

Handles reading materials from different sources, whether local files, web documents, notes managed in Obsidian, materials exported from Readwise Reader, or selected text captured from other apps.

<p align="center">
  <img src="assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### Index External Documents

Indexes other local folders on your computer without copying or moving the original files, creating an external document library that can be searched, viewed, and used across supported clients.

<p align="center">
  <img src="assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### Complex Content Support

Supports Markdown, PDF, EPUB, LaTeX math, code blocks, and other content rendering needs.

<p align="center">
  <img src="assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### Command-Line and Agent Workflows

Lets Terminal and local agents read, write, and organize materials in Foliole, while Foliole Aide brings Codex directly into the app using the allowance included in your ChatGPT plan.

<p align="center">
  <img src="assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### Publish Evolving Topics

Turns evolving Topics into content you can continue to update on your own site, WordPress, or Discourse.

<p align="center">
  <img src="assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## Building from Source

See the [build guide](docs/BUILDING.md) for macOS, Windows, Linux, Android, and iOS. For everyday use, start from a [published release tag](https://github.com/campfirium/foliole/releases); `dev` contains unreleased changes that may affect normal use.

## Acknowledgements

Special thanks to Piotr Woźniak and Jarrett Ye. Without SuperMemo, incremental reading, and FSRS, Foliole would not exist.

Many thanks to the following open-source projects, components, and communities:

- [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)
- [Capacitor](https://capacitorjs.com)
- [CodeMirror 6](https://codemirror.net)
- [Drizzle ORM](https://orm.drizzle.team)
- [Electron](https://www.electronjs.org)
- [Linux.do](https://linux.do)
- [React](https://react.dev)
- [SQLite](https://www.sqlite.org)
- [TypeScript](https://www.typescriptlang.org)
- [Vite](https://vite.dev)

## License

Foliole is open-source software licensed under the **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. See [`LICENSE`](LICENSE) for the full terms.

- **Public source code and GitHub Releases**: Licensed under `AGPL-3.0-only`. Self-built versions are free to build and use under `AGPL-3.0-only`.
- **Official app store distributions**: Official builds published by Campfirium Ltd. on the Apple App Store, Mac App Store, and Google Play are separately licensed by the copyright holder under terms compatible with each store rather than AGPL-3.0, with the same functionality as the open-source codebase. See [`STORE-LICENSE.md`](STORE-LICENSE.md).
- **Historical code and releases**: All code and releases published prior to the license change commit (`d393c5ea9d71`) remain licensed under the Apache License 2.0.
- **Trademarks**: The Foliole name, logo, and official app icons are trademarks of Campfirium Ltd. and are not licensed under AGPL-3.0.
- **Contributions**: Foliole does not accept external pull requests (including code, documentation, and translations). Bug reports, feature ideas, and questions are welcome in GitHub Issues and Discussions; see [`CONTRIBUTING.md`](CONTRIBUTING.md).

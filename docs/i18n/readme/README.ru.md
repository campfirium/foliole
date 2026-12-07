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

Доводите чтение до настоящего завершения.<br>
Доступное приложение для инкрементального чтения.

Foliole находится в стадии бета-тестирования и доступен для macOS, Windows, Linux (экспериментальная версия), iOS и Android.<br>
Вы также можете познакомиться с Foliole в [онлайн-демо](https://foliole.app/en/demo/).

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## Онлайн-демо

[Открыть онлайн-демо](https://foliole.app/en/demo/)

Интерактивное локальное демо в браузере, чтобы попробовать Foliole без установки.

## Демо

[Посмотреть демо на YouTube](https://youtu.be/Cp-EaCVS-Ds)

## Принципы дизайна

### Открытый исходный код

Исходный код открыт под лицензией GNU AGPL-3.0-only. Любой может изучить реализацию и собрать Foliole из исходников.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### Открытые данные

Foliole использует базу данных SQLite и предоставляет Markdown-зеркало, чтобы материалы было проще читать, переносить и повторно использовать.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### Local first

Без системы аккаунтов. Без централизованной облачной синхронизации. Все данные остаются на ваших личных устройствах; устройства синхронизируются по локальной сети.

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## Основные возможности

### Нативное инкрементальное чтение

Foliole построен вокруг идей инкрементального чтения Петра Возняка и предлагает нативный рабочий процесс для извлечения фрагментов, создания cloze deletions и постепенной доработки материалов без выхода из потока чтения.

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### Встроенное планирование FSRS

Foliole интегрирует FSRS (Free Spaced Repetition Scheduler), открытый и эффективный алгоритм планирования повторений.

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### Собирайте материалы для чтения вместе

Foliole работает с материалами из разных источников: локальными файлами, веб-документами, заметками из Obsidian, материалами, экспортированными из Readwise Reader, и текстом, выделенным в других приложениях.

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### Индексируйте внешние документы

Foliole индексирует другие локальные папки на вашем компьютере, не копируя и не перемещая исходные файлы. Так создается внешняя библиотека документов, которую можно искать, просматривать и использовать на поддерживаемых клиентах.

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### Поддержка сложного контента

Foliole поддерживает Markdown, PDF, EPUB, формулы LaTeX, блоки кода и другие задачи отображения контента.

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### Работа из командной строки и с агентами

Позволяет Terminal и локальным агентам читать, изменять и упорядочивать материалы в Foliole, а Foliole Aide переносит Codex прямо в приложение и использует лимит, включённый в ваш план ChatGPT.

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### Публикуйте развивающиеся темы

Превращает развивающиеся темы в материалы, которые можно продолжать обновлять на собственном сайте, в WordPress или Discourse.

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## Благодарности

Особая благодарность Петру Возняку и Jarrett Ye. Без SuperMemo, инкрементального чтения и FSRS Foliole не существовал бы.

Спасибо следующим open-source проектам и компонентам:

- better-sqlite3
- Capacitor
- CodeMirror 6
- Drizzle ORM
- Electron
- React
- SQLite
- TypeScript
- Vite

## Лицензия

Foliole — программное обеспечение с открытым исходным кодом под лицензией **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. Полный текст приведён в [`LICENSE`](../../../LICENSE).

- **Открытый исходный код и GitHub Releases**: Распространяются под `AGPL-3.0-only`. Самостоятельные сборки можно свободно собирать и использовать на условиях `AGPL-3.0-only`.
- **Официальные сборки в магазинах приложений**: Официальные версии, публикуемые Campfirium Ltd. в Apple App Store, Mac App Store и Google Play, лицензируются правообладателем отдельно на условиях, совместимых с соответствующим магазином (а не под AGPL-3.0), и обладают той же функциональностью, что и открытый код. Подробнее см. [`STORE-LICENSE.md`](../../../STORE-LICENSE.md).
- **Предыдущий код и релизы**: Весь код и все версии, опубликованные до коммита смены лицензии (`d393c5ea9d71`), остаются под лицензией Apache License 2.0.
- **Товарные знаки**: Название Foliole, логотип и официальные значки приложения принадлежат Campfirium Ltd. и не передаются по лицензии AGPL-3.0.
- **Внешний вклад**: Foliole не принимает внешние pull request (включая код, документацию и переводы). Сообщения об ошибках, идеи и вопросы приветствуются в GitHub Issues и Discussions; см. [`CONTRIBUTING.md`](../../../CONTRIBUTING.md).

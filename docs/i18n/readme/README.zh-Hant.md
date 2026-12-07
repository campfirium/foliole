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

讓閱讀真正完成。<br>
一款現代的漸進閱讀軟體。

Foliole 現處於 beta 階段，支援 macOS、Windows、Linux（實驗版）、iOS 和 Android。<br>
也可以先透過[在線體驗版](https://foliole.app/en/demo/)體驗 Foliole。

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## 在線體驗版

[打開在線體驗版](https://foliole.app/en/demo/)

一個在瀏覽器本地執行的互動式 Demo，無需安裝即可體驗 Foliole。

## 演示影片

[在 YouTube 上觀看演示影片](https://youtu.be/Cp-EaCVS-Ds)

## 設計原則

### 程式碼開源

原始碼依 GNU AGPL-3.0-only 開源，任何人都可以審查實作並自行建置 Foliole。

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### 資料開放

使用 SQLite 資料庫並提供 Markdown 鏡像，方便資料的讀取、遷移和調用。

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### 本地優先

沒有帳號和中心雲端同步系統。所有資料都保存在個人裝置上；多裝置之間透過區域網路同步。

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## 核心功能

### 原生支援漸進閱讀

踐行 Piotr Woźniak 的漸進閱讀理念，支援在深度閱讀中無縫摘錄、流暢挖空、持續重構。

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### 整合 FSRS 調度

整合 FSRS（Free Spaced Repetition Scheduler），採用開源高效的複習調度演算法。

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### 匯聚閱讀材料

可集中處理各種來源的閱讀材料，無論是本地檔案、網頁文件、Obsidian 管理的筆記、Readwise Reader 匯出的材料，還是從其他應用程式中收集的選取文字。

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### 索引外部文件

無需複製或移動原檔案，即可索引電腦上的其他本地資料夾，建立可在各平台客戶端查閱和調用的外部文件庫。

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### 支援複雜材料

支援 Markdown、PDF、EPUB 等檔案格式，以及數學公式（LaTeX）、程式碼區塊等內容渲染。

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### 命令列與 Agent 工作流程

終端機和本機 Agent 可以讀取、寫入和整理 Foliole 中的資料；Foliole Aide 則讓你直接在應用程式中使用 Codex，並使用 ChatGPT 方案內含的 Codex 額度。

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### 發布持續演進的主題

將持續演進的主題發布為可以不斷更新的內容，可用於自己的網站、WordPress 或 Discourse。

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## 致謝

特別感謝 Piotr Woźniak 和 Jarrett Ye。沒有 SuperMemo、漸進閱讀和 FSRS，就沒有 Foliole。

也非常感謝以下優秀的開源專案和元件：

- better-sqlite3
- Capacitor
- CodeMirror 6
- Drizzle ORM
- Electron
- React
- SQLite
- TypeScript
- Vite

## 授權條款

Foliole 是一款開源軟體，公開原始碼依 **GNU Affero General Public License v3.0 only（`AGPL-3.0-only`）** 授權，詳見 [`LICENSE`](../../../LICENSE)。

- **公開原始碼與 GitHub Releases**：依 `AGPL-3.0-only` 授權，自行建置版本可依 `AGPL-3.0-only` 自由建置與使用。
- **官方商店發行版**：由 Campfirium Ltd. 於 Apple App Store、Mac App Store 與 Google Play 發行的官方版本，由著作權持有者依相容各商店條款的獨立協議另行授權，不適用 AGPL-3.0，功能與開源程式碼庫一致，詳見 [`STORE-LICENSE.md`](../../../STORE-LICENSE.md)。
- **歷史程式碼與版本**：本次授權變更提交（`d393c5ea9d71`）之前公開的全部程式碼與版本仍依 Apache License 2.0 授權。
- **商標與品牌**：Foliole 名稱、Logo 與官方應用程式圖示歸 Campfirium Ltd. 所有，不在 AGPL-3.0 授權範圍內。
- **外部貢獻**：Foliole 不接受外部 Pull Request（包括程式碼、文件與翻譯）。歡迎透過 GitHub Issues 與 Discussions 回報問題或分享想法，詳見 [`CONTRIBUTING.md`](../../../CONTRIBUTING.md)。

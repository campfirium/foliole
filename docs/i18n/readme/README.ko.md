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

읽기를 정말로 끝까지 완성하게 합니다.<br>
접근하기 쉬운 점진적 읽기 앱입니다.

Foliole은 베타 버전으로, macOS, Windows, Linux(실험 버전), iOS 및 Android에서 사용할 수 있습니다.<br>
[온라인 데모](https://foliole.app/en/demo/)로도 Foliole을 살펴볼 수 있습니다.

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## 온라인 데모

[온라인 데모 열기](https://foliole.app/en/demo/)

설치 없이 Foliole을 사용해 볼 수 있는, 브라우저에서 로컬로 실행되는 인터랙티브 데모입니다.

## 데모

[YouTube에서 데모 보기](https://youtu.be/Cp-EaCVS-Ds)

## 설계 원칙

### 오픈 소스

소스 코드는 GNU AGPL-3.0-only로 공개되어 있습니다. 누구나 구현을 검토하고 소스에서 Foliole을 직접 빌드할 수 있습니다.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### 열린 데이터

SQLite 데이터베이스를 사용하고 Markdown 미러를 제공하여 자료를 더 쉽게 읽고, 이전하고, 재사용할 수 있게 합니다.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### 로컬 우선

계정 시스템이 없습니다. 중앙 클라우드 동기화도 없습니다. 모든 데이터는 개인 기기에 남아 있으며, 기기들은 로컬 네트워크를 통해 동기화됩니다.

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## 핵심 기능

### 네이티브 점진적 읽기

Foliole은 Piotr Woźniak의 점진적 읽기 아이디어를 바탕으로 합니다. 읽기 흐름을 벗어나지 않고 구절을 발췌하고, 빈칸 삭제를 만들고, 자료를 계속 다듬을 수 있는 네이티브 워크플로를 제공합니다.

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### 통합 FSRS 스케줄링

Foliole은 개방적이고 효율적인 복습 스케줄링 알고리즘인 FSRS(Free Spaced Repetition Scheduler)를 통합합니다.

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### 읽기 자료 통합

로컬 파일, 웹 문서, Obsidian에서 관리하는 노트, Readwise Reader에서 내보낸 자료, 다른 앱에서 선택한 텍스트 등 다양한 출처의 읽기 자료를 한곳에서 다룰 수 있습니다.

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### 외부 문서 인덱싱

원본 파일을 복사하거나 이동하지 않고 컴퓨터의 다른 로컬 폴더를 인덱싱하여, 지원되는 클라이언트에서 검색하고 열람하고 활용할 수 있는 외부 문서 라이브러리를 만듭니다.

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### 복잡한 콘텐츠 지원

Markdown, PDF, EPUB, LaTeX 수식, 코드 블록 등 다양한 콘텐츠 렌더링 요구를 지원합니다.

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### 명령줄 및 Agent 워크플로

Terminal과 로컬 Agent가 Foliole의 자료를 읽고, 쓰고, 정리할 수 있습니다. Foliole Aide에서는 ChatGPT 요금제에 포함된 Codex 사용량으로 앱 안에서 Codex를 직접 사용할 수 있습니다.

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### 계속 발전하는 주제 게시

계속 발전하는 주제를 내 사이트, WordPress 또는 Discourse에서 계속 업데이트할 수 있는 콘텐츠로 게시합니다.

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## 감사의 말

Piotr Woźniak과 Jarrett Ye에게 특별히 감사드립니다. SuperMemo, 점진적 읽기, FSRS가 없었다면 Foliole은 존재하지 않았을 것입니다.

다음 오픈 소스 프로젝트와 구성 요소에도 깊이 감사드립니다.

- better-sqlite3
- Capacitor
- CodeMirror 6
- Drizzle ORM
- Electron
- React
- SQLite
- TypeScript
- Vite

## 라이선스

Foliole은 **GNU Affero General Public License v3.0 only(`AGPL-3.0-only`)**로 배포되는 오픈 소스 소프트웨어입니다. 전체 약관은 [`LICENSE`](../../../LICENSE)를 참고하세요.

- **공개 소스 코드 및 GitHub Releases**: `AGPL-3.0-only` 라이선스가 적용됩니다. 직접 빌드한 버전도 `AGPL-3.0-only` 조건에 따라 자유롭게 빌드하고 사용할 수 있습니다.
- **공식 앱 스토어 배포판**: Campfirium Ltd.가 Apple App Store, Mac App Store, Google Play에 배포하는 공식 빌드는 AGPL-3.0이 아니라 저작권자가 각 스토어 약관에 맞게 별도로 라이선스하며, 오픈 소스 코드베이스와 동일한 기능을 제공합니다. [`STORE-LICENSE.md`](../../../STORE-LICENSE.md)를 참고하세요.
- **이전 코드 및 릴리스**: 이번 라이선스 변경 커밋(`d393c5ea9d71`) 이전에 공개된 모든 코드와 버전은 계속해서 Apache License 2.0이 적용됩니다.
- **상표권**: Foliole 이름, 로고 및 공식 앱 아이콘은 Campfirium Ltd.의 상표이며 AGPL-3.0으로 허가되지 않습니다.
- **외부 기여**: Foliole은 코드, 문서, 번역을 포함한 외부 Pull Request를 받지 않습니다. 버그 제보, 기능 아이디어, 질문은 GitHub Issues와 Discussions를 이용해 주세요. [`CONTRIBUTING.md`](../../../CONTRIBUTING.md)를 참고하세요.

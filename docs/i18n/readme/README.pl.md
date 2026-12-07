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

Spraw, aby czytanie naprawdę prowadziło do ukończenia.<br>
Przystępna aplikacja do czytania inkrementalnego.

Foliole jest w fazie beta i jest dostępne na macOS, Windows, Linux (wersja eksperymentalna), iOS i Android.<br>
Możesz też poznać Foliole dzięki [demo online](https://foliole.app/en/demo/).

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## Demo online

[Otwórz demo online](https://foliole.app/en/demo/)

Interaktywne lokalne demo w przeglądarce do wypróbowania Foliole bez instalacji.

## Demo

[Obejrzyj demo na YouTube](https://youtu.be/Cp-EaCVS-Ds)

## Zasady projektowe

### Open source

Kod źródłowy jest udostępniany na licencji GNU AGPL-3.0-only. Każdy może przejrzeć implementację i zbudować Foliole ze źródeł.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### Otwarte dane

Foliole używa bazy SQLite i udostępnia lustrzaną wersję Markdown, dzięki czemu materiały łatwiej czytać, przenosić i wykorzystywać ponownie.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### Local first

Bez systemu kont. Bez centralnej synchronizacji w chmurze. Wszystkie dane pozostają na twoich osobistych urządzeniach; urządzenia synchronizują się przez sieć lokalną.

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## Główne funkcje

### Natywne czytanie inkrementalne

Foliole opiera się na ideach czytania inkrementalnego Piotra Woźniaka i oferuje natywny przepływ pracy do wyodrębniania fragmentów, tworzenia cloze deletions oraz stopniowego dopracowywania materiałów bez opuszczania toku lektury.

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### Zintegrowane planowanie FSRS

Foliole integruje FSRS (Free Spaced Repetition Scheduler), otwarty i wydajny algorytm planowania powtórek.

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### Materiały do czytania w jednym miejscu

Foliole obsługuje materiały do czytania z różnych źródeł: pliki lokalne, dokumenty webowe, notatki zarządzane w Obsidianie, materiały eksportowane z Readwise Reader oraz tekst zaznaczony w innych aplikacjach.

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### Indeksowanie dokumentów zewnętrznych

Foliole indeksuje inne lokalne foldery na komputerze bez kopiowania lub przenoszenia oryginalnych plików, tworząc zewnętrzną bibliotekę dokumentów, którą można przeszukiwać, przeglądać i wykorzystywać na obsługiwanych klientach.

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### Obsługa złożonych treści

Foliole obsługuje Markdown, PDF, EPUB, formuły LaTeX, bloki kodu i inne potrzeby związane z renderowaniem treści.

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### Praca z wierszem poleceń i agentami

Pozwala Terminalowi i lokalnym agentom odczytywać, zapisywać i porządkować materiały w Foliole, a Foliole Aide udostępnia Codex bezpośrednio w aplikacji, korzystając z limitu zawartego w planie ChatGPT.

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### Publikowanie rozwijających się tematów

Zamienia rozwijające się tematy w treści, które można dalej aktualizować we własnej witrynie, WordPressie lub Discourse.

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## Podziękowania

Szczególne podziękowania dla Piotra Woźniaka i Jarretta Ye. Bez SuperMemo, czytania inkrementalnego i FSRS Foliole by nie powstało.

Dziękujemy również następującym projektom i komponentom open source:

- better-sqlite3
- Capacitor
- CodeMirror 6
- Drizzle ORM
- Electron
- React
- SQLite
- TypeScript
- Vite

## Licencja

Foliole to oprogramowanie open source udostępniane na licencji **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. Pełny tekst licencji znajduje się w [`LICENSE`](../../../LICENSE).

- **Publiczny kod źródłowy i GitHub Releases**: Udostępniane na licencji `AGPL-3.0-only`. Własne kompilacje można swobodnie budować i używać zgodnie z `AGPL-3.0-only`.
- **Oficjalne dystrybucje w sklepach z aplikacjami**: Oficjalne wersje publikowane przez Campfirium Ltd. w Apple App Store, Mac App Store i Google Play są licencjonowane oddzielnie na warunkach zgodnych z regulaminem danego sklepu (zamiast AGPL-3.0) i oferują tę samą funkcjonalność co otwarty kod źródłowy. Zobacz [`STORE-LICENSE.md`](../../../STORE-LICENSE.md).
- **Wcześniejszy kod i wydania**: Cały kod oraz wydania opublikowane przed commitem zmiany licencji (`d393c5ea9d71`) pozostają na licencji Apache License 2.0.
- **Znaki towarowe**: Nazwa Foliole, logo oraz oficjalne ikony aplikacji należą do Campfirium Ltd. i nie są objęte licencją AGPL-3.0.
- **Wkład zewnętrzny**: Foliole nie przyjmuje zewnętrznych pull requestów (w tym kodu, dokumentacji i tłumaczeń). Zgłoszenia błędów, pomysły i pytania można kierować w GitHub Issues i Discussions; zobacz [`CONTRIBUTING.md`](../../../CONTRIBUTING.md).

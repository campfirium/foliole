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

Haz que la lectura llegue realmente a completarse.<br>
Una app accesible de lectura incremental.

Foliole está en fase beta y está disponible para macOS, Windows, Linux (experimental), iOS y Android.<br>
También puedes explorar Foliole con la [demo en línea](https://foliole.app/en/demo/).

<p align="center">
  <img src="../../../assets/screenshots/foliole-desktop.png" alt="Foliole desktop app showing a document library, reading pane, and scheduling panel." width="900">
</p>

## Demo en línea

[Abrir la demo en línea](https://foliole.app/en/demo/)

Una demo interactiva local en el navegador para probar Foliole sin instalación.

## Demo

[Ver la demo en YouTube](https://youtu.be/Cp-EaCVS-Ds)

## Principios de diseño

### Código abierto

El código fuente es abierto bajo GNU AGPL-3.0-only. Cualquier persona puede revisar la implementación y compilar Foliole desde el código fuente.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Source.png" alt="Foliole desktop interface preview." width="900">
</p>

### Datos abiertos

Foliole usa una base de datos SQLite y ofrece un espejo en Markdown, para que los materiales sean más fáciles de leer, migrar y reutilizar.

<p align="center">
  <img src="../../../assets/screenshots/Open%20Data.png" alt="Foliole document library and reading workspace." width="900">
</p>

### Local first

Sin sistema de cuentas. Sin sincronización central en la nube. Todos los datos permanecen en tus dispositivos personales; los dispositivos se sincronizan por la red local.

<p align="center">
  <img src="../../../assets/screenshots/Local%20First.png" alt="Foliole local reading workspace." width="900">
</p>

## Funciones principales

### Lectura incremental nativa

Foliole se basa en las ideas de lectura incremental de Piotr Woźniak, con un flujo nativo para extraer pasajes, crear cloze deletions y refinar materiales sin salir del flujo de lectura.

<p align="center">
  <img src="../../../assets/screenshots/Native%20Incremental%20Reading.png" alt="Foliole reading pane with extracted notes." width="900">
</p>

### Planificación FSRS integrada

Foliole integra FSRS (Free Spaced Repetition Scheduler), un algoritmo abierto y eficiente para planificar repasos.

<p align="center">
  <img src="../../../assets/screenshots/Integrated%20FSRS%20Scheduling.png" alt="Foliole scheduling panel in the desktop app." width="900">
</p>

### Reúne tus materiales de lectura

Foliole gestiona materiales de lectura de distintas fuentes, ya sean archivos locales, documentos web, notas administradas en Obsidian, materiales exportados desde Readwise Reader o texto seleccionado en otras aplicaciones.

<p align="center">
  <img src="../../../assets/screenshots/Bring%20Reading%20Materials%20Together.png" alt="Foliole document list and reading sources." width="900">
</p>

### Indexa documentos externos

Foliole indexa otras carpetas locales de tu computadora sin copiar ni mover los archivos originales, creando una biblioteca externa que puede buscarse, consultarse y usarse en los clientes compatibles.

<p align="center">
  <img src="../../../assets/screenshots/Index%20External%20Documents.png" alt="Foliole document navigation and indexed folders." width="900">
</p>

### Soporte para contenido complejo

Foliole admite Markdown, PDF, EPUB, matemáticas en LaTeX, bloques de código y otras necesidades de renderizado de contenido.

<p align="center">
  <img src="../../../assets/screenshots/Complex%20Content%20Support.png" alt="Foliole complex content reading view." width="900">
</p>

### Flujos de trabajo con línea de comandos y agentes

Permite que Terminal y los agentes locales lean, escriban y organicen materiales en Foliole, mientras Foliole Aide incorpora Codex directamente en la aplicación usando el cupo incluido en tu plan de ChatGPT.

<p align="center">
  <img src="../../../assets/screenshots/Command-Line%20and%20Agent%20Workflows.png" alt="Foliole Aide working with materials in the desktop app." width="900">
</p>

### Publica temas en evolución

Convierte temas en evolución en contenido que puedes seguir actualizando en tu propio sitio, WordPress o Discourse.

<p align="center">
  <img src="../../../assets/screenshots/Publish%20Evolving%20Topics.png" alt="Foliole publishing settings for an evolving website." width="900">
</p>

## Agradecimientos

Gracias especialmente a Piotr Woźniak y Jarrett Ye. Sin SuperMemo, la lectura incremental y FSRS, Foliole no existiría.

Muchas gracias también a los siguientes proyectos y componentes de código abierto:

- better-sqlite3
- Capacitor
- CodeMirror 6
- Drizzle ORM
- Electron
- React
- SQLite
- TypeScript
- Vite

## Licencia

Foliole es software de código abierto bajo la **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. Consulta [`LICENSE`](../../../LICENSE) para ver los términos completos.

- **Código fuente público y GitHub Releases**: Licenciados bajo `AGPL-3.0-only`. Las compilaciones propias pueden crearse y usarse libremente bajo `AGPL-3.0-only`.
- **Distribuciones oficiales en tiendas de aplicaciones**: Las versiones oficiales publicadas por Campfirium Ltd. en Apple App Store, Mac App Store y Google Play se licencian por separado bajo condiciones compatibles con cada tienda en lugar de AGPL-3.0, con las mismas funciones que el código fuente abierto. Consulta [`STORE-LICENSE.md`](../../../STORE-LICENSE.md).
- **Código y versiones anteriores**: Todo el código y las versiones publicados antes del commit de cambio de licencia (`d393c5ea9d71`) siguen licenciados bajo Apache License 2.0.
- **Marcas registradas**: El nombre Foliole, el logotipo y los iconos oficiales pertenecen a Campfirium Ltd. y no están licenciados bajo AGPL-3.0.
- **Contribuciones**: Foliole no acepta pull requests externos (incluidos código, documentación y traducciones). Los reportes de errores, sugerencias y preguntas son bienvenidos en GitHub Issues y Discussions; consulta [`CONTRIBUTING.md`](../../../CONTRIBUTING.md).

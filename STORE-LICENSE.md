# Foliole Official App Store License Notice

Copyright (c) 2026 Campfirium Ltd. This notice defines the separate license terms granted by Campfirium Ltd. for official app store distributions of Foliole; public source code and GitHub Releases remain governed by [`LICENSE`](LICENSE) (`AGPL-3.0-only`).

## Dual-Licensing Structure

Foliole is developed from a single open-source codebase and distributed under two separate licensing tracks by its copyright holder, Campfirium Ltd.:

1. **Public Source Code and GitHub Releases (`AGPL-3.0-only`)**
   - The public source code in this repository, self-built builds, and official GitHub Releases are licensed under the **GNU Affero General Public License, version 3.0 only (`AGPL-3.0-only`)**. See [`LICENSE`](LICENSE) for the full license text.

2. **Official App Store Distributions (Separate Store License)**
   - Official builds published by Campfirium Ltd. on the **Apple App Store**, **Mac App Store**, and **Google Play** are **not** distributed under AGPL-3.0.
   - Instead, Campfirium Ltd. separately licenses those official store distributions to end users under the terms applicable to the respective store:
     - **Apple App Store & Mac App Store**: Subject to Apple's Standard Licensed Application End User License Agreement (Standard EULA) unless a custom EULA is specified on the store listing, together with Apple's App Store Terms and Conditions.
     - **Google Play**: Subject to Google Play's Terms of Service and a non-exclusive, non-transferable, revocable personal license from Campfirium Ltd. to install and use the official application on compatible devices, without modifying, reverse-engineering (except as permitted by applicable law), or redistributing the store package.
   - Official app store distributions provide the same core functionality as the open-source codebase; there are no closed-source proprietary feature tiers.

## Historical Releases and Commits

All code and releases published prior to the license change commit (`d393c5ea9d71`) remain licensed under the Apache License, Version 2.0. Those prior grants remain irrevocable. All commits and releases starting from the license change commit (`d393c5ea9d71`) onward are licensed under `AGPL-3.0-only` (public source and GitHub Releases) and this separate official store license arrangement.

## Trademarks and Branding

Neither `LICENSE` (AGPL-3.0) nor this notice grants any rights to use the trademarks, trade names, service marks, logos, or official app icons of **Foliole** or **Campfirium Ltd.** Unofficial builds, forks, or redistributions must not use the Foliole name or official branding in a way that implies endorsement or official distribution by Campfirium Ltd.

## Third-Party Open-Source Software

Official app store distributions and open-source builds incorporate third-party open-source software, each remaining governed by its own license terms (including MIT, ISC, BSD-2-Clause, BSD-3-Clause, Apache-2.0, SIL OFL-1.1, and EPL-2.0). Notably:

- **OpenAI Codex helper** (macOS): Apache License 2.0 (`codex/NOTICE.txt` and `codex/LICENSE` in macOS application resources).
- **Electron & Chromium** (Desktop): MIT, BSD, and other open-source licenses (`LICENSES.chromium.html` in desktop application packages).
- **SQLCipher & SQLite** (Mobile / Desktop): BSD-3-Clause and Public Domain.
- **ELK (`elkjs`)**: Elected under Eclipse Public License 2.0 (EPL-2.0) for official app store distributions; unmodified upstream source code is available at <https://github.com/kieler/elkjs>.
- **Noto Sans SC font**: SIL Open Font License 1.1 (`public/fonts/NotoSansSC-LICENSE.txt`).
- **PDF.js (`pdfjs-dist`)**: Apache License 2.0, including bundled CMap/WASM/standard font resources (with `LiberationSans` font files governed by GPL-2.0 with Red Hat's Font Exception, `pdfjs-resources/standard_fonts/LICENSE_LIBERATION`).
- **FSRS training WebAssembly module**: MIT and BSD-3-Clause (`src/features/review/model/vendor/fsrs-training/`).

## Commercial Licensing Inquiries

If you wish to distribute or integrate Foliole under terms other than `AGPL-3.0-only`, please contact Campfirium Ltd. at <mailto:hello@foliole.app>.

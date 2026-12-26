# Third-Party Notices & Commercial Compliance Inventory

This document records the third-party software components used by **AETHER**, their verified licenses, and required copyright/attribution notices.

AETHER maintains a **commercial-clean distribution policy**:
- **Zero bundled third-party model weights or non-commercial/copyleft datasets**: All third-party pretrained model catalogs (`@mlc-ai/web-llm`, Llama, Gemma, Qwen, DeepSeek, SmolLM) and external copyleft/restricted dataset scrapers (CC-BY-SA, CC-BY-NC, GPL/AGPL, ODbL, arXiv, Project Gutenberg) are removed/disabled (`local-models.manifest.json`).
- **Original AETHER code, data & voice identities**: Built-in knowledge entries in `server/universalLearning.ts` and voice personas (`AERIS`, `AETHER`, `LYRA`, `SERA`, `ORION`) are original to AETHER.
- **Permissive Open-Source Libraries**: All retained runtime and build dependencies use commercial-compatible permissive licenses (MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC). Required copyright and permission notices are preserved below.

---

## 1. Runtime Dependencies (`package.json`)

| Package | Version | License | Copyright / Attribution Notice |
| :--- | :--- | :--- | :--- |
| `@google/genai` | 3.11.1 | Apache-2.0 | Copyright Google LLC (licensed under Apache License 2.0) |
| `@pixiv/three-vrm` | 3.6.1 | MIT | Copyright (c) 2019-2026 pixiv Inc. |
| `dotenv` | 17.4.2 | BSD-2-Clause | Copyright (c) 2015, Scott Motte |
| `express` | 4.22.3 | MIT | Copyright (c) 2009-2014 TJ Holowaychuk; Copyright (c) 2013-2014 Roman Shtylman; Copyright (c) 2014-2015 Douglas Christopher Wilson |
| `firebase` | 13.5.1 | Apache-2.0 | Copyright Google LLC / Firebase (licensed under Apache License 2.0) |
| `highlight.js` | 11.13.0 | BSD-3-Clause | Copyright (c) 2006, Ivan Sagalaev |
| `jszip` | 3.10.2 | **MIT** *(elected from `MIT OR GPL-3.0-or-later`)* | Copyright (c) 2009-2016 Stuart Knightley, David Duponchel, Franz Buchinger, António Afonso |
| `lucide-react` | 0.546.0 | ISC | Copyright (c) 2013-2023 Cole Bemis (Feather); Copyright (c) 2025 Lucide Contributors |
| `motion` | 12.43.0 | MIT | Copyright (c) 2024 Motion B.V. |
| `node-red` | 5.0.12 | Apache-2.0 | Copyright OpenJS Foundation and other contributors (https://github.com/node-red/node-red) |
| `aedes` | 2.2.1 | MIT | Copyright (c) 2015-2025 Matteo Collina and Aedes contributors (https://github.com/moscajs/aedes) |
| `croner` | 11.2.1 | MIT | Copyright (c) 2015-2026 Hexagon / Linus Andersson (https://github.com/Hexagon/croner) |
| `playwright` | 1.66.1 | Apache-2.0 | Copyright Microsoft Corporation (https://github.com/microsoft/playwright) |
| `tesseract.js` | 7.0.0 | Apache-2.0 | Copyright (c) 2015-2025 Tesseract.js contributors (https://github.com/naptha/tesseract.js) |
| `sharp` | 0.35.6 | Apache-2.0 | Copyright (c) 2013-2026 Lovell Fuller and contributors (https://github.com/lovell/sharp) |
| `pixelmatch` | 8.0.0 | ISC | Copyright (c) 2015-2025 Mapbox (https://github.com/mapbox/pixelmatch) |
| `pngjs` | 7.0.0 | MIT | Copyright (c) 2015 Luke Page & Tim Golen (https://github.com/pngjs/pngjs) |
| `simple-git` | 4.3.0 | MIT | Copyright (c) 2012-2025 Steve King (https://github.com/steveukx/git-js) |
| `fuse.js` | 7.5.0 | Apache-2.0 | Copyright (c) 2025 Kiro Risk (https://github.com/krisk/Fuse) |
| `csv-parse` | 7.0.3 | MIT | Copyright (c) 2010-2026 Adaltas (https://github.com/adaltas/node-csv) |
| `js-yaml` | 5.6.1 | MIT | Copyright (c) 2011-2025 Vitaly Puzrin (https://github.com/nodeca/js-yaml) |
| `systeminformation` | 6.4.1 | MIT | Copyright (c) 2014-2026 Sebastian Hildebrandt (https://github.com/sebhildebrandt/systeminformation) |
| `clipboardy` | 5.3.2 | MIT | Copyright (c) Sindre Sorhus (https://github.com/sindresorhus/clipboardy) |
| `react` | 19.3.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates |
| `react-dom` | 19.3.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates |
| `react-markdown` | 10.1.0 | MIT | Copyright (c) Espen Hovlandsdal |
| `rehype-highlight` | 7.0.2 | MIT | Copyright (c) Titus Wormer |
| `remark-gfm` | 4.0.1 | MIT | Copyright (c) Titus Wormer |
| `three` | 0.187.0 | MIT | Copyright (c) 2010-2026 three.js authors |

> **Dual-License Election (`jszip`):** `jszip` is dual-licensed under `MIT OR GPL-3.0-or-later`. AETHER explicitly elects and distributes `jszip` solely under the **MIT License**.
> **System-Detected Host Binaries (Not Bundled):** AETHER detects host utilities when installed (without redistributing them): `FFmpeg` (`/usr/bin/ffmpeg`, LGPL/GPL depending on host build), `ImageMagick` (`/usr/bin/convert`, Apache-2.0-like ImageMagick License), and `Git` (`/usr/bin/git`, GPL-2.0 host tool invoked via `simple-git`).
> **License-Excluded Candidate:** `Skyvern` (`https://github.com/Skyvern-AI/skyvern`) is **excluded** under AETHER's permissive commercial-clean policy because it is licensed under **AGPL-3.0**. Playwright + local Vision/OCR (`sharp`, `pixelmatch`, `tesseract.js`) provides the compliant browser automation stack.
> **Downloaded Permissive Knowledge Datasets (`.aether-data/datasets/raw/`):**
> - `for-GET/know-your-http-well` (`status-codes.json`, `methods.json`, `headers.json`) — **Unlicense** (public domain).
> - `datasets/country-list` (`data.csv`) — **PDDL-1.0 / Open Data**.
> - `ozh/github-colors` (`colors.json`) — **WTFPL** (public-domain permissive).
> - `public-apis/public-apis` (`README.md`) — **MIT**.
> - `iamcal/emoji-data` (`emoji.json`) — **MIT**.
> - `lutangar/cities.json` (`cities.json`) — **CC-BY-4.0** (attribution: `lutangar/cities.json`, capped distributed sample of 10,000 entries indexed in SQLite FTS5).
> - `LeCoupa/awesome-cheatsheets` (languages, web, databases, DevOps/Linux tools) — **MIT**.
> - `trekhleb/javascript-algorithms` (`README.md`) — **MIT**.
> - `trimstray/the-book-of-secret-knowledge` (`README.md`) — **MIT**.
> - `microsoft/Web-Dev-For-Beginners`, `microsoft/ML-For-Beginners`, `microsoft/AI-For-Beginners` (`README.md`) — **MIT**.
> - `mtdvio/every-programmer-should-know` (`README.md`) — **CC-BY-4.0**.
> - `EbookFoundation/free-programming-books` (`free-programming-books-langs.md`, `free-programming-books-hi.md`) — **CC-BY-4.0**.
> - `sindresorhus/awesome` (`readme.md`) — **CC0-1.0**.
> - `jshttp/mime-db` (`db.json`) — **MIT**.
> - `haliaeetus/iso-639` (`iso_639-1.json`) — **MIT**.
> - `dmfilipenko/timezones.json` (`timezones.json`) — **MIT**.
> **Optional Lazy-Installed Engines (Not Bundled by Default):** The local Engine Manager can install optional engines into `.aether-engines/` only on explicit user action:
> - `@techstark/opencv-js` (`https://github.com/TechStark/opencv-js`) — **Apache-2.0**.
> - `n8n` (`https://github.com/n8n-io/n8n`) — **Sustainable Use License** (fair-code; `.ee.*` enterprise modules require an n8n Enterprise License). Requires explicit user license acceptance before download.
> - `home-assistant` (`https://github.com/home-assistant/core`) — **Apache-2.0** (requires host Python 3 + pip/venv).
> - `@nut-tree-fork/nut-js` (`https://github.com/nut-tree/nut.js`) — **Apache-2.0**.
> - `appium` (`https://github.com/appium/appium`) — **Apache-2.0**.
> - `browser-use` (`https://github.com/browser-use/browser-use`, **MIT**) and `robotframework` (`https://github.com/robotframework/robotframework`, **Apache-2.0**) — optional Python tools requiring host `python3-pip`.

---

## 2. Build, TypeScript & Development Dependencies

| Package | Version | License | Copyright / Attribution Notice |
| :--- | :--- | :--- | :--- |
| `@firebase/eslint-plugin-security-rules` | 0.0.2 | Apache-2.0 | Copyright Google LLC (licensed under Apache License 2.0) |
| `@tailwindcss/vite` | 4.3.5 | MIT | Copyright (c) Tailwind Labs, Inc. |
| `@types/express` | 4.17.25 | MIT | Copyright (c) Microsoft Corporation |
| `@types/node` | 22.20.8 | MIT | Copyright (c) Microsoft Corporation |
| `@types/react` | 19.3.4 | MIT | Copyright (c) Microsoft Corporation |
| `@types/react-dom` | 19.3.0 | MIT | Copyright (c) Microsoft Corporation |
| `@types/three` | 0.187.0 | MIT | Copyright (c) Microsoft Corporation |
| `@vitejs/plugin-react` | 6.3.1 | MIT | Copyright (c) 2019-present Yuxi (Evan) You and Vite contributors |
| `eslint` | 10.17.0 | MIT | Copyright OpenJS Foundation and other contributors |
| `tailwindcss` | 4.3.5 | MIT | Copyright (c) Tailwind Labs, Inc. |
| `tsx` | 4.23.16 | MIT | Copyright (c) Hiroki Osame |
| `typescript` | 7.1.2 | Apache-2.0 | Copyright (c) Microsoft Corporation (Apache License 2.0) |
| `vite` | 8.4.4 | MIT | Copyright (c) 2019-present VoidZero Inc. and Vite contributors |

> **Transitive Build Tool Note (`lightningcss`):** `@tailwindcss/vite` uses `lightningcss` (MPL-2.0) strictly as an internal build-time CSS compiler. AETHER makes no modifications to `lightningcss` and does not embed `lightningcss` into the compiled client bundle.

---

## 3. Android Companion (`android-companion/`)

- `androidx.core:core-ktx`, `androidx.appcompat:appcompat`, `androidx.activity:activity-ktx`, `androidx.webkit:webkit` — Copyright The Android Open Source Project, licensed under **Apache-2.0**.
- Kotlin Gradle Plugin (`org.jetbrains.kotlin.android`) — Copyright JetBrains s.r.o. and Kotlin contributors, licensed under **Apache-2.0**.

---

## 4. Standard License Texts (Summary of Obligations)

- **MIT / ISC / BSD-2-Clause / BSD-3-Clause:** Commercial use, modification, and distribution are permitted provided the original copyright notices and permission notices are retained in redistributions (fulfilled by this file and bundled package notices).
- **Apache-2.0:** Commercial use, modification, and distribution are permitted provided the license, copyright/attribution notices, and any `NOTICE` files (where applicable) are retained, and any modifications to Apache-licensed files are documented.

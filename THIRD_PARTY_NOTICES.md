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
| `react` | 19.3.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates |
| `react-dom` | 19.3.1 | MIT | Copyright (c) Meta Platforms, Inc. and affiliates |
| `react-markdown` | 10.1.0 | MIT | Copyright (c) Espen Hovlandsdal |
| `rehype-highlight` | 7.0.2 | MIT | Copyright (c) Titus Wormer |
| `remark-gfm` | 4.0.1 | MIT | Copyright (c) Titus Wormer |
| `three` | 0.187.0 | MIT | Copyright (c) 2010-2026 three.js authors |

> **Dual-License Election (`jszip`):** `jszip` is dual-licensed under `MIT OR GPL-3.0-or-later`. AETHER explicitly elects and distributes `jszip` solely under the **MIT License**.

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

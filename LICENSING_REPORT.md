# Licensing Report — Droid for Windows

Date: 2026-12-20
Status: Phase 0 licensing report and plan (documentation only). No Windows application code, build, dependency resolution, package-manager command, installer, or network fetch was run for this report. No legal conclusion or legal certainty is claimed; items flagged in §7 require review by qualified counsel before the affected component is distributed or promoted.
Repository: `deutche042-ctrl/droid-windows` (public; Phase 0 work on branch `phase-0/repository-and-audit`; see `docs/audit/github_bootstrap.md:6-14`).
Android reference (read-only, never modified): `<android-reference>` (placeholder for the local read-only checkout path, omitted from this public document) at HEAD `345d42c63c0235076f3a9ce1a7a80200e0c750f2` (`docs/audit/starting_state.md:10-16`).

## Citation convention and evidence level

- `android:<path>:<line>` — path relative to the Android reference root `<android-reference>/`. Several of these lines were read directly for this report; the rest rest on `docs/audit/licensing.md`, which read the same tree on 2026-12-20.
- `docs/audit/...` — Phase 0 audit notes in this workspace.
- `file:line` with no prefix — file in this repository.
- `cua/...` and `pi/...` references are cited through `docs/audit/cua_integration.md:7-19, 476-530`, which fetched those files on 2026-12-20 at the pinned snapshots recorded there. This report did not re-fetch upstream files or independent upstream license texts.
- **Assumption** marks a planning premise. **Not verified** marks a fact that was not observable from tracked files or was not checked here.

---

## 1. Summary

- **Project license.** The Android reference is **GPL-3.0**: the root `LICENSE` is the GNU GPL v3 text (`android:LICENSE:1-2, 4, 208-341`) with no project-specific copyright line (`docs/audit/licensing.md:96-99`), and the app bundles the same text as `0-droid.txt` (`android:app/src/main/assets/licenses/0-droid.txt:1-7`; `docs/audit/licensing.md:97`). The fork relationship and preserved GPL-3.0 are stated in `android:README.md:11-12, 182-191`, `android:app/src/main/assets/about.md:1-3`, and `android:docs/how-it-works.md:309`. Per ADR-011 (`PORTING_DECISIONS.md:372-395`) the Windows port stays **GPL-3.0**. This report lists what must be preserved and what is still missing. The project copyright line and GPL-3.0 §5(a)/(b) modification/date notice were added to root `LICENSE:1-19` and `README.md` in Phase 0; per-file modification notices for Android-derived source and the counsel items in §7, L-01 remain open.
- **Bundled vs downloaded on Android.** The Android APK bundles `sherpa-onnx` 2.0.2 (Apache-2.0 per app notices) with ONNX Runtime (MIT plus its third-party notices), `libproot.so` (Termux proot fork, GPL-2.0, statically linked with talloc 2.4.3, LGPL-3.0), ONNX Runtime 1.28 C headers (MIT), AndroidX/Kotlin/Compose/WebKit/Apache Commons (Apache-2.0 per app notices), `marked` v15.0.12 (MIT), and Material Symbols icons (Apache-2.0 per app notices) (`docs/audit/licensing.md:13-20, 106-190`). Models, agents, Alpine packages, Node/npm, and Pi are downloaded at setup/runtime, not in the APK (`android:app/src/main/assets/about.md:13-30`; `docs/audit/licensing.md:21, 192-226`).
- **Windows port baseline (Assumption: ADR-011/ADR-010/ADR-004/ADR-005 decisions are followed).** The planned Windows distribution is GPL-3.0 and bundles the project's own code plus: **MIT** `cua-driver` core from `trycua/cua` with its `LICENSE` and `THIRD_PARTY_NOTICES.md` (including the embedded Inter font under SIL OFL 1.1); **MIT** Pi Agent `@earendil-works/pi-coding-agent@1.10.0` with its locked transitive tree; **MIT** Node.js 26.15.1 with its license/notices; and the reused page assets (`marked` MIT, Material Symbols Apache-2.0 per existing notices) (`PORTING_DECISIONS.md:378-384`; `WINDOWS_ARCHITECTURE.md:205, 327-336`; `docs/audit/cua_integration.md:242-252`; `docs/audit/windows_platform_ci.md:90, 121, 131`). Tauri/Rust crates and React/frontend packages are not yet inventoried because no lockfiles exist (`PORTING_DECISIONS.md:380`; `WINDOWS_ARCHITECTURE.md:336`).
- **CUA core vs optional perception.** Official `cua-driver` core is **MIT** (repo `LICENSE.md` MIT, Copyright (c) 2025 Cua AI, Inc.; Rust workspace `"MIT"`; `@trycua/cua-driver` `"MIT"`). Its optional `cua-perception` extension is a separately installed artifact whose bundled **OmniParser icon detector is AGPL-3.0-only** (fine-tuned Ultralytics YOLO). Other CUA parts are separately licensed: Cua Spaces/bench/teleport/etc. are **FSL-1.1-MIT** (not used by Droid), the TS SDK's native runtime is **MIT AND MPL-2.0**, and the perception bundle also contains Apache-2.0 PP-OCR models, MIT ONNX Runtime, and AGPL/BSD/Apache exporter snapshots (`docs/audit/cua_integration.md:242-252`). Droid's Phase 0 baseline keeps `cua-perception` out of the distribution and the PoC (`PORTING_DECISIONS.md:381, 388`; `WINDOWS_ARCHITECTURE.md:380`).
- **Never bundled on Windows (Phase 0 baseline; unconditional project policy):** `cua-perception`/OmniParser (AGPL-3.0-only), Pocket TTS (described by the Android app as "for non-commercial use only"; likeness issue), Claude Code (proprietary, Anthropic terms), the device-specific Google Sans Flex font, Android `proot`/`talloc` (dropped with the Android runtime), and the other engines Codex/OpenCode are **unconditionally excluded** from the Windows distribution: never bundle, install, offer, or download; legal review cannot authorize bundling them under project policy (`PORTING_DECISIONS.md:381`; `docs/audit/licensing.md:206, 251, 257, 260-266`; `android:app/src/main/assets/about.md:15, 30`).
- **Top legal-review flags** (details in §7): GPL-3.0 modification/copyright notices and Corresponding Source/Installation Information; Pocket TTS's non-commercial restriction; the AGPL-3.0-only OmniParser boundary in `cua-perception` (and §13 network-use question); ONNX Runtime third-party notices (Intel MKL no-reverse-engineering clause and MPL-2.0 Eigen); Android proot/talloc static combination; missing model license texts/attribution; Apache-2.0 NOTICE/attribution gaps; runtime agent/package downloads; test-only dependencies; unresolved transitive inventories; WebView2 Runtime terms/notice; font/trademark items.

---

## 2. Project license and GPL-3.0 obligations

### 2.1 Android baseline

- **License text:** `android:LICENSE:1-2` is "GNU GENERAL PUBLIC LICENSE Version 3, 29 June 2007"; `android:LICENSE:4` is the stock FSF copyright line (`Copyright (C) 2007 Free Software Foundation, Inc.`). The root file contains no added project name or copyright-holder line (`docs/audit/licensing.md:96, 234`), and the bundled `android:app/src/main/assets/licenses/0-droid.txt:1` is titled `GNU General Public License 3.0: Droid` followed by the GPL text with no project copyright line at the end (`docs/audit/licensing.md:97, 235`).
- **Project documentation states GPL-3.0:** `android:README.md:24` ("Free and open source (GPL-3.0)"), `android:README.md:187-191` ("GPL-3.0 is preserved in this fork"), `android:app/src/main/assets/about.md:1, 3, 32`, and `android:docs/how-it-works.md:309, 311`.
- **Fork attribution to preserve:** `android:README.md:11-12` identifies `deutche042-ctrl/droid-android11` as a fork of `AlexanderDetkov/droid`; `android:README.md:184-190` credits AlexanderDetkov; `android:app/src/main/assets/about.md:3` contains the fork notice ("independent custom build by deutche042-ctrl of the original Droid by AlexanderDetkov, distributed under the same GNU General Public License 3.0, which is preserved"); `android:docs/how-it-works.md:309` says the fork is based on Droid by AlexanderDetkov and preserves GPL-3.0. `android:app/src/main/assets/about.md:1` and `android:README.md:188-190` also carry the independent-project/trademark disclaimer.
- **GPL-3.0 §5 source conveying conditions** (read in `android:LICENSE:208-233`): modified versions must carry prominent modification notices with dates (§5(a), `:214-215`), prominent notices that the work is released under this License and any §7 conditions (§5(b), `:217-220`), and must license the entire work as a whole under this License (§5(c), `:222-228`). §5(d) (`:230-233`) applies only to interactive user interfaces and is conditional on whether the upstream Program's interfaces display Appropriate Legal Notices.
- **GPL-3.0 §6 non-source conveying** (`android:LICENSE:245-341`): object-code distribution requires conveying machine-readable Corresponding Source; "Installation Information" for a User Product is defined at `:310-327`; a public network source offer is allowed at `:275-286`.
- **Fork hygiene gap:** `docs/audit/licensing.md:79-81, 102, 255` and `:27` report that a repository-wide `Copyright` search returned only Microsoft ONNX Runtime header lines (`android:app/src/main/cpp/onnxruntime/onnxruntime_c_api.h:1-2`, `onnxruntime_ep_c_api.h:1-2`, `onnxruntime_error_code.h:1-2`), and that the fork notice exists only in docs/assets, not in source files. This report did not repeat the repository-wide search; treat the absence of per-file notices as an audit finding requiring legal review (L-01).

### 2.2 What the Windows repository and distribution must preserve

This is the Phase 0 plan (Assumption: ADR-011 is followed; `PORTING_DECISIONS.md:379`):

1. **Keep the project under GPL-3.0 and preserve the Android notices.** Root `LICENSE` contains the verbatim GNU GPL v3 text starting at `LICENSE:21` (LF-normalized GPL-body SHA-256 `3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986`; the checked-out CRLF GPL body matches the Android reference `LICENSE` SHA-256 `230184f60bae2feaf244f10a8bac053c8ff33a183bcc365b4d8b876d2b7f4809`; FSF copyright and verbatim-copy notice now at `LICENSE:24-26`; "How to Apply These Terms" appendix), including the FSF copyright and verbatim-copy notice at `android:LICENSE:4-6` (`docs/audit/licensing.md:96, 234`), plus clear project copyright and license notices at `LICENSE:1-19` and in `README.md` ("License and modification notice"). Do not strip or replace the Android project's GPL-3.0 notice, fork attribution, or credits when adapting its code/assets (`android:README.md:182-191`; `android:app/src/main/assets/about.md:1-3`; `android:docs/how-it-works.md:309`).

   Notices to preserve verbatim or in equivalent form:

   > Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
   > Everyone is permitted to copy and distribute verbatim copies
   > of this license document, but changing it is not allowed.
   > — `android:LICENSE:4-6`

   > **Fork notice:** This is an independent custom build by deutche042-ctrl of the original Droid by AlexanderDetkov, distributed under the same GNU General Public License 3.0, which is preserved. Source, releases and issues for this build: https://github.com/deutche042-ctrl/droid-android11 (upstream original: https://github.com/AlexanderDetkov/droid).
   > — `android:app/src/main/assets/about.md:3`

   > This fork is maintained by [deutche042-ctrl](https://github.com/deutche042-ctrl) and is based on [Droid](https://github.com/AlexanderDetkov/droid) by AlexanderDetkov.
   > — `android:README.md:184-185`
2. **Add the §5(a)/(b) notices (done in Phase 0; counsel to confirm wording).** Root `LICENSE:1-19` and the README "License and modification notice" state prominently that Droid for Windows is a modified version of Droid, the modification date (beginning 2026-12-20), the project copyright (`Copyright (C) 2026 deutche042-ctrl and Droid for Windows contributors`), and that it is released under GPL-3.0 with no warranty (`android:LICENSE:214-220`). Confirm the exact legal name behind the `deutche042-ctrl` handle and whether and how to add modification notices to existing Android-derived source files; those remain legal-review items (L-01).
3. **Include third-party notices as part of the work.** Ship each bundled component's license and attribution notices with the app and in the repository: GPL-3.0 for Droid; MIT for `cua-driver` core (`LICENSE`, `THIRD_PARTY_NOTICES.md`) and Pi/Node; Apache-2.0 notices for reused Apache-2.0 assets (e.g., Material Symbols); MIT for `marked`; OFL-1.1 for the Inter font embedded in `cua-driver` (`docs/audit/licensing.md:262-270`; `docs/audit/cua_integration.md:252`; `PORTING_DECISIONS.md:382`).
4. **Provide Corresponding Source and Installation Information where applicable.** For public Windows binary releases, provide a clear source link and the Corresponding Source for the GPL-3.0 work and any GPL-3.0-compatible modifications. If the distribution is treated as a User Product under §6, Installation Information may be required (`android:LICENSE:245-341`, especially `:310-327`; `docs/audit/licensing.md:103, 255`). Whether a Windows installer triggers Installation Information obligations is for counsel (L-01).
5. **Retain the interactive legal notice decision.** The Android app's About/Licenses surfaces (`android:app/src/main/java/com/adetkov/droid/SettingsScreen.kt:335-376`) should be matched or improved; whether §5(d) requires more explicit no-warranty/legal-notice wording is for legal review (`docs/audit/licensing.md:104`, L-01). The plan is for the Windows About/Licenses UI to show the GPL-3.0 notice, source link, and all third-party license texts.
6. **Trademark disclaimer.** Keep the statement that the project is independent and not affiliated with or endorsed by Anthropic, OpenAI, or earendil-works (`android:app/src/main/assets/about.md:1`; `android:README.md:188-190`; `docs/audit/licensing.md:189, 270`).

### 2.3 Other copyleft components in the Android tree and their Windows disposition

- `libproot.so` bundles Termux's proot fork (GPL-2.0 per `android:app/src/main/assets/licenses/4-proot.txt:1-3`; source header `android:tools/proot/build.sh:3-5`) statically linked with talloc 2.4.3 (LGPL-3.0 per `android:app/src/main/assets/licenses/5-talloc.txt:1-3`; `android:tools/proot/build.sh:11-13, 43-49`). The Android release workflow attaches `proot-source.tar.gz` containing the cloned/patched proot sources, talloc source, `build.sh`, and `replace.h` (`android:tools/proot/build.sh:29-33`; `android:.github/workflows/build.yml:226-231, 232-246`; `android:README.md:158-167`). The Windows port drops proot/talloc with the Android runtime (`PORTING_DECISIONS.md:381`; `WINDOWS_ARCHITECTURE.md:444`), so the Windows distribution does not carry these obligations; the Windows port unconditionally excludes `proot`/`talloc` (never ported/bundled/installed/offered/downloaded; legal review cannot authorize); the Android release's source-attachment practice is reference-only (L-05). Note `android:tools/proot/replace.h:1-37` is project-authored and has no separate license header (L-12).
- `android:LICENSE:208-233` and `:245-341` are the sections cited above; no other GPL-family license text is bundled in the Android repo beyond the proot (GPL-2.0) and talloc (LGPL-3.0) notices (`docs/audit/licensing.md:228-245`).

---

## 3. Dependency and bundled-binary license inventory

**Evidence level.** The Android tables below come from tracked source/build files and the app's own notices, as recorded in `docs/audit/licensing.md`; upstream artifact contents (for example the `sherpa-onnx` AAR) were not inspected because the AAR is absent from the tree (`docs/audit/licensing.md:85-90, 167`). License names are the app's claims unless an upstream file was read. The Windows table is the Phase 0 planned bundle (ADR-011/ADR-010/ADR-004/ADR-005), not an existing build.

### 3.1 Android app — components bundled in the APK (source/build evidence)

| Component | Version / pin | License claimed or read | Evidence | Notes |
|---|---|---|---|---|
| Droid Android app | `versionName` default `0.12.0`; `applicationId com.deutche042.droid` (`android:app/build.gradle.kts:15-21`) | GPL-3.0 | `android:LICENSE:1-2`; `android:README.md:24`; `android:app/src/main/assets/licenses/0-droid.txt:1` | No project copyright line; see L-01. |
| `sherpa-onnx` AAR (file dependency) | 2.0.2, downloaded at build time from `https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.2/sherpa-onnx-2.0.2.aar`, SHA-256 `6420cfb8...9a80e` | Apache-2.0 per app notices | `android:app/build.gradle.kts:75-96, 106`; `android:app/src/main/assets/about.md:7`; `android:app/src/main/assets/licenses/1-apache.txt:1` | `app/libs/` is ignored (`android:.gitignore:10`); AAR not present; packaging excludes `libsherpa-onnx-c-api.so` and `libsherpa-onnx-cxx-api.so` (`android:app/build.gradle.kts:55-57`). Contents and bundled notices not verified (`docs/audit/licensing.md:88, 167-170`). |
| ONNX Runtime runtime (inside sherpa-onnx AAR) | 1.28.x per `android:app/src/main/cpp/turn.c:2-3`; C API version 28 (`android:app/src/main/cpp/onnxruntime/onnxruntime_c_api.h:43`) | MIT (`android:app/src/main/assets/licenses/2-onnxruntime.txt:1-23`; Microsoft headers `onnxruntime_c_api.h:1-2`) plus third-party notices (`6-onnxruntime-notices.txt`) | `android:app/src/main/cpp/turn.c:1-3, 27-29`; `android:app/src/main/java/com/adetkov/droid/Turn.kt:28-31` | Loaded as `libonnxruntime.so`; full third-party notice file has legal flags (L-04). |
| ONNX Runtime 1.28 C headers, compiled into `libturn.so` | Headers pin `ORT_API_VERSION 28` (`onnxruntime_c_api.h:43`) | MIT (`onnxruntime_c_api.h:1-2`) | `android:app/src/main/cpp/turn.c:1-8`; `android:app/src/main/cpp/onnxruntime/onnxruntime_c_api.h:1-2` | Compatible MIT notice included in APK via `2-onnxruntime.txt` (`docs/audit/licensing.md:163`). |
| `libproot.so` for `arm64-v8a` and `x86_64` (proot + talloc) | Termux proot commit `52d65a4dc140ca554d241a1438ddd4f6b00c9813`; talloc 2.4.3 with SHA-256 pin | GPL-2.0 (proot); LGPL-3.0 (talloc) per notices | `android:tools/proot/build.sh:3-13, 20-34, 39-53`; `android:app/src/main/assets/licenses/4-proot.txt:1-3`; `5-talloc.txt:1-3`; binaries `android:app/src/main/jniLibs/{arm64-v8a,x86_64}/libproot.so` | Statically linked; exact source tarball attached to Android releases (`android:.github/workflows/build.yml:226-246`). Combined-work/license-version question is L-05. |
| `marked` (page Markdown parser) | v15.0.12 | MIT; plus Markdown/John Gruber BSD-style notice | `android:app/src/main/assets/page/marked.min.js:1-5`; `android:app/src/main/assets/licenses/3-marked.txt:1-46`; served at `android:app/src/main/java/com/adetkov/droid/PageView.kt:353` | Reused in the Windows port in planned `assets/` (`WINDOWS_ARCHITECTURE.md:181-182`); preserve both notices. |
| Material Symbols icon font (`icons.woff2`) and vector drawables | `icons.woff2` bundled; drawables extracted paths | Apache-2.0 per `about.md:11` and `1-apache.txt:1`; `icons-LICENSE.txt` is generic Apache-2.0 text | `android:app/src/main/assets/about.md:11`; `android:app/src/main/assets/page/icons-LICENSE.txt:1-202`; `android:app/src/main/assets/page/icons.woff2`; served at `android:app/src/main/java/com/adetkov/droid/PageView.kt:355`; e.g. `android:app/src/main/res/drawable/ic_add.xml:3` | `icons-LICENSE.txt` has no explicit Material Symbols copyright/attribution line and is not shown in Licenses UI (`docs/audit/licensing.md:182, 190, 242`; L-07). |
| AndroidX / Compose / WebKit / Kotlin / Apache Commons | `core-ktx` 1.19.1; `lifecycle-runtime-ktx` 2.11.0; `activity-compose` 1.13.0; `compose-bom` 2026.09.00; `webkit` 1.18.0; `commons-compress` 1.28.0; Kotlin plugin 2.4.21 | Apache-2.0 per app notices | `android:gradle/libs.versions.toml:1-28`; `android:app/build.gradle.kts:98-111`; `android:app/src/main/assets/about.md:10`; `android:app/src/main/assets/licenses/1-apache.txt:1-25` | `commons-codec`/`commons-io`/`commons-lang` are listed in notices but only `commons-compress` is declared; exact resolved transitives not verified (`docs/audit/licensing.md:129, 137-138`). |
| Gradle wrapper / Gradle | 9.8.2 | Apache-2.0 | `android:gradle/wrapper/gradle-wrapper.properties:3`; manifest `SPDX-License-Identifier: Apache-2.0` and `META-INF/LICENSE` per `docs/audit/licensing.md:20, 67-74` | Build-time only, not in APK. |
| Android Gradle Plugin / Kotlin Compose compiler plugin | 9.5.0 / 2.4.21 | Apache-2.0 commonly; not independently verified from repo | `android:gradle/libs.versions.toml:2-3, 26-27`; `docs/audit/licensing.md:113-114` | Build-time only. |
| Android SDK / NDK / JDK | `compileSdk`/`targetSdk` 37; `ndkVersion 30.0.16248370`; Java 17 | Toolchain license terms; build-only | `android:app/build.gradle.kts:12, 18, 48-53`; `docs/audit/licensing.md:115-116` | Not redistributed in APK. |
| JUnit | 4.13.2 (`testImplementation`) | Not stated in repo; upstream likely EPL-1.0 (verify) | `android:gradle/libs.versions.toml:8, 23`; `android:app/build.gradle.kts:110`; `docs/audit/licensing.md:132` | Not in APK; L-09. |
| `org.json:json` | 20260814 (`testImplementation`) | Not stated in repo; JSON License historically with "Good, not Evil" clause (verify) | `android:gradle/libs.versions.toml:14`; `android:app/build.gradle.kts:111`; `docs/audit/licensing.md:133` | Test-only; main code uses Android platform `org.json`; L-09. |
| Page assets `droid.css`, `droid.js`, `icons.woff2`, `marked.min.js` | Project files | Project GPL-3.0 except marked (MIT) and icons (Apache-2.0 per notice) | `android:app/src/main/assets/page/`; `android:app/src/main/assets/page/droid.css:1-10` | No separate license header appears in the read portion of `droid.css:1-30`; `droid.js` was not inspected for this report. Treated as project code; preserve notices. |
| Font | None bundled in repo; app loads `/product/fonts/GoogleSansFlex-Regular.ttf` from the device or falls back to `FontFamily.Default`; pages serve the same device file | Not present in repo; device font, not redistributable as project asset | `android:app/src/main/java/com/adetkov/droid/Theme.kt:99-109`; `android:app/src/main/java/com/adetkov/droid/PageView.kt:354, 408`; `android:app/src/main/assets/page/droid.css:10, 17` | Do not copy into the Windows app; choose a licensed Windows font (L-11). |
| `docs/readme/*.png`, `*.webp` | Project documentation images | No separate license/third-party attribution found | `docs/audit/licensing.md:176` | Not app-bundled. |

### 3.2 Android app — models, agents, and packages downloaded at setup/runtime (not bundled)

These are absent from the Android repository/APK and are fetched by setup scripts (`docs/audit/licensing.md:192-226`). License names are the app's notices (`android:app/src/main/assets/about.md:13-30`; `android:docs/how-it-works.md:311-319`); full upstream license texts are not in the repo and were not fetched.

#### Voice/ASR/TTS models (Android only in Phase 0; Windows voice is deferred/optional, OD-08)

| Model | Version / source in Android code | License claimed by app | Integrity/notes | Evidence |
|---|---|---|---|---|
| Silero VAD | v6.2 from `snakers4/silero-vad` tag | MIT | SHA-256 pinned | `android:app/src/main/assets/about.md:22`; `android:app/src/main/java/com/adetkov/droid/Speech.kt:248-255`; `Setup.kt:579-588` |
| NVIDIA Parakeet Unified EN 0.6B | `sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-non-streaming`, ~500 MB | NVIDIA Open Model License | No SHA-256 pin on ASR archive | `about.md:23`; `Speech.kt:34-35, 240-242`; `Setup.kt:552-558` |
| NVIDIA Parakeet TDT 0.6B v2 | Legacy model for phones set up before Unified | CC-BY-4.0 | No v2 enum entry; legacy handling | `about.md:24`; `Speech.kt:60`; `docs/audit/licensing.md:200` |
| NVIDIA Parakeet TDT 0.6B v3 | `sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8`, ~490 MB | CC-BY-4.0 | No SHA-256 pin | `about.md:25`; `Speech.kt:36-37`; `Setup.kt:552-558` |
| Alibaba SenseVoice Small | `sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17`, ~160 MB | FunASR Model License 1.1 (attribution asked) | No SHA-256 pin | `about.md:26`; `Speech.kt:38-39`; `docs/how-it-works.md:319` |
| Qwen3-ASR 0.6B | `sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25`, ~880 MB | Apache-2.0 | No SHA-256 pin | `about.md:27`; `Speech.kt:40-41` |
| Pipecat Smart Turn v3.2 | `smart-turn-v3.2-cpu.onnx`, 9 MB; Hugging Face rev `f766f81d...` | BSD-2-Clause | SHA-256 pinned | `about.md:28`; `Turn.kt:14-18`; `Speech.kt:243-246`; `Setup.kt:568-577` |
| NVIDIA TitaNet small | `nemo_en_titanet_small.onnx`, ~38 MB | Apache-2.0 / NeMo | SHA-256 pinned | `about.md:29`; `VoiceMatch.kt:140-143`; `Setup.kt:607-622` |
| Kyutai Pocket TTS (ONNX export) | `sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2`, ~100 MB; sample `bria.wav` renamed `voice.wav` | "for non-commercial use only" | No SHA-256 pin; voice imitates "bria" sample | `about.md:30`; `docs/how-it-works.md:319`; `Setup.kt:560-566`; `Speech.kt:240, 264-267` |

#### Runtime agents, Linux environment, and packages (Android)

| Component | Version / source | License claimed by app | Notes |
|---|---|---|---|
| Alpine Linux minirootfs + packages | `latest-stable` index from `dl-cdn.alpinelinux.org`; `apk add bash ca-certificates curl git jq libgcc libstdc++ python3 ripgrep sqlite`; `apk upgrade` | "each under its own license" | Checksum comes from a live release index; not pinned to a release (`android:app/src/main/java/com/adetkov/droid/Setup.kt:38, 951-963`; `android:app/src/main/assets/setup/install.sh:89-90`; `about.md:16`). |
| Claude Code | `https://claude.ai/install.sh` downloaded and run; `claude update` | Anthropic's terms | Proprietary; must not be bundled in the Windows GPL-3.0 distribution (`android:app/src/main/assets/setup/install.sh:93-108`; `about.md:15`; `docs/audit/licensing.md:221, 257`). |
| Codex | `openai/codex` GitHub latest release, musl tarball, checksum from release `.digest` | Apache-2.0 claimed by app | Dynamic latest version (`android:app/src/main/assets/setup/bin/droid-install-engine:101-128`; `about.md:17`). Not bundled on Windows. |
| OpenCode | `anomalyco/opencode` GitHub latest release, musl asset | MIT claimed by app | Dynamic latest version; intended upstream identity not independently verified (`droid-install-engine:101-128`; `about.md:17`; `docs/audit/licensing.md:223, 279`). Not bundled on Windows. |
| Pi coding agent | npm `@earendil-works/pi-coding-agent`, `PI_VERSION=1.10.0`, with fallback to latest on registry refusal; `npm install -g --prefix /root/.local --ignore-scripts` | MIT claimed by app | npm transitive tree not locked/inventoried in Android (`android:app/src/main/assets/setup/bin/droid-install-engine:6-13, 51-95`; `about.md:18`). Windows ships a pinned, locked tree (ADR-004). |
| Node.js | `apk add nodejs npm`, fallback `nodejs-current`; requires Node ≥ 22.19 | MIT claimed by app | Windows ships official Node 26.15.1 Windows x64 zip with SHA-256 (`droid-install-engine:17-49`; `about.md:18`; `docs/audit/windows_platform_ci.md:121, 129`). |
| npm | `apk add npm` | Artistic-2.0 claimed by app | Android runtime only; Windows app never runs `npm` on the user's machine (`docs/audit/windows_platform_ci.md:130, 149`). |

### 3.3 Windows port — planned bundled components and obligations

**Evidence level:** planned inventory from ADR-004, ADR-005, ADR-010, ADR-011 and the architecture; no Windows application files or lockfiles exist yet (`WINDOWS_ARCHITECTURE.md:172-188`; `PORTING_DECISIONS.md:144-213, 346-395`).

| Component | Pin / source | License / notices (evidence) | Distribution plan / obligation |
|---|---|---|---|
| Droid for Windows own code | This repository | GPL-3.0 (decision: `PORTING_DECISIONS.md:379`) | Root `LICENSE` GPL-3.0 with project copyright and §5(a)/(b) modification/date notice at `LICENSE:1-19` (GPL text at `LICENSE:21`), matching README notice, source link, Corresponding Source/Installation Information as applicable; counsel confirmation of legal name and per-file notices remains open (L-01). |
| `cua-driver` core binaries: `cua-driver.exe`, `cua-driver-uia.exe`, `cua-cursor-theme.exe` | Pinned official release zip for x64; snapshot audited was `0.79.0`; Authenticode-signed by Cua AI, Inc. | MIT (Rust workspace `"MIT"`; repo MIT; `docs/audit/cua_integration.md:244-245`); bundle carries `LICENSE` and `THIRD_PARTY_NOTICES.md` including Inter font SIL OFL 1.1 (`cua/libs/cua-driver/rust/THIRD_PARTY_NOTICES.md:1-23, 45-51` per audit) | Bundle the signed binaries plus the zip's `LICENSE` and `THIRD_PARTY_NOTICES.md`; verify SHA-256/signatures at build/release time; keep Inter OFL notice (`PORTING_DECISIONS.md:188, 380`; `WINDOWS_ARCHITECTURE.md:205, 377`; `docs/audit/cua_integration.md:233-235, 252`). |
| `@trycua/cua-driver` TypeScript SDK | 0.79.0 (optional fallback only; not used in Phase 1) | MIT package; optional native packages `MIT AND MPL-2.0` (`cua_driver_node_runtime.node` derived from `uniffi-bindgen-react-native`) | Do not bundle in Phase 1 (`PORTING_DECISIONS.md:189, 202`). If adopted via the ADR-005 fallback, include MIT + MPL-2.0 notices and MPL source offer for `cua_driver_node_runtime.node` (L-03). |
| `cua-perception` extension | Optional, separately installed signed catalog (~425 MB test download) | Bundle is not MIT: AGPL-3.0-only OmniParser/YOLO detector; Apache-2.0 PP-OCR; MIT ONNX Runtime 1.26.0; AGPL/BSD/Apache exporter snapshots | **Never bundle, install, offer, or enable** (`PORTING_DECISIONS.md:381, 388`; `WINDOWS_ARCHITECTURE.md:380`; `docs/audit/cua_integration.md:236, 246-252`). |
| Pi Agent | `@earendil-works/pi-coding-agent@1.10.0` (MIT; ~25 MB, 1,355 files, 23 runtime deps; Node ≥ 22.19) | MIT (`docs/audit/windows_platform_ci.md:90`) | Ship locked `pi-runtime/package-lock.json` tree, Pi license/notices, and a generated license summary of all transitive dependencies (`WINDOWS_ARCHITECTURE.md:332, 336`; `docs/audit/windows_platform_ci.md:130-131`). Transitive tree not yet inventoried (L-10). |
| Node.js | Official Node.js Windows x64 zip **26.15.1**, SHA-256 `d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e` | MIT (`docs/audit/windows_platform_ci.md:121, 129`) | Stage at build time, verify SHA-256, ship Node `LICENSE` and external component notices (`docs/audit/windows_platform_ci.md:131`; `WINDOWS_ARCHITECTURE.md:331`). Node's external-component NOTICE set was not read in Phase 0. |
| Reused page assets: `droid.css`, `droid.js`, `marked.min.js`, `icons.woff2` | Copied/adapted from Android assets | `marked` MIT + Markdown BSD-style notice; `icons.woff2` and drawables Apache-2.0 per existing notice; `droid.css`/`droid.js` project GPL-3.0 | Carry `marked` license (`3-marked.txt`), Material Symbols attribution/license (`icons-LICENSE.txt` plus explicit attribution), and project notice (`docs/audit/licensing.md:180-184, 264-270`; `WINDOWS_ARCHITECTURE.md:181-182`). |
| Tauri 2 shell, Rust crates, React/TypeScript frontend and npm packages | Exact versions pinned in future lockfiles (`package-lock.json`, `src-tauri/Cargo.lock`) | Not yet inventoried; must be retrieved from lockfiles and upstream notices | Inventoried in Phase 2+; `cargo deny check` with `src-tauri/deny.toml` enforces the Rust policy (`PORTING_DECISIONS.md:380, 383`; `.github/workflows/ci.yml:318-326`). |
| Microsoft Edge WebView2 Runtime (Evergreen) | Required Windows runtime prerequisite; not bundled in Droid resources. Tauri default `webviewInstallMode: downloadBootstrapper` (online bootstrapper on Windows 10; Evergreen runtime is often preinstalled on Windows 11 and most Windows 10 devices); `offlineInstaller`/`fixedRuntime` only if separately chosen (`docs/audit/windows_platform_ci.md:168,177,195,428`; `WINDOWS_ARCHITECTURE.md:28,33`; `README.md:17`). | Microsoft's WebView2 Runtime license/terms; license text and notice/redistribution terms were **not fetched or read in Phase 0** (**not verified**; L-14) | Keep default `downloadBootstrapper` so the installer obtains Microsoft's runtime rather than redistributing WebView2 binaries; if an offline/fixed runtime is later chosen, audit Microsoft's redistribution and notice terms and include required notices before release (`docs/audit/windows_platform_ci.md:177`; `PORTING_DECISIONS.md:380,383`). |
| Windows UI/page font | To be selected (e.g., a licensed font or system fallback) | Not bundled yet | Do not copy Google Sans Flex; include the selected font's license (L-11; `docs/audit/licensing.md:186-188, 260`; `WINDOWS_FEATURE_PARITY.md:341`). |
| Runtime model/engine downloads | None by default in Phase 0 | n/a | Any future download must be explicit/user-initiated, SHA-256 pinned, with its own license/attribution; no silent copyleft/non-commercial downloads (`PORTING_DECISIONS.md:384`; `docs/audit/licensing.md:265`). |

**Build-time only, not redistributed:** Node/npm on CI, Rust toolchain, `cargo-audit`, `cargo-deny`, MSVC build tools, GitHub Actions (`.github/workflows/ci.yml:272-326`).

### 3.4 Explicitly excluded from the Windows distribution

| Excluded item | Reason / evidence |
|---|---|
| `cua-perception` and its OmniParser detector | AGPL-3.0-only detector in a separately licensed bundle; kept out of the GPL-3.0 distribution and PoC as Phase 0 policy (§4.3; GPLv3 §13 permits combination, but AGPLv3 §13 network obligations would apply; L-03) (`docs/audit/cua_integration.md:246-252`; `PORTING_DECISIONS.md:381, 388`). |
| Kyutai Pocket TTS | App notice says "for non-commercial use only"; extra restriction conflicts with GPL-3.0's permissions and §7 no-additional-restrictions rule as flagged in audit; also voice-likeness issue (`android:app/src/main/assets/about.md:30`; `docs/audit/licensing.md:206, 251, 265`; `PORTING_DECISIONS.md:381, 393`). ADR-011's exclusion governs; `WINDOWS_FEATURE_PARITY.md:281, 284` now record the exclusion in VOICE-01/VOICE-04. |
| Claude Code | Proprietary, Anthropic terms; not GPL-3.0-compatible to bundle (`android:app/src/main/assets/about.md:15`; `android:app/src/main/assets/setup/install.sh:93-108`; `docs/audit/licensing.md:221, 257`). |
| Codex, OpenCode | Not bundled on Windows; no Windows build compatibility verified (`PORTING_DECISIONS.md:381`; `WINDOWS_ARCHITECTURE.md:324`; `WINDOWS_FEATURE_PARITY.md:418`). If ever added, verify licenses/NOTICE (Codex claimed Apache-2.0; OpenCode claimed MIT; `about.md:17`). |
| Android `proot` / `talloc` | Not used on Windows; dropped with the Android runtime (`PORTING_DECISIONS.md:381`; `WINDOWS_ARCHITECTURE.md:444`; `docs/audit/android_architecture.md:678, 735`). |
| Google Sans Flex | Device-specific Android system font, not in the repo; do not copy (`android:app/src/main/java/com/adetkov/droid/Theme.kt:99-109`; `docs/audit/licensing.md:188, 260`). |
| Android voice models and other runtime downloads | Voice deferred/optional; models carry CC-BY/FunASR/NVIDIA/BSD/MIT/Apache obligations and lack bundled texts (L-06; `PORTING_DECISIONS.md:384, 393`; `docs/audit/licensing.md:208-210, 254`). |
| Portable Bash shell (e.g., Git Bash) | Not selected by default; if adopted later it adds third-party license obligations (`PORTING_DECISIONS.md:334, 506`; `docs/audit/windows_platform_ci.md:146`). |

---

## 4. CUA Driver: MIT core vs optional AGPL perception and other separately licensed products

This section records the evidence from `docs/audit/cua_integration.md` §10 (`:242-252`) and the Phase 0 decision in ADR-005/ADR-011. Upstream files were fetched by that audit at `trycua/cua` tree SHA `62cbf174d7d79b8fce8c684a7a80cadbe3a3b2fb` (`docs/audit/cua_integration.md:9-11`); this report did not re-fetch them.

### 4.1 The MIT-licensed `cua-driver` core

- Repository root `LICENSE.md` is **MIT**, Copyright (c) 2025 Cua AI, Inc.; it covers the repo unless a subdirectory has its own license. Most of the repo is MIT, including the CUA SDK/CLI/daemon, **Cua Driver**, and Lume (`docs/audit/cua_integration.md:244`; `cua/LICENSE.md:1-21`; `cua/legal/LICENSING.md:5-17, 155-164`).
- The Rust workspace `libs/cua-driver/rust/Cargo.toml:21-26` declares license `"MIT"`; the `@trycua/cua-driver` TypeScript package (`libs/cua-driver/typescript/package.json:2-5`) declares `"license": "MIT"` (`docs/audit/cua_integration.md:245`).
- The Windows release zip contains the executables and SDK files (`cua-driver.exe`, `cua-cursor-theme.exe`, `cua-driver-uia.exe`, `cua_driver_sdk.dll`, `cua_driver_node_runtime.node`, `cua_driver_abi.h`) plus `LICENSE` and `THIRD_PARTY_NOTICES.md` (`cd-rust-cua-driver.yml:570-596` per `docs/audit/cua_integration.md:233, 245`). All five executables/DLLs are Authenticode-signed by Cua AI, Inc. (`docs/audit/cua_integration.md:131, 233`).
- `THIRD_PARTY_NOTICES.md` credits MIT projects (trope-cua, Interface-Agent, yabai, QuickJS-ng, rquickjs, T3 Code), the **Inter font under SIL OFL 1.1** embedded in the agent-cursor badge, and other crates under other licenses (`cua/libs/cua-driver/rust/THIRD_PARTY_NOTICES.md:1-23, 45-51` per `docs/audit/cua_integration.md:245`). The bundling plan preserves this file and the Inter OFL notice (`PORTING_DECISIONS.md:380`; `WINDOWS_ARCHITECTURE.md:377`; `docs/audit/cua_integration.md:252`).

### 4.2 Separately licensed components in and around `trycua/cua`

| Component | License | Where / evidence | Relevance to Droid |
|---|---|---|---|
| `cua-perception` bundle — OmniParser icon detector (Microsoft OmniParser v2.0, fine-tuned Ultralytics YOLO) | **AGPL-3.0-only** | `cua/libs/cua-driver/docs/perception-third-party-notices.md:51-73`; `rust/crates/cua-perception/models/THIRD_PARTY_NOTICES.md:24-32`; `MODEL_LEDGER.md`; Cua decision 2026-09-24 not to relicense (`docs/audit/cua_integration.md:247`) | **Not bundled, installed, offered, or enabled**; `parse_visual_regions` returns `not_installed` (`docs/audit/cua_integration.md:236, 252`). |
| `cua-perception` bundle — PP-OCRv5 mobile detector/English recognizer | Apache-2.0 | `perception-third-party-notices.md:75-88`; `models/THIRD_PARTY_NOTICES.md:42-49` (`docs/audit/cua_integration.md:248`) | Only inside the excluded perception bundle. |
| `cua-perception` bundle — ONNX Runtime CPU v1.26.0 | MIT | `perception-third-party-notices.md:90-100`; `models/THIRD_PARTY_NOTICES.md:16-22` (`docs/audit/cua_integration.md:249`) | Only inside the excluded perception bundle; not the Android ONNX Runtime 1.28. |
| `cua-perception` exporter source snapshots | AGPL-3.0-only Ultralytics; BSD-3-Clause PyTorch/torchvision; Apache-2.0 ONNX/OnnxSlim | `models/THIRD_PARTY_NOTICES.md:34-40` (`docs/audit/cua_integration.md:250`) | Only relevant if the extension/export material is redistributed; excluded. |
| `@trycua/cua-driver` optional native packages (`@trycua/cua-driver-win32-x64-msvc`, etc.) | `"MIT AND MPL-2.0"` because `cua_driver_node_runtime.node` derives from `uniffi-bindgen-react-native` (MPL-2.0) | `libs/cua-driver/scripts/build-npm-packages.mjs:42-50, 71-105`; `node-runtime-NOTICE.md:1-16`; `package.json` optional deps (`docs/audit/cua_integration.md:176, 245`) | Not used in Phase 1 (MCP path). If the TS SDK is ever adopted, include MPL-2.0 notice/source-offer obligations (`docs/audit/cua_integration.md:252`; `PORTING_DECISIONS.md:395`). |
| Cua Spaces, `cua-spacesd`, Keyvault, teleport, streaming client/codecs/viewers, `cua-driver-bench` | FSL-1.1-MIT (source-available) | `cua/legal/LICENSING.md:12-17, 84-118, 184-190` (`docs/audit/cua_integration.md:244`) | Not needed by Droid; do not vendor these; MIT parts never depend on FSL parts (per audit). |
| Inter font embedded in the agent-cursor badge | SIL OFL 1.1 | `cua/libs/cua-driver/rust/THIRD_PARTY_NOTICES.md:1-23, 45-51` (`docs/audit/cua_integration.md:245, 252`) | Preserve the OFL notice with the bundled driver. |
| `cua-driver` core / TS SDK / Pi | MIT | See §4.1 and `docs/audit/cua_integration.md:35, 244-245`; Pi `docs/audit/windows_platform_ci.md:90` | Bundled/planned; MIT notices retained. |

### 4.3 Why the MIT core and AGPL-3.0-only perception must stay separate for Droid

- The default `cua-driver` build has **no** `cua-perception` dependency (`libs/cua-driver/rust/crates/cua-driver/Cargo.toml`, `libs/cua-driver/README.md:8-26`, `docs/perception-extension.md:8-12` per `docs/audit/cua_integration.md:246`). The perception worker crate source is MIT (`models/THIRD_PARTY_NOTICES.md:13-14`), but the installed extension bundle is not MIT as a whole because it ships the AGPL-3.0-only detector and other third-party models (`docs/audit/cua_integration.md:246-250`).
- Redistributing the perception extension triggers AGPL-3.0 obligations (include AGPL-3.0 text, notices, model/source ledgers, SBOM, corresponding source, pinned source model and conversion/export material); hosted/network use of the modified ONNX detector can trigger AGPL-3.0 §13 source-offer obligations (`docs/audit/cua_integration.md:251`; `perception-third-party-notices.md:12-49`). Cua's own docs say "If your organization does not accept AGPL components, do not install the extension"; the default Driver keeps working and `parse_visual_regions` returns `not_installed` (`docs/audit/cua_integration.md:251`).
- The audit's Droid-specific conclusion (`docs/audit/cua_integration.md:252`) is the Phase 0 baseline: cua-driver core (MIT), Pi (MIT), and the TS package (MIT; optional native package MIT AND MPL-2.0) are not copyleft-incompatible, while the AGPL-3.0-only OmniParser detector is a separate work/bundle that would impose AGPL source/network obligations. GPLv3 §13 (`LICENSE:572-581`) expressly permits linking or combining a GPLv3 covered work with AGPLv3 code and conveying the resulting work, with AGPLv3 §13 network obligations applying to the combination as such; the Phase 0 exclusion is therefore a distribution-policy choice, not a claim of license incompatibility, and remains flagged for counsel (L-03). **Keep perception out of Droid's distribution and out of the PoC** (`PORTING_DECISIONS.md:188, 206, 381, 388`; `WINDOWS_ARCHITECTURE.md:380`).
- Release-zip obligations that remain for the MIT core: include the zip's `LICENSE` and `THIRD_PARTY_NOTICES.md` and the Inter OFL notice; do not run the upstream installer (`install.ps1`, which self-elevates for an autostart task, `docs/audit/cua_integration.md:130, 234`) and do not redistribute the SDK native files unless the TS SDK fallback is chosen (`docs/audit/cua_integration.md:233-235, 252`; `PORTING_DECISIONS.md:188`; `WINDOWS_ARCHITECTURE.md:377-378`).

---

## 5. Third-party notice maintenance

### 5.1 Android notice set (baseline to preserve/adapt)

The Android repo tracks these license/notice files (`docs/audit/licensing.md:42-52, 228-245`):

| File | Content | Coverage / gaps |
|---|---|---|
| `android:LICENSE` | GNU GPL v3 text, standard template (`:1-2, 4`; appends "How to Apply" appendix at `:623-674` per audit) | Project license; no project copyright line or modification date (`docs/audit/licensing.md:96-99, 234`). |
| `android:app/src/main/assets/licenses/0-droid.txt` | `GNU General Public License 3.0: Droid` + GPL-3.0 text (`:1-7`) | Shown in About → Licenses; no project copyright line (`docs/audit/licensing.md:97, 235`). |
| `android:app/src/main/assets/licenses/1-apache.txt` | `Apache License 2.0: Android Jetpack, Kotlin, sherpa-onnx, Material Symbols, Apache Commons`; Apache Commons Compress/Codec/IO/Lang copyright notices (`:1-25`) + Apache-2.0 text | Generic; no separate AndroidX/Kotlin/sherpa-onnx/Material Symbols copyright/NOTICE attribution (`docs/audit/licensing.md:184, 236`). |
| `android:app/src/main/assets/licenses/2-onnxruntime.txt` | `MIT License: ONNX Runtime`; Microsoft MIT text (`:1-23`) | Covers ONNX Runtime; third-party components are in `6-onnxruntime-notices.txt`. |
| `android:app/src/main/assets/licenses/3-marked.txt` | `MIT License: marked`; Marked MIT (`:11-32`) + Markdown/John Gruber BSD-style notice (`:34-46`) | Covers marked; version `v15.0.12` is recorded in `marked.min.js:1`. |
| `android:app/src/main/assets/licenses/4-proot.txt` | `GNU General Public License 2.0: proot (Termux's fork)` (`:1-3`) + GPL-2.0 text | Source attached to Android releases (`README.md:163-167`; `build.yml:226-247`). |
| `android:app/src/main/assets/licenses/5-talloc.txt` | `GNU Lesser General Public License 3.0: talloc, linked into proot` (`:1-3`) + LGPL-3.0 text | Claims LGPL "adds to" GPL-3.0; combined-work review L-05. |
| `android:app/src/main/assets/licenses/6-onnxruntime-notices.txt` | `Third-party notices: ONNX Runtime`; 6,123-line notice set (`:1-6123`) | Includes Intel MKL / Intel Simplified Software License (`:24-40`, no-reverse-engineering at `:39`) and MPL-2.0 Eigen (`:417-422` per audit); verify actual AAR contents (L-04). |
| `android:app/src/main/assets/page/icons-LICENSE.txt` | Apache License 2.0 text only (first line blank; no title/copyright line) (`:1-202`) | Not read by `LicensesScreen`, which scans only `assets/licenses` (`SettingsScreen.kt:354-376`; `docs/audit/licensing.md:190, 242`). |
| `android:app/src/test/java/com/adetkov/droid/LicensesTest.kt` | Unit test for paragraph wrapping only (`:1-14`) | Not a compliance test (`docs/audit/licensing.md:30, 243`). |

No other `NOTICE`, `COPYING`, or license file exists in the tracked Android repository (`docs/audit/licensing.md:245`). Android CI has no license-compliance scanner; it runs tests/lint/assemble only (`android:.github/workflows/build.yml:27-28, 162, 216`; `docs/audit/licensing.md:30, 140`).

### 5.2 Gaps in the Android notice set (do not repeat on Windows)

1. **Model license texts absent.** `assets/licenses/` contains only built-in components 0–6; full model licenses (NVIDIA Open Model License, CC-BY-4.0, FunASR 1.1, BSD-2-Clause, MIT, Apache-2.0) are not there, and `LicensesScreen` reads only `assets/licenses` (`android:SettingsScreen.kt:354-376`; `android:app/src/main/assets/about.md:20-30`; `docs/audit/licensing.md:26, 208-210, 254`).
2. **`icons-LICENSE.txt` not displayed and generic.** It is in `assets/page/` and not scanned; it lacks an explicit Material Symbols copyright/attribution line (`docs/audit/licensing.md:182, 190, 242`).
3. **Apache-2.0 NOTICE/attribution.** `1-apache.txt` carries Apache Commons copyright lines but not separate upstream copyright/NOTICE files for AndroidX/Kotlin/sherpa-onnx/Material Symbols (`docs/audit/licensing.md:184, 236, 256`).
4. **GPL-3.0 fork notices.** No project copyright line in `LICENSE`/`0-droid.txt`; no per-source-file modification notices; fork attribution only in docs (`docs/audit/licensing.md:102, 255`; L-01).
5. **Downloaded-agent/OS package licenses** are summarized in `about.md` only, with no full texts in the repo (`docs/audit/licensing.md:214-226, 245`).

### 5.3 Windows notice maintenance plan

The plan (Assumption: ADR-011 and ADR-010 are followed; `PORTING_DECISIONS.md:382-384`; `WINDOWS_ARCHITECTURE.md:205, 336`):

- **Root repository files.** `LICENSE` (GPL-3.0 text preserved verbatim starting at `LICENSE:21`, including the FSF notice and appendix), project copyright/license/modification notices at `LICENSE:1-19` and in `README.md`, and a top-level third-party notices file (`THIRD_PARTY_NOTICES.md`) covering all bundled components and their full license texts where required (to be added when components are bundled). Preserve the Android project's fork attribution, credits, and independent-project disclaimer (`android:README.md:182-191`; `android:app/src/main/assets/about.md:1-3`; `android:docs/how-it-works.md:309`).
- **Bundled component notices.** Keep each license file shipped with its component rather than paraphrasing: `cua-driver` zip `LICENSE` and `THIRD_PARTY_NOTICES.md` (including Inter OFL 1.1); Node.js `LICENSE` and external-component license/notice files; Pi's license/notices and the generated license summary of its locked npm tree; `marked` MIT + Markdown notice; Apache-2.0 license and any upstream NOTICE for reused Material Symbols/Tauri/Rust/frontend components (`docs/audit/licensing.md:264-270`; `docs/audit/windows_platform_ci.md:131`; `PORTING_DECISIONS.md:380, 382`).
- **Windows-specific additions.** GPL-3.0 for Droid Windows; project copyright line and GPL §5(a)/(b) modification/date notice (present at `LICENSE:1-19` and in README); source link; `notices/` or equivalent under `assets/`/`resources/` (planned layout: `assets/... licenses/notices`, `WINDOWS_ARCHITECTURE.md:181-182`); full license texts for any model downloaded in the future (`docs/audit/licensing.md:267`; `PORTING_DECISIONS.md:384`).
- **In-app About/Licenses.** The Windows About/Licenses screen should show `about.md` content (rewritten for Windows) plus every bundled license/notice — not only a single folder scan that excludes some files as Android does. It should include the full texts for any models actually used and keep the trademark disclaimer (`docs/audit/licensing.md:190, 254, 267, 270`; `PORTING_DECISIONS.md:382`). No Android-model text is required in the Phase 0/initial Windows app if voice is deferred, but any later model download must add its texts (`PORTING_DECISIONS.md:393-394`).
- **Source distribution.** Publish the GPL-3.0 Corresponding Source for the Windows port and provide source access from the release page; attach/offer any sources required by bundled third-party licenses (e.g., MPL if the TS SDK fallback is ever used); `proot`/`talloc` are unconditionally excluded from the Windows distribution (`docs/audit/licensing.md:255, 264-268`; `docs/audit/cua_integration.md:252`).

### 5.4 When notices must be revisited

- Every pinned-binary upgrade or replacement: Node, Pi, `cua-driver` release zip, font, page assets.
- Every addition to `bundle.resources` or `assets/`: verify license is on the allowed list or cleared by counsel and add its notice text before merge (`PORTING_DECISIONS.md:383`; `WINDOWS_ARCHITECTURE.md:205`).
- Every new runtime download (models, optional engines): add license/attribution to the not-yet-existing download manifest and in-app Licenses (`PORTING_DECISIONS.md:384`; `docs/audit/licensing.md:265`).
- Every dependency lockfile change: regenerate the license summary and review new transitive packages (`PORTING_DECISIONS.md:383`).
- Release checklist: confirm notices present in the installed resource tree and installer output, and that no excluded component (perception, Pocket TTS, Claude Code, Google Sans Flex, proot) is present (`PORTING_DECISIONS.md:381`; `docs/audit/cua_integration.md:456`).

---

## 6. License inventory process

### 6.1 Policy baseline (proposed; counsel to confirm)

This table is a working triage policy, not a legal opinion. ADR-011 sets the GPL-3.0 baseline and the exclude list (`PORTING_DECISIONS.md:378-384`). `cargo-deny` is expected to enforce the Rust-crate portion once `src-tauri/deny.toml` exists (`PORTING_DECISIONS.md:380, 383`; `.github/workflows/ci.yml:318-326`; `docs/audit/windows_platform_ci.md:218`).

| Category | Components / examples | Handling |
|---|---|---|
| Allowed without extra license action (still collect notices) | MIT (Pi, Node, `cua-driver` core, `marked`); Apache-2.0 (per `NOTICE` obligations); BSD-2-Clause (Smart Turn, if voice added); BSD-3-Clause; ISC; SIL OFL 1.1 font (Inter); project GPL-3.0 | Include copyright/license/NOTICE text and attribution; keep in inventory and in-app Licenses. |
| Allowed only with explicit notice/relinking/source-offer handling and review | MPL-2.0 (e.g., `cua_driver_node_runtime.node` if TS SDK adopted, MPL Eigen in ONNX Runtime notices); EPL-1.0/JSON License (test-only cases on Android; verify before redistributing); Apache-2.0 components whose upstream `NOTICE` has not yet been collected | Record the exact file/version; preserve notices and source offer where required; do not ship until review sign-off (L-03, L-04, L-05, L-09). |
| **Unconditionally excluded — never bundle, install, offer, or download (legal review cannot authorize)** | AGPL-3.0-only `cua-perception`/OmniParser bundle; non-commercial/likeness-restricted Pocket TTS; proprietary Claude Code; device-specific Google Sans Flex font; Android `proot`/`talloc`; FSL-1.1-MIT Cua Spaces/bench/teleport; other engines Codex/OpenCode | Hard exclusion for Droid; `cargo deny`/resource allowlist/checksum manifest must reject them; `parse_visual_regions` returns `not_installed`; all release checklists must confirm absence (L-02, L-03, L-11). |
| Intel Simplified Software License (MKL) | Present in Android ONNX Runtime notices (`6-onnxruntime-notices.txt:24-40`) | Flagged for review before any Windows ONNX Runtime/sherpa-onnx packaging (L-04). |

### 6.2 Automated checks (existing CI and Phase 1+ requirements)

| Check | Current state | What it covers / gap |
|---|---|---|
| Lockfiles + `npm ci` / `cargo --locked` | `ci.yml` already runs `npm ci` for frontend (`:170, 219, 282`), `npm ci --prefix pi-runtime` when the lockfile exists (`:287-298`), and `cargo audit`/`cargo deny` in `src-tauri` (`:311-326`); no lockfiles/apps exist in Phase 0 | Lockfiles (`package-lock.json`, `pi-runtime/package-lock.json`, `src-tauri/Cargo.lock`) must be committed when the app is created; no floating versions (`PORTING_DECISIONS.md:152, 383, 409`). |
| `npm audit --audit-level=high` | Present (`ci.yml:279-285`); Pi runtime audit present when lockfile exists (`:287-298`) | Security advisories, not a license inventory. |
| `cargo audit` | Present (`ci.yml:311-316`) | RustSec advisories, not licenses. |
| `cargo deny check` + `src-tauri/deny.toml` | Present and requires `deny.toml` (`ci.yml:318-326`) | Enforces Rust license/bans/sources policy; `deny.toml` does not exist yet. |
| `actions/dependency-review-action` | Present on PRs (`ci.yml:328-341`, `fail-on-severity: high`) | Dependency changes on PRs; not a full license report. |
| License summary / SBOM of shipped resources | Not present | Must be generated for frontend npm, `pi-runtime` npm, Rust crates, and non-package bundle resources (Node zip, `cua-driver` zip, fonts, assets); Phase 0 has no script or artifact for this (`PORTING_DECISIONS.md:383`; `WINDOWS_ARCHITECTURE.md:336`). |
| Resource allowlist + checksum/signature verification | Design target (`WINDOWS_ARCHITECTURE.md:205, 331-336, 377`; `PORTING_DECISIONS.md:354`) | Verify Node zip SHA-256, `cua-driver` release SHA-256 and Authenticode signature, Pi lockfile integrity; confirm no excluded component in the resource tree before release. |
| Android-style `LicensesTest` | Android has only paragraph-formatting test (`android:LicensesTest.kt:1-14`); CI has no scanner (`build.yml:27-28, 162, 216`) | Windows should add a check that every packaged component has a corresponding notice/license entry, plus the existing UI paragraph test if ported. |

**Not run in Phase 0:** no Gradle dependency/license report, no `npm audit`, no `cargo deny`, no lockfile resolution, no license scanner, no build or test (`docs/audit/licensing.md:8, 87, 140`). This report did not run them either.

### 6.3 Manual review gates

1. **Adding a bundled or downloaded component:** record name/version/source URL/hash, license from upstream license file (not a summary), notice obligations (attribution, NOTICE, source offer, relinking, no-reverse-engineering), and update the inventory and notices. Do not add an unclear or excluded license without legal sign-off (`PORTING_DECISIONS.md:383-384`; `WINDOWS_ARCHITECTURE.md:205`).
2. **Updating a pinned component:** re-check whether the license or bundled notices changed (e.g., Pi upgrade, `cua-driver` release, Node LTS, font); regenerate the license summary and rerun checks (`PORTING_DECISIONS.md:383`).
3. **Before a public binary release:** verify manifest of `resources/` contains only allowed components and notices; check `cua-perception`, Pocket TTS, Claude Code, Google Sans Flex, and proot are absent; publish source link/Corresponding Source; attach the applicable notice files (`PORTING_DECISIONS.md:381-384`; `docs/audit/licensing.md:264-268`).
4. **Review cadence:** the CI workflow already runs weekly (`ci.yml` schedule noted in `PORTING_DECISIONS.md:406`); the license summary should be reviewed on dependency PRs and each release. No cadence is asserted as implemented beyond the existing CI triggers.

---

## 7. Items flagged for legal review

These are flags from the audit and this report's reading; none is a legal conclusion. Resolve with qualified counsel before distributing or promoting the affected component.

| ID | Item | Evidence | Why flagged / Phase 0 handling |
|---|---|---|---|
| **L-01** | **GPL-3.0 notices, copyright, source, modification marking, and §5(d) notice** | `docs/audit/licensing.md:27, 96-104, 255`; `android:LICENSE:208-233, 245-341`; `android:README.md:11-12, 182-191`; `android:app/src/main/assets/about.md:1-3`; `PORTING_DECISIONS.md:379, 394`; `LICENSE:1-19`; `README.md` "License and modification notice" | Android root `LICENSE`/`0-droid.txt` have no project copyright line; Android source files lack §5(a) modification notices/dates and §5(b) license notices; fork attribution is only in docs/assets. **Partially addressed in Phase 0:** root `LICENSE:1-19` and `README.md` now carry the project copyright line and the §5(a)/(b) modification/date/license notice (GPL text preserved verbatim at `LICENSE:21`). Remaining for counsel (OD-14): confirm the legal name behind the `deutche042-ctrl` copyright line, wording/placement, whether Android-derived source needs per-file modification notices, §5(d) interactive legal notices, and §6/§7 Installation Information for a Windows installer. |
| **L-02** | **Pocket TTS "for non-commercial use only"** | `android:app/src/main/assets/about.md:30`; `android:docs/how-it-works.md:319`; `docs/audit/licensing.md:206, 251, 265, 278`; `PORTING_DECISIONS.md:381, 393` | App notice limits use to non-commercial; GPL-3.0 grants commercial permission and forbids extra restrictions (§7); voice "bria" likeness/consent issue also present. **Unconditionally excluded from the Windows distribution — never bundle, install, offer, or download; legal review cannot authorize it.** Use Windows speech APIs or another licensed TTS engine. `WINDOWS_FEATURE_PARITY.md:281, 284` record the exclusion. |
| **L-03** | **CUA perception AGPL-3.0-only vs MIT core; TS SDK MPL-2.0; FSL components** | `docs/audit/cua_integration.md:242-252`; `LICENSE:572-581`; `cua/legal/LICENSING.md:12-17`; `perception-third-party-notices.md:12-49, 51-73`; `node-runtime-NOTICE.md:1-16`; `PORTING_DECISIONS.md:381, 388, 395` | OmniParser detector is AGPL-3.0-only; GPLv3 §13 (`LICENSE:572-581`) permits combining it with the GPLv3 work, but doing so applies AGPLv3 §13 network obligations to the combination and redistributing the extension triggers AGPL source/SBOM obligations — counsel review before any combination or distribution. Phase 0 baseline never bundles/installs/offers/enables it; `parse_visual_regions` returns `not_installed`. If TS SDK fallback is adopted, MPL-2.0 notice/source offer for `cua_driver_node_runtime.node` needs review. Keep CUA release `LICENSE`/`THIRD_PARTY_NOTICES.md` and Inter OFL notice. |
| **L-04** | **ONNX Runtime third-party notices: Intel MKL no-reverse-engineering and MPL-2.0 Eigen** | `android:app/src/main/assets/licenses/6-onnxruntime-notices.txt:24-40` (no reverse engineering at `:39`), `:417-422` per `docs/audit/licensing.md:83, 252`; `docs/audit/licensing.md:24, 131, 161-163, 252` | The Android app ships ONNX Runtime third-party notices including Intel Simplified Software License and MPL-2.0 Eigen, but the `sherpa-onnx` AAR is not in the tree, so whether those components are actually in `libonnxruntime.so` is **not verified**. Windows voice (sherpa-onnx/ONNX Runtime) is deferred (OD-08) and voice binaries are unverified; audit the exact Windows binaries/notices and have counsel assess compatibility before bundling. |
| **L-05** | **proot GPL-2.0 + statically linked talloc LGPL-3.0 (Android only)** | `android:tools/proot/build.sh:3-5, 11-13, 43-49`; `android:app/src/main/assets/licenses/4-proot.txt:1-3`; `5-talloc.txt:1-3`; `android:.github/workflows/build.yml:226-246`; `docs/audit/licensing.md:15, 25, 150-156, 253` | Static combination raises GPL-2.0/LGPL-3.0 compatibility, "or later" status, and LGPL combined-work/relinking notice questions; `5-talloc.txt:3` asserts LGPL-3.0 adds to GPL-3.0 while proot is noticed GPL-2.0. Windows unconditionally excludes proot/talloc (`PORTING_DECISIONS.md:381`; never ported/bundled/installed/offered/downloaded; legal review cannot authorize), so no Windows obligation; preserve the Android source-tarball practice for the Android reference only. |
| **L-06** | **Android model license texts and attribution missing** | `android:app/src/main/assets/about.md:20-30`; `android:app/src/main/assets/licenses/` (only 0–6); `android:SettingsScreen.kt:354-376`; `docs/audit/licensing.md:26, 192-212, 254, 278` | No full texts for NVIDIA Open Model License, CC-BY-4.0, FunASR 1.1, BSD-2-Clause, MIT (Silero), Apache-2.0 (Qwen3-ASR, TitaNet) in `assets/licenses`; in-app screen reads only that directory. Windows voice is deferred; any future model download must include full license text and attribution, and exact upstream terms (e.g., NVIDIA Open Model License, FunASR 1.1, CC-BY attribution requirements) were not read in the audit and must be checked before use. |
| **L-07** | **Apache-2.0 attribution/NOTICE compliance and icons** | `android:app/src/main/assets/licenses/1-apache.txt:1-25, 28+`; `android:app/src/main/assets/page/icons-LICENSE.txt:1-202`; `android:app/src/main/assets/about.md:10-11`; `docs/audit/licensing.md:17-19, 182-184, 190, 236, 242, 256` | `1-apache.txt` has Apache Commons copyright lines but not separate AndroidX/Kotlin/sherpa-onnx/Material Symbols copyright/NOTICE attributions; `icons-LICENSE.txt` is generic, lacks explicit Material Symbols attribution, and is not shown by `LicensesScreen`. Windows should carry upstream NOTICE/copyright files for all Apache-2.0 components and show Material Symbols attribution; verify whether Material Symbols requires a NOTICE. |
| **L-08** | **Runtime agents / OS packages / shell choices** | `android:app/src/main/assets/about.md:15-18`; `android:app/src/main/assets/setup/install.sh:89-108`; `android:app/src/main/assets/setup/bin/droid-install-engine:6-13, 51-128`; `docs/audit/licensing.md:28, 214-226, 257`; `PORTING_DECISIONS.md:381, 384, 506` | Claude Code is proprietary (Anthropic terms); Codex/OpenCode download "latest" dynamically; Pi on Android installs an unpinned npm transitive tree with a latest fallback; Alpine packages install dynamically. Windows keeps them out of the GPL-3.0 repo/binary; bundles only pinned Node + locked Pi (transitive tree review pending, L-10). If a portable Bash shell is later bundled for parity, add its license obligations. |
| **L-09** | **Test-only dependencies on Android (JUnit, org.json)** | `android:gradle/libs.versions.toml:8, 14, 23`; `android:app/build.gradle.kts:110-111`; `docs/audit/licensing.md:132-133, 258` | JUnit 4.13.2 (EPL-1.0 likely) and `org.json:json` 20260814 (JSON License/Good-not-Evil likely) are test-only, not in the APK, but license texts are not in the repo. Verify before redistributing Android test sources/binaries; Windows dependency choices are inventoried separately. |
| **L-10** | **Unresolved transitive dependency inventories** | `docs/audit/licensing.md:29, 135-140, 259`; `docs/audit/windows_platform_ci.md:90, 153`; `PORTING_DECISIONS.md:380, 383`; `WINDOWS_ARCHITECTURE.md:336` | Android has no Gradle dependency-locking/verification metadata and no Gradle resolution was run; Compose BOM artifacts, Kotlin stdlib, commons-codec/io/lang, and plugin transitives are unpinned. Windows has no lockfiles yet; Pi 1.10.0 lists 23 runtime deps (`docs/audit/windows_platform_ci.md:90`) but its transitive licenses, Tauri/Rust crates, and frontend npm licenses were not audited. Run dependency/license reports once lockfiles exist and commit the generated summary. |
| **L-11** | **Font and trademark** | `android:app/src/main/java/com/adetkov/droid/Theme.kt:99-109`; `android:app/src/main/java/com/adetkov/droid/PageView.kt:354, 408`; `android:app/src/main/assets/page/droid.css:10, 17`; `android:app/src/main/assets/about.md:1`; `android:README.md:188-190`; `docs/audit/licensing.md:186-189, 260` | Google Sans Flex is loaded from the Android device and is not in the repo; do not copy/redistribute it. Choose a licensed Windows font or system fallback and include its license (`WINDOWS_FEATURE_PARITY.md:341`). Engine names/anthropic/OpenAI/earendil-works marks require keeping the independent-project disclaimer; verify any brand icon usage. |
| **L-12** | **`tools/proot/replace.h` lacks a license header** | `android:tools/proot/replace.h:1-37`; `android:tools/proot/build.sh:31`; `docs/audit/licensing.md:156` | Project-authored stand-in for Samba's `lib/replace`, packed into the proot source tarball, with no separate license header. Minor repository-hygiene flag for the Android project; not shipped in the Windows app. |
| **L-13** | **Android APK contains ONNX Runtime third-party notice file; Windows `cua-driver` notices may contain other-licensed crates** | `docs/audit/licensing.md:24, 252`; `docs/audit/cua_integration.md:245, 252` | Beyond known MIT/OFL entries, `THIRD_PARTY_NOTICES.md` lists "other crates under other licenses" (`cua_integration.md:245`) that this audit did not enumerate. Read the full `THIRD_PARTY_NOTICES.md` from the pinned release zip during Phase 1 and review any non-MIT licenses before release. |
| **L-14** | **Microsoft Edge WebView2 Runtime terms and notice obligation** | `docs/audit/windows_platform_ci.md:168,177,195,428`; `WINDOWS_ARCHITECTURE.md:28,33`; `README.md:17` | WebView2 is a required Windows runtime prerequisite installed by Tauri's default `downloadBootstrapper` or preinstalled on the OS. Its Microsoft license/notice terms were not read or fetched in Phase 0 and were missing from this inventory; verify Microsoft's terms and any notice obligation with counsel before public release, especially if `offlineInstaller` or `fixedRuntime` is chosen. |

---

## 8. Open questions / not verified

- **No legal advice or certainty.** All compatibility/obligation statements above are audit-derived flags for counsel; no attorney reviewed them.
- **Contents of `sherpa-onnx-2.0.2.aar`** (native libs, embedded notices, whether Intel MKL/MPL components are in Android `libonnxruntime.so`) — AAR is absent from the tracked tree (`docs/audit/licensing.md:85-89, 167, 274`).
- **Android Gradle resolution** (Compose BOM artifacts, Kotlin stdlib, Commons Codec/IO/Lang, plugin transitives) — not run (`docs/audit/licensing.md:87, 137-138, 275`).
- **Upstream license/NOTICE texts** for Material Symbols, AndroidX/Kotlin/sherpa-onnx, JUnit, org.json, Node's external-component notices, and all models — not present in the tracked repos and not fetched by the audit or this report (`docs/audit/licensing.md:89-90, 276`).
- **proot GPL-2.0-only vs -or-later** and whether static talloc linkage satisfies LGPL-3.0 combined-work/relinking obligations — requires upstream source/legal review (`docs/audit/licensing.md:277`).
- **Model license terms** (NVIDIA Open Model License, FunASR Model License 1.1, Kyutai Pocket TTS terms, CC-BY-4.0 attribution as applied to a Windows distribution) — only the app's summaries were available (`docs/audit/licensing.md:278`).
- **`cua-driver` release `THIRD_PARTY_NOTICES.md` full contents** — only audit-cited entries are known; audit the pinned zip in Phase 1 (L-13).
- **Whether `anomalyco/opencode` is the intended OpenCode upstream** and the exact licenses of Pi's npm dependency tree at install time (`docs/audit/licensing.md:223, 279`; `docs/audit/windows_platform_ci.md:153`).
- **Windows Tauri/Rust/frontend/Pi transitive inventory** — no app lockfiles exist yet; the Windows inventory in §3.3 is a planned bundle, not a build.
- **Google Sans Flex license/redistribution terms** were not fetched; Phase 0 plan is not to copy the device font.
- **Microsoft Edge WebView2 Runtime license/notice terms** were not fetched or read in Phase 0; the default Tauri `downloadBootstrapper` does not redistribute the runtime through Droid, but terms still need counsel review (L-14; `docs/audit/windows_platform_ci.md:168,177,195`).

---

## 9. Evidence index

Workspace evidence:

- `docs/audit/licensing.md` (whole file, especially `:10-30` summary, `:94-104` GPL, `:106-140` Gradle, `:142-190` native/assets, `:192-226` models/downloads, `:228-245` notice files, `:247-260` flags, `:262-280` implementation/open questions).
- `docs/audit/cua_integration.md:35, 171-179, 229-252, 476-550` (CUA licensing, release zip, TypeScript SDK, perception, URLs).
- `docs/audit/windows_platform_ci.md:88-153, 205-220, 403, 435-456` (Pi/Node licenses, staging, security checks, URLs).
- `docs/audit/design_assets.md:1149-1162` (font/icons gaps).
- `PORTING_DECISIONS.md:144-213, 346-395, 506-516` (ADR-004/005/010/011 and OD-04/08/14).
- `WINDOWS_ARCHITECTURE.md:172-205, 319-336, 372-380, 444` (planned layout, resources, licensing hygiene, CUA, dropped mechanisms).
- `WINDOWS_FEATURE_PARITY.md:67, 266, 269, 326, 406`.
- `.github/workflows/ci.yml:69-87, 170, 219, 279-341`.

Android reference evidence (read-only):

- `LICENSE:1-19, 21-24, 228-361` (workspace `LICENSE`: project notice + GPL text) and `android:LICENSE:1-4, 208-341`; `README.md:11-12, 24, 158-167, 182-191`; `docs/how-it-works.md:305-319`.
- `app/src/main/assets/about.md:1-32`; `assets/licenses/0-droid.txt:1-7`; `1-apache.txt:1-30`; `2-onnxruntime.txt:1-23`; `3-marked.txt:1-46`; `4-proot.txt:1-8`; `5-talloc.txt:1-8`; `6-onnxruntime-notices.txt:1-49`; `assets/page/icons-LICENSE.txt:1-10`; `assets/page/marked.min.js:1-2`.
- `app/build.gradle.kts:1-112`; `gradle/libs.versions.toml:1-28`; `gradle/wrapper/gradle-wrapper.properties:1-10`; `.gitignore:1-13`.
- `tools/proot/build.sh:1-53`; `tools/proot/replace.h:1-37`; `.github/workflows/build.yml:18-28, 218-247`.
- `app/src/main/cpp/turn.c:1-35`; `app/src/main/cpp/onnxruntime/onnxruntime_c_api.h:1-2, 40-47`.
- `app/src/main/java/com/adetkov/droid/SettingsScreen.kt:335-376`; `Speech.kt:30-69, 235-269`; `Turn.kt:1-36`; `VoiceMatch.kt:140-152`; `Setup.kt:38-39, 548-622, 945-969`; `Theme.kt:99-109`; `PageView.kt:348-359, 407-413`; `assets/page/droid.css:1-30`; `assets/page/icons.woff2`; `res/drawable/ic_add.xml:1-7`; `res/drawable/ic_engine_claude.xml:1-7`; `tools/icons.py:1-6`.
- `app/src/main/assets/setup/install.sh:89-108`; `app/src/main/assets/setup/bin/droid-install-engine:1-132`.
- `app/src/test/java/com/adetkov/droid/LicensesTest.kt:1-14`.

Upstream citations (as recorded in `docs/audit/cua_integration.md:476-530`, not re-fetched here):

- `https://github.com/trycua/cua/blob/62cbf174d7d79b8fce8c684a7a80cadbe3a3b2fb/LICENSE.md`
- `.../legal/LICENSING.md`
- `.../libs/cua-driver/README.md`
- `.../libs/cua-driver/docs/perception-extension.md`
- `.../libs/cua-driver/docs/perception-third-party-notices.md`
- `.../libs/cua-driver/rust/THIRD_PARTY_NOTICES.md`
- `.../libs/cua-driver/rust/crates/cua-perception/models/THIRD_PARTY_NOTICES.md`
- `.../libs/cua-driver/rust/crates/cua-perception/models/MODEL_LEDGER.md`
- `.../libs/cua-driver/typescript/package.json`, `README.md`
- `.../libs/cua-driver/scripts/node-runtime-NOTICE.md`, `build-npm-packages.mjs`
- `.../.github/workflows/cd-rust-cua-driver.yml`
- `https://github.com/earendil-works/pi` and `https://registry.npmjs.org/@earendil-works/pi-coding-agent/1.10.0` (MIT; Node `>=22.19.0`)
- Node.js downloads/`SHASUMS256.txt`/`LICENSE` and Tauri docs as recorded in `docs/audit/windows_platform_ci.md:435-456` and `docs/audit/cua_integration.md:532-538`.

# Licensing and Third-Party Dependencies Audit

Date: 2026-12-20
Reference repository: `<android-reference>` (read-only)
Reference HEAD: `345d42c63c0235076f3a9ce1a7a80200e0c750f2` (verified with `git -C <android-reference> rev-parse HEAD`)
Scope: Droid Android application licensing, Gradle plugins and dependencies, bundled binaries/native libraries, bundled assets/fonts/icons, model/voice/ASR/TTS components, and license/notice files.

Phase 0 constraints: no build, test, package-manager, Gradle dependency-resolution, or network command was run. Findings below come from tracked files and notices in the reference repository; anything not verifiable from those files is marked **not verified**.

## Summary

- **App license:** Droid is GPL-3.0. The root `LICENSE` is the verbatim GNU GPL v3 text with no project-specific copyright line, and the app's bundled `0-droid.txt` is the same license with a title line. The fork relationship to `AlexanderDetkov/droid` is stated in `README.md:11-12,182-191`, `app/src/main/assets/about.md:3`, and `docs/how-it-works.md:309`.
- **Bundled in the Android APK (per source/build files and notices):**
  - `sherpa-onnx` **2.0.2** AAR (Apache-2.0 per app notices), downloaded at build time from GitHub with SHA-256 pinning (`app/build.gradle.kts:75-96`); includes ONNX Runtime **1.28.x** (MIT, with bundled third-party notices), loaded as `libonnxruntime.so` (`Turn.kt:27-31`).
  - `libproot.so` for `arm64-v8a` and `x86_64`: Termux proot fork at commit `52d65a4dc140ca554d241a1438ddd4f6b00c9813` (GPL-2.0 per notices) built from source (`tools/proot/build.sh:10-13`) and statically linked with **talloc 2.4.3** (LGPL-3.0 per notices; `tools/proot/build.sh:3-5,11-13,43-49`).
  - ONNX Runtime C headers version 1.28 (`ORT_API_VERSION 28` in `app/src/main/cpp/onnxruntime/onnxruntime_c_api.h:43`), MIT (`onnxruntime_c_api.h:1-2`), compiled into `libturn.so` (`turn.c:1-8`).
  - AndroidX/Kotlin/Compose/WebKit/AndroidX WebKit and Apache Commons Compress (plus transitively listed Commons Codec/IO/Lang), Apache-2.0 per `gradle/libs.versions.toml:1-28`, `app/build.gradle.kts:98-111`, and `app/src/main/assets/licenses/1-apache.txt:1-25`.
  - `marked` **v15.0.12** (MIT; `app/src/main/assets/page/marked.min.js:1-5`, `3-marked.txt:1-32`).
  - Material Symbols font (`icons.woff2`) and vector drawables (Apache-2.0 per `about.md:11`, `1-apache.txt:1`, `icons-LICENSE.txt:2`; drawable comments identify Material Symbols names, e.g. `ic_add.xml:3`).
  - Gradle wrapper **9.8.2** (`gradle/wrapper/gradle-wrapper.properties:3`); wrapper JAR manifest declares `SPDX-License-Identifier: Apache-2.0` and contains `META-INF/LICENSE` (verified by `unzip -p`).
- **Downloaded at runtime, not in the reference repo/APK:** Alpine minirootfs and apk packages, Claude Code, Codex, OpenCode, Pi, Node.js, npm, and the voice/ASR models listed in `about.md:13-30` and `docs/how-it-works.md:311-319`. These are listed in the inventory below with the licenses claimed by the app's notices.
- **Highest-priority legal-review flags:**
  1. **Pocket TTS is described as "for non-commercial use only"** (`about.md:30`, `docs/how-it-works.md:319`) while the app itself is GPL-3.0 (which grants commercial use and forbids extra restrictions). **Unconditionally excluded from the Windows distribution** (never bundle, install, offer, or download; legal review cannot authorize it under project policy); use Windows speech APIs or another license-compatible TTS engine.
  2. **ONNX Runtime third-party notices include Intel MKL under the Intel Simplified Software License** with a no-reverse-engineering clause (`6-onnxruntime-notices.txt:24-40`) and MPL-2.0 Eigen (`:417-422`). The notice file is shipped, but whether the Android `libonnxruntime.so` in the sherpa-onnx AAR actually contains these components cannot be verified without inspecting the AAR.
  3. **proot GPL-2.0 + statically linked talloc LGPL-3.0** (`4-proot.txt:1-3`, `5-talloc.txt:1-3`, `build.sh:3-5,44-49`) needs license-compatibility and LGPL relinking/notice review in the Android reference. The Android release attaches `proot-source.tar.gz` (`build.yml:226-247`; `README.md:163-167`), a positive compliance measure for that reference. **The Windows port unconditionally excludes `proot`/`talloc`** (never ported/bundled/installed/offered/downloaded; legal review cannot authorize).
  4. **Model license obligations are not packaged as full texts:** `assets/licenses/` contains only built-in component licenses (0–6); full model licenses (NVIDIA Open Model License, CC-BY-4.0, FunASR 1.1, etc.) are not in `assets/licenses/` and are not shown by the in-app Licenses screen (`SettingsScreen.kt:335-376`, which reads only `assets/licenses`).
  5. **GPL-3.0 modification/copyright notices:** the fork has no prominent per-source-file modification notices and `LICENSE` has no project copyright line. `LICENSE:208-243` (GPL section 5) requires modified-source notices; README/about/docs carry the fork notice but source files do not. Review for both the Android fork and Windows port.
  6. **Proprietary and dynamic runtime components:** Claude Code is downloaded from `claude.ai` and executed (`install.sh:93-107`; `about.md:15`). Codex/OpenCode download the **latest** GitHub release rather than a pinned version (`droid-install-engine:101-128`), and Pi installs unpinned npm transitive dependencies after installing Node/npm via apk (`droid-install-engine:30-48,51-95`). This describes the Android reference: on Android these remain separate user-initiated runtime downloads, not bundled. The accepted Windows plan (ADR-004) differs deliberately: Pi 1.10.0 and the portable Node runtime are bundled as Tauri resources from a committed lockfile staged at build time (`npm ci --omit=dev --ignore-scripts`); the app never downloads/installs Pi at runtime. **Claude Code is unconditionally excluded from the Windows distribution** (never bundle, install, offer, or download; legal review cannot authorize). Codex/OpenCode are deferred/unbundled for the first Windows release; any future addition requires a separate explicit product/licensing decision and ADR-013 adapter.
  7. **Transitive Gradle dependencies are not fully inventoried:** only direct versions are pinned; there is no Gradle dependency-locking/verification metadata in the tracked repository, and `commons-codec`/`commons-io`/`commons-lang` versions are not pinned in `libs.versions.toml`. A Gradle dependency/license report was **not run** (Phase 0).
- **No application build/tests were run in this audit.** `LicensesTest.kt` only checks paragraph formatting, and the CI workflow has no license-compliance scanner (`LicensesTest.kt:6-13`; `build.yml:27-28,162,216`).

## Evidence and Read-Only Checks

Commands/checks run (all read-only):

```text
$ git -C <android-reference> rev-parse HEAD
345d42c63c0235076f3a9ce1a7a80200e0c750f2

# Git-tracked file inventory (Python subprocess reading `git ls-files`):
tracked files: 307
License/notice files:
  LICENSE
  app/src/main/assets/licenses/0-droid.txt
  app/src/main/assets/licenses/1-apache.txt
  app/src/main/assets/licenses/2-onnxruntime.txt
  app/src/main/assets/licenses/3-marked.txt
  app/src/main/assets/licenses/4-proot.txt
  app/src/main/assets/licenses/5-talloc.txt
  app/src/main/assets/licenses/6-onnxruntime-notices.txt
  app/src/main/assets/page/icons-LICENSE.txt
  app/src/test/java/com/adetkov/droid/LicensesTest.kt
Binary-like tracked files:
  app/src/main/assets/page/icons.woff2
  app/src/main/jniLibs/arm64-v8a/libproot.so
  app/src/main/jniLibs/x86_64/libproot.so
  docs/readme/*.png, *.webp
  gradle/wrapper/gradle-wrapper.jar

$ sha256sum ...
c01f4c166e07ad57cb5e01d702cd9655e618842f82d5c74d3b65c44c1dfdee0e  app/src/main/jniLibs/arm64-v8a/libproot.so
395cf27454974d48869a441e2a480f00ee5bc84d3e76b99bedd52f20c83c7a28  app/src/main/jniLibs/x86_64/libproot.so
d0433380f757b0d10705f8c58d5a100dcb2d3ef1ba68e5b9bae033556b5a6579  app/src/main/assets/page/icons.woff2
3b8a25775a69158b5ad2b1d17a80a88dc7b40a352a73eb27d06c612a7ce68e98  gradle/wrapper/gradle-wrapper.jar
230184f60bae2feaf244f10a8bac053c8ff33a183bcc365b4d8b876d2b7f4809  LICENSE

$ unzip -p gradle/wrapper/gradle-wrapper.jar META-INF/MANIFEST.MF
Manifest-Version: 1.0
Implementation-Title: Gradle Wrapper
Implementation-Vendor: Gradle, Inc.
Implementation-Vendor-Id: org.gradle
SPDX-License-Identifier: Apache-2.0
Main-Class: org.gradle.wrapper.GradleWrapperMain
Enable-Native-Access: ALL-UNNAMED
```

Additional source checks:

- `grep -RIn "Copyright"` across app source/setup scripts/tools/CI/README/docs returned only the three ONNX Runtime header copyright lines:
  `app/src/main/cpp/onnxruntime/onnxruntime_c_api.h:1`, `onnxruntime_ep_c_api.h:1`, `onnxruntime_error_code.h:1` (all "Copyright (c) Microsoft Corporation. All rights reserved." / "Licensed under the MIT License.").
- `git grep` for SPDX/derivation wording and external URLs in app Java/C++ found no third-party attribution/provenance notes beyond the ONNX headers and the download URLs documented below.
- Line/byte sizes of license files: `LICENSE` 674 lines / 35,823 bytes; `0-droid.txt` 676 lines; `1-apache.txt` 228 lines; `2-onnxruntime.txt` 23 lines; `3-marked.txt` 46 lines; `4-proot.txt` 343 lines; `5-talloc.txt` 169 lines; `6-onnxruntime-notices.txt` 6,123 lines / 331,212 bytes; `page/icons-LICENSE.txt` 202 lines.
- `6-onnxruntime-notices.txt` separators/components extracted with a read-only Python scan; notable headings include Intel MKL (line 24), protobuf (line 94), zlib (line 131), pybind11 (line 174), ONNX (line 208), Eigen/MPL 2.0 (line 419), Intel DNNL (line 802), TensorFlow (line 1066), LLVM (line 1433), Open MPI (line 3127), Android Open Source Project (line 3233), OpenSSL (line 4781), SQLite public domain (line 4455), XNNPACK (line 4483), Triton (line 5273), FlashAttention (line 5775), Dawn (line 6016), KleidiAI (line 6051).

Not run / not verified:

- Gradle dependency resolution, `./gradlew`, tests, lint, license report, or dependency verification — not run because Phase 0 forbids builds/package managers and no toolchain was installed.
- `app/libs/sherpa-onnx-2.0.2.aar` is not present in the working tree (`app/libs/` is ignored by `.gitignore:10`); its embedded files, bundled licenses, and whether it contains Intel MKL/MPL components were not inspected.
- Upstream license texts/NOTICE files for Maven artifacts, Material Symbols, Material font, and models were not fetched; app notices are the source for the license names below.
- The actual model license texts were not read; only the app's summaries in `about.md`/`docs/how-it-works.md` and source comments were available.

## Detailed Findings

### 1. Project License and GPL-3.0 Obligations

- **Root license:** `LICENSE:1-2` is the GNU GPL Version 3, 29 June 2007; `LICENSE:623-674` is the standard "How to Apply These Terms" appendix. There is no added copyright-holder line or project name in the root file; `LICENSE:4` and `LICENSE:635` are the stock FSF/GPL template text.
- **In-app copy:** `app/src/main/assets/licenses/0-droid.txt:1` is `GNU General Public License 3.0: Droid`; its body is the GPL-3.0 text, with no project copyright line at the end (`0-droid.txt:668-676`).
- **Identified as GPL-3.0 by project documentation:** `README.md:24` ("Free and open source (GPL-3.0)") and `README.md:187-191`; `app/src/main/assets/about.md:1,3,32`; `docs/how-it-works.md:309-311`.
- **Fork attribution:** `README.md:11-12` identifies this as `deutche042-ctrl/droid-android11`, a fork of `AlexanderDetkov/droid`; `README.md:182-191` credits AlexanderDetkov and says GPL-3.0 is preserved; `about.md:3` has the fork notice; `docs/how-it-works.md:309` says the fork is based on Droid by AlexanderDetkov.
- **GPL-3.0 obligations relevant to the Windows port:**
  - GPL-3.0 section 5(a) requires modified versions to carry prominent notices stating that the work was modified and the relevant date (`LICENSE:208-215`); section 5(b) requires notice that it is released under this License (`LICENSE:217-220`); section 5(c) requires the entire work to be licensed under GPL-3.0 (`LICENSE:222-228`).
  - Source files in the reference repo contain no such modification notices or copyright/license headers; the only copyright headers found are Microsoft's ONNX Runtime headers. The fork notice exists only in documentation/assets (`README.md:11-12`, `about.md:3`, `docs/how-it-works.md:309`). **Flag for legal review / repository hygiene for the Windows port.**
  - For binary distribution on Windows, GPL-3.0 sections 6 and 7 impose Corresponding Source and, where applicable, Installation Information obligations (`LICENSE:245-343`, especially `:310-327`). The Windows repository should state its license/source link and include the license text and third-party notices.
  - Interactive UI notice: GPL section 5(d) (`LICENSE:230-233`) is conditional on the upstream Program's UI; the Android app exposes About/Licenses (`SettingsScreen.kt:335-376`) but no explicit no-warranty/legal-notice wording was found in `about.md:1-32` beyond the GPL link. **Flag for legal review, not a confirmed violation.**

### 2. Gradle Plugins, Build Tooling, and Direct Dependencies

Source: `gradle/libs.versions.toml:1-28`, `app/build.gradle.kts:5-8,48-57,75-112`, `settings.gradle.kts:1-23`, `gradle/wrapper/gradle-wrapper.properties:3`.

| Component / plugin | Version | License (source) | Distribution status / notes |
|---|---|---|---|
| Gradle Wrapper / Gradle distribution | 9.8.2 (`gradle-wrapper.properties:3`) | Apache-2.0 (wrapper JAR manifest `SPDX-License-Identifier: Apache-2.0`; `META-INF/LICENSE` present) | Build tool; not in APK |
| Android Gradle Plugin (`com.android.application`) | 9.5.0 (`libs.versions.toml:2,26`) | Apache-2.0 (commonly; not independently verified from repo) | Build plugin; not in APK |
| Kotlin Compose compiler plugin (`org.jetbrains.kotlin.plugin.compose`) | 2.4.21 (`libs.versions.toml:3,27`) | Apache-2.0 (commonly; not independently verified from repo) | Build plugin; Kotlin runtime/stdlib is transitive and not listed in `libs.versions.toml` |
| Android SDK (`compileSdk`/`targetSdk` 37) and NDK | `compileSdk 37`; `ndkVersion 30.0.16248370` (`app/build.gradle.kts:12,18,53`) | Android SDK/NDK license terms; build-time only | Toolchains not redistributed in APK |
| JDK | 17 (`app/build.gradle.kts:48-51`; CI uses Temurin 17 at `.github/workflows/build.yml:22-25,133-136`) | Build-only | Not redistributed |

Direct Java/Kotlin dependencies (`app/build.gradle.kts:98-111`, versions from `libs.versions.toml`):

| Dependency | Version | License (source) | Notes |
|---|---|---|---|
| `androidx.core:core-ktx` | 1.19.1 (`libs.versions.toml:4,15`) | Apache-2.0 (`about.md:10`, `1-apache.txt:1`) | In APK |
| `androidx.lifecycle:lifecycle-runtime-ktx` | 2.11.0 (`libs.versions.toml:5,16`) | Apache-2.0 (`about.md:10`, `1-apache.txt:1`) | In APK |
| `androidx.activity:activity-compose` | 1.13.0 (`libs.versions.toml:6,17`) | Apache-2.0 (`about.md:10`, `1-apache.txt:1`) | In APK |
| `androidx.compose:compose-bom` | 2026.09.00 (`libs.versions.toml:7,18`) | Apache-2.0 (`about.md:10`, `1-apache.txt:1`) | Manages Compose artifact versions; individual Compose artifacts' resolved versions are not listed in source |
| `androidx.compose.ui:ui`, `ui-graphics`, `androidx.compose.material3:material3` | BOM-managed, no explicit version (`libs.versions.toml:19-21`; `app/build.gradle.kts:102-105`) | Apache-2.0 (`about.md:10`, `1-apache.txt:1`) | In APK |
| `androidx.webkit:webkit` | 1.18.0 (`libs.versions.toml:10,22`) | Apache-2.0 (`about.md:10`, `1-apache.txt:1`) | In APK; used for pages the agent makes (`app/build.gradle.kts:108`) |
| `org.apache.commons:commons-compress` | 1.28.0 (`libs.versions.toml:9,13`) | Apache-2.0 (`1-apache.txt:3-7`; `about.md:10`) | In APK; unpacks voice model tar.bz2 (`app/build.gradle.kts:107`) |
| Apache Commons Codec / IO / Lang (transitive?) | Not pinned in `libs.versions.toml` | Apache-2.0 per `about.md:10` and `1-apache.txt:9-25` | `about.md:10` and `1-apache.txt:9-25` list them as included, but `build.gradle.kts` only declares `commons-compress`; exact versions/licenses of resolved transitives are **not verified** without Gradle resolution |
| `sherpa-onnx` AAR (file dependency) | 2.0.2 (`app/build.gradle.kts:91-96,106`) | Apache-2.0 per `about.md:7` and `1-apache.txt:1` | Downloaded at build time from `https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.2/sherpa-onnx-2.0.2.aar`, SHA-256 `6420cfb86c2ef8462dadd77b2202b7430487bdfb2bc715e9ce2864871209a80e` (`build.gradle.kts:91-96`); `app/libs` is ignored (`.gitignore:10`) |
| ONNX Runtime (runtime inside sherpa-onnx AAR) | 1.28.x per `turn.c:2-3`; ONNX Runtime C headers `ORT_API_VERSION 28` (`onnxruntime_c_api.h:43`) | MIT (`2-onnxruntime.txt:1-23`; headers `onnxruntime_c_api.h:1-2`, `onnxruntime_ep_c_api.h:1-2`, `onnxruntime_error_code.h:1-2`) plus third-party notices (`6-onnxruntime-notices.txt`) | `libonnxruntime.so` loaded via `System.loadLibrary("onnxruntime")`/`dlopen` (`Turn.kt:27-31`; `turn.c:27-29`); full third-party notices have legal-review flags (see section 9) |
| `junit:junit` | 4.13.2 (`libs.versions.toml:8,23`) | License not stated in repo; upstream JUnit 4.13.2 is EPL-1.0 (verify) | `testImplementation` only (`app/build.gradle.kts:110`); not in APK |
| `org.json:json` | 20260814 (`libs.versions.toml:14`) | License not stated in repo; upstream org.json has historically used the JSON License with a "shall be used for Good, not Evil" condition — verify from resolved artifact | `testImplementation` only (`app/build.gradle.kts:111`); main code uses Android platform `org.json` (`Setup.kt:24-25`), not this test dependency |

Repository/dependency-resolution observations:

- Repositories are `google()`, `mavenCentral()`, and `gradlePluginPortal()` for plugins (`settings.gradle.kts:1-13`), and `google()`/`mavenCentral()` for dependencies (`settings.gradle.kts:14-19`). There is no Gradle dependency-locking or verification metadata file in the tracked repository (verified via the tracked-file inventory).
- Only direct versions are pinned in `libs.versions.toml`; transitive versions and full license texts for Maven artifacts are not present in the repo. **Run a Gradle dependency/license report during implementation** (not run here because Phase 0 prohibits builds/package managers).
- `app/build.gradle.kts:55-57` excludes `libsherpa-onnx-c-api.so` and `libsherpa-onnx-cxx-api.so` from APK packaging because the JNI library does not use them; this affects which native binaries are actually redistributed and should be confirmed against the AAR when the port is built.
- CI runs no license scanner: `build.yml:27-28` (`testDebugUnitTest lintDebug assembleDebug` on PRs), `build.yml:162` (`testDebugUnitTest lintDebug` before signing), and `build.yml:216` (`assembleRelease`). `LicensesTest.kt:6-13` only tests paragraph wrapping of license text.

### 3. Bundled Native Libraries and Binaries

#### 3.1 `libproot.so` (proot + talloc)

- Binaries tracked:
  - `app/src/main/jniLibs/arm64-v8a/libproot.so` — SHA-256 `c01f4c166e07ad57cb5e01d702cd9655e618842f82d5c74d3b65c44c1dfdee0e`
  - `app/src/main/jniLibs/x86_64/libproot.so` — SHA-256 `395cf27454974d48869a441e2a480f00ee5bc84d3e76b99bedd52f20c83c7a28`
- Source/build provenance: `tools/proot/build.sh:1-8` states it builds Termux's fork (GPL-2.0) from source, statically linked with talloc (LGPL-3.0), into `app/src/main/jniLibs/<abi>/libproot.so`.
- Pinned versions: `PROOT_COMMIT=52d65a4dc140ca554d241a1438ddd4f6b00c9813` and `TALLOC_VERSION=2.4.3` with SHA-256 `dc46c40b9f46bb34dd97fe41f548b0e8b247b77a918576733c528e83abd854dd` (`tools/proot/build.sh:11-13`). The script clones `https://github.com/termux/proot` (`:10,20-21`), downloads talloc from `https://www.samba.org/ftp/talloc/talloc-2.4.3.tar.gz` (`:25-27`), patches `ashmem_memfd.c` by adding `<string.h>` (`:22-23`), builds talloc statically (`:39-49`), and strips the result into `libproot.so` (`:50-51`).
- License notices: `app/src/main/assets/licenses/4-proot.txt:1-3` says `GNU General Public License 2.0: proot (Termux's fork)` and that Droid runs proot as a separate program with exact source attached to each release; `5-talloc.txt:1-3` says `GNU Lesser General Public License 3.0: talloc, linked into proot` and that its source is in the proot source attached to each release.
- Source availability: `tools/proot/build.sh:29-33` packs the cloned/patched proot, unpacked talloc source, `build.sh`, and `replace.h` into `proot-source.tar.gz`; `.github/workflows/build.yml:226-227` runs `tools/proot/build.sh --source out/proot-source.tar.gz`; `build.yml:228-231` uploads artifacts; `build.yml:240-246` publishes release assets including `out/*`; `README.md:163-167` describes APKs plus `proot-source.tar.gz`.
- Legal-review flags:
  - GPL-2.0 proot and LGPL-3.0 talloc are statically combined (`build.sh:3-5,44-49`); check license-version compatibility and LGPL-3.0 combined-work/relinking notice requirements. `5-talloc.txt:3` asserts "The LGPL adds to the GNU GPL 3.0, Droid's own license, at the top," but proot itself is noticed as GPL-2.0 (`4-proot.txt:1`); this deserves legal confirmation.
  - The Windows port **unconditionally excludes `proot`/`talloc`** (never ported, bundled, installed, offered, or downloaded; legal review cannot authorize). No Windows source-offer/notice obligation applies to them.
  - `tools/proot/replace.h:1-37` is a project-authored stand-in for Samba's `lib/replace`; it has no separate license header and is included in the source tarball (`build.sh:31`).

#### 3.2 `libturn.so` / ONNX Runtime headers

- `app/src/main/cpp/turn.c:1-8,25-33` implements JNI functions for Smart Turn, dynamically loads `libonnxruntime.so` from the sherpa-onnx package at runtime (`dlopen`, `OrtGetApiBase`, `GetApi(ORT_API_VERSION)`), and uses headers in `app/src/main/cpp/onnxruntime/`.
- Header provenance/license: `app/src/main/cpp/onnxruntime/onnxruntime_c_api.h:1-2`, `onnxruntime_ep_c_api.h:1-2`, and `onnxruntime_error_code.h:1-2` state `Copyright (c) Microsoft Corporation. All rights reserved.` and `Licensed under the MIT License.`; `turn.c:2-3` says they are ONNX Runtime 1.28 headers and sherpa-onnx's library is 1.28.x; `onnxruntime_c_api.h:43` defines `ORT_API_VERSION 28`.
- `app/src/main/cpp/Android.mk:1-8` builds `libturn.so` from `turn.c` with `-ldl`; `Application.mk:1` sets `APP_PLATFORM := android-34`.
- License compatibility: MIT ONNX Runtime headers are compatible with the app's GPL-3.0; the MIT copyright/permission notice is included in the APK via `2-onnxruntime.txt:1-23`. However, the actual `libonnxruntime.so` inside the sherpa-onnx AAR carries the full third-party notices in `6-onnxruntime-notices.txt` (see legal flags).

#### 3.3 `sherpa-onnx` AAR and native libraries

- Downloaded at build time by task `downloadSherpaOnnx` into `app/libs/sherpa-onnx-2.0.2.aar` with URL and SHA-256 pinned (`app/build.gradle.kts:91-96`). `app/libs/` is ignored by Git (`.gitignore:10`), and the AAR is not present in the reference working tree (directory listing returned no `app/libs`), so its contents could not be inspected.
- The app loads `libonnxruntime.so` / `libturn.so` (`Turn.kt:27-31`); `Speech.kt` imports `com.k2fsa.sherpa.onnx.*` (`Speech.kt:4-19`); proguard keeps `com.k2fsa.sherpa.onnx.**` (`app/proguard-rules.pro:6-7`).
- Packaging excludes `**/libsherpa-onnx-c-api.so` and `**/libsherpa-onnx-cxx-api.so` (`app/build.gradle.kts:55-57`). Exact native library set actually packaged must be confirmed from the AAR at build time.
- License claim: Apache-2.0 (`about.md:7`; `1-apache.txt:1`); ONNX Runtime MIT with third-party notices (`about.md:7`; `2-onnxruntime.txt`; `6-onnxruntime-notices.txt`).

#### 3.4 Other tracked binary assets

- `gradle/wrapper/gradle-wrapper.jar` — manifest `SPDX-License-Identifier: Apache-2.0`, contains `META-INF/LICENSE`; inspected with `unzip -p`/`unzip -l`; SHA-256 `3b8a25775a69158b5ad2b1d17a80a88dc7b40a352a73eb27d06c612a7ce68e98`.
- `app/src/main/assets/page/icons.woff2` — bundled icon font, Apache-2.0 per `icons-LICENSE.txt:2` and `about.md:11`; SHA-256 `d0433380f757b0d10705f8c58d5a100dcb2d3ef1ba68e5b9bae033556b5a6579`. Served to pages as `/_droid/icons.woff2` (`PageView.kt:355`; `droid.css:186`).
- `docs/readme/*.png` / `*.webp` — documentation screenshots/logos tracked in the repo; no separate license or third-party attribution found in the tracked file inventory. Treat as project documentation assets; not app-bundled (README uses them at `README.md:3,20,45,52`).

### 4. Assets, Fonts, Icons, and Markdown

- **Marked:** `app/src/main/assets/page/marked.min.js:1-5` identifies `marked v15.0.12 - a markdown parser`, `Copyright (c) 2011-2025, Christopher Jeffrey. (MIT Licensed)`, `https://github.com/markedjs/marked`. License file `3-marked.txt:1-32` has the MIT license; `3-marked.txt:34-46` also contains the Markdown/John Gruber BSD-style notice. Served by `PageView.kt:353` as `/_droid/marked.js`.
- **Material Symbols icon font and drawables:**
  - `icons.woff2` is bundled; `icons-LICENSE.txt:1-2` is a generic Apache License 2.0 text with no explicit `Copyright`/`Material Symbols` attribution line. `about.md:11` names `Material Symbols by Google (Apache-2.0)`; `1-apache.txt:1` lists Material Symbols in the title of the Apache license file.
  - Vector drawables carry comments naming Material Symbols icons, e.g. `app/src/main/res/drawable/ic_add.xml:3` (`<!-- Material Symbols Rounded: add -->`); many similar drawables exist (`ic_back.xml:3`, `ic_mic.xml:3`, etc., per source search). `ic_launcher_foreground.xml:1` is generated from the app's own Dash proportions by `tools/icons.py:1-6`, not a third-party icon.
  - `1-apache.txt:1-25` lists Apache Commons attributions and the Apache 2.0 text, but generic AndroidX/Kotlin/sherpa-onnx/Material Symbols attribution notices (and any upstream NOTICE files) are not reproduced there. Flag for legal review of Apache-2.0 section 4(c)/(d) obligations when redistributing.
- **Fonts:**
  - The app does **not** bundle a UI font. `Theme.kt:99-109` tries to load the phone's `/product/fonts/GoogleSansFlex-Regular.ttf`; if absent it falls back to `FontFamily.Default`.
  - `PageView.kt:354,408` serves `/product/fonts/GoogleSansFlex-Regular.ttf` as `/_droid/font.ttf`; `droid.css:10,17,46` references `"Droid Sans"` and `"Google Sans", Roboto` fallbacks for pages, but the file is read from the device system partition, not from repo assets.
  - Implication for Windows port: do not copy or redistribute Google Sans Flex (device-specific system font; not present in repo); use a system font or a clearly licensed font (e.g. Apache-2.0 Roboto if added later) and document its license.
- **Icons in the app for engines:** `ic_engine_claude.xml:3`, `ic_engine_codex.xml:3`, `ic_engine_opencode.xml:3`, `ic_engine_pi.xml:3` are simple line drawings described as a starburst/terminal prompt/code brackets/pi mark, not vendor logo copies. Still, engine names are trademarks; `about.md:1` and `README.md:188-189` state the project is independent and not affiliated with Anthropic, OpenAI, or earendil-works. Keep that disclaimer in the Windows port.
- **In-app license display:** `SettingsScreen.kt:335-376` reads `about.md` for About, and `LicensesScreen` lists only `assets/licenses` (`:359-361`), extracts the first line as title (`:362`), and formats paragraphs (`:363`). Therefore `page/icons-LICENSE.txt` is not shown in the Licenses screen; only `assets/licenses/1-apache.txt` is. Downloaded model/engine licenses are not shown in Licenses either (only named/linked in `about.md`).

### 5. Models, Voice, ASR, and TTS Components

All of these are **downloaded at setup/runtime** rather than stored in the Android repo/APK, as stated in `about.md:13-30`, `docs/how-it-works.md:311-319`, and implemented in `Setup.kt:552-622,952-963`.

| Component | Version / archive / URL (source) | License claimed by app (`about.md`/`docs`/source comments) | Notes / legal flags |
|---|---|---|---|
| Silero VAD | v6.2; URL `https://raw.githubusercontent.com/snakers4/silero-vad/v6.2/src/silero_vad/data/silero_vad.onnx`; SHA-256 pinned (`Speech.kt:248-255`, `Setup.kt:579-588`) | MIT (`Speech.kt:249`; `about.md:22`; `docs/how-it-works.md:319`) | Download hash verified (`Setup.kt:583`); noticed in about.md only; no full MIT text separate from Silero? MIT text appears in `2-onnxruntime.txt` but that is ONNX Runtime's notice; model's own license not in assets/licenses |
| NVIDIA Parakeet Unified EN 0.6B | `sherpa-onnx-nemo-parakeet-unified-en-0.6b-int8-non-streaming`, ~500 MB (`Speech.kt:34-35,242`); downloaded from `$SHERPA/asr-models/<archive>.tar.bz2` (`Setup.kt:553-557`) | NVIDIA Open Model License (`about.md:23`; `docs/how-it-works.md:319`) | Downloaded without SHA-256 pin (`Setup.kt:553-557`); license text not in `assets/licenses`; legal review of NVIDIA Open Model License and attribution |
| NVIDIA Parakeet TDT 0.6B v2 | Legacy: mentioned for phones set up before Unified, until update (`Speech.kt:60`; `about.md:24`; `docs/how-it-works.md:319`); no enum entry for v2 in `Speech.kt:33-42` | CC-BY-4.0 (`about.md:24`; `docs/how-it-works.md:319`) | CC-BY-4.0 attribution/license-link/change-indication obligations; legacy handling should be verified for Windows migration; full license text not bundled |
| NVIDIA Parakeet TDT 0.6B v3 | `sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8`, ~490 MB (`Speech.kt:37,242`); `$SHERPA/asr-models/...` (`Setup.kt:553-557`) | CC-BY-4.0 (`about.md:25`; `docs/how-it-works.md:319`) | No SHA-256 pin; CC-BY attribution obligations not included as full text in `assets/licenses` |
| Alibaba SenseVoice Small | `sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17`, ~160 MB (`Speech.kt:39,242`); `$SHERPA/asr-models/...` (`Setup.kt:553-557`) | FunASR Model License 1.1, attribution asked (`about.md:26`; `docs/how-it-works.md:319`) | No SHA-256 pin; attribution requirement noted in docs but full license not in `assets/licenses` |
| Qwen3-ASR 0.6B | `sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25`, ~880 MB (`Speech.kt:41,242`); `$SHERPA/asr-models/...` (`Setup.kt:553-557`) | Apache-2.0 (`about.md:27`; `docs/how-it-works.md:319`) | No SHA-256 pin; Apache attribution/NOTICE check needed; not in `assets/licenses` as a separate model notice |
| Pipecat Smart Turn v3.2 | `smart-turn-v3.2-cpu.onnx`, 9 MB; Hugging Face URL pinned to commit `f766f81d3cfdf7737ac64aad813d91bbfd56bf93`; SHA-256 `2bb026316b14a660486a75b1733cd3fbab8c2fd0314dc9af7be49f8cca967e4f` (`Speech.kt:243-246`; `Setup.kt:568-577`) | BSD-2-Clause (`Turn.kt:15`; `about.md:28`; `docs/how-it-works.md:319`) | Hash pinned; full BSD-2-Clause text is not in `assets/licenses` unless covered by notice file? Not present; add license text/attribution |
| NVIDIA TitaNet small | `nemo_en_titanet_small.onnx`, ~38 MB; downloaded from `$SHERPA/speaker-recongition-models/${VoiceMatch.MODEL}`; SHA-256 `ad4a1802485d8b34c722d2a9d04249662f2ece5d28a7a039063ca22f515a789e` (`VoiceMatch.kt:140-143`; `Setup.kt:607-622`) | Apache-2.0 / NeMo (`about.md:29`; `docs/how-it-works.md:319`) | Hash pinned; URL has no version segment beyond `speaker-recongition-models` (spelling per comment `Setup.kt:612`); verify upstream repo/license; not in `assets/licenses` |
| Kyutai Pocket TTS (ONNX export) | Archive `sherpa-onnx-pocket-tts-int8-2026-01-26.tar.bz2`, ~100 MB; `$SHERPA/tts-models/...` (`Speech.kt:240,264-267`; `Setup.kt:560-566,594-598`) | "for non-commercial use only" (`about.md:30`; `docs/how-it-works.md:319`) | **Highest-risk item:** non-commercial restriction incompatible with GPL-3.0's commercial permissions/additional-restriction prohibition if bundled or treated as part of the GPL work; no SHA-256 pin; voice sample `bria.wav` is renamed to `voice.wav` (`Setup.kt:564`) and the voice imitates the "bria" sample (`docs/how-it-works.md:319`) — also review voice likeness/consent/trademark issues |

Additional model findings:

- **No model license texts in `assets/licenses/`:** the directory contains only `0-droid.txt` through `6-onnxruntime-notices.txt`; in-app `LicensesScreen` reads only that directory (`SettingsScreen.kt:359-361`). `about.md:20-30` names the models/licenses and links to upstream pages, but full texts are absent. For a Windows port, package license/attribution texts for all models actually downloaded or used, especially CC-BY-4.0, FunASR 1.1, NVIDIA Open Model License, BSD-2-Clause, MIT, and Apache-2.0.
- **Integrity:** Turn, VAD, and TitaNet downloads are SHA-256 pinned (`Speech.kt:243-255`; `VoiceMatch.kt:141-142`; `Setup.kt:569-588,607-622`), but ASR archives and Pocket TTS use `fetch()` without a hash check (`Setup.kt:553-566`) and Alpine uses a checksum supplied by a live YAML index (`Setup.kt:952-963`). Add cryptographic pinning/verification for integrity in the port.
- **Model download URLs:** `$SHERPA` is `https://github.com/k2-fsa/sherpa-onnx/releases/download` (`Setup.kt:39`); ASR archives are formed from hardcoded archive names in `Speech.kt:33-41`; this is a dependency on sherpa-onnx release asset naming and availability, not a license/version-controlled dependency lock.

### 6. Runtime Downloads: Agents, Linux Environment, and Packages

These are not present in the reference repo/APK; they are fetched and installed by setup scripts. Licenses below are as claimed in `about.md:13-18`/`docs/how-it-works.md:313-318`; no upstream license files for them are in the repo.

| Component | Version / source in code | License claimed by app | Notes / legal flags |
|---|---|---|---|
| Alpine Linux minirootfs + packages | `latest-stable` index `https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases`, checksum from `latest-releases.yaml` (`Setup.kt:38,952-963`); packages installed/upgraded: `bash ca-certificates curl git jq libgcc libstdc++ python3 ripgrep sqlite` (`install.sh:89-90`) | "each under its own license" (`about.md:16`) | Not pinned to a specific Alpine release; `apk upgrade` (`install.sh:90`); individual package licenses/source texts are not in repo. Automatic install of distribution packages (including copyleft packages) needs review if bundled or offered offline in the Windows port. |
| Claude Code | Installed by downloading `https://claude.ai/install.sh` and executing with bash (`install.sh:93-107`); already-installed copy updated with `claude update` (`install.sh:95-96`) | Anthropic's terms (`about.md:15`; `docs/how-it-works.md:313`) | Proprietary; not GPL-compatible to bundle. Android reference install only; **the Windows distribution unconditionally excludes Claude Code (never install, bundle, offer, or download; legal review cannot authorize).** |
| Codex | `openai/codex` GitHub latest release, `codex-<triple>-unknown-linux-musl.tar.gz` (`droid-install-engine:101-128`; version from release tag `:113-116`; checksum from GitHub release `.digest` `:117,124`) | Apache-2.0 (`about.md:17`) | Dynamic latest version; not pinned. If bundled/redistributed, include Apache-2.0 license/NOTICE and verify checksum source. |
| OpenCode | `anomalyco/opencode` GitHub latest release; musl asset (`droid-install-engine:101-128`) | MIT (`about.md:17`) | Dynamic latest version; verify `anomalyco/opencode` is the intended upstream and preserve license/notice if redistributed. |
| Pi coding agent | npm package `@earendil-works/pi-coding-agent` pinned to `PI_VERSION=1.10.0` with fallback to latest if pin unavailable; installed with `npm install -g --prefix /root/.local --ignore-scripts` (`droid-install-engine:6-13,51-95`) | MIT (`about.md:18`) | npm transitive dependency tree is not locked/inventoried in repo; fallback can install an unpinned latest. Pi is the default engine (`README.md:33-35,66-67`), so its runtime license inventory matters for the port. |
| Node.js | Installed via `apk add --no-cache nodejs npm`, fallback `nodejs-current`/`npm`; requires Node 22.19+ (`droid-install-engine:17-49`) | MIT (`about.md:18`) | Installed from Alpine packages at runtime; exact package version depends on Alpine repo. |
| npm | Installed via `apk add --no-cache npm` (`droid-install-engine:32,43`) | Artistic-2.0 (`about.md:18`) | Installed from Alpine at runtime; license claimed by app notice only. |

### 7. License and Notice Files Present in the Repository

Tracked license/notice files (all under reference repo unless noted):

| File | Title / content | Lines | Coverage / gaps |
|---|---|---|---|
| `LICENSE` | GNU GPL v3 text (674 lines in file; standard template) | 1-2, 623-674 | Project license; no project copyright line or modification date |
| `app/src/main/assets/licenses/0-droid.txt` | `GNU General Public License 3.0: Droid` + GPL text | 1-676 | Displayed in About → Licenses; no project copyright line |
| `app/src/main/assets/licenses/1-apache.txt` | `Apache License 2.0: Android Jetpack, Kotlin, sherpa-onnx, Material Symbols, Apache Commons`; Apache Commons Compress/Codec/IO/Lang copyright notices + Apache 2.0 text | 1-228 (notices at 1-25) | Generic Apache 2.0; no separate AndroidX/Kotlin/sherpa-onnx/Material Symbols copyright/NOTICE attribution |
| `app/src/main/assets/licenses/2-onnxruntime.txt` | `MIT License: ONNX Runtime`; Microsoft MIT text | 1-23 | Covers ONNX Runtime; third-party components are in `6-onnxruntime-notices.txt` |
| `app/src/main/assets/licenses/3-marked.txt` | `MIT License: marked`; Marked MIT + Markdown/John Gruber license | 1-46 | Covers marked; does not mention version (v15.0.12 is in `marked.min.js:1`) |
| `app/src/main/assets/licenses/4-proot.txt` | `GNU General Public License 2.0: proot (Termux's fork)` + GPL-2.0 text | 1-343 | Says source attached to each release; see `README.md:163-167`, `build.yml:226-247` |
| `app/src/main/assets/licenses/5-talloc.txt` | `GNU Lesser General Public License 3.0: talloc, linked into proot` + LGPL-3.0 text | 1-169 | Says source in proot source tarball; compatibility/relinking review flagged above |
| `app/src/main/assets/licenses/6-onnxruntime-notices.txt` | `Third-party notices: ONNX Runtime`; 6,123-line notice set | 1-6123 | Includes Intel MKL/Intel Simplified Software License (`:24-40`) and MPL-2.0 Eigen (`:417-422`); verify actual AAR contents and legal compatibility |
| `app/src/main/assets/page/icons-LICENSE.txt` | Apache License 2.0 text only (no title/copyright line; first line blank) | 1-202 | Not read by LicensesScreen (which only scans `assets/licenses`); generic license covers Material Symbols but attribution not explicit |
| `app/src/test/java/com/adetkov/droid/LicensesTest.kt` | Unit test for paragraph formatting of license text | 1-14 | Not a license compliance test |

No `NOTICE`, `COPYING`, or other license files exist in the tracked repository beyond the above (verified via the Git file inventory). No full license texts for downloaded models, Alpine packages, Node/npm, Pi transitive dependencies, or agents are present.

### 8. Legal-Review / GPL-3.0 Compatibility Flags

Prioritized for the Windows port and any Windows binary distribution:

1. **Pocket TTS non-commercial restriction (unconditional exclusion):** `about.md:30` explicitly says "for non-commercial use only"; `docs/how-it-works.md:319` says its README limits it to non-commercial use. GPL-3.0 does not permit extra restrictions on recipients and does not exclude commercial use; the "bria" voice sample/likeness issue is also noted (`docs/how-it-works.md:319`; `Setup.kt:564`). **Project policy: unconditionally exclude Pocket TTS from the Windows distribution — never bundle, install, offer, or download it; legal review cannot authorize bundling it.** Use Windows speech APIs or another license-compatible TTS engine.
2. **ONNX Runtime third-party notices / Intel MKL and MPL-2.0:** `6-onnxruntime-notices.txt:24-40` includes the Intel Simplified Software License, including "No reverse engineering, decompilation, or disassembly of this Software is permitted" (`:39`); `:417-422` lists Eigen under MPL-2.0. The APK ships these notices (`assets/licenses`), but the AAR is not in the repo to verify whether those components are actually in `libonnxruntime.so`. Inspect the AAR/binary and have counsel assess GPL-3.0 compatibility (GPL v3 also requires source/modification freedoms; Intel MKL terms and MPL notice requirements are the specific items to review).
3. **proot GPL-2.0 + talloc LGPL-3.0 static combination (unconditional exclusion):** `4-proot.txt:1-3`, `5-talloc.txt:1-3`, `tools/proot/build.sh:3-5,44-49`. The Android reference bundles this combination; the Windows port **unconditionally excludes `proot`/`talloc` — neither is ported, bundled, installed, offered, or downloaded**. Legal review cannot authorize bundling them under project policy. Preserve the Android source tarball offer only for the Android reference (`build.yml:226-247`; `README.md:163-167`).
4. **Downloaded models' license texts/attribution obligations missing from in-app licenses:** `assets/licenses` has no model license files; `about.md:20-30` is only a summary/link list. CC-BY-4.0 (Parakeet v2/v3), FunASR 1.1 (SenseVoice; docs notes attribution), NVIDIA Open Model License (Parakeet Unified), BSD-2-Clause (Smart Turn), MIT (Silero), Apache-2.0 (Qwen3-ASR, TitaNet) all need a deliberate notice/attribution plan for any model the Windows app downloads or uses. Also include full license texts in the About/Licenses UI.
5. **GPL-3.0 notices/modification marking for the fork and Windows port:** no project copyright line in `LICENSE`/`0-droid.txt`; no modification notices in source files; fork attribution is only in docs (`README.md:11-12,182-191`; `about.md:3`; `docs/how-it-works.md:309`). Add a clear `COPYRIGHT`/license header, GPL-3.0 notices, and GPL section 5(a)/(b) modification notice to the Windows port; review whether existing Android source needs it too. For Windows binaries, provide Corresponding Source and Installation Information as applicable (`LICENSE:245-343`).
6. **Apache-2.0 attribution/NOTICE compliance:** `1-apache.txt:1-25` has Apache Commons copyright lines but not separate AndroidX/Kotlin/sherpa-onnx/Material Symbols notices; `icons-LICENSE.txt` is generic. Preserve upstream copyright/NOTICE files (including `gradle-wrapper.jar` `META-INF/LICENSE`) and update the in-app license list to include all bundled Apache components. Verify whether Material Symbols has a NOTICE/attribution requirement (`about.md:11`).
7. **Runtime agent and OS packages:** In the Android reference, Claude Code is proprietary (`about.md:15`; `install.sh:93-107`); Codex/OpenCode are downloaded latest (`droid-install-engine:101-128`); Pi's npm dependency tree is unpinned (`droid-install-engine:51-95`); Alpine packages are dynamically installed (`install.sh:89-90`; `about.md:16`). For Windows, ADR-004 intentionally bundles a **pinned/locked** Pi npm tree + portable Node runtime staged at build time (not runtime-installed). **Claude Code is unconditionally excluded** from the Windows distribution (never bundle, install, offer, or download; legal review cannot authorize). **Codex/OpenCode are deferred/unbundled** for the first release with no install path offered; any future addition requires a separate explicit product/licensing decision and license/NOTICE verification. Review the Pi transitive lockfile/notices and include Node/Pi licenses before release; no other runtime agent or OS package is included unless a new policy decision explicitly approves it.
8. **Test-only dependencies:** JUnit 4.13.2 (EPL-1.0 likely) and org.json 20260814 (JSON License/Good-not-Evil likely) are `testImplementation` only (`libs.versions.toml:8,14,23`; `app/build.gradle.kts:110-111`), so they are not in the Android APK; verify before redistributing test binaries/source bundles, especially org.json's non-free clause.
9. **Unverified transitive Gradle inventory:** exact resolved versions/licenses of Compose BOM artifacts, Kotlin stdlib, commons-codec/io/lang, AGP/Kotlin plugin dependencies, and AndroidX transitives are not in the repo; run a dependency/license report in implementation (not run here).
10. **Font/trademark:** Google Sans Flex is loaded from the Android device, not bundled (`Theme.kt:103-105`; `PageView.kt:408`); do not copy it into the Windows app. Use a licensed font and include its license. Engine names are trademarks; keep the independent-project disclaimer (`about.md:1`; `README.md:188-189`).

### 9. Implementation Notes for a Faithful, License-Safe Windows Port

- Keep the Windows repository under GPL-3.0 with a root `LICENSE`, clear copyright/modification notices, source link, and a third-party notices file mirroring `assets/about.md` + `assets/licenses` coverage.
- **Unconditionally excluded from the Windows distribution:** Pocket TTS model (non-commercial/likeness), Claude Code (proprietary), Google Sans Flex system font, `cua-perception` (AGPL-3.0-only OmniParser), Android `proot`/`talloc`, and any other runtime agent binaries included/installed/offered in the first release. Never bundle, install, offer, or download these; legal review cannot authorize bundling them under project policy. **Deferred/unbundled:** Codex and OpenCode are not in the first Windows release and no install path is offered; any future addition requires a separate explicit product/licensing decision. Keep other runtime downloads explicit and checksum-pinned as the Android app does for Turn/VAD/TitaNet (`Speech.kt:243-255`; `VoiceMatch.kt:140-143`).
- For bundled native/runtime components on Windows, audit the exact binaries (including `onnxruntime` distribution contents) for Intel MKL/MPL/other third-party notices; ship all required notices and licenses.
- Include in the Windows About/Licenses UI: GPL-3.0, every bundled library/native component, Material Symbols attribution, ONNX Runtime MIT + third-party notices, and full license texts/attribution for every downloaded model actually used. `proot`/`talloc` are unconditionally excluded and are not bundled, so no Windows notice/source-offer is shown for them.
- `proot`/`talloc` are unconditionally excluded from the Windows distribution (never ported, bundled, installed, offered, or downloaded; legal review cannot authorize); the Android source-tarball practice remains for the Android reference only.
- Add a Gradle/NuGet/other dependency license inventory for the Windows project; the Android repo has no lockfile or license scanner (`build.yml:27-28,162,216`).
- Preserve the independent-project disclaimer (`about.md:1`; `README.md:188-189`).

## Open Questions / Not Verified

- Contents of `sherpa-onnx-2.0.2.aar` (native libs, embedded notices, whether Intel MKL/MPL-derived components are in the Android build) — AAR absent by design.
- Exact transitive Gradle versions/licenses (Compose BOM-managed artifacts, Kotlin stdlib, commons-codec/io/lang, AGP/Kotlin plugin transitives) — no Gradle resolution run.
- Upstream license/NOTICE texts for Material Symbols, AndroidX/Kotlin/sherpa-onnx, JUnit, org.json, and models — not present in repo and not fetched.
- Whether `proot` is GPL-2.0-only or GPL-2.0-or-later and whether the static talloc linkage satisfies LGPL-3.0 combined-work/relinking obligations — requires upstream source/legal review.
- Full text/terms of NVIDIA Open Model License, FunASR Model License 1.1, Kyutai Pocket TTS license, and CC-BY-4.0 attribution requirements as applied to a Windows distribution — only app summaries available.
- Whether `anomalyco/opencode` is the intended OpenCode upstream (`droid-install-engine:110`) and what exact licenses apply to Pi's npm dependency tree at install time.

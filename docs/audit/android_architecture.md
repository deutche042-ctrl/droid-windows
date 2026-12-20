# Droid Android Architecture Audit (End-to-End)

Date: 2026-12-20
Primary reference (read-only source of truth): `<android-reference>`
Work item: audit the Android app's architecture end-to-end as input to the Windows port and for document writers.

All reference paths below are relative to `<android-reference>` unless prefixed with `docs/` (workspace file). Line numbers were read from the current working tree; `docs/audit/starting_state.md:10` records the reference HEAD as `345d42c63c0235076f3a9ce1a7a80200e0c750f2` (the commit was not re-derived in this audit because git commands were not needed for source reads).

## Method and checks

- Static source audit only: Gradle scripts, Android manifests, Kotlin/Java sources, C source, Python/JavaScript/CSS/shell assets, tests, and CI YAML were read directly. No file in the reference repository was modified.
- This is Phase 0 (documentation/repository setup only): no build, Gradle task, Android SDK/NDK, test suite, emulator, network probe, or runtime execution was run in this audit. Every behavioral statement below is "as written in source", not runtime-verified.
- No explicit check was named by the ask. Nothing was run, so no check is reported as passing.
- Related audit documents already in `docs/audit/` cover functional detail: `ui_navigation_chat.md` (screens/streaming/pages), `agent_sessions_providers.md` (engines/providers/persistence), `memory_pages_voice_notifications.md` (pages/voice/notifications), `permissions_settings.md` (permissions/settings/security), `design_assets.md` (visual design), and `starting_state.md` (repository state). This note focuses on system structure and how the pieces fit together.

---

## Summary

- **One Gradle module, `:app`** (`settings.gradle.kts:22-23`), Android 12+ (`minSdk = 31`, `targetSdk/compileSdk = 37`, `applicationId = com.deutche042.droid`, namespace `com.adetkov.droid`) using Java 17, AGP 9.5.0, Kotlin 2.4.21, Compose BOM 2026.09.00, and `ndkBuild` with NDK 30.0.16248370 (`app/build.gradle.kts:10-73`; `gradle/libs.versions.toml:1-27`). Only debug and release build types exist; no flavors; ABI-split APKs for `arm64-v8a` and `x86_64` (`app/build.gradle.kts:37-47,65-72`).
- **There is no DI framework, no ViewModel layer, no Navigation-Compose, no Room/DataStore, no WorkManager, no Retrofit/OkHttp.** A manual composition root in `DroidApp.onCreate` constructs app-scoped singletons (`app/src/main/java/com/adetkov/droid/DroidApp.kt:18-95`; `DroidApp.kt:22-30`). State is `kotlinx.coroutines.flow.MutableStateFlow` held by those singletons; the UI is one Compose activity with a hand-rolled `Screen` enum and `AnimatedContent` (`MainActivity.kt:112-612`; `MainActivity.kt:175,465-610`).
- **The app is a thin client/controller over external agent processes in a bundled Linux environment.** For every chat, `Runner` starts `phone-agent` through a `Host` (`su` chroot when rooted; proot via a loopback shell bridge when not), and speaks line-delimited JSON on stdin/stdout (`Runner.kt:104-124,664-716`; `Backend.kt:123-158,319-329`; `Host.kt:8-28`). `phone-agent` launches Claude Code directly or `droid-engine` (Python) for Codex/OpenCode/Pi, which all emit Claude Code `stream-json` (`phone-agent:157-173`; `droid-engine:1-17,555-573,850-1094`).
- **Pi Agent lives entirely in the Linux-side adapter**, not in the Android app's Kotlin code: `Engine.PI` is a model/default entry (`Engine.kt:33-46`), Pi is installed by `droid-install-engine` via Node.js/npm (`droid-install-engine:6-8,51-95`), and `droid-engine` runs `pi --mode rpc` per turn, translating Pi's JSONL RPC events to `stream-json` (`droid-engine:555-709,931-1087`).
- **Android-only privileged machinery is separate from the agent core:** `VdHelper.java` (started via `app_process` as shell) owns an Android virtual display, screenshots/UI dump/text fill, and a loopback JPEG frame/input server (`VdHelper.java:1-9,257-410,835-939`); `Bridge.java` is the shell-user replacement for `su` with an HMAC-authenticated loopback command protocol (`Bridge.java:1-20`); `AdbHelper` + `adb/*` implement Wireless-debugging pairing and connectivity (`AdbHelper.kt:24-38`; `adb/Adb.kt:23-110`; `adb/Discovery.kt:221-299`). None of this exists on Windows.
- **Storage is files + SharedPreferences, not databases:** app-private JSON (`conversations.json`, `later.json`), app-private folders (`shown/`, `stills/`, `models/`, `notes/`, `speaker/`), external-files `uploads/`, four SharedPreferences files (`prefs`, `setup`, `adb`, `updates`), WebView origin storage, and the Linux rootfs/engine homes (`Store.kt:63,69-84`; `DroidApp.kt:62-78`; `Prefs.kt:107`; `Setup.kt:188`; `AdbHelper.kt:36`; `Updates.kt:43`; `Attachments.kt:36-39`; `ScreenWindow.kt:80`; `Acts.kt:126`; `Later.kt:23`).
- **Native code is minimal but load-bearing for voice:** `app/src/main/cpp/turn.c` compiles to `libturn.so` and calls ONNX Runtime already shipped inside the `sherpa-onnx` AAR via `dlopen` for Smart Turn end-of-turn detection (`turn.c:1-3,25-85`; `Android.mk:1-8`; `Turn.kt:19-36`; `app/build.gradle.kts:52-57,75-96`). `libproot.so` (Termux proot + talloc) is a prebuilt native binary in `jniLibs/` built by `tools/proot/build.sh` for no-root mode (`tools/proot/build.sh:1-8,39-53`).
- **Windows reuse/rewrite (short form):** portable contracts (stream-JSON protocol, `droid` event JSON, page JS API, on-disk formats, `system.md`/design text, pure Kotlin/Python/JS/CSS logic) are reusable; the entire Android platform surface (Compose UI, Activities/Services/Receivers, WebView, SharedPreferences/Intent/PendingIntent, Notification/Alarm/Assistant APIs, ADB bridge, proot/chroot, VdHelper, JNI/sherpa Android AAR) must be replaced. The largest early decision is whether the Windows port runs the agent engines natively on Windows or keeps them inside a Linux runtime (WSL2/container); the Android architecture assumes a POSIX Linux userland for every engine and script.
- **A standalone Windows desktop app cannot reproduce the product's Android app-control surface** (hidden virtual display, tapping/typing in other Android apps, Android digital-assistant role, wireless ADB self-pairing). Those are product-scope decisions, not engineering-only ports; the portable architecture is the chat/session controller, agent-side protocol, pages, providers, and storage model.

---

## 1. Gradle modules, build configuration, variants, tests

### 1.1 Module graph

| Module | Path | Type | Notes | Evidence |
|---|---|---|---|---|
| `:app` | `app/` | Android application | Sole module included by settings | `settings.gradle.kts:22-23` |
| (root project) | `/` | Gradle root | Root name `Droid`; only plugin aliases declared; no shared build logic or convention plugins | `settings.gradle.kts:22`; `build.gradle.kts:1-4` |

There is no library/core/data/feature module split. Kotlin and Java sources in the single module share one package `com.adetkov.droid` (plus `com.adetkov.droid.adb`). Source sets:

| Source set | Contents |
|---|---|
| `app/src/main/java` | Kotlin sources plus `Bridge.java`, `VdHelper.java` in `com/adetkov/droid`; `adb/Adb.kt`, `AdbKey.kt`, `Discovery.kt`, `Spake2.kt` |
| `app/src/main/cpp` | `turn.c`, `Android.mk`, `Application.mk`, bundled ONNX Runtime headers (`onnxruntime/*.h`) |
| `app/src/main/jniLibs` | Prebuilt `libproot.so` for `arm64-v8a` and `x86_64` |
| `app/src/main/assets` | `setup/` scripts + binaries; `page/` HTML support assets (`droid.css`, `droid.js`, `marked.min.js`, icons); `about.md`; `licenses/` |
| `app/src/main/res` | strings (English + 16 locale folders), drawables (Material Symbols-style vector XML), themes/colors, `xml/` (`assist_service.xml`, `data_extraction_rules.xml`, `file_paths.xml`), `resources.properties` |
| `app/src/debug` | Extra manifest + `AdbTestReceiver.kt`, `DashLab.kt`, `DefaultBackend.kt`, `FakeScreen.kt` |
| `app/src/release` | `DefaultBackend.kt` only |
| `app/src/test/java` | JUnit 4 unit tests (Kotlin), plus `adb/` tests |
| `app/src/test/python` | `test_android.py`, `test_droid.py`, `test_droid_engine.py`, `test_shot.py` |
| `app/src/test/resources` | Recorded engine streams (`engines/*.jsonl`, `codex-device-auth.txt`), `old-default-CLAUDE.md`, `shot/clock-windows.xml`, `turn_features.txt` |

`tools/` at the reference root is developer tooling, not shipped: `tools/proot/build.sh`, `replace.h`, `setup_e2e.py`, `turn_sim.py`, `asr_eval.py`, `asr_eval_ml.py`, `icons.py`.

### 1.2 Versions and dependencies

- Wrapper: Gradle 9.8.2 (`gradle/wrapper/gradle-wrapper.properties:3`). Root properties: 2 GB JVM, caching and configuration cache on, non-transitive R, AndroidX (`gradle.properties:1-6`).
- Plugins: Android application AGP 9.5.0; Kotlin Compose compiler plugin 2.4.21 (`gradle/libs.versions.toml:2-3,25-27`).
- App dependencies (`app/build.gradle.kts:98-112`):
  - `androidx.core:core-ktx` 1.19.1, `androidx.lifecycle:lifecycle-runtime-ktx` 2.11.0, `androidx.activity:activity-compose` 1.13.0 (`libs.versions.toml:4-6,15-17`).
  - Compose BOM 2026.09.00 with `ui`, `ui-graphics`, `material3` (`libs.versions.toml:7,18-21`).
  - `androidx.webkit:webkit` 1.18.0 for the page `WebViewCompat` message channel (`libs.versions.toml:10,22`; `app/build.gradle.kts:108`).
  - `org.apache.commons:commons-compress` 1.28.0 for unpacking tar.bz2 voice model archives (`libs.versions.toml:9,13`; `Setup.kt:1016-1030`).
  - `sherpa-onnx` 2.0.2 AAR, **not from Maven**: a custom Gradle `Download` task fetches `https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.2/sherpa-onnx-2.0.2.aar` into `app/libs/` and verifies SHA-256 `6420cfb8…a80e` (`app/build.gradle.kts:75-96`). The version catalog has no sherpa-onnx entry; the version is hard-coded in the task.
  - Test only: JUnit 4.13.2 and `org.json` 20260814 (`libs.versions.toml:8,14,23`; `app/build.gradle.kts:110-111`). In production the app uses Android's platform `org.json` class, not the test artifact.
- Coroutines (`kotlinx-coroutines-*`) are not declared directly; they are used throughout (`DroidApp.kt:12-16`, `Runner.kt:4-13`) and arrive transitively through lifecycle/activity/compose dependencies. No explicit `kotlinx-serialization`; JSON is `org.json`.
- Min/target/compile SDK and package id: `compileSdk 37`, `minSdk 31` ("Android 12+ only"), `targetSdk 37`, `applicationId com.deutche042.droid`, namespace `com.adetkov.droid` (`app/build.gradle.kts:10-22`; README confirms `README.md:28-29`). Version defaults `versionCode 8`, `versionName 0.12.0`, overridable by `-PdroidVersionCode/-PdroidVersionName` (`app/build.gradle.kts:19-21`).
- Native config: NDK `30.0.16248370`, `abiFilters` `arm64-v8a`/`x86_64`, `externalNativeBuild.ndkBuild path = src/main/cpp/Android.mk` (`app/build.gradle.kts:22,52-54`). `libsherpa-onnx-c-api.so` and `libsherpa-onnx-cxx-api.so` are excluded from packaging; the Java API and JNI libraries of the AAR stay (`app/build.gradle.kts:55-57`).
- Java/Kotlin target 17 (`app/build.gradle.kts:48-51`).
- `androidResources.generateLocaleConfig = true` makes Android build the per-app language list from `res/values-*` (`app/build.gradle.kts:35-36`). Locale list includes de, es, fr, hi, in, it, ja, ko, nl, pl, pt, ru, uk, zh-rCN (from `app/src/main/res/values-*/` listing; README lists the languages at `README.md:71-72`).
- Release minification + resource shrinking with `proguard-rules.pro`; release signing comes from a root `keystore.properties` if present, otherwise no signing config (`app/build.gradle.kts:25-34,41-46`). ProGuard keep rules exist only for the two `app_process` entry points (`VdHelper.main`, `Bridge.main`), sherpa-onnx config classes, and the TTS callback (`app/proguard-rules.pro:1-13`). The `droid` Python/shell assets are not Java code and are not obfuscated.
- `testOptions.unitTests.isReturnDefaultValues = true` so `android.util.Log` calls in classes like `Runner` do not throw in local JVM tests (`app/build.gradle.kts:61-63`).

### 1.3 Build variants and debug/release behavior

Only two build types; no product flavors (`app/build.gradle.kts:37-47`).

| Variant | Differences | Evidence |
|---|---|---|
| Debug | Pseudolocales enabled (`isPseudoLocalesEnabled = true`); debug manifest adds exported `AdbTestReceiver` (requires `DUMP` permission) and exported `DashLab` activity for exercising Dash/chat morphs; debug source set supplies `defaultBackend`, `isEmulator`, `settingsHiddenForTest`, `testWav`, `testEnrollWavs` | `app/build.gradle.kts:38-40`; `app/src/debug/AndroidManifest.xml:5-11`; `app/src/debug/java/com/adetkov/droid/DefaultBackend.kt:10-37` |
| Release | R8 minify + shrink, ProGuard rules, optional release signing; release `DefaultBackend` always returns `HostBackend` and stubs test helpers | `app/build.gradle.kts:41-46`; `app/src/release/java/com/adetkov/droid/DefaultBackend.kt:6-14` |

Debug-only behavior worth knowing for tests/demos: on an emulator (`generic`/`ranchu`/`goldfish` fingerprint) without `debug.droid.real=1`, `defaultBackend` returns `FakeBackend` which replays canned turns (or a script file) through `FakeProc`/`FakeScreen`, and `SetupState.ready` treats `isEmulator` as ready (`app/src/debug/java/com/adetkov/droid/DefaultBackend.kt:10-19,40-148`; `Setup.kt:171`; `DroidApp.kt:65`). Debug `MainActivity` also accepts test extras `test_enroll` (WAVs for voice enrollment) and `AssistActivity` accepts `test_wav` (`MainActivity.kt:154-159`; `Assistant.kt:137`; `DefaultBackend.kt:28-37`).

### 1.4 Packaging, APK splits, CI

- ABI splits are enabled, restricted to `arm64-v8a` and `x86_64`, universal APK disabled (`app/build.gradle.kts:64-72`). One APK per CPU, each carrying its own `libproot.so` and `libturn.so`/`libonnxruntime.so` (from AAR).
- CI (`.github/workflows/build.yml`):
  - PR job runs `./gradlew testDebugUnitTest lintDebug assembleDebug` on JDK 17 (`build.yml:13-28`).
  - Release path: computes version `<base>.<runNumber>` / `100+runNumber` (`build.yml:138-157`), runs `./gradlew -PdroidVersionName=… -PdroidVersionCode=… testDebugUnitTest lintDebug` without signing files (`build.yml:158-162`), writes `keystore.properties` from secrets, runs `assembleRelease` (`build.yml:163-216`), copies `app/build/outputs/apk/release/app-arm64-v8a-release*.apk` and `app-x86_64-release*.apk` to `out/droid-arm64.apk` / `out/droid-x86_64.apk` (`build.yml:217-223`), deletes signing files, packs proot/talloc sources with `tools/proot/build.sh --source` (`build.yml:224-227`), and publishes a GitHub Release (`build.yml:232-246`).
  - A daily scheduled `sync` job auto-merges upstream `AlexanderDetkov/droid` `main` unless it touches guarded build/signing/native paths (`build.yml:49-119`; `docs/how-it-works.md:46-58`).
- Test inventory: Kotlin JUnit test files under `app/src/test/java/com/adetkov/droid/` (including `adb/`), 4 Python test modules under `app/src/test/python/`, recorded JSONL fixtures under `app/src/test/resources/engines/`, and an emulator end-to-end setup tool `tools/setup_e2e.py` (referenced in `docs/how-it-works.md:118-120`). Local Kotlin tests cover pure logic/state: `StoreTest`, `RunnerTest` (uses a fake backend), `StreamTest`, `PagesTest`, `SetupTest`, `MarkdownTest`, `Superseded` pieces, etc. CI also runs lint. **No test or build was executed in this audit.**

---

## 2. System component diagram

```mermaid
flowchart TB
  subgraph APP["Droid app process - com.deutche042.droid"]
    UI["MainActivity + Compose Root<br/>navigation enum, chat, home, settings, setup"]
    PA["PageActivity<br/>full-screen page"]
    AA["AssistActivity<br/>assistant panel"]
    FP["FloatPage<br/>overlay WindowManager window"]
    DROIDAPP["DroidApp<br/>manual composition root"]
    STORE["Store<br/>conversations.json"]
    RUNNER["Runner<br/>per-chat run state machine"]
    PREFS["Prefs<br/>SharedPreferences prefs"]
    SETUP["Setup<br/>install, auth, engines, setup prefs"]
    BACKEND["HostBackend<br/>Backend implementation"]
    SPEECH["Speech + Turn<br/>sherpa-onnx + libturn.so"]
    VM["VoiceMatch<br/>TitaNet + voiceprint.txt"]
    AGENTSVC["AgentService<br/>foreground notifications"]
    PAIRSVC["PairingService<br/>foreground pairing guide"]
    LATER["Notify / Later / Updates"]
    WEBVIEW["PageWebView + PageCache<br/>synthetic https origin"]
    SCREENFEED["ScreenFeed + WatchScreen<br/>frame stream and touch back"]
    BRIDGECLIENT["BridgeClient<br/>HMAC loopback client"]
    ADBHELPER["AdbHelper + adb package<br/>pairing, mDNS, ADB shell"]
  end

  subgraph HOST["Host abstraction - Host.kt"]
    ROOTHOST["RootHost<br/>ProcessBuilder su -c"]
    SHELLHOST["ShellHost<br/>helper.ensure().exec"]
  end

  subgraph LINUX["Droid Linux - Alpine rootfs"]
    ENTER["enter.sh<br/>chroot private mount ns OR proot"]
    PHONEAGENT["phone-agent<br/>launch display + engine, lease"]
    CLAUDE["claude CLI<br/>stream-json"]
    DENGINE["droid-engine<br/>Python stream-json adapter"]
    OTHERCLI["codex / opencode / pi CLIs<br/>child processes"]
    DROIDCLI["droid CLI<br/>dash/show/look/notify/later/say/wait"]
    ANDROIDBIN["android, shot, tap, fill<br/>android-guard wrappers"]
    LINUXFS["Linux filesystem<br/>/root/.claude, .codex, .droid, apps, replies"]
  end

  subgraph SYS["Android system helpers - app_process as shell uid 2000"]
    BRIDGE["Bridge.java helper<br/>shell command server"]
    VDHELPER["VdHelper.java helper<br/>virtual display + frame server"]
    ANDROIDSYS["VirtualDisplay, InputManager,<br/>UiAutomation, screenshots"]
  end

  UI --> DROIDAPP
  UI --> WEBVIEW
  UI --> SCREENFEED
  PA --> WEBVIEW
  AA --> SPEECH
  AA --> RUNNER
  DROIDAPP --> STORE
  DROIDAPP --> RUNNER
  DROIDAPP --> SETUP
  DROIDAPP --> PREFS
  DROIDAPP --> SPEECH
  DROIDAPP --> VM
  RUNNER --> STORE
  RUNNER --> BACKEND
  BACKEND --> ROOTHOST
  BACKEND --> SHELLHOST
  SHELLHOST --> BRIDGECLIENT
  ADBHELPER --> BRIDGECLIENT
  BRIDGECLIENT <-->|"127.0.0.1 random port, HMAC frames"| BRIDGE
  ROOTHOST -->|"su -c"| ENTER
  BRIDGE -->|"sh -c"| ENTER
  ENTER --> PHONEAGENT
  PHONEAGENT --> CLAUDE
  PHONEAGENT --> DENGINE
  DENGINE --> OTHERCLI
  PHONEAGENT --> DROIDCLI
  PHONEAGENT --> ANDROIDBIN
  ANDROIDBIN -->|"root: chroot /proc/1/root<br/>no-root: droid-bridge"| BRIDGE
  ANDROIDBIN -->|"vd-start.sh / vd-stop.sh"| VDHELPER
  VDHELPER --> ANDROIDSYS
  SCREENFEED <-->|"127.0.0.1 port, HMAC handshake, JPEG + input lines"| VDHELPER
  RUNNER <-->|"stdin/stdout JSON lines"| PHONEAGENT
  PHONEAGENT --> LINUXFS
  DENGINE --> LINUXFS
  STORE --> DROIDAPP
  AGENTSVC --> RUNNER
  AGENTSVC --> STORE
  LATER --> DROIDAPP
  SETUP --> DROIDAPP
```

Key separation of concerns: `Runner`/`Store`/`Stream` know nothing about whether `Host` is root or ADB; `Backend`/`Proc` hide the transport (`Backend.kt:15-36,78-100`). Everything above `Host`/`Backend` is portable in principle; everything in the "Android system helpers", Health/ADB, Services, and Compose UI is platform-bound.

---

## 3. Process, component, and manifest inventory

### 3.1 Android manifest components

`app/src/main/AndroidManifest.xml` declares one application class (`DroidApp`) and the following components. All are in the single app process (no `android:process` attributes); `app_process` helpers (`Bridge`, `VdHelper`) are deliberately launched outside the app process by `AdbHelper`/`vd-start.sh` and do not appear in the manifest.

| Component | Class / file | Role | Manifest |
|---|---|---|---|
| Application | `DroidApp` (`DroidApp.kt:18`) | Composition root, lifecycle, collectors, global error handling | `AndroidManifest.xml:49-56` |
| Launcher/main activity | `MainActivity` (`MainActivity.kt:112`) | Single-Activity Compose host; `singleTop`, handles orientation/config without recreation, `launchMode singleTop`, shares `SEND`/`SEND_MULTIPLE` intents | `AndroidManifest.xml:59-76` |
| Assistant activity | `AssistActivity` (`Assistant.kt:109`) | Task-affinity-empty, excluded from recents, `ASSIST` intent filter; overlays current app/lock screen | `AndroidManifest.xml:79-92` |
| Full-screen page activity | `PageActivity` (`PageActivity.kt:52`) | Non-exported, own task affinity, excluded from recents, hosts `droid show --full` and HTML answers | `AndroidManifest.xml:93-100` |
| Digital assistant service | `AssistService` (`AssistService.kt:25`) | `VoiceInteractionService` with `BIND_VOICE_INTERACTION` and `assist_service.xml` meta-data | `AndroidManifest.xml:102-112` |
| Assistant session service | `AssistSessionService` (`AssistService.kt:29-116`) | `VoiceInteractionSessionService`; opens `AssistActivity`, receives Android's screenshot | `AndroidManifest.xml:113-116` |
| Speech recognizer service | `AssistRecognizer` (`AssistService.kt:122-128`) | Declines system recognition (Droid uses its own sherpa models) | `AndroidManifest.xml:117-119` |
| Foreground service (`specialUse`) | `AgentService` (`AgentService.kt:105-322`) | Keeps runs alive, posts ongoing/finished notifications, handles Stop and notification actions | `AndroidManifest.xml:120-127` |
| Foreground service (`specialUse`) | `PairingService` (`PairingService.kt:29-296`) | Guides Wireless-debugging pairing and collects the pairing code via notification reply | `AndroidManifest.xml:128-136` |
| Job service | `HelperJob` (`HelperJob.kt:21-54`) | Wi-Fi-constrained job to (re)start the shell helper after boot/update/failure | `AndroidManifest.xml:137-140` |
| Boot receiver | `BootReceiver` (`HelperJob.kt:57-61`) | Schedules `HelperJob` on `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED` | `AndroidManifest.xml:141-148` |
| Settings helper activity | `DevOptionsActivity` (`DevSettings.kt:83`) | Translucent helper that opens Developer options/About phone and observes whether they stay open | `AndroidManifest.xml:150-155` |
| Notification action activity | `NoteActivity` (`Notify.kt:300`) | Windowless (`NoDisplay`) trampoline for notification actions that need to start activities | `AndroidManifest.xml:156-163` |
| Proof receiver | `HelperProof` (`AdbHelper.kt:389-410`) | Receives nonce broadcast proving the launcher reached the shell user | `AndroidManifest.xml:166-169` |
| Alarm receiver | `LaterReceiver` (`Later.kt:168`) | Receives exact-alarm broadcasts for wakes/notifications set for later | `AndroidManifest.xml:170-172` |
| FileProvider | `androidx.core.content.FileProvider`, authority `${applicationId}.files` | Shares files from answers/attachments with other apps | `AndroidManifest.xml:174-182`; `res/xml/file_paths.xml` |
| Debug components | `AdbTestReceiver` (`DUMP` permission), `DashLab` | Test-only, debug source set | `app/src/debug/AndroidManifest.xml:5-11` |

Permissions declared (`AndroidManifest.xml:5-31`): INTERNET, ACCESS_NETWORK_STATE, CHANGE_WIFI_MULTICAST_STATE, ACCESS_LOCAL_NETWORK, RECEIVE_BOOT_COMPLETED, RECORD_AUDIO, MODIFY_AUDIO_SETTINGS, SYSTEM_ALERT_WINDOW, SCHEDULE_EXACT_ALARM, CAMERA (optional feature), POST_NOTIFICATIONS, FOREGROUND_SERVICE, FOREGROUND_SERVICE_SPECIAL_USE, WRITE_SECURE_SETTINGS. `<queries>` for HOME and LAUNCHER intents (`AndroidManifest.xml:34-44`). `usesCleartextTraffic="true"` for local HTTP provider endpoints (`AndroidManifest.xml:46-56`; validated in `Setup.kt:1076-1100`). Security boundaries are analysed in `docs/audit/permissions_settings.md:219-315`.

### 3.2 Application-scoped singletons (manual DI container)

`DroidApp.onCreate` wires every dependency explicitly (`DroidApp.kt:58-95`):

| Field/property | Type | Construction / dependency | Evidence |
|---|---|---|---|
| `prefs` | `Prefs` | `Prefs(this)` then `applyTheme()` | `DroidApp.kt:62` |
| `store` | `Store` | `Store(filesDir/"conversations.json")` | `DroidApp.kt:63` |
| `adb` | `AdbHelper` | `AdbHelper(this)` | `DroidApp.kt:64` |
| `backend` | `Backend` | `defaultBackend(this) { host }` (debug may return `FakeBackend`) | `DroidApp.kt:65`; `DefaultBackend.kt:11-12` |
| `runner` | `Runner` | `Runner(store, backend, model = { prefs.model(it) }, engine = { setup.state.value.engineFor(prefs.engine.value) }, shown = { Shown.dir(this, it) }, inUse = ::screenInUse, inFront = ::appInFront, holdScreen = ::holdScreen, commands = { prefs.commands(it) }, keepCommands = { e, names -> prefs.setCommands(e, names) })` | `DroidApp.kt:67-69` |
| `speech` | `Speech` | `Speech(filesDir/"models")` | `DroidApp.kt:70` |
| `voiceMatch` | `VoiceMatch` | `VoiceMatch(this)` | `DroidApp.kt:71` |
| `setup` | `Setup` | `Setup(this).also { it.refreshOnStart() }` | `DroidApp.kt:78` |
| `host` | `Host` | `if (setup.state.value.access == Access.ADB) ShellHost(adb) else RootHost`; resolved dynamically on every read | `DroidApp.kt:31-33`; `Host.kt:18-28` |
| `backend` (default) | `HostBackend` | Holds `app` context and `host` lambda; APK path from `applicationInfo.sourceDir` | `Backend.kt:123-126` |

Cross-cutting observers in `DroidApp` (`DroidApp.kt:74-94`):
- Registers a `USER_PRESENT` receiver to reset voice-match misses (`DroidApp.kt:74-76`).
- Clears stale run notifications on new process (`DroidApp.kt:77`).
- Launches an IO `CoroutineScope(SupervisorJob()+Dispatchers.IO)` which collects five `Runner` request flows: `pages → presentPage`, `wakes → Later.schedule`, `unwakes → Later.cancelFor`, `notes → Notify.prepare`, `says → say`, `looks → LookPage.handle` (`DroidApp.kt:82-91`).
- Runs `Later.restore` and `Updates.check` in background on start (`DroidApp.kt:92-93`).
- Calls `runner.keepChats(now = true)` to write `/root/.droid/chats.md` (`DroidApp.kt:94`).
- Installs a default uncaught-exception handler that logs background-thread exceptions and lets only main-thread exceptions kill the process (`DroidApp.kt:44-56`).
- Holds `assistShot`, `resumed`, `openChat`, `assistOver` for UI-visibility/assistant coordination (`DroidApp.kt:35-42`).

There is no reflection/service locator; tests replace dependencies by constructing `Runner`/`Store` directly (e.g. `Backend`/fake `Proc` in tests; see `app/src/test/java/com/adetkov/droid/RunnerTest.kt`). `HostBackend` reads `DroidApp.prefs` for `protectDev`/`reasoning` via an `applicationContext as? DroidApp` cast (`Backend.kt:154-156`).

---

## 4. UI framework, state management, DI, navigation

### 4.1 UI framework

- **Jetpack Compose + Material 3** is the primary UI toolkit (`app/build.gradle.kts:58-60,98-108`; versions in `gradle/libs.versions.toml:5-7,16-21`). `MainActivity` calls `enableEdgeToEdge()` and `setContent { DroidTheme { Root(...) } }` (`MainActivity.kt:118-125`). `DroidTheme` is a custom Material 3 theme built around an immutable `Palette` data class with light/dark palettes (`Theme.kt:40-92,134-...`); the detailed token inventory is in `docs/audit/design_assets.md`.
- **Custom drawing via Compose Canvas**: the Dash character and much of the chat motion are drawn/animated in Compose (`Dash.kt` is 1159 lines; it uses `Canvas`, `Path`, `ShaderBrush`, etc., `Dash.kt:4-45`), not images/vector assets. This means a Windows UI rewrite must re-implement Dash or port the drawing math (the geometry/anatomy audit is in `design_assets.md:802-882`).
- **WebView for agent-authored content**: Markdown answers containing HTML and `droid show` pages are rendered in `android.webkit.WebView` subclasses (`PageView.kt:178-415`), with Droid's CSS/JS and marked.js injected (`PageView.kt:118-162`). Inline answers without HTML use a native Compose Markdown parser (`Markdown.kt:55-320`); `Pages.kt:142-186` decides when an answer is HTML vs Markdown. The WebView lives inside Compose via `AndroidView` (`PageView.kt:509-617`; `Pages.kt` and `PageView.kt` are analysed in detail in `docs/audit/memory_pages_voice_notifications.md:407-867`).
- **Native Android Views**: `FloatPage` creates a `WindowManager` overlay (`TYPE_APPLICATION_OVERLAY`) holding a `ComposeView` (`FloatPage.kt:52-75`); `NoteActivity` and `DevOptionsActivity` are plain `Activity` subclasses (`Notify.kt:300`; `DevSettings.kt:83`).
- **Images/bitmaps**: `ScreenFeed` decodes JPEG frames with `BitmapFactory` into Compose `ImageBitmap` (`ScreenFeed.kt:38-107`); stills/shown files are decoded off the main thread (`ScreenWindow.kt:99-112`; `Acts.kt:131-147`).

### 4.2 State management

No `ViewModel` classes exist. UI state is split between app-scoped `StateFlow`s and Compose-local state:

| State owner | Flow/field | Producers | Consumers | Evidence |
|---|---|---|---|---|
| `Store` | `convs: MutableStateFlow<List<Conv>>` | `create/update/rename/setPinned/delete`, `Runner` updates | `Root` collects for all chat screens; `AgentService`; `PageActivity`/`PageScreen`; `Assistant` | `Store.kt:69-109`; `MainActivity.kt:185`; `PageActivity.kt:93`; `AgentService.kt:154` |
| `Runner` | `running: MutableStateFlow<Map<String,RunInfo>>` | `send`, `handle` events, `stop`, failure handler | `Root`, `AgentService`, `ScreenFeed`, `Home`, `Colors` | `Runner.kt:126`; `MainActivity.kt:187,225-228`; `AgentService.kt:155-159` |
| `Runner` | `screens: MutableStateFlow<Map<String,RunInfo>>` | run startup, `Agent` event (pid/port/token), hold/close transitions | `Root` (watch/live view), `AgentService`, `Home` | `Runner.kt:131`; `MainActivity.kt:188,227-228,503-505` |
| `Runner` | `doing: MutableStateFlow<Map<String,Doing>>` | `Step`/`Text` events, turn boundaries | Dash/now UI, notifications | `Runner.kt:137`; `MainActivity.kt:189`; `AgentService.kt:235` |
| `Runner` | `results`, `taps` (`MutableSharedFlow`) | successful result; detected tap in tool command | speak-aloud collector; Dash eyes | `Runner.kt:133-135`; `MainActivity.kt:302,530,572` |
| `Runner` | `pages/wakes/unwakes/notes/says/looks` (`SharedFlow` with `extraBufferCapacity = Int.MAX_VALUE`) | `droid` events from agent stdout | `DroidApp` background collectors | `Runner.kt:47-50,139-149`; `DroidApp.kt:82-91` |
| `Prefs` | `theme`, `engine`, `models`, `reasoning`, `provider`, `speakReplies`, `homePage`, `protectDev`, `notNow`, `commands` | setters persist immediately to SharedPreferences | UI/settings/setup/runner | `Prefs.kt:106-215` |
| `Setup` | `state: MutableStateFlow<SetupState>` | `check`, `install`, sign-in, engine installs, pairing status | `Root` (setup gate/ready), `DroidApp` host/engine selection, Settings/Setup UI | `Setup.kt:86-172,192-202`; `MainActivity.kt:190,351`; `DroidApp.kt:33,67,78` |
| `Later` | `pending: MutableStateFlow<List<Later.Pending>>` | load/schedule/cancel | Coming-up UI, agent notes | `Later.kt:28-37`; `MainActivity.kt:195`; `Runner.kt:372` |
| `Updates` | `newer: MutableStateFlow<Release?>` | `Updates.check` | Settings | `Updates.kt:24,37-68` |
| Compose-local | `draft`, `typing`, `files`, `watching`, `handoff`, `convId`, `screen`, `returnTo`, `snack`, `query`, dialogs, `shownNow`, `stopping`, etc. | UI callbacks | same composition | `MainActivity.kt:198-233` |

Concurrency model:
- `Runner` keeps mutable run state in `HashMap<String, Run>` guarded by a single `Any` lock (`Runner.kt:155-193`); sends/writes and state transitions happen under it. Its coroutines run on `Dispatchers.IO` with a `CoroutineExceptionHandler` that marks the affected chat failed (`Runner.kt:190-191,643-662`).
- `Store` writes on a dedicated IO coroutine after a debounce of 1500 ms; `saveNow()` sends an urgent signal to bypass the wait; writes are atomic temp-file + fsync + rename, and unreadable files are copied to `.bad` (`Store.kt:63-84,113-131,157-166,193-203`).
- `Prefs` uses `SharedPreferences.edit {}` synchronously for each setter (`Prefs.kt:164-214`); `Setup` serializes checks with `synchronized(checking)` and runs work in an IO `CoroutineScope` with a single `busy`/`error` status (`Setup.kt:204,796-804,895-911`).
- `HostBackend` serializes script installation per host base (`scripts` guarded by `synchronized(this)`) and uses single-thread executors for ordered stdin writes in `HostProc` (`Backend.kt:140-152,350-369`).

### 4.3 Dependency injection

Manual constructor/parameter injection only:
- `DroidApp` constructs everything (`DroidApp.kt:58-95`) and exposes app singletons.
- `Runner` receives `Store`, `Backend`, and lambda accessors for prefs/host capabilities/UI hooks (`Runner.kt:104-124`). This is the main seam that lets tests inject fakes and lets Android-specific screen logic stay outside the state machine.
- `Backend` is an interface (`Backend.kt:78-100`) with `HostBackend(Application Context, () -> Host)` and a debug `FakeBackend` (`Backend.kt:123`; `app/src/debug/.../DefaultBackend.kt:40-75`).
- `Host` is an interface with `RootHost` and `ShellHost(AdbHelper)` (`Host.kt:8-28`).
- Composables call helper functions that read `LocalContext.current.applicationContext as DroidApp` directly (e.g. `Root` at `MainActivity.kt:182-183`, `PageScreen` at `PageActivity.kt:91-93`, Surfaces at `Surfaces.kt:79,98,116`). Compose `CompositionLocal`s are used only for UI-local cross-cutting objects (`LocalPageCache`, `LocalListDrag`, `LocalTextSelectionColors`; `PageView.kt:440,467`; `Theme.kt:9`). There is no Hilt/Koin/Dagger and no service locator.

### 4.4 Navigation

Navigation is a hand-written state machine, not Navigation-Compose:
- `private enum class Screen { CHAT, HISTORY, SETTINGS, ACCOUNT, KNOW, INSTRUCTIONS, VOICE_MATCH, SETUP, ABOUT, LICENSES }` (`MainActivity.kt:175`).
- `Root` holds `convId`, `screen`, `returnTo`, `watching`, `handoff`, etc. as `rememberSaveable` state (`MainActivity.kt:198-207`); `go(to)` stores `returnTo` (`MainActivity.kt:201`); `open(id)` resets chat-local UI and sets `Screen.CHAT` (`MainActivity.kt:344-348`).
- `AnimatedContent(screen, ...)` animates between screens and wraps each in `rememberSaveableStateHolder().SaveableStateProvider(s)` so per-screen scroll/state is kept (`MainActivity.kt:465-478`). Screen composition switch is `MainActivity.kt:479-609`.
- Back handling: a stack of five `BackHandler`s (chat→home, search→home, cancel voice, screen→parent mapping; `MainActivity.kt:451-462`).
- Modal surfaces are state booleans rendered inline: `toDelete`, `toRename`, `chatMenu`, `comingFor`, `attaching`, `needVoice`, `snack` (`MainActivity.kt:208-214,408-449,583-587`).
- First-run onboarding is not a route: `if (needed || onboarding)` renders `SetupScreen(firstRun = true)` in place of the entire root until Start (`MainActivity.kt:350-357`; `Setup.kt:218`).
- External navigation entry points:
  - Intents into `MainActivity`: `EXTRA_CONV`, `EXTRA_WATCH`, `EXTRA_HANDOFF` (`AgentService.kt:88-91`; `MainActivity.kt:161-172`), `ACTION_SEND`/`SEND_MULTIPLE` share payload (`MainActivity.kt:162-170`), notification open intents (`AgentService.kt:197-203`), page "chat:" action via `openChat` (`PageActivity.kt:158-165`).
  - `PageActivity` receives `EXTRA_CONV` + `EXTRA_PAGE` or `EXTRA_AT` with custom data URIs `droid://page/<conv>/<pageId>` / `droid://answer/<conv>/<at>` (`Surfaces.kt:139-147`; `PageActivity.kt:78-86,162-165`).
  - `AssistActivity` is started by `AssistSession` (`AssistService.kt:58`) or the `ASSIST` intent filter (`AndroidManifest.xml:88-92`).
  - Return-to-home after 15 min away: `MainActivity` records `hiddenAt` on stop and, on restart after `AWAY_MS = 15 min`, posts a `Request(home=true)` unless an intent already redirected (`MainActivity.kt:109-110,137-145`).
- Orientation/config changes are handled by Compose rather than activity recreation (`AndroidManifest.xml:57-64`).

---

## 5. Startup and lifecycle flow

1. **Process start**: `DroidApp.attachBaseContext` wraps the base context with `Language.wrap` (`DroidApp.kt:20`). `DroidApp.onCreate` runs the composition root described in §3.2, then listens for agent requests, restores scheduled wakes, checks for updates, and mirrors chats to `/root/.droid/chats.md` (`DroidApp.kt:58-95`).
2. **Setup refresh**: `setup.refreshOnStart()` runs `Setup.check(full = last full check older than 1 hour)`; it checks `su`/root, ADB helper state (if selected), installed Linux markers, Claude auth, other engine status, hidden-display start (once per app version + Android fingerprint), and stores results (`Setup.kt:179-185,223-227,735-878`).
3. **Launcher activity**: `MainActivity.onCreate` parses the launch intent into `Request` (share or extras) and sets Compose content (`MainActivity.kt:119-125,161-172`). `onResume` marks `DroidApp.resumed = true`, resets voice match on unlock, and triggers an update check (`MainActivity.kt:127-132`).
4. **Setup gate**: `Root` samples `app.setup.needed(setup)`; while needed or onboarding, `SetupScreen(firstRun = true)` takes over (`MainActivity.kt:350-357`; `Setup.kt:218`). Otherwise `Root` requests POST_NOTIFICATIONS on Android 13+ (`MainActivity.kt:358-363`).
5. **Intent handling**: `LaunchedEffect(request)` opens a notification's chat, imports shared files/text into the composer, or opens a watch/handoff request once (`MainActivity.kt:366-392`).
6. **Home day**: if Home page is enabled and a daily home chat is due, `MainActivity` starts a task in the dedicated home chat (`MainActivity.kt:394-406`; `HomeDay` at `Items.kt:110-123`).
7. **Process death / restart**: `Store.load` converts any conversation left `running=true` into a `STATUS "Interrupted"` message and schedules an immediate save (`Store.kt:156-166,75-84`); `DroidApp` clears stale run notifications (`DroidApp.kt:77`); `Later.restore` re-arms future wakeups from `files/later.json` (`DroidApp.kt:92`; `Later.kt:16-29`); `Setup` prefs restore last known readiness before a live check (`Setup.kt:191-202`).

---

## 6. External processes, host abstraction, and IPC

### 6.1 Host and Backend contracts

- `Host` (`Host.kt:8-15`): `base` (directory holding `enter.sh` and `rootfs/`) and `exec(cmd, mergeStderr): Process`.
  - `RootHost`: `base = /data/local/droid`; runs `ProcessBuilder("su", "-c", cmd).redirectErrorStream(mergeStderr)` (`Host.kt:17-22`).
  - `ShellHost(helper: AdbHelper)`: `base = /data/local/tmp/droid`; `exec` calls `helper.ensure().exec(cmd, mergeStderr)` (`Host.kt:24-28`; `AdbHelper.kt:25-26`).
- `Backend` (`Backend.kt:78-100`) is the app-facing contract: `start(sessionId, model, engine): Proc`, `forget`, doc read/write, memory list/delete, `fetch`, `run`, `reply`, `apps`, `chats`. `HostBackend` implements all of these via `Host.exec` shell commands (`Backend.kt:123-265`).
- `Proc` (`Backend.kt:15-36`): line-oriented `write`/`closeStdin`/`readLines`, `waitFor`, `kill(pid)` (uses phone-agent pid), `alive`, `lease(untilEpochSec)`, and last stderr `error`.
- `HostProc` wraps a `Process` from `Host.exec`, reads stderr on a daemon thread keeping only the last non-blank line (max 300 chars), and serializes writes on a single-thread executor (`Backend.kt:349-381`). `lease` writes `{"type":"lease","until":N}` to stdin (`Backend.kt:367`), which `phone-agent` intercepts and does not forward (`phone-agent:127-143`).

### 6.2 Starting a run

`HostBackend.start` (`Backend.kt:132-158`):
1. Resolves current `Host` (`host()` lambda reads `DroidApp.host`; `Backend.kt:123,133`).
2. Writes `root/.droid/system.md` from `assets/setup/system.md` with `{language}`, `{where}` ("in a chroot with root" or "under proot"), and `{as}` substitutions; writes `etc/resolv.conf` from active-network DNS servers plus asset fallback (`Backend.kt:136-138,300-303`; `Setup.kt:1046-1058`; `assets/setup/resolv.conf:1-2`).
3. Once per host base per app process, writes current scripts/assets into the Linux (`SCRIPTS`, `BASE_SCRIPTS`, `GUARDED`), after killing leftover `/usr/local/bin/phone-agent` processes from a prior app process (`Backend.kt:140-152,165-167,267-276`).
4. Builds `startCommand(apk, sessionId, model, engine, base, devWritable, reasoning)` and returns `HostProc(h.exec(cmd), h)` (`Backend.kt:154-158,319-329`). The command is `[DROID_DEV=rw] [DROID_APK='<apk>'] <base>/enter.sh phone-agent [--engine <id>] [--resume <sid>] [--model <m>] [--reasoning <level>]` (`Backend.kt:319-329`); Claude omits `--engine` for backwards compatibility with older rootfs copies (`Backend.kt:314-317`). `devWritable` is true only under root when `prefs.protectDev` is off (`Backend.kt:154-155`).
5. `HostBackend.forget` deletes sessions in each engine's storage with shape-validated session ids (`Backend.kt:169-173,337-347`).

### 6.3 Linux entry and agent launcher

- **Root path (`enter.sh:23-70`)**: finds a root-manager busybox (`Magisk`, `KernelSU`, `APatch`), re-executes itself under `busybox unshare -m --propagation private`, verifies the mount namespace is private, mounts `/proc`, `/sys`, rbind `/dev`, remounts `/dev` and children read-only unless `DROID_DEV=rw`, bind-mounts `/storage/emulated/0` at `$R/sdcard`, exports Android env to `$R/etc/android-env`, sets `oom_score_adj=200`, then `exec chroot $R /usr/bin/env -i ...`. `DROID_HOST=/proc/1/root` marks root mode (`enter.sh:23-70`).
- **No-root path (`enter.sh:6-21`)**: runs `proot -0 --link2symlink --kill-on-exit -r $R` with binds `/dev`, `/proc`, `/sys`, `/storage/emulated/0:/sdcard`, and `$B/vd`; environment carries `DROID_APK`, `DROID_BASE`, `DROID_BRIDGE`, `DROID_TOKEN` for callbacks (`enter.sh:6-21`).
- **`phone-agent` (`assets/setup/bin/phone-agent:1-175`)**:
  - Parses `--engine`, `--reasoning`, `--resume`, `--model` (`:17-34`), validates engine and reasoning (`:35-37`).
  - Verifies a resumed session exists for the chosen engine (`has_session`, `:41-56`), else drops `--resume` and marks `new_session=true`.
  - Starts the hidden display via `android "sh $BASE/vd-start.sh $MAC $TOKEN $DROID_APK $$"` (`:61-104`), prints the first stdout line `{"type":"agent","pid":…,"display":…,"port":…,"token":…,"new_session":…}` (`:106`).
  - Reopens its stdout for `droid` CLI events via `/proc/$$/fd/1` when stdout is a pipe, otherwise tails a temp file (`DROID_OUT`) (`:107-117`).
  - Leasing/feed loop: `FIRST_WAIT=180`, `LEASE=150`; reads stdin with timeout, consumes lease lines, forwards user JSON lines to the engine, and emits `{"type":"droid","op":"closed"}` when a lease/wait ends without new messages (`:127-144`).
  - Engine launch (`:152-173`): writes `system.md` (minus the `/tmp/screen.png` line) plus `CLAUDE.md` into the engine's `AGENTS.md` path for Codex/OpenCode/Pi (`:167-170`); for Claude, appends `system.md` with `--append-system-prompt-file`, supplies `SCREEN_HOOK` (`PreToolUse` `shot --hook`), restricts tools to `Bash,Read,Write,Edit,Grep,Glob,WebSearch,WebFetch`, `--strict-mcp-config`, and uses `--input-format stream-json --output-format stream-json --verbose` (`:158-166`). For others, it invokes `python3 -I /usr/local/bin/droid-engine "$ENGINE" "$@"` with optional `--reasoning` (`:171-173`).
- **Session/lease semantics**: the app sends messages as `{"type":"user","message":{"role":"user","content":...}}` lines (`Stream.kt:213-217`); phone-agent leaves stdin open for Claude so messages can arrive mid-turn (`phone-agent:146-148,158-166`), whereas `droid-engine` queues messages between turns (`droid-engine:1-13,731-760,1089-1094`).

### 6.4 `droid-engine` adapter

`droid-engine` is a stdlib-only Python 3 program (`droid-engine:18-31`) with pure `Translator` subclasses for Codex, OpenCode, and Pi (`:292-463,555-712`), plus a `Runner` that spawns engine child processes with `subprocess.Popen` (`:850-929`; Pi path at `:931-1087`). It reads `stream-json` user messages from stdin through an `Inbox` thread (`:731-760`), converts engine events to app-shaped JSON (`system/init`, `assistant` text and `tool_use`, `result`), and re-emits `result` at the end of each turn (`:313-323,870-929`). The app therefore only ever parses one event dialect (`Stream.kt:39-77`). Providers are read from `/root/.droid/providers/...` or legacy files (`droid-engine:116-211`), and Codex custom-provider arguments/keys are passed via `-c` and child env (`droid-engine:229-255`).

### 6.5 No-root ADB helper stack (Android-only)

- **Pairing**: `AdbHelper.pair(port, code)` calls `Adb.pair(key, port, code)` and stores the server fingerprint in SharedPreferences `adb` (`AdbHelper.kt:104-109,36`). `Adb.pair` connects to `127.0.0.1:<port>`, performs TLS with the app's generated RSA key (`AdbKey` in `filesDir/adb`; `AdbHelper.kt:37`; `adb/AdbKey.kt:31-56`), binds SPAKE2 to RFC 5705 exported keying material via `SSLSockets.exportKeyingMaterial` (API 31+), then sends the encrypted `ADB_RSA_PUB_KEY` peer info (`adb/Adb.kt:39-69`). `PairingService` finds `_adb-tls-pairing._tcp` via `Discovery`/`NsdManager` and asks for the code in a notification (`PairingService.kt:21-29,58-80`; `adb/Discovery.kt:221-235,399-400`).
- **Launching the helper**: `Adb.shell(key, port, command, fingerprint)` speaks the ADB transport directly (CNXN/STLS/OPEN shell, `adb/Adb.kt:75-110`). `AdbHelper.launch` calls it with `launchCommand`: writes/broadcasts a nonce for proof of shell identity, runs `pm grant … WRITE_SECURE_SETTINGS`, sets `adb_allowed_connection_time=0`, turns on `adb_enabled`, cleans `$SHELL_BASE`, starts `DROID_TOKEN=… CLASSPATH='<apk>' setsid nohup app_process / com.adetkov.droid.Bridge` and waits for `port=` in `bridge.log` (`AdbHelper.kt:286-309,320-329`). Proof is accepted via a nonce file in the app's external files dir or a broadcast to `HelperProof` (`AdbHelper.kt:288-305,389-410`).
- **Discovering Wireless debugging**: `AdbHelper.start` tries a manual/saved port first (`tryLaunchManual`), otherwise uses mDNS `Discovery` for `_adb-tls-connect._tcp` (`adb/Discovery.kt:235-299,399-400`), possibly turns Wireless debugging on via `Settings.Global` when permitted, tries advertised ports, and restores the setting afterward (`AdbHelper.kt:111-232`). `Discovery` uses `NsdManager` with a legacy resolver for API 31–33 and `ServiceInfoCallback` for API 34+, acquiring a multicast lock on API ≤ 32 (`adb/Discovery.kt:235-299`).
- **Bridge protocol**: `Bridge` listens on `127.0.0.1:<random port>`; the app's `BridgeClient` and the helper's `Bridge` perform a mutual HMAC-SHA256 challenge with the token (`BridgeClient.kt:58-86`; `Bridge.java:88-109`). One request per connection, framed `[type:1][len:4 big-endian][payload]`: client sends `p` ping, `q` quit, `x`/`X` app commands (merge/keep stderr), or `a` agent `android` pipe commands; then `i` stdin bytes, `e` EOF, `k` SIGTERM; server streams `o` stdout, `r` stderr, `x` 4-byte exit code (`Bridge.java:1-20,111-197`; `BridgeClient.kt:44-48,89-139,176-183`). Child processes receive `DROID_BRIDGE` and `DROID_TOKEN` so `android` inside proot can call back (`Bridge.java:161-163`; `assets/setup/bin/droid-bridge:1-3,24-36,55-66`). `BridgeClient.BridgeProcess` exposes this as a `java.lang.Process` with stdin/stdout/stderr chunk streams (`BridgeClient.kt:89-139`).
- **Recovery/lifecycle**: `HelperJob` schedules a Wi-Fi-constrained job after failures, boot, and package replacement (`HelperJob.kt:16-54`; `AndroidManifest.xml:137-148`); `AdbHelper.ensure(update=true)` replaces an old-APK helper only when it has no active commands (`AdbHelper.kt:63-79`). `DroidApp` Host selection is dynamic: switching access mode (`Setup.setAccess`) clears state and re-checks (`Setup.kt:294-313`).

### 6.6 Hidden display helper (`VdHelper.java`)

`VdHelper` is a Java `main` launched as a separate process by `vd-start.sh` (`app/src/main/assets/setup/vd-start.sh:1-9,44-46`), from the APK via `app_process`, as the shell user (uid 2000) (`vd-start.sh:40-46`; `VdHelper.java:39-42`):
- **Process setup**: prints `pid=`, builds a fake shell `ActivityThread` context (scrcpy-style reflection workarounds for Samsung etc.), creates `ImageReader(w,h,RGBA_8888,3)`, chooses a `VirtualDevice` display on Android 14+ when a companion association exists, otherwise a plain `DisplayManager.createVirtualDisplay`, dropping optional flags if refused (`VdHelper.java:61-249,257-288`; `vd-start.sh:20-39`). It sets local IME policy so the keyboard belongs to the hidden display (`VdHelper.java:289-297`).
- **Live view server**: binds `ServerSocket(0)` on `127.0.0.1` with the task's random `DROID_TOKEN`, prints `port=`; a client proves the token and says `v WIDTH FPS`; the helper streams the foreground package as `[negative length][UTF-8 package]` (or `NO_APP = Int.MIN_VALUE`) and changed frames as `[4-byte big-endian length][JPEG, quality 80]`, only copying pixels when someone needs them (`VdHelper.java:298-321,823-899`; `ScreenFeed.kt:32-36,108-110`).
- **Input back to the display**: after handshake, line commands `d/m/u X Y` (touch down/move/up), `c` cancel, `k KEYCODE`, `t TEXT`, `v WIDTH FPS`, `h 1|0` (held) are read on a reader thread and injected via reflected `InputManagerGlobal.injectInputEvent`/`UiAutomation` (`VdHelper.java:901-939,1021-1032`; `ScreenFeed.kt:49-53,79-80`).
- **Agent tooling**: `shot`/`shot --text`/`fill` are serviced by file requests (`shot.req`, `text.req`, `fill.req`) under `/data/local/tmp/droid/vd/<displayId>`; the helper waits for the display to settle (no new frame 400 ms, max 2 s), takes a PNG screenshot, dumps accessibility windows as `uiautomator`-style XML through a temporary `UiAutomation`, or fills a text field (`VdHelper.java:5-9,312-431,440-459,562,701`; `assets/setup/bin/shot`, `tap`, `fill`).
- **Held-screen power management**: when the app says the display is held (after an answer, waiting for a reply), the helper puts the `VirtualDevice` to sleep while no client is connected and wakes it for a viewer or a `shot`/`text`/`fill` request; `phone-agent` passes its pid so the helper exits when the agent dies, and the helper also exits if the APK is replaced (`VdHelper.java:128-149,333-363`; `Runner.kt:581-589`; `phone-agent:88-104`).
- The app side consumes live frames in `ScreenFeed` (chat small frames at 540 px/2 fps; Watch full size; `MainActivity.kt:501-505,553-573`; `ScreenFeed.kt`) and renders Watch in `WatchScreen.kt`. `screenInUse` and `appInFront` call the helper's frame server briefly to decide whether to hold the process/screen and which package is in front (`ScreenFeed.kt:112-...`; `Runner.kt:792-798`; `Backend.kt:113-118`).

### 6.7 Services and background components

- **`AgentService`** (`AgentService.kt:100-322`): a `specialUse` foreground service. `startTask` calls `runner.send(...)` then starts `AgentService` with the chat id (`AgentService.kt:27-43`). The service combines `runner.running`, `runner.screens`, `store.convs`, and `runner.doing`, creates notification channels `running`/`done`, keeps one ongoing notification per running/held/finishing run (Stop/Close screen actions), posts a done notification when a tracked chat stops being busy unless the chat is visible or the agent replaced `chat` notification, and stops itself when no screens/runs remain (`AgentService.kt:105-188,217-311`).
- **`PairingService`** (`PairingService.kt:21-29,...`): foreground service guiding the Settings steps and receiving the pairing code through `RemoteInput` (`PairingService.kt:58-80`).
- **`HelperJob`/`BootReceiver`** (`HelperJob.kt:16-61`): ensures the bridge after boot/update/failure on Wi-Fi.
- **`AssistService`/`AssistSessionService`/`AssistRecognizer`** (`AssistService.kt:20-128`): `VoiceInteractionService` with a hidden `VoiceInteractionSession` that receives Android's screenshot and forwards it to `AssistActivity` via `DroidApp.assistShot` (`AssistService.kt:34-116`); `AssistActivity` is the lock-screen-capable Compose panel, listening with Droid's own speech stack (`Assistant.kt:99-204`).
- **`Notify`** (`Notify.kt:37-49,72-80`): prepares/posts agent-defined notifications, handles button/reply/tap actions through `PendingIntent`s, `RemoteInput`, `NoteActivity` trampoline (`Notify.kt:300`), and `Runner.noteWaits` (`Runner.kt:152-153,484-506`).
- **`Later`** (`Later.kt:16-100`): schedules `droid later` wakes and `--at` notifications with `AlarmManager` exact alarms, persists `files/later.json`, restores on process start/reboot, and `LaterReceiver` starts the task or posts the notification (`Later.kt:54-64,87-89,168`; `AndroidManifest.xml:170-172`).
- **`Updates`** (`Updates.kt:11-81`): daily unauthenticated GET of GitHub latest release API, compares semantic-ish version strings, exposes `newer` for Settings; no self-install (`Updates.kt:37-68,71-80`).

### 6.8 In-app native library: Smart Turn JNI

`Turn.kt` declares `System.loadLibrary("onnxruntime")` and `System.loadLibrary("turn")` and native `open/run/close` (`Turn.kt:27-35`). `turn.c` dynamically resolves `OrtGetApiBase` from `libonnxruntime.so` (shipped by the sherpa-onnx AAR, avoiding a second ONNX Runtime copy), creates an environment/session with thread and graph options, runs `input_features` (shape `[1, 80, frames]`) to `logits`, and releases resources (`turn.c:1-3,25-85`). Speech features (Whisper log-mel) are computed in Kotlin (`Turn.kt:14-23,99-...`) and the probability is used by `Voice`/`Speech` (`Speech.kt:130-135`).

---

## 7. Data flows

### 7.1 Chat turn (owner message → agent → UI)

```mermaid
sequenceDiagram
  actor Owner
  participant UI as MainActivity / Compose Root
  participant Runner
  participant Store
  participant Backend as HostBackend
  participant Host as Host (RootHost / ShellHost→Bridge)
  participant Linux as enter.sh → phone-agent
  participant Engine as claude or droid-engine→codex/opencode/pi
  participant Vd as VdHelper (hidden display)

  Owner->>UI: send text/files (+ optional page state)
  UI->>Runner: send(convId, text, files, data, via)
  Runner->>Store: create/update Conv with USER msg and running=true
  Runner-->>UI: running/screens StateFlow changes
  Runner->>Backend: start(sessionId, model, engine)
  Backend->>Host: exec(enter.sh phone-agent ...)
  Host->>Linux: chroot or proot shell
  Linux->>Vd: vd-start.sh (display, port, token)
  Vd-->>Linux: displayId, pid, port
  Linux-->>Runner: stdout {"type":"agent","pid","port","token"}
  Runner->>Store: screens/running updated with port+token
  Runner->>Linux: stdin {"type":"user","message":...}
  Linux->>Engine: feed | claude -p ... OR feed | python3 droid-engine ...
  loop stream events
    Engine-->>Linux: assistant/result JSONL (+ droid events)
    Linux-->>Runner: stdout JSONL lines
    Runner->>Runner: parseLine → Ev (Step/Text/Session/Result/Droid/...)
    Runner->>Store: update Conv (NOTE/STEP/AGENT/STATUS/...)
    Runner-->>UI: StateFlow emits; UI redraws TurnScreen/WorkLog/Page
    opt droid command
      Runner->>Runner: dash/show/look/notify/later/say/wait
    end
    opt Result
      Runner->>Backend: fetch shown files / copy into Shown
      Runner->>Store: saveNow()
      Runner->>Vd: screenInUse/appInFront via frame port
      Runner-->>UI: results SharedFlow (speak aloud if requested)
      Runner->>Backend: chats(markdown mirror)
    end
  end
```

Key code paths:
- UI composer → `send()`/`ownerSend()`/`startTask()` → `Runner.send` (`MainActivity.kt:246-273`; `Surfaces.kt:93-104`; `AgentService.kt:27-33`; `Runner.kt:263-303`).
- `Runner.send` creates/updates a chat, drops accidental duplicate requests within 10 s if identical and still pending (`Runner.repeats`, `Runner.kt:58-71,267-270`), builds the user line with optional `TOOK_OVER`/`HANDS_ON` notes and `agentText`/`pageDone` context (`Runner.kt:272-275,366-392,411-431`; `Stream.kt:197-211`), either writes to the live process stdin or queues for the next process (`Runner.kt:277-301`), and launches `loop` on a new run (`Runner.kt:664-716`).
- Process output is read line by line (`proc.readLines { handle(...) }`, `Runner.kt:692`); `parseLine` ignores tool-result user lines before JSON parsing and extracts events (`Stream.kt:39-77`).
- `Runner.handle` handles `Agent` (pid/port/token), `Tap` (for Dash animation), `Commands` (engine slash commands), `Droid` (dissected in §7.2), `Step`/`Text` (work type + "doing" state), `Session` (session id persistence), `Result` (answer promotion, hold decisions, file copies, save, run-state cleanup) (`Runner.kt:746-832`; `Stream.kt:105-172`).
- Turn finalization: `Conv.apply(Ev.Result)` promotes the last matching narration to `Kind.AGENT` or adds a new answer; errors add `Kind.STATUS` (`Stream.kt:160-187`). `Runner` copies shown files into `filesDir/shown/<chat>/` via `backend.fetch` and rewrites paths in the answer (`Runner.kt:718-731,810-815`; `Acts.kt:118-129`), persists the conversation immediately, releases/holds the process, and updates `running`/`screens` (`Runner.kt:780-830`).
- If the process exits without a result, the run is marked failed or the last narration is promoted as the answer for exit code 0 (`Runner.kt:693-710`).

### 7.2 Agent-to-app control channel (`droid` CLI)

`assets/setup/bin/droid` is a Python 3 CLI available on `PATH` inside the agent's Linux. It writes one JSON object per call to `$DROID_OUT` (the reopened `phone-agent` stdout) with one non-blocking append open, capped at 4000 bytes (`droid:100-119`), prefixed `"type":"droid"` (`droid:105`). Ops found in source: `dash` (`droid:168`), `show` (`droid:228`), `look` (`droid:249`), `look_done` (`droid:264`), `notify` (`droid:294,372`), `later` (`droid:530`), `later_cancel` (`droid:521`), `say` (`droid:549`), `wait` (`droid:562`), `gave_up` (`droid:177,184`).

App handling (`Runner.droid`, `Runner.kt:473-500`):
- `dash` → `Runner.dash` validates JSON shape/mood and appends/replaces `Kind.DASH` in the current turn (`Runner.kt:453-458`).
- `show` → `showPage`: reads HTML from Linux via `backend.fetch` with page-id validation, computes `appBase` for app-folder pages, stores `PageInfo` in a new/replaced `Kind.PAGE` message, emits `pages` request for `DroidApp` to call `presentPage` (chat/full/float/notification) (`Runner.kt:512-526`; `Surfaces.kt:155-168`).
- `look` / `look_done` → `Look` request handled by `LookPage` (renders the HTML as a `Presentation` on the hidden display, screenshots/lints it) (`Runner.kt:479-480,528-537`; `LookPage.kt`; `docs/audit/memory_pages_voice_notifications.md`).
- `later` / `later_cancel` → `wakes`/`unwakes` flows → `Later.schedule`/`cancelFor` (`Runner.kt:481-482`; `DroidApp.kt:87-88`).
- `say` → `says` flow → `DroidApp.say` → `Speaker` (`Runner.kt:483`; `DroidApp.kt:90,101`).
- `notify` → validates id, tracks `ownNote`/`noteWaits`, appends a `STEP` line for new non-progress/non-cancel notifications, emits `notes` → `Notify.prepare` (`Runner.kt:484-495`; `DroidApp.kt:89`).
- `wait`/`gave_up` → toggles `noteWaits`/page `wait` state in `Store` (`Runner.kt:496-506`).
- `droid` waits for the owner's answer by polling `/root/.droid/replies/<id>.json`; the app writes the reply through `HostBackend.reply` → `put(h, "root/.droid/replies/$pageId.json", json)` using atomic rename via `put()` (`droid:171-197`; `Backend.kt:211-217,262-264`; `Runner.kt:460-467`).

### 7.3 Interactive page flow

1. `droid show FILE [--full|--float|--wait|--id]` emits `show`; `Runner.showPage` stores the page and `presentPage` decides the surface (`Runner.kt:512-526`; `Surfaces.kt:155-168`; `droid:200-232`).
2. `PageView` builds a full HTML document: theme CSS variables, Droid's `droid.css`, `droid.js`, then the agent HTML (with optional `marked.min.js` for answers) (`PageView.kt:118-162`; `assets/page/droid.css`, `droid.js`, `marked.min.js`).
3. `PageWebView` navigates to a synthetic per-page origin `https://p<sha1(name)>.droid.page/` (`PageView.kt:164-166,253-256`); `WebViewClient.shouldInterceptRequest` serves the document, Droid assets, copied shown files, named Linux files (via `PageActions.fetch`), or files inside the page's app folder; CSP `script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:` restricts scripts to the page's own origin (`PageView.kt:169-183,344-372,407-414`).
4. `droid.js` talks through `window.DroidNative` (the WebView message listener only accepts pages whose `from.host == origin` in the main frame; `PageView.kt:247-250`; `assets/page/droid.js:13-40`). The app requires the operation to be from a tap/typing within 15 s and a live page (`PageView.kt:280-342`); supported ops: `height`, `footer`, `dash`, `close`, `send`, `run`, `screen`, `open`.
5. `ChatPageActions` implements `PageActions` by forwarding `send` to `pageSend` (answer waiting page or start a task), `run` to `backend.run`, `dash` to `runner.dash`, `screen` to UI Watch mode, `open` to `openLink`, `close` to host callback, `fetch` to `backend.fetch` (`Surfaces.kt:106-137`; `Runner.kt:460-467`). `PanelPageActions` wraps the same actions with unlock checks when the assistant panel is on the lock screen (`Assistant.kt:191-204`).
6. Page answer/dedup state lives in the `PAGE` message's JSON `PageInfo` (`wait`, `reply`, `note`, `past`, `base`, `path`; `Pages.kt:23-39,84-88,96-127`), so the chat, full-screen, floating, assistant, and notification surfaces all observe one `Store` source of truth (`Surfaces.kt:56-91`).
7. When a page has an executable `refresh` in its app folder, reopening it after 10 minutes runs it in the Linux and reloads HTML with no agent turn (`Surfaces.kt:24-51`).

### 7.4 Setup and install flow

1. `SetupScreen` calls `Setup.install()` (`Setup.kt:321-345`):
   - Tests `$rootfs/bin/busybox`; if missing, downloads Alpine minirootfs: chooses `aarch64` or `x86_64` from `Build.SUPPORTED_ABIS`, fetches `latest-releases.yaml`, selects `flavor: alpine-minirootfs`, downloads the file and validates its SHA-256 (`Setup.kt:38,951-963,1032-1037`).
   - `unpackAssets()` copies the APK's `assets/setup` tree to scratch storage: `cacheDir` under root, `externalCacheDir` otherwise (`Setup.kt:945-949,1000-1012`).
   - Writes `resolv.conf` with active-network DNS servers first (`Setup.kt:329,1046-1058`).
   - Runs `[DROID_SKIP_CLAUDE=1] sh <src>/install.sh <src> <package> <apk> [<tarball>]` through the current `Host`, translating `step: …` lines to localized busy status (`Setup.kt:334-339,1568-1582`).
2. `install.sh` (`assets/setup/install.sh:1-122`):
   - Picks `BASE=/data/local/droid` (`OWNER=0:0`, mode 755) as root or `/data/local/tmp/droid` (mode 700) as shell (`:17-22`); single-install lock (`:31-42`).
   - No-root only: extracts `lib/<abi>/libproot.so` from the APK with `app_process com.adetkov.droid.Bridge extract …` (fallback `unzip`) into `$BASE/bin/proot` (`:44-56`; `Bridge.java:64-77`).
   - Unpacks Alpine tarball if busybox absent (`:58-69`); installs entry scripts, bin scripts, guard wrappers, resolv.conf, Claude `settings.json` and `CLAUDE.md`, and symlinks `.codex/AGENTS.md` and `.config/opencode/AGENTS.md` to `CLAUDE.md` (`:70-87`).
   - Runs `apk update && apk upgrade && apk add bash ca-certificates curl git jq libgcc libstdc++ python3 ripgrep sqlite` inside the Linux (`:89-90`).
   - Unless `DROID_SKIP_CLAUDE=1`, installs/updates Claude Code via `https://claude.ai/install.sh` or `claude update` (`:92-108`).
   - For already-installed `codex`, `opencode`, `pi`, runs `droid-install-engine` (`:110-115`).
   - Android extras: `cmd deviceidle whitelist "+$PKG"` and appops exemption for dismissible notifications (`:117-119`).
3. `droid-install-engine` (`assets/setup/bin/droid-install-engine:1-134`):
   - Pi: ensures Node.js ≥ 22.19 (`apk add nodejs npm`, fallback `nodejs-current`), runs `npm install -g --prefix /root/.local --ignore-scripts @earendil-works/pi-coding-agent@1.10.0`, falls back to latest only on registry-not-found errors, records `pin:installed` in `/root/.local/pi.version` (`:6-8,13-14,17-95`).
   - Codex/OpenCode: detects `aarch64`/`x86_64`, queries GitHub `releases/latest`, downloads the musl asset, verifies GitHub's SHA-256 digest, installs to `/root/.local/bin` (`:101-129`).
4. Engine sign-in and provider management are driven from the app:
   - Claude: `claude auth login [--console]` with `BROWSER=droid-browser`; parse URL from output, send code on stdin (`Setup.kt:347-376`; `droid-browser`).
   - Codex: `codex login --device-auth` parses URL + one-time code; `codex login --with-api-key` reads key from stdin (`Setup.kt:378-413`; `droid-command`? parse function at `Setup.kt:1063-1070`).
   - OpenCode: saves API keys into its `auth.json` mode 600 through an inline Python script (`Setup.kt:458-465,1535-1553`).
   - Custom OpenAI-compatible provider: validated in Kotlin (`providerUrlOk`, `localHost`, `providerSettings`; `Setup.kt:1072-1100,1404-1429`), written by an inline Python script that creates immutable snapshots under `/root/.droid/providers/<uuid>/provider.json` + optional `provider.key` (mode 600), atomically replaces `provider.current`, and migrates/removes legacy files (`Setup.kt:1431-1533`). The app fetches model lists directly with `HttpURLConnection`, manual redirect handling, URL allowlist, capped body, and key redaction in errors (`Setup.kt:1139-1251`).
   - Voice models: downloaded from sherpa-onnx GitHub releases or Hugging Face/raw.githubusercontent into `filesDir/models` (VAD, STT archive extracted with Commons Compress tar.bz2, Smart Turn SHA-256 checked, Pocket TTS in English, TitaNet voice-match model in `filesDir/speaker`) (`Setup.kt:524-622`; `Speech.kt:33-56,235-262`; `VoiceMatch.kt:21-24,141-143`).
   - Assistant role: `cmd role add-role-holder android.app.role.ASSISTANT <pkg>` plus secure settings for screenshots/text; verifies via `RoleManager` and `VoiceInteractionService.isActiveService` (`Setup.kt:624-655`).
   - Remove: refuses while tasks run, closes held screens, drops warm process, removes rootfs (`rm -rf` or `chmod -R u+w` then `rm -rf $BASE/*` for no-root) with mount check (`Setup.kt:657-683`).

### 7.5 No-root helper startup flow

`DroidApp` chooses `ShellHost` when `setup.state.access == Access.ADB`; any `Host.exec` first calls `AdbHelper.ensure()`. `ensure` pings the saved bridge; if missing, `start()` validates pairing, tries manual port then mDNS, maybe toggles Wireless debugging, runs the ADB `shell:` command that starts `Bridge` as uid 2000, verifies proof, waits for `port=`, re-pings, saves port/token in SharedPreferences `adb` (`AdbHelper.kt:57-79,111-232,286-329`). `BridgeClient.ping/exec` then authenticate with the saved token and open one TCP connection per command (`BridgeClient.kt:18-49,58-86`). `Setup.check` uses this path for all probes (`Setup.kt:804-878`).

### 7.6 Speech and assistant flow

`Assistant.kt`/`Voice.kt`/`Speech.kt` implement on-device voice: `AudioRecord` (16 kHz, `VOICE_RECOGNITION`, optional Bluetooth communication device) feeds `Voice`/`Samples`; `Speech.vad()` (Silero) detects speech/pauses; speech-to-text runs on a single-thread executor with the language-selected sherpa-onnx model; Smart Turn runs via JNI (`libturn.so`) on a separate single-thread executor; `Speaker` either uses Pocket TTS (English, sherpa-onnx) or Android's `TextToSpeech` (`Voice.kt:43,301-392`; `Speech.kt:66-150,235-262`; `Turn.kt:19-36`; `DroidApp.kt:97-107`; `Speaker.kt`). The assistant panel streams partial/final transcripts, sends on final, and `<panel>` attaches an Android screenshot when opened over another app (`Assistant.kt:99-204`; `AssistService.kt:34-116`). The detail of thresholds and session behavior is in `docs/audit/memory_pages_voice_notifications.md:868-1205`.

---

## 8. Networking and external endpoints

| Endpoint / protocol | Direction/owner | Purpose | Evidence |
|---|---|---|---|
| `127.0.0.1:<random>` ADB bridge | App ↔ `Bridge.java` (shell user) | `exec`/stdin/stdout/stderr/exit for host commands; ping/quit; HMAC token handshake | `Bridge.java:1-20,45-62,88-197`; `BridgeClient.kt:18-184` |
| `127.0.0.1:<random>` frame server | App (chat/Watch/`screenInUse`) ↔ `VdHelper` | JPEG frames, foreground package, touch/key/text input lines; token handshake | `VdHelper.java:298-321,829-939`; `ScreenFeed.kt:32-110` |
| `127.0.0.1:<port>` adbd pairing/connect | App → phone's own adbd via Wireless debugging | SPAKE2/TLS pairing and `shell:` command to start Bridge | `adb/Adb.kt:23-110`; `AdbHelper.kt:286-309` |
| mDNS `_adb-tls-pairing._tcp`, `_adb-tls-connect._tcp` | Android `NsdManager` | Find pairing/connect ports of this phone | `adb/Discovery.kt:221-235,399-400`; `PairingService.kt` |
| `https://claude.ai/install.sh` | Linux `curl` (agent) | Install Claude Code | `assets/setup/install.sh:93-103` |
| Alpine `latest-releases.yaml` and minirootfs at `https://dl-cdn.alpinelinux.org/alpine/latest-stable/releases/...` | App `HttpURLConnection` | First-install Alpine download + SHA-256 check | `Setup.kt:38,951-983`; `app/src/main/assets/setup/install.sh:58-69` |
| `https://github.com/k2-fsa/sherpa-onnx/releases/download/...` | Gradle task (AAR) and App (voice models) | sherpa AAR at build; VAD/STT/TTS/turn/voice-match model downloads | `app/build.gradle.kts:91-96`; `Setup.kt:39,524-622` |
| Hugging Face `pipecat-ai/smart-turn-v3` and `raw.githubusercontent.com/snakers4/silero-vad` | App `HttpURLConnection` | Smart Turn and Silero VAD model downloads (SHA-256 checked) | `Speech.kt:244-255`; `Setup.kt:568-588` |
| `https://api.github.com/repos/<owner>/<repo>/releases/latest` | App / Linux `curl` | Update check (`deutche042-ctrl/droid-android11`); Codex/OpenCode latest release asset discovery | `Updates.kt:16-19,51-68`; `droid-install-engine:108-129` |
| npm registry (`@earendil-works/pi-coding-agent`) | Linux `npm` | Install/update Pi | `droid-install-engine:51-95` |
| User-configured OpenAI-compatible provider `base_url` (`/models`, chat/responses) | App for model listing; Pi/Codex/OpenCode engines for inference | Provider model list + LLM calls; HTTPS or HTTP to localhost/private LAN only | `Setup.kt:1076-1100,1139-1251`; `droid-engine:102-113,488-510,229-255`; `AndroidManifest.xml:46-56` |
| Cloudflare/Google DNS `1.1.1.1`, `8.8.8.8` fallback; active network DNS first | Linux resolver via `/etc/resolv.conf` | DNS for agent Linux | `assets/setup/resolv.conf:1-2`; `Setup.kt:1046-1058`; `Backend.kt:138` |
| Anthropic/OpenAI/web endpoints called by engine CLIs | Agent engines | Model inference, web search/fetch, sign-ins | Not implemented in this repo; external CLIs (not verified) |

No app-owned server or analytics endpoint exists; `docs/how-it-works.md:71-73` also states Droid sends nothing except setup downloads and the daily release check.

---

## 9. Storage map

### 9.1 App-private storage (`Context.filesDir`, typically `/data/user/0/com.deutche042.droid/files`)

| Path | Owner | Contents / format | Evidence |
|---|---|---|---|
| `conversations.json` | `Store` | JSON array of `Conv` objects (`id`, `title`, `sessionId`, `createdAt`, `updatedAt`, `running`, optional `pinned`, `named`, `app`, `engine`, `messages[]` with `k` kind, `t` text, `ts`, optional `d` data, `f` files); debounced 1500 ms atomic write; `.bad` backup on parse failure | `Store.kt:44-62,69-84,122-190,193-203`; `DroidApp.kt:63` |
| `conversations.json.bad` | `Store` | Copy of an unreadable/holey conversations file before overwrite | `Store.kt:156-166,200-203` |
| `later.json` | `Later` | JSON array of `{id, conv, at, text, note}` scheduled wakes/notifications; atomic write | `Later.kt:16-29,40-51`; `DroidApp.kt:92` |
| `shown/<conv>/` | `Runner`/`Shown`/`PageWebView` | Copies of files answers showed (up to 25 MB each; `MAX_SHOWN`) and temp copied pages/refresh HTML; deleted with chat/all | `Runner.kt:718-725,812`; `Acts.kt:121-129`; `Backend.kt:284-285` |
| `stills/<conv>/<turn>.jpg` | `Stills`/`ScreenWindow` | Last JPEG still of each turn's chat app/page for History; deleted per turn/chat/all | `ScreenWindow.kt:75-97` |
| `models/` | `Speech`/`Setup` | `silero_vad_v6.2.onnx` (or older v4), `parakeet/` STT model dir with `model.txt` marker (Parakeet Unified EN by default, or TDT v3/SenseVoice/Qwen3 per language), `smart-turn-v3.2-cpu.onnx`, `pocket/` Pocket TTS; total ~0.7–1 GB; idle-freed | `Speech.kt:33-56,66-103,235-262`; `Setup.kt:524-622` |
| `speaker/nemo_en_titanet_small.onnx` + `voiceprint.txt` | `VoiceMatch` | TitaNet speaker model and owner's encoded voiceprint (model name + embedding) | `VoiceMatch.kt:21-24,84-102,141-143` |
| `adb/` | `AdbHelper`/`AdbKey` | App's RSA key/certificate for ADB pairing; also `adb` SharedPreferences store separately | `AdbHelper.kt:36-37`; `adb/AdbKey.kt:31-56` |
| `notes/<conv>/` | `Notify` | Copied notification images (per-chat) | `Notify.kt:79-80` |
| `uploads/` fallback | `Attachments` | Used if external files dir unavailable | `Attachments.kt:36-39` |
| `fake-screen/` (debug) | `FakeBackend` | Scripted fake screens for emulator demos/tests | `app/src/debug/.../DefaultBackend.kt:11-12` |
| WebView data | Android WebView | localStorage/IndexedDB per synthetic `https://p<sha1>.droid.page` origin | `PageView.kt:164-166,237-239` |

### 9.2 Shared/external storage

| Path | Owner | Contents | Evidence |
|---|---|---|---|
| `Android/data/com.deutche042.droid/files/uploads/<id>/<safeName>` (`getExternalFilesDir("uploads")`) | `Attachments` | Files shared into/attached in chats; shared storage is bind-mounted as `/sdcard` in the Linux, and `agentText` rewrites `/storage/emulated/0/` to `/sdcard/` | `Attachments.kt:32-39,67-105`; `Stream.kt:189-211`; `assets/setup/enter.sh:19,56` |
| `Android/data/.../files/helper.proof` (`getExternalFilesDir(null)`) | `AdbHelper` | One-time nonce proof file proving shell user ran the launch command; deleted after use | `AdbHelper.kt:294-304` |

### 9.3 SharedPreferences

| File name | Owner | Keys / data | Evidence |
|---|---|---|---|
| `prefs` | `Prefs` | `theme`, `engine`, per-engine `model`/`model_<id>`, `reasoning_<id>`, `provider_set/url/model/wire_api/models`, `speak`, `home_page`, `protect_dev`, `home_chat`, `home_asked`, `not_now` (set of `conv:ts`), `commands_<engine>` | `Prefs.kt:106-215` |
| `setup` | `Setup` | `access`, `installed`, `claudeInstalled`, `signedIn`, `email`, `plan`, `ready`, `removed`, `fullCheckAt`, `displayWorks`, per-other-engine `installed/signedIn/line/keys/provider/needsProvider` | `Setup.kt:187-202,304-309,343,731-745,871-889` |
| `adb` | `AdbHelper` | `server` (paired fingerprint), `port`, `token`, `untrusted`, `manual` | `AdbHelper.kt:36,54-60,106-108,229,351-361` |
| `updates` | `Updates` | `tag`, `url`, `checked` | `Updates.kt:43-49,61` |

### 9.4 Linux-side persistent state (inside rootfs; included in `Setup.remove`)

| Path in Linux | Owner | Purpose | Evidence |
|---|---|---|---|
| `/root/.claude/CLAUDE.md` (`Doc.INSTRUCTIONS`) | Owner/app | Owner's persistent instructions shared by all engines (Claude reads; Codex/OpenCode via AGENTS.md symlink; Pi copied into run dir) | `Backend.kt:38-46`; `install.sh:79-87`; `phone-agent:167-170` |
| `/root/.claude/settings.json` | `install.sh` | Claude permissions allowlist + `cleanupPeriodDays` | `assets/setup/settings.json:1-6`; `install.sh:77-78` |
| `/root/.claude/projects/-root/` | Claude Code | Claude transcripts/sessions and memory (`memory/` with `MEMORY.md` + notes) | `Backend.kt:49-53,337-341`; `phone-agent:41-54` |
| `/root/.codex/` | Codex | Sessions and `AGENTS.md` | `Backend.kt:343`; `phone-agent:44-45` |
| `/root/.local/share/opencode/` | OpenCode | Sessions/SQLite DB/auth | `Backend.kt:344`; `phone-agent:46-49` |
| `/root/.droid/pi/` | Pi adapter | `AGENTS.md`, shared `sessions/`, per-run `runs/<pid>-<uuid>/` (models.json + AGENTS.md copy, removed after turn) | `droid-engine:54-63,931-1087`; `phone-agent:167-170` |
| `/root/.droid/system.md` | `HostBackend.start` | App-generated system instructions (language/where/as substituted) written on every start | `Backend.kt:136-137,296-303`; `system.md:1-28` |
| `/root/.droid/chats.md` | `Runner.keepChats` | Text mirror of all chats for agent search | `Backend.kt:98-103,258-260`; `Runner.kt:394-409` |
| `/root/.droid/replies/<pageId>.json` | `Runner.answerPage`/`Backend.reply` | One-shot answer files for waiting `droid show --wait`/`droid wait` | `Backend.kt:262-264`; `Runner.kt:460-467`; `droid:171-197,224-227` |
| `/root/.droid/provider.current`, `/root/.droid/providers/<uuid>/provider.json`, `provider.key` (and legacy `provider.json`, `provider.key`) | `Setup.customProvider` / `droid-engine` | Immutable provider snapshots plus current pointer; key mode 600; never in app prefs | `Setup.kt:422-456,1431-1533`; `droid-engine:116-211` |
| `/root/apps/<conv-id-prefix>/` | Agent/app | Per-chat agent-built app folders (`appDir` = 12 chars of chat id sans dashes) | `Backend.kt:104-117`; `Runner.kt:368`; `Surfaces.kt:30-51` |
| `/usr/local/bin/` | `HostBackend.start`/`install.sh` | `phone-agent`, `droid-engine`, `droid`, `android`, `shot`, `tap`, `fill`, `droid-bridge`, `droid-install-engine`, `droid-browser` | `Backend.kt:148,267-276`; `install.sh:72` |
| `/usr/local/lib/droid/guard/` | `HostBackend.start`/`install.sh` | `am`, `input`, `monkey`, `cmd` wrappers that add the hidden display unless specified | `Backend.kt:150,273-276`; `android-guard:1-6,28-67` |
| `/root/.local/bin/<engine>` | `droid-install-engine`/Claude installer | Engine executables and `pi.version` | `droid-install-engine:12-14,66-94,127`; `install.sh:93-115` |
| `/tmp/` | Agents/helpers | `screen.png`, screenshots, page temp files, logs (`/data/local/tmp/droid/vd/helper-*.log`, `/data/local/tmp/droid/bridge.log`) | `system.md:6`; `VdHelper.java:5-8,41`; `AdbHelper.kt:326-329` |

On-device paths outside the app sandbox created by setup: `/data/local/droid` (root base), `/data/local/tmp/droid` (no-root base, including `bin/proot`, `rootfs`, `vd/`), and Android's shared storage bind (`/storage/emulated/0`). Removing all app data without `Setup.remove` leaves those behind.

---

## 10. Native / C++ / JNI / proot components

### 10.1 `libturn.so` (JNI -> ONNX Runtime)

- Source: `app/src/main/cpp/turn.c` (85 lines); headers copied from ONNX Runtime 1.28 under `app/src/main/cpp/onnxruntime/` (`turn.c:1-7`).
- Built by NDK `ndkBuild` with `LOCAL_MODULE := turn`, `LOCAL_SRC_FILES := turn.c`, `-Wall -Werror -O2`, `-ldl` (`app/src/main/cpp/Android.mk:1-8`); `APP_PLATFORM := android-34` (`Application.mk:1`). `abiFilters` and splits limit output to `arm64-v8a`/`x86_64` (`app/build.gradle.kts:22,64-72`).
- JNI entry points `Java_com_adetkov_droid_Turn_open/run/close` (`turn.c:25,60,80`), declared in `Turn.kt:27-35`; loads `libonnxruntime.so` at runtime with `dlopen` from the app's native lib dir, i.e. the copy bundled by sherpa-onnx AAR, instead of shipping a second ONNX Runtime (`turn.c:25-34`; `app/build.gradle.kts:52,75-96`; `docs/how-it-works.md:98`). Excluded C/CXX API libs of sherpa-onnx are not needed (`app/build.gradle.kts:55-57`).
- Data shape: input `[1, 80, frames]` float log-mel features computed in Kotlin, output `logits[0]` probability (`turn.c:59-78`; `Turn.kt:14-23,99`).

### 10.2 sherpa-onnx Android AAR

- Prebuilt AAR 2.0.2 downloaded at build time with SHA-256 check (`app/build.gradle.kts:75-96`); Java/Kotlin APIs used: `Vad`, `OfflineRecognizer`, `OfflineTts` (Pocket), `SpeakerEmbeddingExtractor`, `WaveReader` (`Speech.kt:3-19`; `VoiceMatch.kt:6-8`; `DroidApp.kt`/tests).
- Native `.so` libraries inside the AAR provide Android speech inference; JNI contract of the AAR is kept by ProGuard rules (`app/proguard-rules.pro:6-12`). Models are not bundled; downloaded by Setup to `filesDir/models` (`Setup.kt:524-622`).

### 10.3 proot and talloc

- `tools/proot/build.sh` clones Termux's `proot` at commit `52d65a4dc140ca554d241a1438ddd4f6b00c9813` (GPL-2.0) and `talloc` 2.4.3 (LGPL-3.0, SHA-256 verified), builds a standalone `talloc.c` with `replace.h`, and cross-compiles static `proot` with NDK clang for `aarch64-linux-android` and `x86_64-linux-android`, strips it, and writes `app/src/main/jniLibs/<abi>/libproot.so` (`tools/proot/build.sh:1-8,10-14,39-53`; `tools/proot/replace.h`). `--source` packs exact sources for GPL distribution (`build.sh:29-34`; `.github/workflows/build.yml:224-227`).
- `libproot.so` is packaged as a JNI lib only to ride in the APK; it is not loaded by the app. `install.sh` extracts it via `Bridge extract`/`unzip` to `/data/local/tmp/droid/bin/proot` for no-root mode (`install.sh:44-56`; `Bridge.java:64-77`). `enter.sh` runs it with `-0 --link2symlink --kill-on-exit`, rootfs, binds, and workdir `/root` (`enter.sh:6-21`).
- Licenses for proot/talloc/onnxruntime/marked/etc. are in `app/src/main/assets/licenses/` (`0-droid.txt` ... `6-onnxruntime-notices.txt`).

### 10.4 Java `app_process` helpers

- `Bridge.java` and `VdHelper.java` are ordinary Java classes with `public static void main(String[])`, compiled into the APK but executed by Android's `app_process` with the APK on `CLASSPATH` as the shell user (uid 2000). This works without root because the shell user can run `app_process` from the APK and use hidden/system APIs (scrcpy approach) (`Bridge.java:1-5,45-62`; `VdHelper.java:35-42,246-255`; `AdbHelper.kt:327`; `vd-start.sh:44-46`). ProGuard keeps both `main` methods (`app/proguard-rules.pro:1-4`). `AdbHelper` launches `Bridge` via the `adb shell` command after pairing; `vd-start.sh` launches `VdHelper` via `nohup app_process …` in one shell invocation (`AdbHelper.kt:320-329`; `vd-start.sh:44-46`).

---

## 11. Where Pi Agent lives

"Pi Agent" is not embedded in the app's Kotlin code. It is an external CLI (`@earendil-works/pi-coding-agent`, package `earendil-works/pi-coding-agent`) installed into the Linux environment and driven by the Python `droid-engine` adapter. Evidence trail:

1. **Engine identity/default**: `Engine.PI` has id `"pi"`, label `"Pi"`, a single default model plus free-text custom model support, and session-id regex `[A-Za-z0-9](?:[A-Za-z0-9._-]{6,78})[A-Za-z0-9]` (`Engine.kt:21,33-35`); `Engine.of(null|unknown)` returns `PI` (`Engine.kt:44-46`). Prefs stores engine/model/reasoning; Pi's levels are `""`, `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max` (`Prefs.kt:15-29`); provider model options carry `thinkingLevels` (`Prefs.kt:45-103`). `SetupState` defaults engine to `PI` and chooses `engineFor(picked)` with fallback order Pi, Codex, OpenCode, Claude (`Setup.kt:134-168,184-185`). `DroidApp` builds `Runner` with `engine = { setup.state.value.engineFor(prefs.engine.value) }`, `model = { prefs.model(it) }`, commands from prefs (`DroidApp.kt:67-69`).
2. **Installation**: `droid-install-engine pi` installs Node.js ≥ 22.19 and npm with `apk add`, then `npm install -g --prefix /root/.local --ignore-scripts @earendil-works/pi-coding-agent@1.10.0`, with a latest fallback only on registry refusal, and writes `/root/.local/pi.version` (`assets/setup/bin/droid-install-engine:6-8,13-14,17-95`). `Setup.installEngine(Engine.PI)` pushes the installer script and runs it through `enter.sh` (`Setup.kt:467-478`). First install with Pi chosen skips Claude Code via `DROID_SKIP_CLAUDE=1` (`Setup.kt:315-345`; `install.sh:7-15,92-108`; README `README.md:33-37,66-67`).
3. **Readiness check**: `Setup.checkEngines` expects `/root/.local/bin/pi`; Pi is reported usable when a custom provider JSON is present, otherwise "needs provider" (`Setup.kt:758-793`).
4. **Provider model configuration**: for each Pi turn `droid-engine` reads the active provider snapshot (`read_provider`, `droid-engine:133-211`), writes a per-run `models.json` with provider id `droid-custom`, base URL, API type (`openai-responses` for `wire_api=responses`, else `openai-completions`), model list with `contextWindow`/`maxTokens`/`reasoning`/`thinkingLevelMap`, and API key indirection (`$DROID_PROVIDER_API_KEY` or dummy key) into `/root/.droid/pi/runs/<pid>-<uuid>/models.json`, copies `AGENTS.md` there, sets `PI_CODING_AGENT_DIR` to that run dir and `PI_CODING_AGENT_SESSION_DIR` to the shared `/root/.droid/pi/sessions`, plus `PI_OFFLINE=1` and optional `DROID_PROVIDER_API_KEY` (`droid-engine:54-63,468-538,931-987`). `write_pi_models` uses atomic rename and mode 600 (`droid-engine:513-538`). Setup's custom provider UI writes the provider snapshot and sets Pi/Codex default model (`Setup.kt:422-435,1404-1533`).
5. **Runtime process**: `droid-engine` `turn_pi` spawns `pi --mode rpc --provider droid-custom [--model <model>] [--thinking <valid level>] [--session-id <session>]` (`droid-engine:555-573,970-981`). It sends a JSONL prompt `{"id":"1","type":"prompt","message":"..."}` on stdin (`:1019`), reads events (`response`, `message_end`, `tool_execution_start`, `agent_settled`) and translates assistant text/tool calls to stream-json (`:555-709,1033-1057`), enforces 300 s no-output stall (`:60,1002-1017`), closes stdin after settle, waits up to 5 s then SIGTERM/SIGKILL, and deletes the per-run dir (`:1061-1087`). Messages arriving while a turn runs are queued and each becomes the next turn (`droid-engine:1-13,731-760,1089-1094`).
6. **Instructions**: `phone-agent` writes the app system brief plus owner's `CLAUDE.md` to `/root/.droid/pi/AGENTS.md` on each run (`phone-agent:152-170`), and `system.md` itself names Pi's tools mapping and AGENTS/system-prompt delivery (`system.md:1-3`).
7. **Sessions/forget**: Pi sessions live as JSONL files under `/root/.droid/pi/sessions` or `/root/.pi/agent/sessions` (`phone-agent:50-52`; `Backend.kt:345`); `has_session` checks via `find`, and `forgetCommand` deletes files matching the session id under those dirs (`Backend.kt:337-347`).
8. **Tests**: recorded Pi streams `app/src/test/resources/engines/pi-new.jsonl` and `pi-error.jsonl`; Python adapter tests in `app/src/test/python/test_droid_engine.py`; `DroidEngine` tests exercise `Pi` translation. No Android-side Pi code beyond engine metadata/defaults exists.

---

## 12. Windows port: reuse vs. rewrite assessment

This section is an architectural assessment, not an implementation plan. It assumes no Windows UI framework has been chosen yet (nothing in the Phase 0 workspace fixes one). "Reuse" means logic/assets/protocols that can be carried over with low or no change; "port" means keep the design and data contracts but reimplement platform calls; "rewrite/drop" means the Android implementation has no Windows analogue or is intrinsically Android-bound.

### 12.1 Architectural seams to preserve (language-agnostic contracts)

These are the parts of the Android system most worth preserving as specifications even if every line is rewritten:

1. **`Backend`/`Proc` boundary** (`Backend.kt:15-36,78-100`): a chat engine is a line-oriented child process with `start(session, model, engine)`, `forget`, doc/memory/fetch/run/reply/apps/chats helpers, and a lease line on stdin.
2. **Stream-JSON wire protocol** (`Stream.kt:6-21,39-77,160-217`; `droid-engine:1-17`): app sends `{"type":"user","message":{"role":"user","content":"..."}}`; app consumes `agent`, `system` (`init`, `status`, `compact_boundary`), `assistant` (`text`, `tool_use`), `droid`, `result`. All engines are adapted to this, so the Windows engine host only needs to satisfy this protocol (or a clean successor with documented event mapping).
3. **`droid` side-channel ops**: `dash`, `show`, `look`, `look_done`, `notify`, `later`, `later_cancel`, `say`, `wait`, `gave_up`, `closed`, with JSON shape and id validation (`Runner.kt:473-500`; `Stream.kt:70`; `droid:100-119,144-146`).
4. **Page bridge contract**: `droid.send/run/dash/screen/open/close` and `window.DroidNative` JSON message protocol, tap/liveness rules, per-page synthetic origin, CSP, and file-serving rules (`assets/page/droid.js:1-40`; `PageView.kt:169-183,247-250,309-342,344-372`). The JS/CSS side can be reused nearly verbatim with a Windows WebView shim.
5. **On-disk formats**: conversation JSON (`Store.kt:133-190`), `later.json` (`Later.kt:40-51`), provider snapshot layout and precedence (`Setup.kt:1457-1533`; `droid-engine:116-211`), engine session layouts and session-id regexes (`Engine.kt:21-35`; `Backend.kt:337-347`), and Linux-relative instruction/system paths for the Linux runtime, if one is kept.
6. **Agent-facing instructions and page design system**: `system.md`, `CLAUDE.md`, `droid.css`, `droid.js`, `marked.min.js` are portable text/assets, though `system.md` references Android capabilities and must be rewritten for the Windows environment.

### 12.2 Component-by-component disposition

| Component (Android) | Evidence | Windows disposition | Notes / required adaptations |
|---|---|---|---|
| Gradle/Android app module, manifest, Resources/i18n, ProGuard, ABI splits | `app/build.gradle.kts:10-112`; `settings.gradle.kts:22-23`; `AndroidManifest.xml` | **Rewrite** | Replace with Windows project/packaging; port string table and design tokens; no Android components. |
| Compose UI screens (`MainActivity`, `Home`, `ChatScreen`, `TurnScreen`, `SettingsScreen`, `SetupScreen`, `VoiceMatchScreen`, `DocScreen`, `WatchScreen`, etc.), Material 3 theme | `MainActivity.kt:112-612`; `Theme.kt:40-185` | **Rewrite** (port visual design) | All UI code is Compose/Android. Keep the state → screen mapping, screen inventory, and design tokens from `design_assets.md`. |
| Dash character and Compose animations | `Dash.kt`; `Theme.kt`; `docs/how-it-works.md:90-93` | **Rewrite or port drawing math** | Pure geometry/animation code is in Kotlin/Compose Canvas; the design audit captures anatomy/motion. A Windows stack without Compose needs a new renderer or cross-platform drawing layer. |
| App state singletons and flows (`Store`, `Runner`, `Prefs`, `Setup`, `Later`, `Updates`) | `DroidApp.kt:58-95`; `Store.kt`; `Runner.kt`; `Prefs.kt`; `Setup.kt`; `Later.kt`; `Updates.kt` | **Port logic** (reuse if Windows stack is JVM/Kotlin; otherwise rewrite) | Most non-UI behavior is in these classes and is unit-tested, but they import Android (`android.util.Log`, `Context`, `SharedPreferences`, `R.string`, `Handler`, `Build`). Split pure state machines/serializers from platform adapters; replace SharedPreferences with a settings store; replace `R.string` with a localization abstraction. |
| Manual DI composition | `DroidApp.kt:58-95`; `Runner.kt:104-124` | **Reuse pattern** | Keep constructor/lambda injection; no framework required. |
| Navigation state machine | `MainActivity.kt:175,198-207,451-478` | **Port** | Enum + parent mapping + `returnTo` + saved state maps cleanly to a Windows shell/navigation service; secondary surfaces need window/tray equivalents. |
| Stream parsing and event model (`Stream.kt`) | `Stream.kt:5-172,197-217` | **Reuse/port (high)** | Mostly pure Kotlin using `org.json`; remove `@android.annotation.SuppressLint` and `R.string` usage (steps labels/localization) or inject labels. Windows stack can keep the exact event schema. |
| `Runner` state machine (process lifecycle, warm process, leases, hold, queues, mid-turn messages, droid events) | `Runner.kt:104-833` | **Reuse/port (high)** | Most subtle behavior in the app. Keep if JVM; otherwise rewrite closely against `RunnerTest.kt`. Replace `Proc.kill(pid)` semantics with Windows process/job termination, `delay` timers fine, Android `Log`. |
| `Store` conversation persistence | `Store.kt:69-203` | **Reuse/port (high)** | JSON schema and atomic rename are portable; replace `android.util.Log`, choose `%LOCALAPPDATA%/Droid/conversations.json`, keep `.bad` recovery. |
| `Prefs`, `SetupState`, provider settings/validation | `Prefs.kt:1-215`; `Setup.kt:86-172,1072-1430` | **Port** | Move settings to Windows storage; provider file writes and model-list fetch logic are portable; `UiModeManager`, `ConnectivityManager`, `Build` calls are Android-only. |
| `Engine` enum/model/session-id metadata | `Engine.kt:21-47` | **Reuse (high)** | Pure Kotlin + string resources; also needed by Windows launcher/adapter. |
| `Backend`/`Host`/`HostProc`/`BridgeClient`/`ShellHost`/`RootHost` | `Backend.kt:15-381`; `Host.kt:8-28`; `BridgeClient.kt` | **Rewrite host layer; keep interfaces** | `su`, chroot, proot, Bridge socket, and Android shell do not exist on Windows. Replace with a normal Rust child-process launcher (job objects, pipes, termination, timeout) under the standard-user token; no privileged service/helper. |
| ADB stack (`AdbHelper`, `adb/*`, `PairingService`, `HelperJob`, `HelperProof`, `DevSettings`, `DevOptionsActivity`) | `AdbHelper.kt`; `adb/*.kt`; `PairingService.kt`; `HelperJob.kt`; `DevSettings.kt` | **Drop** | Android Wireless-debugging self-pairing has no Windows role. The chosen Windows architecture has one standard-user process tree: no Windows service or privileged helper; any explicit user-initiated UAC action stays outside that process tree. |
| `Bridge.java`, `VdHelper.java`, `vd-*.sh`, `android-guard`, `android` script, `shot`/`tap`/`fill` | `Bridge.java`; `VdHelper.java`; `assets/setup/vd-*.sh`; `android-guard`; `assets/setup/bin/*` | **Drop or rewrite as Windows equivalents** | Android virtual display/input/UiAutomation/ADB shell are gone. If the port includes local computer-control tools, those are new Windows automation components with their own safety model; otherwise the agent's tool surface shrinks to files/shell/web/pages. |
| `phone-agent` | `assets/setup/bin/phone-agent:1-175` | **Rewrite** for Windows agent host | Its core responsibilities are valuable: launch engine, first `agent` line, stream-json pipe, lease handling, system/owner instructions assembly, display startup/cleanup. None of its shell/POSIX/proot/Android mechanisms run on Windows. A Windows host (native exe, .NET, or a Linux host under WSL) must reproduce: per-chat process, stdin open for mid-turn, stdout JSONL, lease line, session existence check, engine argument mapping. |
| `droid-engine` (Python adapter for Codex/OpenCode/Pi) | `droid-engine:1-1147` | **Reuse with Windows adaptation** | Stdlib Python and pure translators are highly portable. Adapt: path constants (`/root/...` → Windows profile/state roots), env-var key passing, `start_new_session=True`/`os.killpg` (POSIX process groups → Windows `CREATE_NEW_PROCESS_GROUP` + Job Objects or kill tree), `mv`/permission `0o600` semantics (best-effort ACLs), and binary vs text pipe handling. The Pi/Codex/OpenCode CLIs themselves must be available on Windows (not verified by this repo). |
| `droid` CLI (agent side-channel) | `assets/setup/bin/droid` | **Reuse/adapt** | Pure Python argument parsing/feelings/time logic; rewrite `emit()` (`droid:100-119`) which relies on `/proc/$$/fd/1` and `fcntl`/`O_NONBLOCK`, and the replies directory path. On Windows it needs a supported way to append JSON lines to the host's event stream (e.g., named pipe, inherited handle, or event file). |
| `droid-bridge` | `assets/setup/bin/droid-bridge` | **Drop** | Only talks to Android `Bridge.java` over ADB shell user identity. |
| Page assets (`droid.js`, `droid.css`, `marked.min.js`) and page document composition | `assets/page/*`; `PageView.kt:117-183,407-414`; `Pages.kt:23-135` | **Reuse assets + port host** | `droid.js` expects `window.DroidNative.postMessage/onmessage`; provide that over WebView2's web message bridge, serve synthetic origins and CSP exactly as audited in `ui_navigation_chat.md:1226-1259` and `memory_pages_voice_notifications.md:830-860`. Keep page liveness/reply state model (`Pages.kt`). |
| `setup/install.sh`, `enter.sh`, `vd-start.sh`, `vd-stop.sh`, `vd-check.sh`, `droid-browser` | `assets/setup/` | **Rewrite** | POSIX shell + Android package manager/chroot. Windows needs an installer plan for the chosen runtime strategy (native engine installs vs WSL/container); package downloads/SHA-256 checks in Kotlin can be reused conceptually. |
| `setup/system.md`, `setup/CLAUDE.md`, `setup/settings.json` | `assets/setup/system.md:1-28`; `settings.json:1-6` | **Adapt** | The agent identity/prompt architecture is portable; content that mentions Android's hidden display, `droid` command on Android, apps, `/sdcard`, permissions must become Windows-specific. Engine instruction delivery (CLAUDE.md/AGENTS.md/system prompt) can be mirrored. |
| Speech stack (`Speech`, `Voice`, `Speaker`, `VoiceMatch`, `Turn`, `Assistant`, `AssistService`, `AssistActivity`) | `Speech.kt`; `Voice.kt`; `Turn.kt`; `VoiceMatch.kt`; `Assistant.kt`; `AssistService.kt` | **Port/rewrite** | Model files (ONNX) are portable data; inference backends need Windows sherpa-onnx/ONNX Runtime libraries (not JNI/Android AAR). Replace `AudioRecord`/`AudioManager`/`TextToSpeech`/`KeyguardManager`/`VoiceInteractionService` with WASAPI, Windows TTS, and a desktop assistant window/hotkey; `Turn`/`VoiceMatch` math in Kotlin is portable. |
| Notifications (`Notify`, `AgentService`, `Later`, `LaterReceiver`, `NoteActivity`) | `Notify.kt`; `AgentService.kt`; `Later.kt` | **Rewrite** | Windows toasts/action center/tray do not support Android `RemoteInput`/`PendingIntent` semantics directly; wakeups need Task Scheduler or a resident scheduler. Preserve notification spec JSON and action set (`run:`, `open:`, `page:`, `chat:`, `screen:`, `dismiss:`) semantically. |
| Attachments, camera, share, file pickers (`Attachments.kt`) | `Attachments.kt:32-182` | **Port** | Copy-into-app-store behavior and 100 MB cap (`Attachments.kt:30,55-86`) are portable; pickers/camera/FileProvider/share targets need Windows equivalents (FileOpenPicker, drag-drop, MediaCapture; clipboard/Share API). `agentText` path rewriting to `/sdcard` changes for the Windows runtime. |
| Updates | `Updates.kt:11-81` | **Reuse concept** | Simple HTTP GET + version compare in Kotlin; `UpdatesTest` is pure. Point at Windows release channel (not yet defined). |
| `libturn.so` / `turn.c` / `sherpa-onnx` AAR / JNI | `turn.c`; `Android.mk`; `Turn.kt:27-35`; `app/build.gradle.kts:52-57,75-96` | **Rewrite for Windows native libs** | Use ONNX Runtime Windows binaries and sherpa-onnx Windows builds (availability/packaging to verify); no `dlopen("libonnxruntime.so")`/JNI. Smart Turn and TitaNet model files remain usable. |
| `libproot.so` / `tools/proot` | `tools/proot/build.sh`; `app/src/main/jniLibs` | **Drop** (unless Linux runtime strategy) | If Windows uses WSL2/container, use that environment's native Linux userland rather than bundling Android proot. |
| `app_process` helpers / `Hidden APIs` | `Bridge.java`; `VdHelper.java` | **Drop** | Not portable; Windows has different privilege/API boundaries (see `docs/audit/permissions_settings.md:356-408`). |
| Tests | `app/src/test/java`; `app/src/test/python`; `app/src/test/resources/engines`; `.github/workflows/build.yml` | **Port selectively** | Pure-logic Kotlin tests and Python adapter tests are useful regression specs for a Windows rewrite; fixture JSONL streams (`codex-*.jsonl`, `opencode-*.jsonl`, `pi-*.jsonl`) are portable. Android-specific tests (VdHelper/Bridge/ADB) do not apply. |

### 12.3 The central Windows design decision: agent runtime

The Android app's architecture is a controller + Linux runtime: the app itself contains almost no model/provider logic; real work happens in `claude`, `codex`, `opencode`, `pi`, `droid`, and the shell scripts under an Alpine rootfs (`enter.sh`/`phone-agent`/`droid-engine`). Evidence: `runner` starts `enter.sh phone-agent` (`Backend.kt:319-329`), `phone-agent` runs chroot/proot and engine CLIs (`phone-agent:152-173`), `install.sh` installs Alpine packages with `apk` (`install.sh:89-90`), and `droid-engine` uses POSIX process groups and Linux paths (`droid-engine:859-896,931-1087`). Therefore the Windows port must choose one of these architectures early:

- **Option A — Native Windows engine host**: rewrite `phone-agent`/install/scripts for Windows; install Windows versions of engines; port `droid-engine` and `droid` adapters to Windows process/path semantics; replace JNI/proot/VdHelper with Windows-native equivalents. Most product code (Kotlin/Python logic) can be reused in spirit, but every POSIX/Android assumption must be replaced. Whether Claude Code/Codex/OpenCode/Pi ship native Windows CLI builds compatible with the flags used here is **not verifiable from this repository** and must be verified before committing.
- **Option B — Keep a Linux runtime (WSL2 or container)**: preserve `install.sh`, `enter.sh`-equivalent, `phone-agent`, `droid-engine`, `droid`, and Linux engine CLIs with minimal changes; replace the app's `Host`/`Backend` transport with `wsl.exe`/container exec from normal child processes (no Windows service or privileged helper), and drop VdHelper/ADB/proot. This maximizes reuse of the agent side but adds a WSL/VM dependency, Windows-Linux path/display integration work, and a different security boundary.
- **Hybrid** (Windows native for UI/files/notifications; WSL for agent commands): possible but requires bridging paths (`/mnt/c`, `/sdcard`, `/root/apps`, attachments) and process lifecycle across the boundary; the current Android `<->` Linux path conventions (`Stream.kt:189-211`; `Backend.kt:104-117`) would need a deliberate mapping.

A separate product decision is needed for the **agent's environment-control surface**: on Android, Droid's core promise is using apps on a hidden display (`README.md:61-64`; `VdHelper.java:1-9`; `system.md:5-9`). Windows has no equivalent built into this architecture. The portable parts are the chat/agent controller, interactive HTML pages, notifications/wakeups (as desktop equivalents), providers, memory/knowledge files, and voice; Windows app/browser automation (if wanted) is new scope and needs its own security model.

### 12.4 Platform mappings (Android -> Windows) for non-UI infrastructure

| Android mechanism | Used by (evidence) | Windows analogue / recommendation |
|---|---|---|
| `ProcessBuilder("su","-c", cmd)` + chroot | `Host.kt:18-22`; `enter.sh:23-70` | No `su`; use a normal child process under the current standard-user token. No privileged Windows service/helper; any genuinely admin operation is an explicit user action through standard UAC outside the process tree. Never elevate automatically. |
| `ShellHost` -> `BridgeClient` -> `Bridge.java` over 127.0.0.1 HMAC frames | `Host.kt:24-28`; `BridgeClient.kt`; `Bridge.java` | Replace with direct standard-user process launch and, only if needed, a normal child process using named pipes/loopback with the same mutual-HMAC design (`Bridge.java:7-20` is a sound pattern). No privileged helper/service. |
| `proot` / `/data/local/tmp/droid` | `enter.sh:6-21`; `tools/proot/build.sh` | **Drop** under the selected Option A native Windows architecture (ADR-003). `proot`/`talloc` are unconditionally excluded from the Windows distribution; no WSL/container path is selected. |
| `phone-agent` stdin/stdout JSONL | `Backend.kt:350-381`; `Runner.kt:692` | Windows pipes work; implement line reader robustly (UTF-8, CRLF tolerance), ordered stdin writer, and Job Object/process-tree kill instead of `kill <pid>` (`Runner.kt:377-380`). |
| `Proc.lease` line + `phone-agent` lease timeout | `Backend.kt:33,367`; `phone-agent:119-144`; `Runner.kt:34-38,591-608` | Keep lease protocol in any Windows agent host; it solves app-crash/freeze orphan runs. |
| `Process.destroy()`/`kill pid` | `Runner.kt:347,377-380`; `Backend.kt:377-380`; `droid-engine:859-868` | Use `TerminateProcess`/Job Object termination for process trees; handle graceful SIGTERM-equivalent (console Ctrl event/Job close) where engines support it. |
| `AlarmManager` + `PendingIntent` + `BroadcastReceiver` | `Later.kt:54-100,168`; `Runner.kt:481-482` | Windows Task Scheduler registered tasks or a resident tray app with a scheduler; persist the same `later.json` list (`Later.kt:23-51`). |
| `NotificationManager`, channels, `RemoteInput`, `PendingIntent` | `Notify.kt`; `AgentService.kt:105-322` | Windows toast notifications/AppNotificationManager or a custom notification window for reply fields/actions; map the `droid notify` JSON spec (`Notify.kt:37-49`; `droid:16-37,289-372`) to supported Windows toast actions and fall back to an in-app surface for unsupported buttons. |
| `startForegroundService`, `JobService`, `BootReceiver` | `AgentService.kt:27-43,100-195`; `HelperJob.kt:16-61` | No Android foreground-service constraint; use a normal background thread/process while the app runs, a per-user non-elevated startup entry/tray presence for restart behavior, and notifications. No Windows service or privileged helper. |
| `Context.filesDir`/`cacheDir`/`externalCacheDir`/`getExternalFilesDir` | `DroidApp.kt:63,70`; `Attachments.kt:36-39`; `Setup.kt:949` | `%LOCALAPPDATA%\Droid\...` (and `%APPDATA%` for roaming if desired) with explicit directories; ensure paths passed to agents are quoted/escaped correctly (`shellQuote` abstraction per platform). |
| `SharedPreferences` | `Prefs.kt:107`; `Setup.kt:188`; `AdbHelper.kt:36`; `Updates.kt:43` | JSON/INI settings file or registry; keep key names/values for migration; do not store provider API keys in app prefs (current code keeps them in the Linux provider files). On Windows, store provider keys only in Windows Credential Manager or DPAPI-protected files; restrictive ACLs on directories/files are supplementary, never a replacement for Credential Manager/DPAPI (`WINDOWS_ARCHITECTURE.md` §7). |
| `android.webkit.WebView`, `WebViewCompat.addWebMessageListener`, `shouldInterceptRequest`, CSP headers | `PageView.kt:184-415`; `droid.js`; `droid.css`; `marked.min.js` | WebView2 with virtual host/request interception, web message bridge named `DroidNative`, same-origin/main-frame checks, CSP, per-page origin host, renderer-crash recreation, permission request handling. Detailed mapping already in `docs/audit/ui_navigation_chat.md:1226-1259` and `memory_pages_voice_notifications.md:830-860`. |
| `android.media.AudioRecord`/`AudioManager`/`TextToSpeech` | `Voice.kt:43,323-392`; `Speaker.kt` | WASAPI capture, audio device selection, Windows Speech Synthesizer/SAPI or bundled TTS; keep the voice activity/Smart Turn orchestration logic. |
| `sherpa-onnx` Android AAR + `libturn.so` JNI + onnxruntime | `Speech.kt`; `Turn.kt`; `turn.c`; `Android.mk` | Windows sherpa-onnx native libraries (if available/stable) and ONNX Runtime Windows; Smart Turn can be invoked through ONNX Runtime C API/.NET/Kotlin bindings; verify model/runtime compatibility during implementation (not possible here). |
| `OkHttp`/`HttpURLConnection`-style downloads (`HttpURLConnection` used) | `Setup.kt:966-983,1139-1251`; `Updates.kt:51-64` | Windows `HttpClient`/WinHTTP; keep URL validation, manual redirect allowlist, SHA-256 verification, size caps, and key redaction (`Setup.kt:1153-1158,1201-1245`). |
| File sharing via `FileProvider` + `Intent.ACTION_SEND` | `AndroidManifest.xml:174-182`; `Acts.kt:207-244`; `Attachments.kt:164-170` | Windows share contracts/clipboard/`ShellExecute`; in-app file-open/view for shown files. |
| Camera via `ACTION_IMAGE_CAPTURE` | `Attachments.kt:113-163` | Windows MediaCapture / camera picker; page camera/mic permissions via WebView2 prompts. |
| Assistant role / `VoiceInteractionService` / keyguard | `AssistService.kt`; `Assistant.kt:109-189` | Desktop global hotkey/assistant window; lock-screen/voice-unlock semantics have no direct analogue and need product redesign (`docs/audit/memory_pages_voice_notifications.md` discusses voice detail). |
| Android `Locale`/`Language.wrap`, `values-*` strings | `DroidApp.kt:20`; `app/src/main/res/values*/strings*.xml` | Windows resource files/JSON localization; port all strings and per-app language switch. |
| Android permissions, role grants, `appops`, `settings put`, `WRITE_SECURE_SETTINGS` | `AndroidManifest.xml:5-31`; `Setup.kt:630-652`; `Surfaces.kt:171-177`; `DevSettings.kt` | No Android permission model; one standard-user Windows process tree (no Windows service or privileged helper). Any administrative/system-level operation is a separate, explicitly user-initiated action through the normal Windows UAC prompt outside the Droid process tree. Existing mapping in `docs/audit/permissions_settings.md:356-408`. |

### 12.5 Suggested porting order (architecture-driven)

1. **Decide runtime strategy** (§12.3) and Windows UI stack; record both in an ADR before coding.
2. **Lock portable contracts** by extracting/porting the pure state + protocol layer and porting its existing tests first: `Stream.kt`, `Store.kt`, `Engine.kt`, `Pages.kt`/`PageInfo`, `Markdown.kt` parser, `Updates.isNewer`, `Setup` pure validators (`parseModelsResponse`, `providerSettings`, `parsePort`, `parseDeviceAuth`, `minirootfs`, `untarBz2`, `providerPayload`, `isCustomProvider`), `Runner` state machine (against `RunnerTest` fixtures), Python `droid-engine` tests with JSONL fixtures.
3. **Build the Windows host/Backend layer** behind the same `Backend`/`Proc` contract: process spawn, stdin/stdout JSONL, lease lines, job-object termination, host files/run/fetch/reply/apps/chats, provider/session directory resolution, and script/asset deployment for the chosen runtime.
4. **Build the Windows UI shell**: screen inventory/state mapping, theme tokens, chat/turn/work-log rendering, composer/attachments, settings/setup/voice screens, pages (WebView2 with the original `droid.js`/`droid.css` contract), secondary windows (full page, floating page, assistant panel, Watch/live screen if retained).
5. **Replace platform services**: notifications/toasts, wakeups/scheduler, tray/background execution, speech stack, updates, file pickers/share/clipboard; drop Android-only ADB/proot/VdHelper/AssistService code.
6. **Keep the agent-facing surface explicit**: adapt `system.md`, `CLAUDE.md` defaults, `droid` CLI event transport, page bridge, and engine install/sign-in flows to the Windows runtime; document every place where Android-only `droid` features (`show --float` analogue, hidden screen, per-app icons, `android` command) are intentionally absent or replaced.

---

## 13. Not verified, assumptions, and open questions

- **Not verified at runtime**: application startup, setup/install, engine installation, engine sign-in, provider calls, hidden-display helper behavior, WebView origin/CSP behavior, notification/alarm/assistant behavior, proot/chroot execution, speech models, and Py/JUnit tests. This audit is static source reading only. No Gradle/SDK/NDK/Node/Python commands were run (Phase 0 constraint).
- **Not determined from source**: exact behavior of external CLI binaries (`claude`, `codex`, `opencode`, `pi`) and whether equivalent Windows builds exist and accept the flags/kwargs used by `phone-agent`/`droid-engine` (Pi is installed via npm; Codex/OpenCode are fetched as Linux musl builds in `droid-install-engine:101-129`; Claude Code installer URL is Linux shell script in `install.sh:100`). Windows availability is a prerequisite for Option A and was not tested.
- **Target Windows stack**: no framework is fixed by the repository or Phase 0 workspace. The reuse assessment states "if JVM/Kotlin vs C#/Rust" trade-offs; the final choice changes how much logic can be copied versus rewritten.
- **Hidden display / app automation**: `VdHelper.java` relies on hidden Android APIs and vendor workarounds (`VdHelper.java:35-42,61-100,151-249`); it is not portable. Whether the Windows product should include any computer-use capability (and with what permissions/sandbox) is outside the Android source and must be decided by the product owner.
- **Proot/vendor behavior**: `enter.sh` relies on root-manager busybox `unshare`, `/proc/1/root`, and Android storage paths (`enter.sh:23-70`); behavior on Android 17/vendor ROMs is described in `docs/how-it-works.md` but not verified here.
- **Licensing for Windows**: `proot` is GPL-2.0 and `talloc` LGPL-3.0 (`tools/proot/build.sh:2-5`), repository is GPL-3.0 (`README.md:10-12`); reuse of pages/assets/engines must comply with their respective licenses (`assets/licenses/`). This is noted for document writers; no legal conclusion is drawn here.
- **Line-number drift**: line numbers are from the current working tree; `docs/audit/starting_state.md` records reference HEAD `345d42c…`. If the reference is updated later, re-check line citations or cite symbol names as primary anchors.
- **Security note for public repo**: this document contains no API keys, tokens, credentials, personal data, or conversation content; provider keys are referenced only by path and handling rules. Test/demo helpers in the reference may contain synthetic sample strings; they were not copied here.

---

## 14. Quick source map

| Topic | Primary files / lines |
|---|---|
| Modules/build/variants | `settings.gradle.kts:22-23`; `build.gradle.kts:1-4`; `gradle/libs.versions.toml:1-27`; `app/build.gradle.kts:10-112`; `gradle.properties:1-6`; `gradle/wrapper/gradle-wrapper.properties:3`; `app/proguard-rules.pro:1-13`; `.github/workflows/build.yml:13-246` |
| Manifest/components/permissions | `app/src/main/AndroidManifest.xml:5-185`; `app/src/debug/AndroidManifest.xml:1-13` |
| Composition root/DI/lifecycle | `DroidApp.kt:18-120`; `app/src/debug/.../DefaultBackend.kt:10-148`; `app/src/release/.../DefaultBackend.kt:6-14` |
| Navigation/state/UI entry | `MainActivity.kt:102-612`; `Theme.kt:40-185`; `PageActivity.kt:52-165`; `Assistant.kt:99-204`; `FloatPage.kt:45-75` |
| Chat model/persistence | `Store.kt:19-212`; `Stream.kt:5-217`; `Pages.kt:14-135`; `Acts.kt:55-129` |
| Runner/engine orchestration | `Runner.kt:20-833`; `Backend.kt:14-381`; `Host.kt:8-28`; `Engine.kt:1-48` |
| No-root ADB/bridge | `AdbHelper.kt:24-410`; `adb/Adb.kt:23-110`; `adb/AdbKey.kt:31-56`; `adb/Discovery.kt:221-463`; `adb/Spake2.kt`; `Bridge.java:1-226`; `BridgeClient.kt:1-184`; `PairingService.kt:21-296`; `HelperJob.kt:16-61`; `DevSettings.kt:21-109` |
| Hidden display/VdHelper/Watch | `VdHelper.java:1-1095`; `assets/setup/vd-start.sh:1-74`; `vd-stop.sh:1-14`; `vd-check.sh:1-31`; `ScreenFeed.kt:1-220`; `WatchScreen.kt`; `LookPage.kt` |
| Agent scripts/engines | `assets/setup/bin/phone-agent:1-175`; `assets/setup/bin/droid-engine:1-1147`; `assets/setup/bin/droid-install-engine:1-134`; `assets/setup/bin/droid:1-571`; `assets/setup/bin/droid-bridge:1-97`; `assets/setup/bin/android:1-25`; `assets/setup/android-guard:1-68`; `assets/setup/bin/shot`, `tap`, `fill`, `droid-browser` |
| Setup/install/sign-in/provider/voice downloads | `Setup.kt:38-1582`; `assets/setup/install.sh:1-122`; `assets/setup/enter.sh:1-70`; `SetupScreen.kt` |
| Pi Agent | `Engine.kt:33-46`; `Prefs.kt:13-29,45-103,111-130`; `Setup.kt:134-168,315-345,467-478,758-793,1404-1533`; `droid-install-engine:6-95`; `droid-engine:54-63,116-211,468-538,555-709,850-1094`; `phone-agent:152-173`; `system.md:1-28`; `app/src/test/resources/engines/pi-*.jsonl` |
| Pages/WebView/bridge | `PageView.kt:82-711`; `Pages.kt:23-292`; `Surfaces.kt:1-177`; `assets/page/droid.js:1-...`; `droid.css`; `marked.min.js`; `AssetRefresh` in `Surfaces.kt:24-51` |
| Speech/turn/voice match | `Speech.kt:1-286`; `Voice.kt:43-405`; `Turn.kt:1-171`; `Speaker.kt`; `VoiceMatch.kt:16-188`; `AssistService.kt:20-128`; `Assistant.kt:99-523`; `app/src/main/cpp/turn.c:1-85`; `Android.mk:1-8`; `Application.mk:1` |
| Notifications/wakeups/updates | `Notify.kt:26-314`; `AgentService.kt:23-322`; `Later.kt:16-179`; `ComingUp.kt:41-136`; `Updates.kt:11-81` |
| Attachments/files/pickers | `Attachments.kt:30-182`; `ScreenWindow.kt:75-112`; `Acts.kt:118-244`; `res/xml/file_paths.xml` |
| Tests/CI | `app/src/test/java/com/adetkov/droid/*`; `app/src/test/java/com/adetkov/droid/adb/*`; `app/src/test/python/*`; `app/src/test/resources/engines/*`; `tools/setup_e2e.py`; `.github/workflows/build.yml` |
| Reference docs | `README.md:1-80`; `docs/how-it-works.md:1-120` |

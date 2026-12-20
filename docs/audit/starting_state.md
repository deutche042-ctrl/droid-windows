# Starting State Audit — Reference Repository, Remote, and GitHub Access

Date: 2026-12-20
Scope: compare the local Android reference repository at `<android-reference>` with the public remote `https://github.com/deutche042-ctrl/droid-android11`, verify GitHub authentication and the existing `deutche042-ctrl/droid-windows` repository, and record any local-only work or permission blockers for the Windows port. (`<android-reference>` and `<workspace>` are placeholders for the local checkout paths, omitted from this public document.)

All commands against the reference repository were read-only (`git status`, `git branch`, `git log`, `git rev-parse`, `git remote -v`, `git for-each-ref`, `git rev-list`, `git merge-base`, `git ls-remote`, `git stash list`, `git ls-files`, plain file reads). No fetch, pull, checkout, reset, or other write command was run in the reference repository. Outputs that were captured through the repository's `rtk` wrapper are labeled as such; wrapper formatting is noted where it differs from stock git.

**Post-audit update:** the `main` branch-protection observations below describe the state at audit time. During Phase 0 corrections, classic branch protection was configured and verified through the GitHub API; see `docs/security/repository_protection.md` for the current state (PR required, required checks `Repository checks (Phase 0 baseline)` and `Detect Windows app sources`, no force push/deletion, admins enforced; required approving reviews 0 due sole-owner self-approval limit).

## Summary

- **Local reference HEAD:** `345d42c63c0235076f3a9ce1a7a80200e0c750f2` on branch `main` (`Remove tool-local .ccodeignore accidentally added`, 2026-12-20).
- **Remote `origin/main` HEAD:** `345d42c63c0235076f3a9ce1a7a80200e0c750f2` on `https://github.com/deutche042-ctrl/droid-android11`. Local `main` is in sync with `origin/main` (`0` ahead, `0` behind).
- **Local working tree:** clean. `git status --porcelain=v1 --untracked-files=all` returned no entries. Only ignored paths exist: `.ccode/`, `app/src/main/assets/setup/bin/__pycache__/`, `app/src/test/python/__pycache__/`. No stash entries.
- **Local branches:** only `main`. There are no local branches absent from the remote-tracking refs. `git for-each-ref refs/heads` lists only `refs/heads/main 345d42c... upstream=origin/main`.
- **Remote-tracking refs not on `origin`:** `fork/android11-pi-provider` @ `1c1336b` (also on `fork` remote as branch `android11-pi-provider`, tagged `v0.11.2-android11`), `fork/android12-pi-provider` @ `345d42c`, and `upstream/main` @ `38bc276`. The `origin` repository (`droid-android11`) has only one branch, `main`; those two `android*-pi-provider` branches exist only on the `fork` remote (`deutche042-ctrl/droid`).
- **Local-only commits relative to `origin/main`:** none. Relative to `upstream/main` (`AlexanderDetkov/droid` @ `38bc276`), the fork is 11 commits ahead and 0 behind. Those 11 fork commits are the Android 11/12 support, Pi default engine, custom OpenAI-compatible provider, CI automation, and fixes. All are reachable from local and remote `main`.
- **Important for the port:** at `main` HEAD the app is **Android 12+ (API 31) only** (`app/build.gradle.kts:17`; `README.md:24,28`), with `applicationId = "com.deutche042.droid"` and namespace `com.adetkov.droid` (`app/build.gradle.kts:11,16`). Android 11 support was dropped in commit `3b28929`; the last Android 11 branch is `fork/android11-pi-provider` @ `1c1336b` (tag `v0.11.2-android11`), which is 6 commits behind `main`.
- **Remote tags missing locally:** the remote has tags `v0.12.0.11` (`64f4480`), `v0.12.0.13` (`4054bea`), and `v0.12.0.14` (`345d42c`) that are absent from the local tag list because no fetch was performed (fetch was prohibited for this audit). Local tag `v0.12.0.9` matches remote `v0.12.0.9` (`79d3bfb`).
- **GitHub auth:** `gh auth status` shows logged in as `deutche042-ctrl` on `github.com` with token scopes `gist`, `read:org`, `repo`, `workflow`, active account, HTTPS protocol.
- **Target repo:** `deutche042-ctrl/droid-windows` exists, is public, default branch `main` at `195ccdf332eaae1660448924f6544a5ea10b7a7b`, created `2026-12-20T00:02:41Z`, contains only `README.md`. The authenticated account has `admin`, `maintain`, `push`, `pull`, `triage` permissions on it.
- **Permission blockers:** none observed via API. `main` on both `deutche042-ctrl/droid-windows` and `deutche042-ctrl/droid-android11` is unprotected (`"Branch not protected"` 404; rulesets `[]`), and the token has `repo` + `workflow` scopes with `admin` repo permission. Actual push/pull was not exercised (no write operations were performed). Secret scanning push protection is enabled on `droid-windows`, so secrets must not be committed (already a project rule).

## Detailed findings

### 1. Local reference repository state

Path: `<android-reference>`

#### 1.1 HEAD and branch

Command:
```
$ git -C "<android-reference>" rev-parse HEAD
345d42c63c0235076f3a9ce1a7a80200e0c750f2

$ git -C "<android-reference>" log -1 --format='%H%n%ad%n%an <%ae>%n%s' --date=iso HEAD
345d42c63c0235076f3a9ce1a7a80200e0c750f2
2026-12-20 01:23:40 +0200
deutche042-ctrl <deutche042-ctrl@users.noreply.github.com>
Remove tool-local .ccodeignore accidentally added

$ git -C "<android-reference>" for-each-ref --format='%(refname) %(objectname) upstream=%(upstream:short) track=%(upstream:track)' refs/heads
refs/heads/main 345d42c63c0235076f3a9ce1a7a80200e0c750f2 upstream=origin/main track=
```

`git branch -vv` (through the `rtk` wrapper; the wrapper groups non-checked-out refs under "remote-only", which for-each-ref shows are the `fork/android11-pi-provider`, `fork/android12-pi-provider`, `origin/main`, and `upstream/main` remote-tracking refs, not local branches):
```
* main                               345d42c [origin/main] Remove tool-local .ccodeignore accidentally added
  remote-only (4):
    android11-pi-provider 1c1336b Fix GitHub Actions build (round 1)
    android12-pi-provider 345d42c Remove tool-local .ccodeignore accidentally added
    main                345d42c Remove tool-local .ccodeignore accidentally added
    main                38bc276 README: lead with putting your ChatGPT or Claude plan to work
```

#### 1.2 Working tree, untracked files, ignored files, stash

Commands:
```
$ git -C "<android-reference>" status --porcelain=v1 --untracked-files=all
(no output)

$ git -C "<android-reference>" status -sb
## main...origin/main

$ git -C "<android-reference>" stash list
(no output)

$ git -C "<android-reference>" status --porcelain --ignored
!! .ccode/
!! app/src/main/assets/setup/bin/__pycache__/
!! app/src/test/python/__pycache__/
```

Conclusion: no staged, unstaged, or untracked changes. Only ignored directories are present; `.ccode/` and Python `__pycache__` are covered by `.gitignore` (`<android-reference>/.gitignore:11` for `__pycache__/`; `.ccode/` is not in `.gitignore` — see `.gitignore:1-12` — and is ignored through other ignore mechanism(s) not inspected further). No `local.properties` or `keystore.properties` exists in the repository root (`ls -la` output below), and both are ignored by `.gitignore:4-5`.

Root listing (`ls -la` on the reference repo):
```
.ccode/
.git/
.github/
app/
docs/
gradle/
tools/
.gitignore  142B
LICENSE  35.0K
README.md  12.7K
build.gradle.kts  123B
gradle.properties  202B
gradlew  8.7K
gradlew.bat  4.8K
settings.gradle.kts  552B
```

#### 1.3 Remotes and divergence

Command:
```
$ git -C "<android-reference>" remote -v
fork	https://github.com/deutche042-ctrl/droid.git (fetch)
fork	https://github.com/deutche042-ctrl/droid.git (push)
origin	https://github.com/deutche042-ctrl/droid-android11.git (fetch)
origin	https://github.com/deutche042-ctrl/droid-android11.git (push)
upstream	https://github.com/AlexanderDetkov/droid.git (fetch)
upstream	https://github.com/AlexanderDetkov/droid.git (push)
```

Divergence:
```
$ git -C "<android-reference>" rev-list --left-right --count origin/main...HEAD
0	0

$ git -C "<android-reference>" rev-list --left-right --count upstream/main...HEAD
0	11

$ git -C "<android-reference>" merge-base HEAD upstream/main
38bc2769c256e64c738b68fa899b092338e04504

$ git -C "<android-reference>" merge-base HEAD origin/main
345d42c63c0235076f3a9ce1a7a80200e0c750f2

$ git -C "<android-reference>" rev-list --count 1c1336b..HEAD
6
```

Interpretation: local `main` equals `origin/main` exactly. The fork shares history with `upstream/main` up to `38bc276` and has 11 fork-only commits on top; `upstream/main` has no commits absent from local `main` (0 behind).

#### 1.4 Remote-tracking refs

Command:
```
$ git -C "<android-reference>" for-each-ref --format='%(refname) %(objectname)' refs/remotes
refs/remotes/fork/android11-pi-provider 1c1336b4e76c985168c339b376278ba6fbafb3a6
refs/remotes/fork/android12-pi-provider 345d42c63c0235076f3a9ce1a7a80200e0c750f2
refs/remotes/origin/HEAD 345d42c63c0235076f3a9ce1a7a80200e0c750f2
refs/remotes/origin/main 345d42c63c0235076f3a9ce1a7a80200e0c750f2
refs/remotes/upstream/HEAD 38bc2769c256e64c738b68fa899b092338e04504
refs/remotes/upstream/main 38bc2769c256e64c738b68fa899b092338e04504
```

Note: `git ls-remote --heads https://github.com/deutche042-ctrl/droid.git` shows that the `fork` remote also has `main` at `38bc276`, but there is no local `refs/remotes/fork/main` ref (stale/partial remote-tracking state; not updated because fetch was prohibited). `fork/android11-pi-provider` and `fork/android12-pi-provider` match the fork's remote branches of the same names. `origin` has only `main`; `upstream` has only `main`.

Local branch status relative to remote-tracking refs: the sole local branch `main` is present as `origin/main` at the same SHA. No local branch is missing from remote-tracking refs.

#### 1.5 Local tags

```
$ git -C "<android-reference>" for-each-ref --format='%(refname:short) %(objectname)' refs/tags
v0.10 3d1c132a1c9c671fd1a7faae6482037a59a760cd
v0.11 2772234b7e2ab66259067b4a9aef43d5315e5d9f
v0.11.1-android11 bad25525ad2308b75409ede6156aa9269de468da
v0.11.2-android11 1c1336b4e76c985168c339b376278ba6fbafb3a6
v0.12.0.9 79d3bfb20e936bb181c7d9b6219dff56fd4095df
v0.9 8bd90c3055b38ccd924111b5e68cbfc4fd324fe4
v0.9.1 fa8a31ca9f5e9ce021dff8674957aa0ce8e87e36
v0.9.2 f47ff3c66f2f440317d3c55592f376e59eea3c0b
```

Note: `v0.10` and `v0.11` are annotated tags, so the object SHAs above are tag objects; `git log --oneline --decorate` showed `v0.10` at `2415c87`, `v0.11` at `53b55e2`, `v0.9.2` at `ebc06ee` on the upstream history. Not relevant to the fork HEAD.

### 2. Remote repository comparison (`deutche042-ctrl/droid-android11`)

Commands:
```
$ git ls-remote https://github.com/deutche042-ctrl/droid-android11.git
345d42c63c0235076f3a9ce1a7a80200e0c750f2	HEAD
345d42c63c0235076f3a9ce1a7a80200e0c750f2	refs/heads/main
bad25525ad2308b75409ede6156aa9269de468da	refs/tags/v0.11.1-android11
1c1336b4e76c985168c339b376278ba6fbafb3a6	refs/tags/v0.11.2-android11
64f4480655cedadb7e0b7cb71086d096a9258b7a	refs/tags/v0.12.0.11
4054bea8815543faf3b8e9b066d10a444a9a1757	refs/tags/v0.12.0.13
345d42c63c0235076f3a9ce1a7a80200e0c750f2	refs/tags/v0.12.0.14
79d3bfb20e936bb181c7d9b6219dff56fd4095df	refs/tags/v0.12.0.9
```

```
$ gh api repos/deutche042-ctrl/droid-android11/branches --jq '.[] | {name: .name, sha: .commit.sha}'
{"name":"main","sha":"345d42c63c0235076f3a9ce1a7a80200e0c750f2"}
```

```
$ gh api repos/deutche042-ctrl/droid-android11/tags --jq '.[] | {name: .name, sha: .commit.sha}'
{"name":"v0.12.0.14","sha":"345d42c63c0235076f3a9ce1a7a80200e0c750f2"}
{"name":"v0.12.0.13","sha":"4054bea8815543faf3b8e9b066d10a444a9a1757"}
{"name":"v0.12.0.11","sha":"64f4480655cedadb7e0b7cb71086d096a9258b7a"}
{"name":"v0.12.0.9","sha":"79d3bfb20e936bb181c7d9b6219dff56fd4095df"}
{"name":"v0.11.2-android11","sha":"1c1336b4e76c985168c339b376278ba6fbafb3a6"}
{"name":"v0.11.1-android11","sha":"bad25525ad2308b75409ede6156aa9269de468da"}
```

```
$ gh api repos/deutche042-ctrl/droid-android11/commits/main --jq '{sha, date: .commit.author.date, message: .commit.message}'
{"date":"2026-12-19T23:23:40Z","message":"Remove tool-local .ccodeignore accidentally added","sha":"345d42c63c0235076f3a9ce1a7a80200e0c750f2"}

$ gh api repos/deutche042-ctrl/droid-android11 --jq '{full_name,private,default_branch,permissions,archived,pushed_at,size}'
{"archived":false,"default_branch":"main","full_name":"deutche042-ctrl/droid-android11","permissions":{"admin":true,"maintain":true,"pull":true,"push":true,"triage":true},"private":false,"pushed_at":"2026-12-19T23:26:55Z","size":25483}
```

Remote `main` matches local `main`/`origin/main` exactly (`345d42c63c0235076f3a9ce1a7a80200e0c750f2`). Remote `HEAD` points to `refs/heads/main`, so the default branch is `main`. The remote hosts only `main`; the two `android*-pi-provider` branches are on the `fork` remote (`deutche042-ctrl/droid`), confirmed by:
```
$ git ls-remote --heads https://github.com/deutche042-ctrl/droid.git
1c1336b4e76c985168c339b376278ba6fbafb3a6	refs/heads/android11-pi-provider
345d42c63c0235076f3a9ce1a7a80200e0c750f2	refs/heads/android12-pi-provider
38bc2769c256e64c738b68fa899b092338e04504	refs/heads/main

$ git ls-remote --heads https://github.com/AlexanderDetkov/droid.git
38bc2769c256e64c738b68fa899b092338e04504	refs/heads/main
```

Local vs remote tags:

| Tag | Local | Remote | Status |
|---|---|---|---|
| `v0.11.1-android11` | `bad2552` | `bad2552` | match |
| `v0.11.2-android11` | `1c1336b` | `1c1336b` | match |
| `v0.12.0.9` | `79d3bfb` | `79d3bfb` | match |
| `v0.12.0.11` | absent | `64f4480` | remote-only; not fetched (fetch prohibited) |
| `v0.12.0.13` | absent | `4054bea` | remote-only; not fetched |
| `v0.12.0.14` | absent | `345d42c` | remote-only; not fetched; points at current HEAD |

### 3. Fork-only commits (present on local `main` and remote `origin/main`, absent from upstream)

`git log 38bc276..HEAD` (subjects quoted from `git log --stat --oneline` / `git show -s --format=%s`; the terminal wrapper truncated some long `--format` lines at 80 columns, full subjects are taken from the `--stat` output run in this audit):

| Commit | Date | Subject |
|---|---|---|
| `345d42c63c0235076f3a9ce1a7a80200e0c750f2` | 2026-12-20 | Remove tool-local .ccodeignore accidentally added |
| `4054bea8815543faf3b8e9b066d10a444a9a1757` | 2026-12-20 | CodeRabbit follow-up: keep previous provider snapshot for in-flight readers, trim URLs in origin checks |
| `64f4480655cedadb7e0b7cb71086d096a9258b7a` | 2026-12-20 | Fix audit findings: origin-bound key reuse, versioned provider snapshots, per-turn Pi agent dir, Codex responses-only, safer CI signing |
| `79d3bfb20e936bb181c7d9b6219dff56fd4095df` | 2026-12-20 | Fix GitHub Actions build (round 1) |
| `c0ccc3e328ecf3e24e65248f7f84076a4c010025` | 2026-12-20 | Apply final evaluation fixes (round 1) |
| `3b28929103190b3bc21db5f96b0c3c09d47c23ee` | 2026-12-19 | Android 12+ only, Pi default engine, advanced custom provider (fetch models/context/thinking levels), fork docs and CI automation |
| `1c1336b4e76c985168c339b376278ba6fbafb3a6` | 2026-12-19 | Fix GitHub Actions build (round 1) |
| `d83a9a296ed3dc6cadfa072910a2e72c5fb803f9` | 2026-12-19 | Fix Wireless debugging discovery, add Pi lightweight engine with custom provider and full thinking levels |
| `bad25525ad2308b75409ede6156aa9269de468da` | 2026-12-19 | Fix GitHub Actions build (round 1) |
| `c52c20500fe8bbe41c8cff7a279cc3124f1e0dbb` | 2026-12-19 | Android 11/12 support, custom OpenAI-compatible provider with reasoning levels (adds `.st.txt`) |
| `577f08103f255c73908c6191203e9ecf234c026c` | 2026-12-19 | Android 11/12 support, custom OpenAI-compatible provider with reasoning levels |

Key facts for porters, from `git log --stat` and file reads:

- `3b28929` (2026-12-19) is the "Android 12+ only" change: it modified `app/build.gradle.kts` (10 lines changed), `README.md`, `Setup.kt`, `SetupScreen.kt`, `Prefs.kt`, `SettingsScreen.kt`, `app/src/main/assets/setup/bin/droid-engine`, etc. Current `app/build.gradle.kts:17` is `minSdk = 31  // Android 12+ only`, and `README.md:24,28` states "Android 12+ (API 31) only" and "Android 11 (API 30) is not supported." So `main` HEAD intentionally does not support Android 11, despite the remote being named `droid-android11`.
- `fork/android11-pi-provider` @ `1c1336b` carries tag `v0.11.2-android11` and `d83a9a2` (Pi engine, wireless debugging discovery). It is 6 commits behind `main` (`345d42c`, `4054bea`, `64f4480`, `79d3bfb`, `c0ccc3e`, `3b28929`). If Android 11 compatibility is ever needed for reference, that branch is the last Android 11 state; the current source of truth is `main` @ `345d42c`.
- `345d42c` deletes `.ccodeignore` (43 lines) that `4054bea` had added; `.ccodeignore` is not in `HEAD` (`git ls-tree --name-only HEAD` lists only `.github`, `.gitignore`, `LICENSE`, `README.md`, `app`, `build.gradle.kts`, `docs`, `gradle.properties`, `gradle`, `gradlew`, `gradlew.bat`, `settings.gradle.kts`, `tools`). No tool-local ignore file remains.
- `c52c205` adds `.st.txt` (1 line) and `d83a9a2` removes it; no `.st.txt` is present at HEAD.
- The working tree has 307 tracked files (`git ls-files | wc -l`).

Relevant fork-identity lines:
- `<android-reference>/app/build.gradle.kts:11`: `namespace = "com.adetkov.droid"`
- `<android-reference>/app/build.gradle.kts:16`: `applicationId = "com.deutche042.droid"`
- `<android-reference>/app/build.gradle.kts:17`: `minSdk = 31  // Android 12+ only`
- `<android-reference>/app/build.gradle.kts:21`: `versionName = ... ?: "0.12.0"`
- `<android-reference>/README.md:11-12`: fork of `AlexanderDetkov/droid` at `deutche042-ctrl/droid-android11`, with Pi as default lightweight engine.
- `<android-reference>/README.md:28-37`: Android 12+ only, app id, signing secrets names, Pi default and custom provider summary.
- `<android-reference>/.gitignore:4-5`: `local.properties` and `keystore.properties` ignored (no such files present in the local reference checkout).

### 4. GitHub authentication, target repository, and permissions

#### 4.1 `gh auth status`

```
$ gh auth status
github.com
  ✓ Logged in to github.com account deutche042-ctrl (keyring)
  - Active account: true
  - Git operations protocol: https
  - Token: gho_************************************
  - Token scopes: 'gist', 'read:org', 'repo', 'workflow'
```

Token scopes include `repo` and `workflow`; account is `deutche042-ctrl`.

#### 4.2 Target repository `deutche042-ctrl/droid-windows`

```
$ gh repo view deutche042-ctrl/droid-windows --json nameWithOwner,visibility,defaultBranchRef,url,isPrivate,isEmpty
{"defaultBranchRef":{"name":"main"},"isEmpty":false,"isPrivate":false,"nameWithOwner":"deutche042-ctrl/droid-windows","url":"https://github.com/deutche042-ctrl/droid-windows","visibility":"PUBLIC"}
```

```
$ gh api repos/deutche042-ctrl/droid-windows --jq '{full_name,private,default_branch,permissions,created_at,pushed_at,size,has_issues,has_wiki,allow_merge_commit,allow_squash_merge,allow_rebase_merge,delete_branch_on_merge,protection: .security_and_analysis}'
{"allow_merge_commit":true,"allow_rebase_merge":true,"allow_squash_merge":true,"created_at":"2026-12-20T00:02:41Z","default_branch":"main","delete_branch_on_merge":false,"full_name":"deutche042-ctrl/droid-windows","has_issues":true,"has_wiki":true,"permissions":{"admin":true,"maintain":true,"pull":true,"push":true,"triage":true},"private":false,"protection":{"dependabot_security_updates":{"status":"enabled"},"secret_scanning":{"status":"enabled"},"secret_scanning_non_provider_patterns":{"status":"disabled"},"secret_scanning_push_protection":{"status":"enabled"},"secret_scanning_validity_checks":{"status":"disabled"}},"pushed_at":"2026-12-20T00:02:43Z","size":0}

$ gh api repos/deutche042-ctrl/droid-windows/branches --jq '.[] | {name, sha: .commit.sha, protected}'
{"name":"main","protected":false,"sha":"195ccdf332eaae1660448924f6544a5ea10b7a7b"}

$ gh api repos/deutche042-ctrl/droid-windows/contents --jq '.[] | {name, type, size}'
{"name":"README.md","size":73,"type":"file"}

$ gh api repos/deutche042-ctrl/droid-windows/branches/main/protection
{"message":"Branch not protected","documentation_url":"https://docs.github.com/rest/branches/branch-protection#get-branch-protection","status":"404"}
gh: Branch not protected (HTTP 404)

$ gh api repos/deutche042-ctrl/droid-windows/rulesets
[]
```

Conclusion: repository already exists (created `2026-12-20T00:02:41Z`), is public, non-empty (`README.md`), default branch `main` with unprotected branch, no rulesets. The authenticated account has full admin/push/maintain/triage/pull permissions. `protect`/security features enabled: Dependabot security updates, secret scanning, and secret scanning push protection (secrets must not be committed).

#### 4.3 Reference repo permissions/protection

```
$ gh api repos/deutche042-ctrl/droid-android11 --jq '{full_name,private,default_branch,permissions,archived,pushed_at,size}'
{"archived":false,"default_branch":"main","full_name":"deutche042-ctrl/droid-android11","permissions":{"admin":true,"maintain":true,"pull":true,"push":true,"triage":true},"private":false,"pushed_at":"2026-12-19T23:26:55Z","size":25483}

$ gh api repos/deutche042-ctrl/droid-android11/rulesets
[]

$ gh api repos/deutche042-ctrl/droid-android11/branches/main/protection
{"message":"Branch not protected","documentation_url":"https://docs.github.com/rest/branches/branch-protection#get-branch-protection","status":404}
gh: Branch not protected (HTTP 404)
```

No branch protection or rulesets block reading the reference repository or pushing to the new repository. No permission issue was observed.

#### 4.4 Workspace repository state (for context)

`<workspace>`:
```
$ git rev-parse HEAD
195ccdf332eaae1660448924f6544a5ea10b7a7b

$ git remote -v
origin	https://github.com/deutche042-ctrl/droid-windows.git (fetch)
origin	https://github.com/deutche042-ctrl/droid-windows.git (push)

$ git status --porcelain=v1 --untracked-files=all
?? docs/audit/github_bootstrap.md
```

Branch: `phase-0/repository-and-audit` tracking `origin/main` at `195ccdf`; `README.md` contains the 2-line repo description (`<workspace>/README.md:1-2`). `docs/audit/github_bootstrap.md` is the earlier untracked audit file documenting repository creation and `gh auth setup-git` (not re-run in this audit). This file (`docs/audit/starting_state.md`) is also untracked and uncommitted as of this audit.

### 5. Blockers, caveats, and checks not run

- **No blockers found.** Authentication works, target repository exists with admin permissions, `main` is unprotected, and no branch protection/ruleset prevents the workflow.
- **Not verified: actual push.** No write/fetch/push command was run against GitHub or the reference repository; push capability is inferred from `gh` token scopes (`repo`, `workflow`) and API `permissions` (`admin`, `push` true). `gh auth setup-git` was recorded previously in `docs/audit/github_bootstrap.md:57-60` but was not re-executed here.
- **Not fetched by design:** the reference repository local refs/tags were not updated. Remote tags `v0.12.0.11`, `v0.12.0.13`, and `v0.12.0.14` exist on GitHub but are not local tag refs; their commit SHAs are already in local history and match `64f4480`, `4054bea`, and `345d42c` respectively. Remote-tracking refs (`origin/main`, `fork/*`, `upstream/main`) were verified against `git ls-remote`; only `origin` was compared for branch list (`main` only).
- **Reference repo untouched:** only read-only commands were executed there. `.ccode/` and `__pycache__` directories were not inspected beyond `git status --ignored`; `.gitignore` excludes `__pycache__` (`.gitignore:11`) and `local.properties`/`keystore.properties` (`.gitignore:4-5`).
- **No builds, tests, installs, or application code** were run or created (Phase 0 only).
- **`rtk` wrapper output variance:** some commands were captured through the machine's `rtk` wrapper, which truncated long commit subjects to 80 columns in `--format` output and relabels remote branches under `remote-only` in `branch -vv`. Full subjects were obtained from `git log --stat --oneline`; authoritative local branch list was obtained from `git for-each-ref refs/heads`, which shows only `main`. `docs/audit/github_bootstrap.md` (workspace) corroborates the earlier repo creation state.

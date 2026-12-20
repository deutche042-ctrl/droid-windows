# GitHub Repository Protection — `deutche042-ctrl/droid-windows`

Status: inspected and configured on 2026-12-20; verified with the GitHub API (`GET /repos/deutche042-ctrl/droid-windows/branches/main/protection`). The owner account is `deutche042-ctrl`.

## 1. Actual configuration on `main` (GitHub-confirmed)

The `main` branch is protected with classic branch protection. The API returned:

| Setting | Actual state |
|---|---|
| Pull request required before merging | **Enabled** (`required_pull_request_reviews` present) |
| Required approving reviews | **0** — see §2 for why and the exact manual step to raise it |
| Dismiss stale pull request approvals | Enabled |
| Require review from Code Owners | Disabled |
| Require last push approval | Disabled |
| Required status checks (strict/up-to-date) | **Enabled**, contexts: `Repository checks (Phase 0 baseline)`, `Detect Windows app sources` |
| Enforce for administrators | **Enabled** (`enforce_admins: true`) |
| Force pushes | **Blocked** (`allow_force_pushes: false`) |
| Branch deletion | **Blocked** (`allow_deletions: false`) |
| Required conversation resolution | Enabled |
| Linear history / lock branch / block creations | Not enabled |
| Rulesets | None (classic branch protection used) |

The configuration was applied via `PUT /repos/deutche042-ctrl/droid-windows/branches/main/protection` and confirmed by the GET above. This document does not claim any setting beyond those returned by the API.

## 2. Required review setting and the sole-owner limitation

GitHub does not allow a pull request author to approve their own PR. The repository currently has one owner (`deutche042-ctrl`) and no second reviewer account, so setting `required_approving_review_count: 1` today would prevent the owner from merging even an approved PR. The protection therefore requires a PR and required CI checks with `enforce_admins: true`, while the owner's explicit approval remains a mandatory project rule and automated agents must never merge or bypass it.

**Exact manual steps to require a human approving review (recommended once a second collaborator exists):**

1. Invite a trusted reviewer to the repository with at least write access (GitHub → Settings → Collaborators and teams → Add people). They must be able to approve PRs.
2. Open GitHub → Settings → Branches → branch protection rule for `main` → edit.
3. Under "Protect matching branches", check **Require approvals** and set **Required number of approvals before merging to 1** (or more); keep "Require a pull request before merging" and the required status checks enabled.
4. Save the rule and re-check via `gh api repos/deutche042-ctrl/droid-windows/branches/main/protection` that `required_approving_review_count` is `1`.

Equivalent API call after the reviewer account exists:

```text
PUT /repos/deutche042-ctrl/droid-windows/branches/main/protection
with required_pull_request_reviews.required_approving_review_count = 1
```

Do not claim that required approving reviews are enabled until the API/UI confirms the new value.

## 3. Required status checks

The required contexts are the two always-run Phase 0 jobs in `.github/workflows/ci.yml`:

- `Repository checks (Phase 0 baseline)`
- `Detect Windows app sources`

Application jobs (`frontend`, `rust`, `security`, `dependency_review`, `build_windows_x64`) are conditionally skipped in Phase 0 and are not listed as required yet. When app code lands in Phase 2+, add the names of the mandatory app jobs to required status checks in the same PR that activates them (or before they become mandatory), and verify the names match the check runs. A skipped job is not counted as a passed job in reports.

## 4. Agent and automation rules

- Feature branches and pull requests only; never push implementation commits directly to `main`; never force-push or delete `main`.
- Automated agents never merge, never enable auto-merge, and never claim that user approval was given. The repository owner/user performs or explicitly approves every merge.
- The enabled `enforce_admins` and no-force/no-delete rules apply to the owner account too; they can be changed only intentionally by the owner through GitHub settings.
- CodeRabbit is configured with auto-approvals disabled; a CodeRabbit comment or check is not user approval.
- Branch protection does not replace security review: secrets, credentials, personal data, private screenshots, and local configuration must never be committed (`WINDOWS_ARCHITECTURE.md` §14; `.coderabbit/instructions/security-permissions.md`).

## 5. Verification commands

```text
gh api repos/deutche042-ctrl/droid-windows/branches/main/protection
gh pr view 1 --repo deutche042-ctrl/droid-windows --json state,mergeable,statusCheckRollup
```

Record the result in the PR/acceptance report; do not assume protection from configuration files in the repository alone.

# Dependency updates

## Update ownership

The free Mend-hosted Renovate app owns ordinary version proposals through
`.github/renovate.json`. Updates are proposed directly as pull requests.
Dependabot ordinary version-update limits are zero; GitHub remains the security
fix owner. The dashboard Issue and pre-PR checkbox approvals are disabled.
Every proposal, including major updates, requires review before local adoption;
creating a PR grants no permission to merge or execute its proposed code.

Hosted job `b01a8186-f449-4e1f-820c-438fee77b483` completed on 2026-11-01 with
root npm dependencies, Android dependencies, Gradle Wrapper and both hand-owned
Swift manifests detected. The initial job exposed a lockfile exclusion error;
the corrected npm exclusion matches nested manifests without matching the root
manifest or `package-lock.json`. Local extraction alone was not activation proof.
Native major updates require the linked host migration and applicable build checks before adoption.

To roll back, disable Renovate and restore the Dependabot ordinary limits in the
same change: npm 10, Gradle 5, each Swift root 3.
Do not close existing PRs automatically when changing updater ownership.

Keep GitHub's dependency graph, Dependabot alerts and security updates enabled.
Renovate vulnerability fix PRs are disabled to avoid a second security-fix owner.
Native inventories, Trivy and vendor checks keep their existing responsibilities.

## Update policy

- No additional proposal schedule is imposed. `prHourlyLimit: 0` and
  `prConcurrentLimit: 0` remove the default two-new-PRs-per-hour and ten-open-PR
  limits so eligible updates discovered in a run can be proposed together for
  batch review and local adoption. The unset `branchConcurrentLimit` inherits
  `prConcurrentLimit`, so it does not retain a separate ten-branch limit.
  This does not synchronize upstream releases or seven-day maturity dates,
  guarantee that a hosted run finishes every proposal, or combine all updates
  into one PR. Local validation is not evidence of hosted proposal creation.
- npm proposals follow the existing seven-day installation release-age policy.
  The age is the routine default, not a reason to split a batch: a security fix
  for an open alert that is only days short of the window is adopted in the batch
  being handled as a named exception, recording its actual age and any package it
  adds, rather than left for the next batch.
  Electron retains its latest-stable exception without this delay. Gradle and
  Swift do not inherit an npm-specific waiting period.
- No update is automatically merged. Major and database/runtime changes require
  explicit review; a PR is an untrusted proposal, not permission to execute it.
- Capacitor packages share a group; plugins must satisfy peer compatibility, and
  do not all need identical version numbers. CodeMirror/Lezer share an editor
  group. Both hand-owned SwiftProtobuf declarations share a native runtime group.
- Managers discover tracked first-party manifests, including nested desktop npm
  packages and Gradle maintenance scripts. Generated plugin manifests remain
  excluded; a first-party nested package is not a third-party plugin manifest.
  GitHub Actions version updates remain outside this configuration.

Creating proposals and triggering CI are separate events. The current repository
workflows have no `pull_request` or `pull_request_target` trigger. Development
quality runs on its existing schedule or manual dispatch; active remote checks
are dispatched separately. Release-branch and release-manifest push workflows
retain their existing branch/path filters. A Renovate PR does not automatically
run full quality checks; local adoption still requires the applicable validation.

## Capacitor and native ownership

Do not update these generated files independently:

- `ios/App/CapApp-SPM/Package.swift`
- `android/capacitor.settings.gradle`
- `android/app/capacitor.build.gradle`
- Package manifests inside `node_modules/`

Capacitor and plugin releases enter through npm. After reviewing an update, use
the existing companion build and native sync entries. Do not add a workflow that
executes arbitrary PR code and pushes generated changes with privileged tokens.
Follow the official migration guide for major host/toolchain changes.

Renovate can update Swift lock pins by package URL. Review both the host lock and
the Xcode app lock. Updated pins do not prove the complete graph resolves: use
native resolution to regenerate missing selections where necessary, then run the
existing strict App/host graph checks and applicable native tests. Preserve the
ownership and verification rules in `native-dependency-updates.md`.

## Hosted activation

Install the official Renovate GitHub App for `campfirium/foliole` only. Its code,
PR, issue, status and workflow permissions are listed by GitHub before approval.
This grants a third party repository access and must be approved by the account
owner. The Community Cloud offering is free; do not subscribe to an enterprise
plan or configure self-hosted infrastructure for this repository.

Record the first hosted job and its candidate inventory before switching updater
ownership. Local schema validation and extraction are preparation evidence only.
The retired dashboard Issue #185 is not a user support request.

## Local adoption

The Foliole Desktop monitor leaves verified bot proposals in GitHub for the next
centralized check (`deferDependencyPrs: true` in its personal PR declaration).
Independent PRs retain their review route. The separate Dependabot alert monitor
only pages for high or critical runtime alerts (`urgentRuntimeOnly: true`). Confirm
affected shipped versions and urgency before handling an alert ahead of check.
Review [durable security maintenance](security-owner.md#centralized-check-ownership)
in the same pre-freeze batch, including findings and failed or unknown coverage.

At the start of a new centralized check, before freezing the candidate, list
all open PRs with `gh pr list --repo campfirium/foliole --state open --limit 1000
--json number,title,author,baseRefName,headRefOid,isDraft,url`. Use that inventory
as the batch boundary. Review non-draft proposals targeting `dev` from exactly
`app/dependabot` or `app/renovate` using the dependency review workflow. List
other PRs separately for independent review. Recheck existing deferrals, reuse
recorded implementations where the current proposal is covered, and defer only
groups that meet the deferral bar below. Report inventory failures as
unknown and continue the authorized QA scope. Later arrivals go to the next
check. An explicitly requested standalone dependency batch uses the same
inventory and local workflow.

For centralized check preparation or an authorized standalone batch, one agent reviews
the current proposals from both verified bots and implements eligible updates on
the direct local `dev` checkout. An explicit review-only or single-PR instruction
takes precedence. A proposal for another base stays read-only. Inspect the full
diff, current head, release evidence and compatibility before executing code;
bot identity does not make its changes safe to run.

A proposal only signals that an update exists; its version can lag the registry.
For each package, query the official registry at implementation time and target
the highest compatible version that satisfies the maturity policy, even when the
proposal names an older one.

Choose upgrade targets, then group related dependencies and combine compatible
routine updates. A group can contain multiple packages and PRs. Shared manifests,
lockfiles and generated outputs have one writer; that protection does not impose
a one-package limit. Keep ordinary groups in one task, splitting only an
independently scoped migration when warranted. Development uses local dev without
a feature branch or worktree; active remote QA uses the registered check workspace.
Do not merge or check out the bot's branch.

Run focused behavior checks and necessary builds per group, then share applicable
checks for the final combination. Builds alone do not prove runtime or data
behavior. After local checks and scoped commits, record the pending-QA handoff
below. The centralized check owner then freezes its candidate. A standalone
batch finishes here. Do not start a check workspace, remote run
or another chat solely to close its PR. Use normal scheduled dev delivery unless
a manual push is separately authorized; an explicit QA request can start a batch.
On later dependency batches, recognize implementations already present in dev
instead of repeating installs or commits because the PR is still open.

The next centralized check task reads pending entries at batch start and owns
validation and PR closure for updates contained in its frozen candidate and
covered by its checks. The original dependency task need not return. Active QA
and repairs use the registered workspace on `review`: workspace operations use
`quality:qa:workspace` from dev, while `quality:remote` runs from the clean QA
checkout. Its owner handles preflight, hosted checks, repairs, integration and
workspace release. Scheduled dev and release workflows retain their own lanes.

Follow affected host rules without turning ordinary updates into full release
acceptance. A blocked group does not hold unrelated eligible updates. The QA owner
closes each eligible PR after required checks for the containing candidate, dev
integration and remote dev containment, including repairs. Re-read author, base
and head; review any changed proposal and confirm it is still covered. Comment
with the superseding commit and passing QA evidence, verify closure, and complete
source branch cleanup before removing the pending row. Failed, uncovered or
undelivered rows retain evidence and the next action under the QA owner;
workspace release does not discard closure work.
After the actual dev combination passes integration validation, the active QA
owner pushes the validated dev tip and verifies remote containment before PR
closure. Scheduled Dev Quality follows its own schedule. Do not use PR count
to determine install, test, commit or task count.

### Source branch cleanup

The owner who closes an adopted or declined bot proposal also owns source branch
cleanup. Apply the same check when the bot has already closed the proposal.
After confirming closure, delete an eligible same-repository `renovate/*` or
`dependabot/*` source branch only if its current remote tip matches the
reviewed PR head and no open PR uses it as a source or target. Use an exact-SHA
lease for the deletion, then verify the remote ref is absent. A ref already
absent completes cleanup. A moved or reused ref needs a fresh review. Leave it
in place and record the reason and next action if it is still in use, out of
scope, or the deletion fails. The pending row or deferral record retains any
cleanup still owed by its owner.

`npm run deps:close -- --comment-file <file> <number>:<reviewed head>...` does
the closure, the leased deletion and both verifications for several proposals
and reports each one; a refused one stays open for review.

## Pending centralized QA

Held back: #447 (jsdom 31.3.0, reviewed head `33ac27d3d`). That release renames
the generated binding helper that Vitest 5.1.2, the latest version, uses to read
the bytes of a jsdom Blob, so `URL.createObjectURL` throws in every jsdom test.
Keep 31.2.0 and leave the proposal open until a Vitest release supports it.

Open outside the batches: #472 (TypeScript 7) stays deferred as recorded below, #416
stays under task T1032, #379 under task S1037, and #471 (Mermaid 13, a rewrite
that moves formulas, the hand-drawn look and icons into separate plugins) under
task S1107.

Open for the next batch: #488 (chardet). Version 2.2.1, reviewed at
`6d1f4913735de00a53ac28013fe203a896e62935`, is adopted and validated below. The
bot then moved the proposal to 2.2.2 (head `ce5cb695d8f30d3a9a334e84ac51913ac6b07ece`),
which detects UTF-16 without a byte order mark. Review that version once it is
seven days old.

Completed batches follow.

### Completed January 1 centralized batch

Commit `a71079040` adopts thirteen Renovate proposals on campfirium/foliole dev;
`d29183fad` moves semver to 6.3.2 under the builder's `@electron/get` and 5.7.3
under `tiny-async-pool`. [Full quality](https://github.com/campfirium/foliole/actions/runs/53082973195)
including dependency hardening and both mobile builds passed on `a71079040`.
Verified `dd605aae2` on dev. GitHub marked alerts #130 and #131 fixed. Twelve
proposals were closed without merging and their source branches were deleted.
#488 stays open for a later version, as recorded above.

- #499 `a35b8b3dd760531c21995fc17f6e199c99b21e28` typescript-eslint 8.77.0
- #497 `93f9f1ec80e697fecded58869b415a962f8f6d19` lucide-react 1.96.0
- #496 `ac3109ea8283c226b25ce139b7ca81e1b3dcfc7d` knip 6.58.0
- #495 `7631f29778860f4a8a3c0115815752d0ecfae5db` @vitejs/plugin-react 6.4.0
- #494 `40fd3452eb247b86e11e1e59b39bc0ba576e5d5f` zustand 5.1.1
- #493 `8dc9296428ac2644988a8f8f1ff705cfb4ac01dc` vite 8.4.6
- #491 `8ca8b8124dd2067fcb6a1b67583e408e3a8b157b` liquidjs 10.31.1
- #490 `eec0a3d58371fc08af3f185c2e1dd4f08375d339` globals 17.15.1
- #489 `548f9d774c6455d6cf91fea9e4521b4db74f54b9` electron 45.8.3
- #485 `1e0fd993786cd3db546d0517089f6e90cf050ab5` @electron/osx-sign 2.7.3
- #484 `e86a555f573cd5f31e25aa88901d923e0b29d88c` @codemirror/view 6.44.5
- #483 `05caf73f554ed673c2e50c4c1b148345c5d6eead` Capacitor 8.7.2 and @capacitor/app 8.1.3
- #488 `6d1f4913735de00a53ac28013fe203a896e62935` chardet 2.2.1 (proposal still open)

### Completed January 1 security batch

Security commit `db9fde3fa` supersedes three Renovate proposals on
campfirium/foliole dev. The proposed versions still left affected packages.
Local dependency resolution, runtime audit, installer cleanup, ASAR, universal
merge and lint passed. [Full quality](https://github.com/campfirium/foliole/actions/runs/53057063717)
including dependency hardening passed on `b732a79a1`. Verified `483cffb99` on dev.
GitHub marked alerts #135 through #142 fixed. All three proposals were closed
without merging and their source branches were deleted. Versions below are
the adopted replacements.

- #500 `1cafef7a8aa6eb17e45cf26905cc0dd555bf6a84` glob 15.0.14
- #498 `02fb776120302d9eddefd1db63e3e507084698cf` tar 8.2.3
- #492 `721404e7e03de526c5fb4319c63d61e65a3a8c48` minimatch 11.0.26

### Completed December 31 batch

Renovate #475 (head `e1688fdee`) was superseded by `8ee24967f` after local lint
and npm ls. Full QA [52982640272](https://github.com/campfirium/foliole/actions/runs/52982640272)
including dependency hardening passed on `6d39adf29`. Verified `efa4aa914` on dev,
closed the proposal and deleted its source branch.

### Completed December 26 batch

Full quality run 51958943306, including dependency hardening and the Android build,
passed on `9ead573c6`. The validated dev tip `cc83cdd63` is on remote `dev`; the
proposals are closed without merging and their source branches are deleted.

| Closed PR | Local adoption |
| --- | --- |
| #474, #470, #469, #468, #467, #458, #457, #456, #455, #454, #453, #452, #446, #444, #443, #438, #437, #436 | @capacitor/local-notifications 8.3.2, @radix-ui/react-dialog 1.3.6, react-dropdown-menu 2.3.1, react-tooltip 1.5.1, playwright and @playwright/test 1.66.1, @noble/hashes 2.5.1, @electron/get 5.1.1, glob 15.0.9 overrides, typescript-eslint 8.76.0, knip 6.56.2, @tanstack/react-virtual 3.15.4, vite 8.4.4, prettier 3.10.3, @types/react 19.3.4, minimatch 11.0.19 override, tar 8.1.10 override, opentype.js 2.0.2, lucide-react 1.94.0, protobuf 4.37.1, eslint-plugin-import-x 4.20.3 |

### Completed December 19 pre-release batch

Full quality run 50476245422, including dependency hardening, passed on
`778ff1a2d`. The validated dev tip `cdb3ee9a4` is on remote `dev`; the
proposals are closed without merging and their source branches are deleted.

| Closed PR | Local adoption |
| --- | --- |
| #428, #429, #430, #431, #432, #433, #434 | `57627e368`: @codemirror/view 6.44.3, @types/node 26.6.12, opentype.js 2.0.1, jsdom 31.2.0, playwright and @playwright/test 1.66.0, postcss 8.5.35, eslint 10.17.0 |

#416 stays open under task T1032 and #379 under task S1037. #436, #437 and #438
arrived after the candidate was frozen and wait for the next batch.

### Completed December 18 centralized batch

Full quality run 50339094073, including dependency hardening, passed. The
validated dev tip `0cc3e32b7` is on remote `dev`; the proposals are closed
without merging and their source branches are deleted. Alert #132 (semver) is
reported fixed by GitHub.

| Closed PR | Local adoption |
| --- | --- |
| #267, #421, #415, #411, #401, #396, #423, #422 | `3f28332c5`: electron 45.8.2, react-virtual 3.14.34, lucide-react 1.90.0, tar 8.1.7, knip 6.55.0, eslint-plugin-import-x 4.20.0, swift-protobuf 1.44.0, coordinatorlayout 1.4.0 |

### Completed December 17 centralized batch

Full quality run 50313081838 passed; closed with the delivery above.

| Closed PR | Local adoption |
| --- | --- |
| #418, #417, #414, #413, #412, #410, #409, #408 | `cbde5f43e` (versions of the same batch that #415, #411, #401 and #396 later superseded) |

#416 (sqlcipher-android 4.22.0) is not adopted and stays open: it needs the
pinned DBPAGE JNI rebuild and checksum update in
`scripts/build/mobile-sqlcipher-pins.json` (task T1032). #379 (Capacitor 9) stays
deferred as recorded below.

### Completed December 11 centralized batch

The December 11 npm, Gradle and Swift batch (`08f1bf343`: knip 6.51.0, glob
15.0.0 overrides for `@electron/asar` and `@capacitor/cli`, Gradle 9.9.4,
protobuf `protoc` and `protobuf-javalite` 4.37.0, and `apple/swift-protobuf`
1.43.0) passed
[full run 48737176876, attempt 2](https://github.com/campfirium/foliole/actions/runs/48737176876)
with dependency hardening at `2033bd3c0` (also including `58c7a2e9b` and QA
repairs `ed778a67f`, `18bc874a5`, `f64c824d2`, `95fa0aea4`, `2033bd3c0`).
Integration `b0210b232` reached `origin/dev`, `origin/preview` advanced to
`2033bd3c0`, and the QA workspace was released. #357, #380, #385, #392 and #393
were closed after verifying their heads; `renovate/gradle-9.x`,
`renovate/protobuf-monorepo` and `renovate/glob-15.x` were deleted under
exact-SHA leases, and `renovate/knip-6.x` and `renovate/swift-protobuf` were
already absent on remote. #379 (Capacitor 9) remains open and deferred.

### Completed December 10 centralized batch

The December 10 npm batch (`3fe7a150f`: Electron 45.7.0, react-virtual 3.14.32,
lucide-react 1.87.0, Lezer Markdown 1.8.3, glob 14.0.7, tailwind-merge 3.7.3,
LiquidJS 10.31.0, Mermaid 12.4.1, Playwright 1.65.2, globals 17.15.0, knip
6.50.0, css-what 8.1.0, Vite React plugin 6.3.1, Prettier 3.10.2, Vite 8.4.1,
and development `tar` 7.5.24 for alert #98) passed
[full run 48600830133](https://github.com/campfirium/foliole/actions/runs/48600830133)
with dependency hardening at `6a45c50ee`. Integration `db1fcbfd4` reached
`origin/dev`, `origin/preview` advanced to `6a45c50ee`, and the QA workspace was
released. #267, #377, #378, #382, #384, #388, #389 and #390 were already closed
by the bot with source refs absent; #370, #371, #375, #376, #383 and #391 were
closed after verifying their heads and their source branches were deleted under
exact-SHA leases. #385 moved to knip 6.51.0 and entered the December 11 batch.

### Completed December 6 centralized batch

The batch recorded in `c6f468b20` (SQLCipher 4.21.0, #347), `bda754421`
(Kotlin Gradle plugin 2.5.0, #358), `1b3239bd4` (lucide-react 1.83.0, emnapi
2.0.0-beta.5, `@codemirror/view` 6.44.2, `lang-markdown` 6.5.3, autoprefixer
10.7.1, postcss 8.5.34, eslint 10.16.0, knip 6.49.0, mermaid 12.4.0 and vite
8.4.0) and `71b24ec49` (`minimatch` 11.0.10 for alert #123, adopted at 5 days
of age as a named security exception that adds `@isaacs/nonrecursive-glob-match`
1.1.0) passed [full run 47607758290](https://github.com/campfirium/foliole/actions/runs/47607758290)
with dependency hardening. Its only failure was a timing race in
`scripts/resource-gate.test.mjs`; the test-only repair `4b4355f8f` passed three
local repeats and was recorded as a local repair. A parity-list repair
(`8bdad9067`) followed the Dive menu move. Integration `b8b596f16` reached
remote `dev`, `preview` advanced to `4b4355f8f` and the QA workspace was released.
Alert #123 is closed; only the `tar` alerts remain. #347, #350, #351, #358, #364,
#365 and #366 were closed by the bot; #348, #356, #367, #368 and #369 were closed
with their source branches deleted under exact-SHA leases. Not proven locally and
left to the hosted run: the Kotlin release bundle and the Gradle buildscript
security test. The SQLCipher overwrite upgrade on phones remains a separate device
trial. 
November 25 pre-release batch: all three heads are verified `app/renovate`
proposals against `dev`, adopted together in `d72e5ed7f`. Local checks passed:
`npm ls --all`, production audit (zero vulnerabilities), desktop and Android
type checks, desktop and companion web builds, targeted lint, and 47 of 49
tests for matcher, installer, toolchain, lint routing and icon catalog behavior.
The two failures are both cases of
`scripts/security/minimatch-security.test.mjs`: the pathological `**/..`
pattern now raises `RangeError` instead of returning a bounded set. Installed
11.0.8 raises the same error, so 11.0.9 does not introduce it. The central QA
owner must decide whether the thrown limit satisfies the bounded-expansion
contract and repair the test or the dependency before closing #308.
[Full run 45962275259](https://github.com/campfirium/foliole/actions/runs/45962275259)
passed with dependency hardening for the candidate containing `d72e5ed7f`, which
reached remote `dev` and `preview`. #309 is closed and its source ref deleted;
#308 was already closed by the bot and its source ref is absent. #310 stays
pending because its head moved to a newer lucide-react after review.

TypeScript 7 (#193) remains deferred; see the deferral table below.

### Completed v0.8.7 iOS release verification

Fastlane `addressable` 2.10.0 (`51aac47ce`) was installed from the locked
Ruby bundle, and the pinned signing contract passed before the temporary signing
credentials were installed in the [iPhone signing and upload job](https://github.com/campfirium/foliole/actions/runs/47527071374/job/145708922599).
T7 completed successfully and the same iPhone build reached external TestFlight.
Dependabot alerts #99–112 were already closed after adoption on `dev`.

### Completed December 5 centralized batch

The batch recorded in `8bb19d41a` (cross-spawn 7.1.2), `63c7b6166` (Electron
45.6.1, lucide-react 1.80.0, Capacitor 8.6.3, emnapi 2.0.0-beta.4, FSRS binding
0.6.3, `@types/node` 26.6.11, `@types/react` 19.3.3, Vitest 5.1.2 and the editor
group) and `06c36dba3` (SwiftProtobuf 1.42.1) passed
[full run 47522881700](https://github.com/campfirium/foliole/actions/runs/47522881700)
with dependency hardening at `10d444b41`. Integration `8543b2ba9` reached remote
`dev`, `preview` advanced to `10d444b41` and the QA workspace was released.
Alert #88 is no longer open. #267, #349, #352, #353, #354, #355 and #357 were
closed by the bot with their source refs absent. #341 was closed and its source
branch deleted with an exact-SHA lease. #348 (lucide-react 1.83.0), #350 and #351
(emnapi 2.0.0-beta.5) and #356 (`@codemirror/view` 6.44.2) moved to targets newer
than the adopted ones and stay open for the next batch.

### Completed December 2 post-release QA

The local adoption in `1ffb84e9a` updated `@electron/asar` to 4.3.4,
`@types/node` to 26.6.7, and `@types/react` to 19.3.1. Shared and Android
type checks, archive packing and universal merge fixtures passed locally.
[Full run 46824207131](https://github.com/campfirium/foliole/actions/runs/46824207131)
passed including dependency hardening at `28df809b6`. Integration
`0f1ffdb02` reached remote `dev`, `preview` advanced to `28df809b6`,
and the QA workspace was released. #342, #343 and #344 were closed
after confirming their reviewed heads. Their source branches are absent.

### Completed December 2 centralized batch

lucide-react 1.79.0 and typescript-eslint 8.74.0 (`0140b9774`) passed
[full run 46679756135](https://github.com/campfirium/foliole/actions/runs/46679756135)
with dependency hardening at `4d7ecfab8`. Integration `644f55237` reached remote
`dev`, `preview` advanced to `4d7ecfab8` and the QA workspace was released. #310
was closed and its source branch deleted with an exact-SHA lease; #338 was already
closed by the bot with its source ref absent.

### Completed November 30 centralized batch

The batch recorded in `5afc16a8b` (shared packages, Electron 45.5.0, npm
12.2.3) and `bbe9ffcc1` (Android Gradle Plugin 9.5.3, Gradle 9.9.3) passed
[full run 46444672746, attempt 5](https://github.com/campfirium/foliole/actions/runs/46444672746)
with dependency hardening at `045c3041b`. Local checks before the candidate
froze: a clean install, native Electron rebuild and health, desktop and
companion builds, focused tests, Knip, the production audit and a JDK 21 debug
APK with a verified Gradle distribution. Integration `e66a9a007` reached remote
`dev`, `preview` advanced to `045c3041b` and the QA workspace was released.
#267, #316, #322, #324, #326, #332 and #336 were closed by the bot with their
source refs absent. #321, #323, #325, #327, #334 and #335 still proposed the
adopted versions after bot rebases, were closed, and their source branches
deleted with exact-SHA leases. #310 stays pending because it moved from the
adopted lucide-react 1.77.0 to 1.78.0.

### Completed November 23 centralized batch

[PR #304](https://github.com/campfirium/foliole/pull/304) proposed React-PDF
11.1.0 from verified Renovate head `73774ff5`. Commit `c7130f5bf` adopted it
with matching direct PDF.js 6.5.438, resolving the #222 and #191 deferrals.
Local coverage included the PDF worker, text extraction, Readwise matching,
the viewer and Electron canvas. Dependency hardening passed in
[full review run 45162196990](https://github.com/campfirium/foliole/actions/runs/45162196990/attempts/3).
Both iOS jobs passed after targeted reruns. The remaining desktop navigation
assertion failed on Ubuntu and Windows. The test-only fix `35dd39577` was
accepted through local repair with three passing Electron test runs.
Integration at `07ce2ddbd` passed 16 affected tests and reached remote
`dev`. The QA workspace was released, `preview` advanced to `35dd39577`,
and PR #304 is closed with its source ref absent.

### Completed November 22 centralized batch

The six November 22 Renovate proposals (#297 Android Gradle plugin 9.5.2,
#298 postcss 8.5.33, #299 Playwright 1.65.1, #300 ESLint 10.15.0, #302
lucide-react 1.73.0, #303 better-sqlite3 13.2.0) were reviewed from verified
`app/renovate` heads and adopted locally in `78e5810fe`. Full review runs
44996949474 and 45000584817 found no dependency regression; their failures were
stale test fakes and assertions, unregistered tests and Java helpers, Windows
cleanup of open test databases, and one product repair that adds missing node
import fingerprint columns before the phone fingerprint index. The last
test-only repair was recorded as a local repair against 45000584817. Remote dev
and `preview` contain the validated tip `a6c68f16f`; the six PRs were closed and
their source branches deleted with exact-SHA leases.

### Completed November 21 centralized batch

The six November 20 deferrals were reviewed from verified `app/renovate` heads
and adopted locally in `cfdb90631`, including the iOS Capacitor Swift package
pin for 8.6.2. The candidate needed three test-only repairs: jsdom 31 resolves
`var()` in computed styles and shortens `translate(x, 0px)`, a split topic
spec exceeded the function length limit, and Java script tests treated the JVM
`Picked up JAVA_TOOL_OPTIONS` notice as a failure.
[Full quality run 44876737103](https://github.com/campfirium/foliole/actions/runs/44876737103)
passed on `ef60f453e` with all 59 jobs successful, including dependency
hardening and the Android and iOS native builds. The integrated `b286a59d0`
passed 34 affected test files and reached origin/dev, `preview` advanced to
`ef60f453e`, and the QA workspace was released. Renovate closed all six
proposals after delivery and their source refs are absent.

The November 20 Electron, SQLite and web tooling batch (`10760453d`) and the
Android Gradle 9.9.2 Wrapper patch (`9fdb07034`) were already contained in the
earlier full-tested `preview` tip `6453cc073` and in this candidate. Their
proposals (#267, #280, #282, #283, #285, #288) are closed with source refs
absent. Gradle coverage gaps and upstream alert states remain with their own
security review.

| Proposal | Reviewed head | Target |
| --- | --- | --- |
| [#293](https://github.com/campfirium/foliole/pull/293) | `d611ddeeaa888ada1bc4ee2d4bb7f6955ffadae1` | @electron/asar 4.3.2 |
| [#292](https://github.com/campfirium/foliole/pull/292) | `2129c3ee177e7bc95e38d8ce44b30ede8d5c70ed` | Capacitor 8.6.2 with the iOS Swift package pin |
| [#287](https://github.com/campfirium/foliole/pull/287) | `c86992db3abbc75bb4f713448c815b54cabb64e6` | glob 14.0.6 in the asar and Capacitor overrides |
| [#286](https://github.com/campfirium/foliole/pull/286) | `890678fbf6ce7f04cc38ecf237aab236a7613d8c` | Prettier 3.10.1 |
| [#279](https://github.com/campfirium/foliole/pull/279) | `dd6655ad829bc5631f9662493fec97015079bb5e` | FSRS WASM binding 0.6.1 |
| [#242](https://github.com/campfirium/foliole/pull/242) | `d4cedee6980fc603b7fee94e83e9163bd9452320` | jsdom 31.0.1 |

### November 12 Node.js security assessment

Foliole 0.8.1 ships Electron 45.2.3 with Node.js 24.22.2. Electron 45.3.0
still embeds 24.22.2. Desktop LAN sync serves cleartext HTTP/1, and the
WebDAV HTTPS client uses default certificate trust. The reviewed sync paths
do not use Node HTTP/2 or TLS server hooks, or switch CA policies on a
shared HTTPS agent. This does not clear the bundled parser and other Node
components included in the upstream security release.

Recheck the official Electron stable notes in the next dependency batch.
Adopt the stable build that includes Node 24.22.3 or the equivalent
backports. The standalone Node 26.13.1 patch applies separately to the
development and CI toolchain.

[Node security release](https://github.com/nodejs/node/releases/tag/v24.22.3)
and [Electron runtime table](https://releases.electronjs.org/release?channel=stable).

### Completed November 18 Electron and web tooling batch

All proposals target `campfirium/foliole:dev` and were reviewed from verified
`app/renovate` heads. Local adoption `986c78a7f` passed a clean npm install,
the fast gate, Electron native module rebuild, real SQLite import and sync
tests, icon settings and mobile outline tests, and the desktop Vite build.
[Full quality run 44114942674, attempt 2](https://github.com/campfirium/foliole/actions/runs/44114942674/attempts/2)
passed on `509f6cdac`, including dependency hardening. All 1,318 desktop
source file executions passed without timeouts. The first candidate failed the
desktop layering contract. The repair passed, and the final attempt completed
the two iOS jobs that had been canceled before a runner was assigned.
The integrated `15a59bbe5` tree matched the verified candidate and passed six
targeted tests. It reached origin/dev, the QA workspace was released, and
all six proposals were confirmed closed with their source refs absent.

| Proposal | Reviewed head | Target |
| --- | --- | --- |
| [#267](https://github.com/campfirium/foliole/pull/267) | `ef50e7504b00acaca27dbba3ba0d68570edc1732` | Electron 45.3.3 |
| [#268](https://github.com/campfirium/foliole/pull/268) | `6b5a7fee9faccc6eccacbe5be07dd79c071dec28` | eslint-plugin-import-x 4.18.1 |
| [#269](https://github.com/campfirium/foliole/pull/269) | `0eb45e97bae11879def2d4eec0142d0423822eb7` | @vitejs/plugin-react 6.3.0 |
| [#271](https://github.com/campfirium/foliole/pull/271) | `d145db7233b19b44d628f255b80aa7fd193cef73` | Vite 8.3.7 |
| [#277](https://github.com/campfirium/foliole/pull/277) | `c253ac6b1047372f4d77738add55309e0b00cb96` | typescript-eslint 8.72.2 |
| [#278](https://github.com/campfirium/foliole/pull/278) | `d7a26e28b8a5bbbbf566edda7f4795915a77c573` | lucide-react 1.71.0 |

### Completed November 16 centralized batch

[Full quality run 43737670564](https://github.com/campfirium/foliole/actions/runs/43737670564)
passed on `4d91320c3`, including dependency hardening. All 1,312 desktop source
file executions passed without timeouts. After integration, `8c1f031ea` passed
local fast checks, Companion type checking, and 58 targeted tests. It reached
origin/dev, the QA workspace was released, and both proposals below are closed
with source branches absent.

The proposals target `campfirium/foliole:dev`. Local implementation `f16f8b1a6`
passed EPUB, Readwise and SuperMemo parsing checks, the enabled SuperMemo SQLite
import regression and the Knip dependency scan. npm resolved both target
versions, and the production audit reported zero findings. The audit does not
enumerate the parse5 issues described in its upstream release notes.

| Proposal | Verified author / reviewed head | Local target |
| --- | --- | --- | --- |
| [#259](https://github.com/campfirium/foliole/pull/259) | `app/renovate` / `568aa8c1c2558916e12d65039805c24c4b29c443` | parse5 8.1.1 |
| [#255](https://github.com/campfirium/foliole/pull/255) | `app/renovate` / `a2a208e551e01e6f9bf87e496ee7505423476f06` | Knip 6.44.2 |


### Completed November 14 centralized batch

[Full quality run 43617786456](https://github.com/campfirium/foliole/actions/runs/43617786456)
passed dependency hardening and all 16 required stages on `6e1536a5c`.
The integrated tree passed local fast checks and 58 targeted regressions, then
reached remote dev at `2bf3878e0`. Desktop execution reports contained 1,308
successful file executions and no timeouts.

The adopted November 14 updates are in `2ccec03eb`. PRs #200, #236, #237,
and #244–#249 are closed and their source refs are absent. Vite #240 was
already in `ee27eb9aa`; it is also closed and its source ref is absent.
Earlier verified updates in `18e991ba7`, `737910d5c`, and `ee27eb9aa`
covered #235, #233, #238, and #239. Those proposals were already closed and
their source refs are absent.

### Completed November 10 npm batch

The November 10 npm batch was implemented in `c6525a361`. Local validation passed
65 tests covering HTML paste, Mermaid rendering, review scheduling and Windows
installer matching. Desktop and companion web builds passed. The production npm
audit reported zero vulnerabilities.

[Full QA 42924886618](https://github.com/campfirium/foliole/actions/runs/42924886618)
passed for `5004b5eea`, including dependency hardening. The integrated dev
commit `14727bd25` passed 149 local tests and was verified on origin/dev.
The QA workspace was released and all nine reviewed proposals below were
verified closed.

| Proposal | Verified author / reviewed head | Local target |
| --- | --- | --- |
| [#220](https://github.com/campfirium/foliole/pull/220) | `app/renovate` / `cd839d7dc0c42ba14e8ad359735b2f02156f9976` | parse5 8.1.0 |
| [#221](https://github.com/campfirium/foliole/pull/221) | `app/renovate` / `b853e76511d1647fc32c966477d15fde673f1eff` | minimatch 11.0.4 |
| [#223](https://github.com/campfirium/foliole/pull/223) | `app/renovate` / `8a864cf32ad6b17e4d622f9bc2d7a5431e55284e` | @emnapi/core 2.0.0-beta.3 in the existing WASM runtime override |
| [#224](https://github.com/campfirium/foliole/pull/224) | `app/renovate` / `5bf7f48ce3bccbe79395b074d650f129f9ceb323` | @emnapi/runtime 2.0.0-beta.3 in the existing WASM runtime override |
| [#225](https://github.com/campfirium/foliole/pull/225) | `app/renovate` / `1ad7e695ed5231d303cb2e7826c2785948a9da6c` | @vitejs/plugin-react 6.2.1 |
| [#230](https://github.com/campfirium/foliole/pull/230) | `app/renovate` / `66d50d104efc0110de47e4d7e65b82ad696421c3` | Tailwind CSS and its Vite plugin 4.3.4 |
| [#231](https://github.com/campfirium/foliole/pull/231) | `app/renovate` / `47708b878a8e94528287bc8400a98a4460a823f9` | lucide-react 1.67.0 |
| [#232](https://github.com/campfirium/foliole/pull/232) | `app/renovate` / `24db1fca5f71487fda3ba81c9d31f12d6499ec6f` | Vitest 5.1.0 |
| [#234](https://github.com/campfirium/foliole/pull/234) | `app/renovate` / `05de307ebca650615c1902240fff8ce0ec0ca499` | Mermaid 12.3.0 |

The proposals target `campfirium/foliole:dev`. The paired WASM overrides retain
the required FSRS binding that the proposed lockfiles removed.

### Completed November 9 npm batch

The local npm batch was committed as `0f0d4f6d3` on `dev`. npm resolved all
four updated packages under the seven-day policy. The production audit found
zero vulnerabilities, and nine Mac desktop scenarios passed, including the
large-folder virtual list.

[Centralized full QA 42494591393, attempt 2](https://github.com/campfirium/foliole/actions/runs/42494591393/attempts/2)
passed for `e94c172d6cfbfd7628bb6aa3e652db70471fb558`, including dependency
hardening. The first attempt on that candidate hit the Ubuntu lint memory cap.
The failed-job rerun passed on the same commit. The actual dev combination
passed 134 affected tests and was delivered as `086d53f83`. The registered QA
workspace was released, and the three unchanged reviewed proposals were
verified closed.

| Closed PR | Verified author / reviewed head | Adopted version |
| --- | --- | --- |
| [#216](https://github.com/campfirium/foliole/pull/216) | `app/renovate` / `5b5d2baabcd6f18776ccb5d105cf1a780a170ec6` | knip 6.44.1 |
| [#218](https://github.com/campfirium/foliole/pull/218) | `app/renovate` / `de21a9a3d0fa6ac73bf4d9bbf834d37800c185e0` | react-virtual 3.14.25 and virtual-core 3.19.10 |
| [#219](https://github.com/campfirium/foliole/pull/219) | `app/renovate` / `de513dec72a0931784f3e2d49e2d9eb7086ce08c` | globals 17.14.0 |

### Completed Android/iPhone dependency batch

T726 completed full QA for `7e5abc6426417cbe9616748cceaef8e9cca0c226`:
[Android/full 42068459605](https://github.com/campfirium/foliole/actions/runs/42068459605)
and [iPhone/full 42074860935](https://github.com/campfirium/foliole/actions/runs/42074860935),
including dependency hardening, Windows, Android and iOS native coverage. Repairs
integrate into dev `4adcb9cbf`; actual dev combination checks pass and the registered
QA workspace is released. Remote dev `df1fbd1a11e012fcab3e068c68f4ed3286bd7112`
contains the implementations and all integrated QA repairs; closure is complete.
No full QA was repeated solely for PR closure.
Earlier baseline failures below are historical, not current failures. TestFlight
0.7.17 (3.1) is `IN_BETA_TESTING`; Android queue 7580529200 preserves this accepted
source behind code3's existing review, without building or uploading a new package.
The subsequently reopened #189 proposes AGP 9.5.1; it is outside this frozen
candidate, remains unadopted/open, and requires its own next-batch validation.

On 2026-11-06, T726-1 re-read #187's author, base, head, full diff, body and
comments and closed the exact Node 24.22.2 pin as **not adopted**. Reviewed head:
`9e032ec5642a6b81d33ce2bdbd5d9b82ea353728`; the pin conflicts with the coherent
Node 26.13.0 baseline in `3bf3d290e`. This is not an adoption or remote-delivery
claim. The exact-version title preserves future-version proposals without a
major-wide ignore rule; future runtime proposals use normal batch review.
[Closure evidence](https://github.com/campfirium/foliole/pull/187#issuecomment-6671054222).

On 2026-11-06, the eight covered proposals below were confirmed closed after
remote containment and current proposal verification. #200/#204/#205/#206/#207
were already closed by Renovate; #199/#201/#203 received fresh body/comments/full
diff review and explicit closure. This does not claim Android store approval,
physical Windows provisioning or a new mobile upload.

| Closed proposal | Validated implementation |
| --- | --- |
| [#199](https://github.com/campfirium/foliole/pull/199#issuecomment-6672495102) | lucide-react 1.64.0; `a84623efb` |
| [#203](https://github.com/campfirium/foliole/pull/203#issuecomment-6672496704) | react-virtual 3.14.24 / virtual-core 3.19.9; `a84623efb` |
| [#201](https://github.com/campfirium/foliole/pull/201#issuecomment-6672498217) | Compatible installer backport / glob 14.0.3 / minimatch 11.0.3; `0b47d3fae`, not the proposed 11.0.2 override |
| #200 | Electron 45.2.3; `2c54b5086`; original assessment found no separate release acceleration needed |
| #204 / #206 | protobuf-gradle-plugin 0.10.1 / Capacitor 8.6.0; `7f7dd523e` |
| #205 | liquidjs 10.30.1; `a84623efb` |
| #207 | Node 26.13.0 / Node types 26.6.6; `3bf3d290e`; physical Windows gap remains in the existing trial |

### Post-release transitive maintenance

2026-11-27: two peer mismatches are an accepted exception while the repository
keeps `@ladle/react` 5.1.1 (user decision): `react` 19.3.1 against
`react-inspector` 6.0.2, and `typescript` 6.0.3 against the optional peer of
`tsconfck` 3.1.6. No compatible release exists inside Ladle's declared ranges.
`npm ls --all` may report only these two; any other problem still blocks the
refresh. Remove this exception when a Ladle update or removal clears them.
The post-0.8.5 refresh passes desktop and Android type checks, web, Electron and
companion builds, a Ladle build, the sanitizer and refresh tests, and the
production audit (zero vulnerabilities).

2026-12-02: the post-0.8.6 refresh updated 19 indirect packages (`nwsapi` still held). The refresh script now runs `npm ls --all --json` itself and accepts only the two peer mismatches above. Production audit reports zero vulnerabilities and the web build passes; the desktop type check was blocked by another session's unfinished command palette edit, not by dependencies.

2026-12-27: the post-0.9.2 refresh requested 21 indirect packages, mainly the Babel 7.29, Rollup 4.71, SWC 1.16.31 and stylelint cache families (`nwsapi` still held). `npm ls --all` reports only the two accepted peer mismatches, the production audit reports zero vulnerabilities, and `quality:fast`, the desktop build and the companion web build pass. Electron native health rebuilds all three modules and loads SQLite; its local-network discovery probe is refused by macOS (`-65570`) on this Mac, as it was before the refresh. Hosted dependency hardening is pending the next centralized QA.

2026-11-07: npm 12.2.1 lock-only resolution rejected the unchanged bundled
`@tailwindcss/oxide-wasm32-wasi` registry tarball ([npm/cli#9800](https://github.com/npm/cli/issues/9800)).
The maintenance entry now uses ordinary `npm update --no-save --ignore-scripts`
under the existing exclusive resource gate; remote-source protection and the
seven-day policy remain unchanged. A real npm fixture reproduces the old failure,
updates through the repaired path, and verifies explicit URL rejection and skipped
install scripts. Entry repair: `c800d219d`.

The post-0.8.0 lockfile refresh updates only `@csstools/css-color-parser`
4.2.6 → 4.2.7, `@csstools/css-syntax-patches-for-csstree` 1.1.15 → 1.1.16,
and `tldts-core` 7.4.19 → 7.4.20. Registry publication dates are October 29,
October 29 and October 28 respectively, all older than seven days. Direct
versions, manifest, overrides and held `nwsapi` remain unchanged; the requested
`electron-to-chromium` and `node-releases` did not change under existing policy.
Installation, `npm ls --all`, production audit (zero vulnerabilities), Electron
native health, `quality:fast`, desktop and companion web builds pass. Logs:
`.tmp/waits/T729-19-refresh.log`, `.tmp/waits/T729-19-local.log`.
No product/runtime behavior changed and no new physical-device trial is needed.
Full [centralized QA 42322090713](https://github.com/campfirium/foliole/actions/runs/42322090713)
passed for `bb98335b080fc5679bb8b9fe8e8729f5e673005c`, including hosted dependency
hardening, Windows/Linux checks, Android host and iOS simulator coverage. Initial
Mac preflight lacked `JAVA_HOME`; supplying the existing JDK21 resolved it without
source changes or a preflight bypass. Integration checks passed on dev
`a6cad9595a40d2cfc00a96d9a2c5da4baf227b7d`, remote dev contains the candidate,
and the registered QA workspace is released. Published 0.8.0 artifacts are unchanged.

The same full candidate contains `4c344a3e2` (knip 6.44.0), `d66bddbe6`
and `b7fe04438` (FSRS6 integration). PR #208 was rechecked at unchanged head
`72bb53e3c0370b218ab51d90cac10ebb636e2d49` and [closed after validation and delivery](https://github.com/campfirium/foliole/pull/208#issuecomment-6700712587).
PR #202 is confirmed closed at unchanged head
`cef38822a5969ddfe5eb0dc7ee3f172a464c12bf`; its implemented dependency/runtime
changes are covered by this full QA and remote containment. Existing physical
Windows provisioning trials remain independent and are not claimed passed here.

### Completed November 8 dependency batch

[Centralized full QA 42386297275](https://github.com/campfirium/foliole/actions/runs/42386297275)
passed for `125c63e317950504828d098cdb43a448dc10cbb3`, including dependency
hardening and Android host quality. The repair registered the companion priority
sync integration test for the controlled Electron SQLite runner. The actual
dev combination passed nine affected tests and integrated as `f58358211`.
The registered QA workspace was released. Remote dev `556f4f848` contains the
implementations and repair, and all five proposals below were verified closed.

| Closed PR | Verified author / reviewed head | Adoption | Local evidence | Hosted coverage |
| --- | --- | --- | --- | --- |
| [#210](https://github.com/campfirium/foliole/pull/210#issuecomment-6713895671) | `app/renovate` / `bd1bb58b10dfec49b3d0c4ee79c7d3995c6638ad` | lucide-react 1.66.0, `97eff8c57` | Icon catalog, desktop and companion builds | Full and dependency hardening |
| [#211](https://github.com/campfirium/foliole/pull/211#issuecomment-6713895658) | `app/renovate` / `4bf66e46dd8966661f58bb0513f8adea19941305` | ESLint 10.14.0, `97eff8c57` | Lint routing tests, quality:fast, minimatch 11.0.3 / brace-expansion 5.0.12 resolved | Full and dependency hardening |
| [#212](https://github.com/campfirium/foliole/pull/212#issuecomment-6713895690) | `app/renovate` / `28389f7d04d2cdc200351b6e54d73276408fc747` | @lezer/common 1.5.5, `97eff8c57` | Markdown parser and projection tests, desktop and companion builds | Full and dependency hardening |
| [#189](https://github.com/campfirium/foliole/pull/189#issuecomment-6713895689) | `app/renovate` / `b99428c73ce733d8400434be01444fbaf21b791e` | AGP 9.5.1, `48036cc2e` | JDK 21 debug APK build with Gradle 9.9.0 | Android host within full, dependency hardening |
| [#213](https://github.com/campfirium/foliole/pull/213#issuecomment-6713895649) | `app/renovate` / `370c222aa0ba4950bb91d2d2a1324babc1b81ab6` | Gradle 9.9.0, `48036cc2e` | Official distribution and regenerated Wrapper JAR checksums, tampered-download rejection, debug APK build | Android host within full, dependency hardening and Wrapper validation |

The #200 local blocker recorded in `a6257b5f6` is resolved. Electron virtualizes
ASAR archives as directories; universal packaging needs raw files, as on Node.
The existing merge test now scopes `process.noAsar` to that operation and restores
it in `finally`, retaining both architecture and payload assertions. New physical
file assertions failed before the fix and passed afterward; logs are
`.tmp/waits/t712-asar-regression-red.log` and the green log above. The same old
failure was reproduced with 45.2.1, so it was not a runtime-upgrade regression.
See [Electron's documented raw archive semantics](https://www.electronjs.org/docs/latest/tutorial/asar-archives#treating-an-asar-archive-as-a-normal-file).

The 2026-11-04 assessment matched Electron 45.2.2 to the [then-latest stable release](https://releases.electronjs.org/release/v45.2.2).
Its npm publication was 2026-11-03T21:43:24.912Z; the Electron maturity exception
applies. Official notes list Wayland hidden-parent and CSS-removal fixes plus
Chromium/Node updates, without a disclosed security advisory: follow the normal
Foliole release schedule; no major-version follow-up is required.

On 2026-11-05, #199 advanced to head `220c9689ee68139169d0a9b78b354c1da93ce979`
and lucide-react 1.63.0. The older implementation above does not cover that target;
the current proposal's local validation blocker is recorded below.

## Reviewed proposals and deferred adoption

On 2026-12-06 earlier deferrals were rechecked against the external-blocker bar.
OkHttp 5.5.1 (#226) was unfinished work, not blocked: its AAR requires compile
SDK 37. Ledger task T952 adopted it with compile SDK 37 (target SDK stays 36); the
debug build passed and the change awaits the next centralized check. The
`minimatch` alert #123 fix 11.0.10 (published 2026-11-30) was adopted the same day as a named
exception, 5 days short of the window (T953), and is closed.
The #192 matcher row is retired: the lockfile now carries only glob 14.0.6 and
minimatch 11.0.9. The earlier WASM binding (#279), jsdom (#242) and React-PDF
holds are resolved by the adopted binding 0.6.3, jsdom 31.0.1 and react-pdf
11.1.0. SQLCipher (#347) and Kotlin (#358) are adopted and validated in the 2026-12-06 batch above; Gradle updates have no npm waiting period.

On 2026-12-02 two Dependabot alerts were checked against the 0.8.6 candidate
(`0dbfa470b`). Both packages are development-only and absent from the shipped
application; the Windows release target is NSIS, not Squirrel.

- Alert #87, glob 14.0.3: the vendored `electron-winstaller` backport pinned it
  exactly. The backport is rebuilt as `5.4.4-foliole.2` with glob 14.0.6 and
  minimatch 11.0.9, so the lockfile carries a single glob 14.0.6. Local evidence:
  `installer-temporary-files` and `security-toolchain-compatibility` tests, 17 of 17.
- Alert #88, cross-spawn 7.0.6: the fix is 7.1.0, published 2026-11-28, and
  [Dependabot PR #341](https://github.com/campfirium/foliole/pull/341) targets
  7.1.2, which also fixes GHSA-w3gc-668g-rf8f. The risk needs untrusted arguments
  passed through `cmd.exe` on the Windows build host; no such path is confirmed.
  Adopted on 2026-12-05 in `8bb19d41a` as a named security exception, ahead of
  the seven-day date for 7.1.2; the pending row above owns validation and closure.

On 2026-12-13 `node-gyp` moved to 13.2.0, published 2026-12-09, ahead of the
seven-day date as a maintainer-approved exception applied once on the command
line. The `tar` 8.1.3 override broke header extraction in `node-gyp` 13.1.0 and
12.4.0, and the override now also points `@electron/rebuild` at 13.2.0.

On 2026-12-05 the centralized batch did not adopt
[#358](https://github.com/campfirium/foliole/pull/358) (Kotlin Gradle plugin
2.5.0, head `99e5ee6752ab7dc988a6be59124759e6837d7c9a`, published 2026-12-02).
The Android build pins language and API level 2.0 and no Android host build has
verified the new compiler. Resume in the next dependency batch with that build;
the PR stays open under that owner. #347 is unchanged. The `tar` alerts remain:
`@capacitor/cli` 9.1.0, `node-gyp` 13.1.0 and `app-builder-lib` 26.18.0 still
declare `tar` 7.x. New low-severity development alert #123 (`minimatch`, fix
11.0.10, published 2026-11-30) needs the vendored installer backport rebuilt;
the next dependency batch owns it.

On 2026-12-02, the 17 open `tar` alerts (#89–98 and #114–120) matched the
development lock at 7.5.22. The highest required fix is 8.0.2; the installed
Capacitor CLI, both `node-gyp` versions and `app-builder-lib` all declare
`tar` 7.x ranges. Their latest npm releases still declare 7.x. The next
centralized dependency batch should recheck compatible upstream releases and
the open advisories once a fixed target satisfies the seven-day window.
Version 8.0.2 first qualifies on 2026-12-05 at 14:01 SGT based on the
[npm registry publication timestamp](https://registry.npmjs.org/tar). Verify
Capacitor tooling, native module rebuilds and desktop packaging before adopting
an 8.x upgrade; maturity alone does not establish compatibility.

On November 20 the dependency batch reviewed [#279](https://github.com/campfirium/foliole/pull/279)
at `b62c8fbee68b484346f64ef0c157233809f22d0b` and deferred the WASM binding
0.6.1 update. The persisted review-training schema uses the exact 0.6.0
engine identifier. Resume when the runtime upgrade is verified with real
Worker training and existing model hydration and sync across the upgrade.

[#242](https://github.com/campfirium/foliole/pull/242) at reviewed head
`510e56c8c0b6de4be843a18c9c8e1fda1f04ab59` remains open. On November 17
the refreshed proposal still targeted the same jsdom 31.0.0 release and CSS
engine. The existing failure evidence remains applicable. jsdom 31.0.0
changed computed style and transform behavior in desktop, shared and Android
source tests on [run 43609770128](https://github.com/campfirium/foliole/actions/runs/43609770128).
`440d79b9c` restored 30.1.3. Recheck the upgrade when the implicated CSS
behavior is corrected upstream or an equivalent test compatibility change
passes the affected suites without weakening their assertions.


2026-11-06, T730: #209 (`app/renovate`, base `dev`, head
`cd7e3709f0c69b4af9a400be55b2aac82a30c80b`) is **not adopted**: Node
26.13.0 is already provisioned by `3bf3d290e`; replacing engines
`>=26.13.0 <27` with `v26.13.0` only rejects later compatible Node26 patches.
Local semver checks confirm that difference; manifest and lock engines agree.
The [official release](https://nodejs.org/en/blog/release/v26.13.0) is dated
2026-10-28; release maturity is not the reason for rejection. PR remains open
under this batch's no-unvalidated-closure restriction. Next dependency batch
owner rechecks changed proposals. The requested Node npm engines exception now
uses `replace`, retaining ranges and out-of-range proposals; other packages keep
`pin`. Regression: red before, green after; hosted reconciliation is unverified.
Re-listed and reviewed all six open bot proposals: #208/#203/#199 already have
local implementations, #201 remains with its existing QA owner, and #189's
AGP 9.5.1 compatibility/build validation remains a separate native increment.

Every reviewed proposal ends with an explicit decision. Locally implemented
updates may remain open with the pending-QA handoff above, owned by the next
centralized check task rather than an indefinitely active dependency task.
Close adopted proposals after the evidence above. Close rejected or upstream-
deferred proposals after recording the actual reason; closure does not claim
adoption, validation or vulnerability repair.
Do not bulk-close unreviewed, human-authored or out-of-scope proposals to reach zero.
An access failure or interrupted review remains visibly incomplete with an owner.

Only an external blocker justifies a deferral: upstream does not yet support or
is incompatible with the target, an upstream regression is reproduced and cannot
be fixed in this batch, or no upstream fix exists. Verify the stated evidence
against current code and upstream sources; do not copy it from an earlier record.
Migration, native rebuilds, builds and validation are part of adoption, not
blockers. Work the batch cannot finish is unfinished: register an owned task in
the open task ledger. When the cost looks abnormal, bring the concrete impact and
cost to the user instead of deciding alone.

For a deferral, record the package and exact proposed version, verified evidence,
an observable external condition to resume, review date and reviewing owner in
the table below. "The next batch" is not a condition. The batch report lists each
new or changed deferral and unfinished item with its evidence. The dependency-batch
handler rechecks these conditions before selecting upgrades, including when a
related package changes while the deferred target stays the same. Renovate raises
proposals but does not decide the final target. Centralized check preparation and explicitly requested batches trigger review;
no separate model timer is required. Renovate does not evaluate arbitrary application
compatibility conditions. If no batch or explicit review occurs, no condition
review is claimed. Unchanged blockers stay quiet. When a condition clears, adopt
through the ordinary local validation and QA workflow; the original closed PR
remains a historical decision and need not be reopened to implement the upgrade.
Update or remove the row when that decision lands. A failed upstream query is
unknown, not an unchanged or resolved condition.

Renovate matches closed proposals using their branch and version-bearing title.
Major proposals use the full target version so rejecting one version does not
ignore the whole major series. Before closing an older major-only title, rename
it to the matching full-version title. Do not use broad ignore rules or forced
recreation of the same rejected version. For grouped or nonunique proposals,
verify the updater's actual recreation behavior before closing. The dependency
batch review also covers support changes without a new target version.

| Proposal | Deferred target and evidence | Resume condition | Reviewed | Owner |
| --- | --- | --- | --- | --- |
| [#472](https://github.com/campfirium/foliole/pull/472), earlier [#193](https://github.com/campfirium/foliole/pull/193) | TypeScript 7; typescript-eslint latest 8.76.0 declares `typescript >=4.8.4 <6.1.0`. | A published typescript-eslint release accepts TypeScript 7. | 2026-12-26 | Dependency batch handler |
| [#486](https://github.com/campfirium/foliole/pull/486), [#487](https://github.com/campfirium/foliole/pull/487) | @emnapi/core and @emnapi/runtime 2.0.0-rc.1; the FSRS WASI loader in Vitest fails with `__emnapiInstantiateNapiModule is not a function`. `@napi-rs/wasm-runtime` 1.2.6 does not accept this prerelease. The override stays at 2.0.0-beta.6. | A wasm-runtime release supports the new emnapi version and the review training tests pass with it. | 2027-01-01 | Dependency batch handler |
| [#379](https://github.com/campfirium/foliole/pull/379) | Capacitor 9.0.0; `@capacitor-community/sqlite` 9.0.0, its first release for Capacitor 9, was published on 2026-12-14. | The seven-day window passed on 2026-12-21; adoption is the native migration task S1037. | 2026-12-26 | Dependency batch handler |
| `tar` alerts #89–98, #114–120, #125–126 (development only) | `tar` 8.x; latest `@capacitor/cli` 9.1.1 (`^7.5.3`) and `app-builder-lib` 26.18.0 (`^7.5.7`) still declare `tar` 7.x (`node-gyp` 13.2.0 moved to `^8.0.2` on 2026-12-09). | Remaining dev toolchains publish releases accepting `tar` 8, or a patched 7.x appears. | 2026-12-11 | Dependency batch handler |

The 2026-11-04 batch also rechecked the earlier deferrals: React-PDF latest
11.0.0 still pins PDF.js 6.3.289; typescript-eslint latest 8.72.1 still requires
TypeScript below 6.1. The legacy matcher regression persists with the newer
11.0.2 proposal, so #192's compatibility resume condition is not met. These
checks do not claim that any existing security advisory has been repaired.

Before the local installer backport above, the 2026-11-05 batch rechecked
those upstream versions and the installer chain:
React-PDF and typescript-eslint retain the constraints above; electron-winstaller
5.4.4 still uses temp, whose latest 0.9.4 uses rimraf 2.6.x and glob 7.
The isolated #201 graph still fails escaped-name matching while the installed
graph passes (`.tmp/artifacts/T714/minimatch/result.json`). No PR was closed.
The ts-fsrs [official migration guide](https://open-spaced-repetition.github.io/ts-fsrs/guide/migration)
separates package/API adoption from upgrading the model to FSRS-7; this review
does not authorize a model change or invent missing memory/history.

See [Renovate closed-PR matching](https://docs.renovatebot.com/key-concepts/pull-requests/)
and [version title configuration](https://docs.renovatebot.com/configuration-options/#commitmessageextra).

References: [Renovate installation](https://docs.renovatebot.com/getting-started/installing-onboarding/),
[PR hourly limit](https://docs.renovatebot.com/configuration-options/#prhourlylimit),
[PR concurrency](https://docs.renovatebot.com/configuration-options/#prconcurrentlimit),
[branch concurrency inheritance](https://docs.renovatebot.com/configuration-options/#branchconcurrentlimit),
[free hosting](https://docs.renovatebot.com/mend-hosted/overview/),
[Ionic reference configuration](https://github.com/ionic-team/ionic-react-conference-app/blob/main/renovate.json),
[Swift manager](https://docs.renovatebot.com/modules/manager/swift/).

## FSRS-7 model and optimizer adoption (2026-11-06)

The model upgrade selects FSRS-7 in the already adopted ts-fsrs 6.0.0 API.
`fsrs-browser` 6.6.0 is replaced by
`@open-spaced-repetition/binding-wasm32-wasip1` 0.6.0 for single-thread Worker
training. Scheduling, training and held-out evaluation use fractional UTC days
and the same 34-weight model. Historical 21-weight training records remain facts
but cannot supply weights or consume the new model's training eligibility.

The published WASI loader creates an emnapi 2.0.0-beta.2 context, while npm can
resolve its wasm-runtime peer range to emnapi 1.11.2. That combination fails on
initialization with `this.bridge.setLastError is not a function`, independently
of Vitest. The scoped wasm-runtime overrides align both emnapi peers to the
loader's exact version; no generated loader or installed package is patched.
Remove these overrides when the upstream dependency graph resolves a compatible
context/core pair itself, after repeating real Worker training and restart.

Local evidence includes real WASM training, exact-candidate chronological
holdout evaluation, independent SQLite parameter exchange, schema upgrade
rollback/retry, grade/undo/reopen, browser import and mobile owner hydration.
The next centralized QA candidate should include this model/optimizer change
and run dependency hardening and full quality. No separate QA, release, public
push or dependency PR closure is implied by this adoption record.

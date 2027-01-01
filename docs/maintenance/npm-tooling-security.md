# npm build-tool security maintenance

The October 2026 minimatch advisory concerns attacker-controlled glob patterns
compiled with `optimizationLevel >= 2`. These dependencies are development tools;
it is not an observed APK memory failure. Ordinary application text is not a glob
expression passed to these tools.

The upstream fix limits expansion using `braceExpandMax` (default 100000) and skips
quadratic deduplication above 1000 patterns. A private 64 MiB child heap is not that
contract. Regression tests verify the documented default and an explicit limit in
a disposable process, together with normal packaging and lint behavior.

Sources:
- [Advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249)
- [Upstream resource-bound fix](https://github.com/isaacs/minimatch/commit/77a0f5c4b80bdc641c3c930a1d9edf5ad2db57f8)

The selected minimatch 11 runtime changes exports and pattern representations.
ASAR 4 and universal 3 replace legacy consumers; the lint configuration loads only
its existing import-order rule through the import-x package's public rule export.
Loading that package's entire plugin would also load unused rules requiring the
removed `makeRe` export. Modern glob selections use version 15 and retain the
separate AbortSignal security fix. Overrides remain explicit and reviewable.

The Squirrel peer installed by builder formerly introduced temp/rimraf2/glob7 and
minimatch 3. Forcing minimatch 11 into glob7 broke escaped filename matching. The
tracked-directory cleanup also expanded a missing literal path into a glob,
allowing a matching sibling to be removed. Synchronous and asynchronous production
regressions reproduced that failure before the fix.

The local [installer backport](../../electron/vendor/winstaller-backport/README.md)
uses the official 5.4.4 artifact and upstream's native temporary-directory approach,
with the explicitly retained cleanup contracts. Tracked paths are removed literally;
explicit wildcard cleanup uses glob 15.0.14 and minimatch 11.0.26. The installer, resources,
signing binaries and architecture selection script otherwise match the verified
official artifact. The production Windows target remains NSIS. A root file dependency
and an override select the same package for builder's Squirrel peer; npm's script
policy approves only that relative file source's unchanged install hook.

On 2026-11-05, both `npm audit --omit=dev --json` and the full `npm audit --json`
reported zero vulnerabilities. The current GHSA-g3hv-75wg-m249 record lists
`>=7.0.0, <11.0.1`, patched in 11.0.1; earlier metadata described a broader range.
Removal of the old chain and this current advisory assessment are distinct results.
No GitHub alert was dismissed and no remote alert state is inferred from npm audit.

The compatibility contract covers real ASAR unpacking, builder includes/excludes,
installer glob matching and cleanup, template file lists, active lint ordering and Mac
Mach-O universal merging. Mac fixture success does not attest a real Windows
installer or a published application. Centralized QA owns exact-candidate validation,
remote dev containment and the corresponding PR closure after local adoption.

## December 31 security updates (UTC)

Dependabot alerts #135–139 and #142 affect the development graph. Use glob
15.0.14 for ASAR, Capacitor and the Squirrel peer, with minimatch 11.0.26 and
its required @isaacs/nonrecursive-glob-match 1.1.13. Pin tar 8.2.3 for the CLI,
builder and node-gyp. The first fix for #136, 8.2.1, still falls within
[GHSA-h4px-73qx-fmc4](https://github.com/advisories/GHSA-h4px-73qx-fmc4).
At adoption the matching packages were six days old and tar was three days
old. The installation age exception was limited to these four packages.
No new package name or persistent policy exception was needed.

The installer regression verifies that a directory excluded by the caller
stays excluded when a pattern starts with a literal directory path. The old
adapter with glob 14.0.6 returned the excluded file. The updated dependency
returns no matches. The production npm audit was clean. The full audit still
reported separate Koa and semver advisories in development dependencies.

## January 1 semver update

The two remaining semver copies in the builder graph moved within their existing
ranges, 6.3.1 to 6.3.2 and 5.7.2 to 5.7.3. No override was needed.
The full npm audit now reports only Koa and, through it, Ladle. Koa 3.3.1 is
outside the advisory range but still returns Host values containing `/`, `?`,
`#` or a backslash unchanged, so overriding to it would hide the report without
fixing the flaw. Ladle listens on 127.0.0.1 and does not read those values.
Recheck when a Koa release rejects such Host values.

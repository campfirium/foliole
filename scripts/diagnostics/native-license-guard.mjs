#!/usr/bin/env node
/* global console, process */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const AUDITED_IOS_SWIFT_PACKAGES = Object.freeze({
  'https://github.com/apple/swift-protobuf.git': 'Apache-2.0',
  'https://github.com/ionic-team/capacitor-swift-pm.git': 'MIT',
  'https://github.com/sqlcipher/SQLCipher.swift.git': 'BSD-3-Clause'
});

const AUDITED_ANDROID_RUNTIME_DEPS = Object.freeze({
  'androidx.appcompat:appcompat': 'Apache-2.0',
  'androidx.coordinatorlayout:coordinatorlayout': 'Apache-2.0',
  'androidx.core:core-splashscreen': 'Apache-2.0',
  'androidx.sqlite:sqlite': 'Apache-2.0',
  'com.android.tools:desugar_jdk_libs': 'GPL-2.0-with-classpath-exception',
  'com.google.protobuf:protobuf-javalite': 'BSD-3-Clause',
  'com.squareup.okhttp3:okhttp': 'Apache-2.0',
  'net.zetetic:sqlcipher-android': 'BSD-3-Clause'
});

const AUDITED_SQLCIPHER_PIN_PREFIXES = Object.freeze({
  aar: 'https://repo.maven.apache.org/maven2/net/zetetic/sqlcipher-android/',
  android: 'https://codeload.github.com/sqlcipher/sqlcipher-android/',
  core: 'https://github.com/sqlcipher/sqlcipher/',
  libtomcrypt: 'https://codeload.github.com/sqlcipher/libtomcrypt/',
  pom: 'https://repo.maven.apache.org/maven2/net/zetetic/sqlcipher-android/'
});

function readRepoFile(repoRoot, relativePath) {
  return readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function checkDualLicensePackaging(repoRoot) {
  const violations = [];
  const rootLicense = readRepoFile(repoRoot, 'LICENSE');
  if (!rootLicense.includes('GNU AFFERO GENERAL PUBLIC LICENSE') || !rootLicense.includes('Version 3')) {
    violations.push('LICENSE: expected GNU Affero General Public License v3');
  }
  const storeLicensePath = path.join(repoRoot, 'STORE-LICENSE.md');
  if (!existsSync(storeLicensePath) || !readFileSync(storeLicensePath, 'utf8').includes('Campfirium Ltd.')) {
    violations.push('STORE-LICENSE.md: missing file or Campfirium Ltd. copyright holder');
  }
  const codexLicense = readRepoFile(repoRoot, 'build/macos/codex-LICENSE.txt');
  if (!codexLicense.includes('Apache License') || codexLicense.includes('GNU AFFERO')) {
    violations.push('build/macos/codex-LICENSE.txt: must remain Apache License 2.0');
  }
  for (const scriptPath of [
    'scripts/macos/package-mas.mjs',
    'scripts/macos/package-github.mjs',
    'scripts/build/macos.mjs'
  ]) {
    const source = readRepoFile(repoRoot, scriptPath);
    if (!source.includes("'build/macos/codex-LICENSE.txt'") || /from:\s*'LICENSE',\s*to:\s*'codex\/LICENSE'/u.test(source)) {
      violations.push(`${scriptPath}: must bundle build/macos/codex-LICENSE.txt as codex/LICENSE`);
    }
  }
  const masSource = readRepoFile(repoRoot, 'scripts/macos/package-mas.mjs');
  if (!masSource.includes("'STORE-LICENSE.md'") || /from:\s*'LICENSE',\s*to:\s*'LICENSE'/u.test(masSource)) {
    violations.push('scripts/macos/package-mas.mjs: MAS build must bundle STORE-LICENSE.md and not AGPL LICENSE');
  }
  const builder = JSON.parse(readRepoFile(repoRoot, 'electron/builder.json'));
  const hasLicenseResource = (list) => (list ?? []).some((item) => item?.from === 'LICENSE' && item?.to === 'LICENSE');
  if (!hasLicenseResource(builder.win?.extraResources) || !hasLicenseResource(builder.linux?.extraResources)) {
    violations.push('electron/builder.json: Windows and Linux GitHub packages must bundle root LICENSE');
  }
  if (hasLicenseResource(builder.extraResources)) {
    violations.push('electron/builder.json: top-level extraResources must not bundle root LICENSE (would leak into MAS)');
  }
  return violations;
}

function extractSwiftPackageUrls(swiftManifestSource) {
  return [...swiftManifestSource.matchAll(/\.package\([^)]*url:\s*"([^"]+)"/gu)].map((match) => match[1]);
}

function checkIosSwiftPackages(repoRoot, audited = AUDITED_IOS_SWIFT_PACKAGES) {
  const violations = [];
  const urls = new Set();
  for (const manifestPath of [
    'ios/App/CapApp-SPM/Package.swift',
    'ios/App/FramedSyncRuntimePackage/Package.swift',
    'ios/App/Package.swift'
  ]) {
    for (const url of extractSwiftPackageUrls(readRepoFile(repoRoot, manifestPath))) {
      urls.add(url);
    }
  }
  const resolved = JSON.parse(readRepoFile(repoRoot, 'ios/App/Package.resolved'));
  for (const pin of resolved.pins ?? []) {
    if (typeof pin.location === 'string') urls.add(pin.location);
  }
  for (const url of [...urls].sort()) {
    if (!Object.hasOwn(audited, url)) {
      violations.push(`iOS SwiftPM unaudited external package: ${url}`);
    }
  }
  return { checkedCount: urls.size, violations };
}

function extractAndroidRuntimeDeps(gradleSource) {
  const deps = new Set();
  const pattern = /^\s*(?:implementation|coreLibraryDesugaring)\s*\(?\s*["']([^"':\s]+:[^"':\s]+)(?::[^"'\s]+)?["']/gmu;
  for (const match of gradleSource.matchAll(pattern)) {
    deps.add(match[1]);
  }
  return [...deps].sort();
}

function checkAndroidRuntimeDeps(repoRoot, audited = AUDITED_ANDROID_RUNTIME_DEPS) {
  const violations = [];
  const deps = extractAndroidRuntimeDeps(readRepoFile(repoRoot, 'android/app/build.gradle'));
  for (const dep of deps) {
    if (!Object.hasOwn(audited, dep)) {
      violations.push(`Android Gradle unaudited runtime dependency: ${dep}`);
    }
  }
  const pins = JSON.parse(readRepoFile(repoRoot, 'scripts/build/mobile-sqlcipher-pins.json'));
  for (const [key, expectedPrefix] of Object.entries(AUDITED_SQLCIPHER_PIN_PREFIXES)) {
    const actualUrl = pins[key]?.url;
    if (typeof actualUrl !== 'string' || !actualUrl.startsWith(expectedPrefix)) {
      violations.push(`mobile-sqlcipher-pins.json unaudited source for ${key}: ${actualUrl ?? 'missing'}`);
    }
  }
  return { checkedCount: deps.length + Object.keys(AUDITED_SQLCIPHER_PIN_PREFIXES).length, violations };
}

function inspectNativeLicenseGuard(repoRoot = REPO_ROOT) {
  const packagingViolations = checkDualLicensePackaging(repoRoot);
  const ios = checkIosSwiftPackages(repoRoot);
  const android = checkAndroidRuntimeDeps(repoRoot);
  return {
    androidCheckedCount: android.checkedCount,
    iosCheckedCount: ios.checkedCount,
    violations: [...packagingViolations, ...ios.violations, ...android.violations]
  };
}

function main() {
  const repoRoot = process.argv[2] ? path.resolve(process.argv[2]) : REPO_ROOT;
  const result = inspectNativeLicenseGuard(repoRoot);
  if (result.violations.length > 0) {
    console.error('[native-license-guard] license guardrail violations detected:');
    for (const violation of result.violations) {
      console.error(`  ${violation}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(
    `[native-license-guard] ok: dual-licensing and mobile/native dependencies clean (ios=${result.iosCheckedCount}, android=${result.androidCheckedCount})`
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}

export {
  AUDITED_ANDROID_RUNTIME_DEPS,
  AUDITED_IOS_SWIFT_PACKAGES,
  checkAndroidRuntimeDeps,
  checkDualLicensePackaging,
  checkIosSwiftPackages,
  extractAndroidRuntimeDeps,
  extractSwiftPackageUrls,
  inspectNativeLicenseGuard
};

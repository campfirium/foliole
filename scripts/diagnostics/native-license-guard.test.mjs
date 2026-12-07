// @vitest-environment node

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  extractAndroidRuntimeDeps,
  extractSwiftPackageUrls,
  inspectNativeLicenseGuard
} from './native-license-guard.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('native license guard', () => {
  it('extracts remote SwiftPM package URLs from Package.swift manifests', () => {
    const urls = extractSwiftPackageUrls(`
      dependencies: [
        .package(url: "https://github.com/apple/swift-protobuf.git", exact: "1.42.1"),
        .package(name: "LocalPkg", path: "../LocalPkg")
      ]
    `);
    expect(urls).toEqual(['https://github.com/apple/swift-protobuf.git']);
  });

  it('extracts external Maven runtime coordinates from Gradle dependencies while ignoring test and project deps', () => {
    const deps = extractAndroidRuntimeDeps(`
      dependencies {
        coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs:2.1.5'
        implementation "androidx.appcompat:appcompat:$androidxAppCompatVersion"
        implementation 'net.zetetic:sqlcipher-android'
        implementation project(':capacitor-android')
        testImplementation "junit:junit:4.13.2"
        androidTestImplementation "androidx.test.ext:junit:1.2.1"
      }
    `);
    expect(deps).toEqual([
      'androidx.appcompat:appcompat',
      'com.android.tools:desugar_jdk_libs',
      'net.zetetic:sqlcipher-android'
    ]);
  });

  it('verifies repository dual-licensing packaging and iOS/Android third-party dependencies are clean', () => {
    const result = inspectNativeLicenseGuard(REPO_ROOT);

    expect(result.iosCheckedCount).toBeGreaterThanOrEqual(2);
    expect(result.androidCheckedCount).toBeGreaterThanOrEqual(10);
    expect(result.violations).toEqual([]);
  });
});

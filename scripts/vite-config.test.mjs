// @vitest-environment node

import { readFileSync } from 'node:fs';
import process from 'node:process';

import { describe, expect, it } from 'vitest';

import capacitorConfig, { createCapacitorConfig } from '../capacitor.config.ts';
import companionViteConfig, {
  repairAlphaColorFallbacksForLegacyWebView,
  unwrapCssCascadeLayersForLegacyWebView
} from '../vite.companion.config.ts';
import demoViteConfig, {
  demoManifestPlugin,
  filterDemoModulePreloadDependencies,
  isDemoCanonicalRoutePath,
  normalizeDemoCanonicalRouteHtml
} from '../vite.demo.config.ts';
import viteConfig from '../vite.config.ts';
import { createSharedViteConfig, injectDefaultStartupSkeletonHtml, resolvePlatformTestExcludes, resolveViteHmrSetting } from '../vite.shared.ts';
import { WINDOWS_A5_LIVE_RELOAD_URL } from './windows/windows-a5-live-reload-server.mjs';

const normalizePath = (value) => String(value).replaceAll('\\', '/');
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));

describe('vite config', () => {
  it('collects personal tests only when their paths are explicitly requested', () => {
    const original = [...process.argv];
    const requested = '.lab/scripts/android/explicit.test.mjs';
    try {
      process.argv.push(requested);
      const config = createSharedViteConfig(process.cwd());
      expect(config.test.include).toContain(requested);
      expect(config.test.include).not.toContain('.lab/scripts/**/*.test.mjs');
    } finally { process.argv.splice(0, process.argv.length, ...original); }
  });

  it('keeps the explicit sync simulator outside ordinary test discovery', () => {
    expect(viteConfig.test?.include).not.toContain('scripts/sync/simulator/simulator.runner.mjs');
  });

  it('routes the private POSIX upload credential proof to hosts with POSIX file permissions', () => {
    expect(resolvePlatformTestExcludes('win32')).toEqual(['scripts/android/macos-a5-upload-signing.test.mjs']);
    expect(resolvePlatformTestExcludes('linux')).toEqual([]);
    expect(resolvePlatformTestExcludes('darwin')).toEqual([]);
  });

  it('collects shared lib tests through the authoritative include', () => {
    expect(viteConfig.test?.include).toEqual(expect.arrayContaining([
      'lib/**/*.test.ts',
      'lib/**/*.test.tsx'
    ]));
  });

  it('keeps release shared tests on the exact shared bucket boundary', () => {
    expect(packageJson.scripts['test:release:shared']).toContain('scripts/run-shared-test-bucket.mjs');
    expect(packageJson.scripts['test:release:shared']).not.toMatch(/\slib(?:\s|$)/u);
  });

  it('uses relative asset paths for desktop file loading', () => {
    expect(viteConfig.base).toBe('./');
  });

  it('builds the desktop renderer into its surface output directory', () => {
    expect(normalizePath(viteConfig.build?.outDir)).toMatch(/dist\/desktop$/);
    expect(viteConfig.build?.emptyOutDir).toBe(true);
  });

  it('packages PDF.js resources for every PDF-capable renderer, the web Demo included', () => {
    expect(viteConfig.plugins?.some((plugin) => plugin && 'name' in plugin && plugin.name === 'pdfjs-resources')).toBe(true);
    expect(companionViteConfig.plugins?.some((plugin) => plugin && 'name' in plugin && plugin.name === 'pdfjs-resources')).toBe(true);
    expect(demoViteConfig.plugins?.some((plugin) => plugin && 'name' in plugin && plugin.name === 'pdfjs-resources')).toBe(true);
  });

  it('does not reload the dev renderer when Electron rewrites its runtime startup html', () => {
    expect(viteConfig.server?.watch?.ignored).toContain('**/.tmp/electron-user-data*/runtime-renderer-index.html');
  });

  it('keeps Electron dev renderer updates behind explicit preview reload intents', () => {
    expect(viteConfig.server?.hmr).toBe(false);
    expect(resolveViteHmrSetting({ FOLIOLE_VITE_HMR: '1' })).toBe(true);
  });

  it('warms the desktop renderer startup graph before Electron requests the first page', () => {
    expect(viteConfig.server?.warmup?.clientFiles).toEqual(
      expect.arrayContaining([
        './src/main.tsx',
        './src/app/styles.css',
        './src/startupBootstrap.ts',
        './src/shared/platform/bridge.ts',
        './src/app/App.tsx'
      ])
    );
  });

  it('injects the default startup skeleton tokens before packaging desktop html', () => {
    const html =
      '<html lang="en"><head><style>:root{/*STARTUP_INJECTED_CSS*/}</style></head><body><section id="boot-skeleton" class="startup-shell"></section><div id="root"></div></body></html>';
    const transformed = injectDefaultStartupSkeletonHtml(html);

    expect(transformed).toContain('id="boot-skeleton"');
    expect(transformed).toContain('data-base-color="light"');
    expect(transformed).not.toContain('<html lang="en" style=');
    expect(transformed).toContain('--startup-region-main-rail-bg: #d9cdc5;');
    expect(transformed).toContain('--startup-region-main-folder-bg: #f6f2ee;');
    expect(transformed).toContain('--startup-region-main-topic-bg: #fbf8f6;');
    expect(transformed).toContain('--startup-region-main-document-bg: #ffffff;');
    expect(transformed).toContain('--startup-region-main-sidebar-bg: #fdfbfa;');
    expect(transformed).not.toContain('STARTUP_INJECTED_CSS');
  });

  it('targets the upstream minimum browser versions for the companion bundle', () => {
    expect(companionViteConfig.build?.target).toEqual(['chrome125', 'safari18']);
    expect(companionViteConfig.build?.cssTarget).toEqual(['chrome125', 'safari18']);
    expect(capacitorConfig.android?.minWebViewVersion).toBe(125);
  });

  it('initializes the Android Capacitor SQLite plugin without encrypted database setup', () => {
    expect(capacitorConfig.plugins?.CapacitorSQLite).toMatchObject({
      androidIsEncryption: false
    });
  });

  it('keeps full native payload logging out of installed Android builds', () => {
    expect(createCapacitorConfig({}).android?.loggingBehavior).toBe('none');
    expect(createCapacitorConfig({ FOLIOLE_DEV_LIVE_RELOAD: '1' })
      .android?.loggingBehavior).toBe('debug');
  });

  it('keeps live reload out of normal builds and enables it only for the fixed A5 DEV sync', () => {
    expect(createCapacitorConfig({}).server).toBeUndefined();
    expect(createCapacitorConfig({ FOLIOLE_DEV_LIVE_RELOAD: '1' }).server).toEqual({
      cleartext: true,
      url: WINDOWS_A5_LIVE_RELOAD_URL
    });
  });

  it('keeps non-desktop targets free from desktop renderer warmup files', () => {
    expect(companionViteConfig.server?.warmup).toBeUndefined();
    expect(demoViteConfig.server?.warmup).toBeUndefined();
  });

  it('builds Demo from its Web host root into its static output directory', () => {
    expect(demoViteConfig.base).toBe('/assets/demo/');
    expect(normalizePath(demoViteConfig.root)).toMatch(/src\/demo$/);
    expect(normalizePath(demoViteConfig.build?.outDir)).toMatch(/dist\/demo$/);
    expect(demoViteConfig.build?.emptyOutDir).toBe(true);
    expect(demoViteConfig.build?.modulePreload?.resolveDependencies).toBe(filterDemoModulePreloadDependencies);
  });

  it('keeps Demo HTML from preloading non-critical JavaScript dependencies', () => {
    expect(filterDemoModulePreloadDependencies(
      'assets/index-demo.js',
      ['assets/App-a.js', 'assets/index-b.css', 'assets/font.woff2'],
      { hostType: 'html' }
    )).toEqual(['assets/index-b.css', 'assets/font.woff2']);
    expect(filterDemoModulePreloadDependencies(
      'assets/App-a.js',
      ['assets/panel.js', 'assets/panel.css'],
      { hostType: 'js' }
    )).toEqual(['assets/panel.js', 'assets/panel.css']);
  });

  it('recognizes Demo canonical locale routes for dev serving only', () => {
    expect(isDemoCanonicalRoutePath('/en/demo/')).toBe(true);
    expect(isDemoCanonicalRoutePath('/zh-hans/guides/welcome-to-foliole/')).toBe(true);
    expect(isDemoCanonicalRoutePath('/zh-hant/guides/welcome-to-foliole/')).toBe(true);
    expect(isDemoCanonicalRoutePath('/ja/demo/')).toBe(true);
    expect(isDemoCanonicalRoutePath('/pt/demo/')).toBe(true);
    expect(isDemoCanonicalRoutePath('/nl/demo/')).toBe(false);
    expect(isDemoCanonicalRoutePath('/assets/demo/')).toBe(false);
  });

  it('serves Demo canonical dev routes with an absolute module entry', () => {
    expect(normalizeDemoCanonicalRouteHtml('<script type="module" src="./main.tsx"></script>')).toContain(
      'src="/main.tsx"'
    );
  });

  it('emits the Demo manifest from public bundle asset names', () => {
    const emitted = [];
    const plugin = demoManifestPlugin();

    plugin.generateBundle.call(
      { emitFile: (asset) => emitted.push(asset) },
      {},
      {
        'assets/index-abc.js': { type: 'chunk', fileName: 'assets/index-abc.js' },
        'assets/index-def.css': { type: 'asset', fileName: 'assets/index-def.css', source: '' },
        'assets/styles-stub.js': { type: 'chunk', fileName: 'assets/styles-stub.js' },
        'assets/styles-real.css': { type: 'asset', fileName: 'assets/styles-real.css', source: '' },
        'assets/logo.png': { type: 'asset', fileName: 'assets/logo.png', source: '' }
      }
    );

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ fileName: 'demo-manifest.json', type: 'asset' });
    const manifest = JSON.parse(emitted[0].source);
    expect(manifest.runtime).toEqual({
      entry: 'index.html',
      assets: [
        { path: 'assets/index-abc.js', type: 'script' },
        { path: 'assets/index-def.css', type: 'style' },
        { path: 'assets/styles-real.css', type: 'style' }
      ]
    });
    expect(manifest.contractVersion).toBe(3);
    expect(manifest.publishedLocales.map((locale) => locale.locale)).toEqual([
      'en', 'de', 'es', 'fr', 'hi', 'it', 'ja', 'ko', 'pl', 'pt', 'ru', 'zh-hans', 'zh-hant'
    ]);
    expect(manifest.localePublishPacks[0].topics[0]).toMatchObject({
      slug: 'welcome-to-foliole',
      locale: 'en',
      canonicalPath: '/en/guides/welcome-to-foliole/',
      demoPath: '/en/demo/',
      alternates: expect.arrayContaining([
        { locale: 'zh-hans', hreflang: 'zh-Hans', path: '/zh-hans/guides/welcome-to-foliole/' }
      ])
    });
  });

  it('unwraps Tailwind cascade layers for the Android 9 WebView CSS parser', () => {
    const css = '@layer theme{:root{--spacing:.25rem}}@layer utilities{.flex{display:flex}}@layer components;';

    expect(unwrapCssCascadeLayersForLegacyWebView(css)).toBe(':root{--spacing:.25rem}.flex{display:flex}');
  });

  it('gives channel-color alpha utilities a valid fallback for WebViews without color-mix', () => {
    const modern = '@supports (color:color-mix(in lab, red, red)){.bg-foreground\\/10{background-color:color-mix(in oklab, rgb(var(--color-foreground) / 1) 10%, transparent)}}';
    const css =
      '.bg-foreground\\/10{background-color:color-mix(in srgb, rgb(rgb(var(--color-foreground) / 1) / 1) 10%, transparent)}' +
      '.ring-border\\/35{--tw-ring-color:color-mix(in srgb, rgb(rgb(var(--color-border) / 1) / 1) 3.5%, transparent)}' +
      modern;

    expect(repairAlphaColorFallbacksForLegacyWebView(css)).toBe(
      '.bg-foreground\\/10{background-color:rgb(var(--color-foreground) / 10%)}' +
        '.ring-border\\/35{--tw-ring-color:rgb(var(--color-border) / 3.5%)}' +
        modern
    );
  });
});

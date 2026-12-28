/**
 * Builds the web clipper for each browser from the one source in `extension/`:
 * `.tmp/web-clipper/<browser>/` to load while developing, and `<browser>-<version>.zip` to send to its store.
 * Run: node scripts/build/package-web-clipper.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../..');

export const BROWSER_MANIFESTS = {
  // The store assigns the ID itself and refuses a package that names its own key.
  chrome: (manifest) => ({ ...manifest, key: undefined }),
  firefox: ({ background, ...manifest }) => ({
    ...manifest,
    key: undefined,
    minimum_chrome_version: undefined,
    // Firefox runs the background as an event page, not a service worker.
    background: { scripts: [background.service_worker], type: background.type },
    browser_specific_settings: {
      gecko: {
        // The page's content and address leave the browser, although only for Foliole on the same computer.
        data_collection_permissions: { required: ['browsingActivity', 'websiteContent'] },
        id: 'web-clipper@foliole.app',
        strict_min_version: '140.0'
      }
    },
    // Firefox only lets the user choose a shortcut for a command listed here; none is set in advance.
    commands: { _execute_action: {} },
    // Firefox's own policy turns http into https, which Foliole does not serve on this computer.
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" }
  })
};

export function buildWebClippers({ outputRoot, sourceRoot }) {
  const manifest = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'manifest.json'), 'utf8'));
  return Object.entries(BROWSER_MANIFESTS).map(([browser, adapt]) => {
    const directory = path.join(outputRoot, browser);
    fs.rmSync(directory, { force: true, recursive: true });
    fs.cpSync(sourceRoot, directory, { filter: (file) => path.basename(file) !== '.DS_Store', recursive: true });
    fs.writeFileSync(path.join(directory, 'manifest.json'), `${JSON.stringify(adapt(manifest), null, 2)}\n`);
    return { archive: path.join(outputRoot, `${browser}-${manifest.version}.zip`), directory };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outputRoot = path.join(REPOSITORY_ROOT, '.tmp', 'web-clipper');
  for (const { archive, directory } of buildWebClippers({ outputRoot, sourceRoot: path.join(REPOSITORY_ROOT, 'extension') })) {
    fs.rmSync(archive, { force: true });
    execFileSync('zip', ['-qrX', archive, '.'], { cwd: directory });
    process.stdout.write(`[web-clipper] ${path.relative(REPOSITORY_ROOT, archive)}\n`);
  }
}

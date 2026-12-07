/* global console, process */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { assertMasDistributionContract } from './distribution-contract.mjs';
import {
  loadPinnedCodexHelperRelease, runWithCodexHelperRollForward
} from './codex-helper-release.mjs';
import { installMasDevelopmentApp } from './internal-install.mjs';
import {
  assertExternalPackageOutput, publishArtifactBatch, withTemporaryPackageOutput
} from './package-artifact-lifecycle.mjs';
import { assertMasElectronRuntime } from './mas-electron-runtime.mjs';
import { codexCodeModeHostPath, prepareCodexHelper } from './prepare-codex-helper.mjs';
import { prepareGlobalCaptureHelper } from './prepare-global-capture-helper.mjs';
import { prepareFolioleCli } from './prepare-foliole-cli.mjs';
import { verifyPackagedMacosApp } from './verify-packaged-app.mjs';

export { prepareCodexHelper } from './prepare-codex-helper.mjs';
export { installMasDevelopmentApp } from './internal-install.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const MAS_PUBLISHED_DIRECTORY = path.join(ROOT, 'artifacts/macos/mas-arm64');
const PROFILE_NAMES = {
  cliDistribution: 'Foliole CLI Mac App Store Connect 2026',
  distribution: 'Foliole Mac App Store Connect 2026',
  development: 'Foliole macOS App Development 2026'
};

export function createMasBuilderConfig(base, options) {
  const portableBase = { ...base };
  const outputDirectory = assertExternalPackageOutput(ROOT, options.outputDirectory);
  const target = options.mode === 'development' ? 'mas-dev' : 'mas';
  const common = {
    appId: 'com.campfirium.foliole',
    binaries: [
      'Contents/MacOS/codex', 'Contents/MacOS/codex-code-mode-host', 'Contents/MacOS/Foliole Global Capture'
    ],
    entitlements: 'build/entitlements.mas.plist',
    entitlementsInherit: 'build/entitlements.mas.inherit.plist',
    forceCodeSigning: true,
    hardenedRuntime: true,
    provisioningProfile: options.provisioningProfile,
    signIgnore: ['Contents/Helpers/Foliole CLI\\.app(?:/|$)'],
    sign: 'scripts/macos/sign-mas-app.mjs'
  };
  const config = {
    ...portableBase,
    appId: 'com.campfirium.foliole',
    directories: { ...base.directories, output: outputDirectory },
    electronDist: options.electronDist,
    extraMetadata: { ...(base.extraMetadata ?? {}), folioleBuildChannel: 'mas' },
    extraFiles: [
      ...(base.extraFiles ?? []).filter((entry) => entry.from !== 'build/cli'),
      { from: options.codexPath, to: 'MacOS/codex' },
      { from: codexCodeModeHostPath(options.codexPath), to: 'MacOS/codex-code-mode-host' },
      { from: options.globalCaptureHelperPath, to: 'MacOS/Foliole Global Capture' },
      { from: options.folioleCliPath, to: 'Helpers/Foliole CLI.app' }
    ],
    extraResources: [
      ...base.extraResources,
      { from: 'STORE-LICENSE.md', to: 'STORE-LICENSE.md' },
      { from: 'build/macos/codex-NOTICE.txt', to: 'codex/NOTICE.txt' },
      { from: 'build/macos/codex-LICENSE.txt', to: 'codex/LICENSE' }
    ],
    mac: {
      ...base.mac,
      artifactName: '${productName}-${version}-mac-${arch}.${ext}',
      forceCodeSigning: true,
      target: [target]
    },
    mas: { ...common },
    masDev: { ...common }
  };
  assertMasDistributionContract(config, options.mode);
  return config;
}

export function cleanMasElectronOutput(root = ROOT, remove = rm) {
  return remove(path.join(root, 'dist', 'electron'), { force: true, recursive: true });
}

export function resolveInstallMode(argv = process.argv) {
  return argv.includes('--install');
}

export function resolveAcceptanceAppOutput(argv = process.argv, root = ROOT) {
  const index = argv.indexOf('--acceptance-app-output');
  if (index < 0) return null;
  const value = argv[index + 1]?.trim();
  if (!value) throw new Error('--acceptance-app-output requires a path');
  const allowedRoot = path.resolve(root, '.tmp/artifacts');
  const resolved = path.resolve(root, value);
  const relative = path.relative(allowedRoot, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !resolved.endsWith('.app')) {
    throw new Error('MAS acceptance app output must be an .app child of .tmp/artifacts');
  }
  return resolved;
}

export async function exportMasAcceptanceApp(sourcePath, targetPath, options = {}) {
  await (options.makeDirectory ?? mkdir)(path.dirname(targetPath), { recursive: true });
  const run = options.run ?? spawnSync;
  runStep('export MAS acceptance app', 'ditto', [sourcePath, targetPath], run);
  runStep('verify exported MAS acceptance app', 'codesign', [
    '--verify', '--deep', '--strict', targetPath
  ], run);
}

export function createMasArtifactName(productName, version, arch = 'arm64') {
  return `${productName}-${version}-mac-${arch}.pkg`;
}

function runStep(label, command, args, run = spawnSync) {
  const result = run(command, args, { cwd: ROOT, env: process.env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`${label} failed with exit code ${result.status}`);
}

export function findProvisioningProfile(name) {
  const profilesDirectory = path.join(process.env.HOME ?? '', 'Library/Developer/Xcode/UserData/Provisioning Profiles');
  const listing = execFileSync('find', [profilesDirectory, '-name', '*.provisionprofile', '-type', 'f'], { encoding: 'utf8' });
  const matches = [];
  for (const candidate of listing.trim().split('\n').filter(Boolean)) {
    const metadata = readProvisioningProfileMetadata(candidate);
    if (metadata?.name === name) matches.push({ candidate, createdAt: metadata.createdAt });
  }
  matches.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  if (matches[0]) return matches[0].candidate;
  throw new Error(`Provisioning profile not found in Xcode: ${name}`);
}

export function readProvisioningProfileMetadata(candidate, run = execFileSync) {
  try {
    const decoded = decodeProvisioningProfile(candidate, run);
    const readField = (field) => run('plutil', ['-extract', field, 'raw', '-o', '-', '-'], {
      input: decoded,
      encoding: 'utf8'
    }).trim();
    return { createdAt: readField('CreationDate'), name: readField('Name') };
  } catch {
    return null;
  }
}

function decodeProvisioningProfile(candidate, run) {
  try {
    return run('security', ['cms', '-D', '-i', candidate], { stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return run('openssl', ['smime', '-verify', '-inform', 'DER', '-noverify', '-in', candidate], {
      stdio: ['ignore', 'pipe', 'ignore']
    });
  }
}

async function main() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    throw new Error('Mac App Store packaging requires an arm64 Mac');
  }
  const mode = process.argv.includes('--distribution') ? 'distribution' : 'development';
  const install = resolveInstallMode();
  const acceptanceAppOutput = resolveAcceptanceAppOutput();
  if (install && mode !== 'development') throw new Error('Only the MAS development package can be installed locally');
  if (acceptanceAppOutput && mode !== 'development') {
    throw new Error('Only the MAS development app can be exported for local acceptance');
  }
  const codexRelease = await loadPinnedCodexHelperRelease();
  const codexPath = await prepareCodexHelper({ release: codexRelease });
  console.log(`[codex-helper] build=${codexRelease.version}`);
  if (mode === 'distribution') findProvisioningProfile(PROFILE_NAMES.cliDistribution);
  const folioleCliPath = await prepareFolioleCli({ mode });
  const globalCaptureHelperPath = await prepareGlobalCaptureHelper();
  const electronDist = await assertMasElectronRuntime();
  const provisioningProfile = findProvisioningProfile(PROFILE_NAMES[mode]);
  const base = JSON.parse(await readFile(path.join(ROOT, 'electron/builder.json'), 'utf8'));
  const packageMetadata = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const pkgName = createMasArtifactName(base.productName, packageMetadata.version);
  await cleanMasElectronOutput();
  console.log('[macos-package] stage: BUILDING');
  await runWithCodexHelperRollForward(codexRelease, () => withTemporaryPackageOutput(async (outputDirectory) => {
    const config = createMasBuilderConfig(base, {
      codexPath, electronDist, folioleCliPath, globalCaptureHelperPath, mode, outputDirectory, provisioningProfile
    });
    const configPath = path.join(outputDirectory, `electron-builder-${mode}.json`);
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
    for (const [label, command, args] of [
      ['build', 'npm', mode === 'development' ? ['run', 'build', '--', '--mode', 'internal'] : ['run', 'build']],
      ['security bookmark addon', 'npm', ['run', 'macos:security-bookmarks:build']],
      ['electron compile', 'npm', ['run', 'electron:compile']],
      ['electron-builder', 'npm', ['exec', '--', 'electron-builder', '--config', configPath, '--mac', mode === 'development' ? 'mas-dev' : 'mas', '--arm64', '--publish', 'never']]
    ]) {
      runStep(label, command, args);
    }
    const channelDirectory = path.join(outputDirectory, `${mode === 'development' ? 'mas-dev' : 'mas'}-arm64`);
    const appPath = path.join(channelDirectory, 'Foliole.app');
    await verifyPackagedMacosApp({ appPath, mode });
    if (acceptanceAppOutput) await exportMasAcceptanceApp(appPath, acceptanceAppOutput);
    if (install) await installMasDevelopmentApp({ sourcePath: appPath });
    if (mode === 'distribution') {
      await publishArtifactBatch({
        names: [pkgName], sourceDirectory: channelDirectory, targetDirectory: MAS_PUBLISHED_DIRECTORY
      });
    }
  }), { prepareRelease: (release) => prepareCodexHelper({ release }) });
  console.log(`[macos-package] status: ${install ? 'PACKAGED_AND_INSTALLED' : 'PACKAGED'}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

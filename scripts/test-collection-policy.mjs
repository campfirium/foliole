// Which hosted channel owns each test file. The script and desktop-source collectors take every
// file that no other channel owns, so a new directory is collected without editing a list.
// check-test-collection.mjs fails when a test file ends up in no channel and has no reason below.

const TEST_FILE_PATTERN = /\.test\.[cm]?[jt]sx?$/u;

// Directories with their own channel: android and windows portable jobs, ios and macos on the macOS job.
const SCRIPT_DIRECTORIES_WITH_OWN_CHANNEL = [
  'scripts/android', 'scripts/ios', 'scripts/macos', 'scripts/windows'
];

const SOURCE_DIRECTORIES_WITH_OWN_CHANNEL = ['src/companion', 'src/features', 'src/shared', 'src/store'];

// Tests that no hosted channel runs. Every entry states who runs it instead.
export const UNCOLLECTED_TESTS = new Map([
  ['scripts/desktop/fixed-performance-http.test.mjs',
    'Benchmark payload; fixed-performance-benchmarks.mjs runs it with a mode and output folder.'],
  ['scripts/localization/check-locales.release.test.mjs',
    'Translations are filled at release time; the T7 localization job runs the same check-locales.mjs contract.']
]);

export function normalizeTestPath(filePath) {
  return filePath.replaceAll('\\', '/');
}

export function isTestFilePath(filePath) {
  return TEST_FILE_PATTERN.test(filePath);
}

function isInside(filePath, directories) {
  return directories.some((directory) => filePath === directory || filePath.startsWith(`${directory}/`));
}

export function isScriptTestPath(filePath) {
  const file = normalizeTestPath(filePath);
  return file.startsWith('scripts/') && !isInside(file, SCRIPT_DIRECTORIES_WITH_OWN_CHANNEL);
}

export function isDesktopSourceTestPath(filePath) {
  const file = normalizeTestPath(filePath);
  return file.startsWith('src/') && isTestFilePath(file) && !UNCOLLECTED_TESTS.has(file) &&
    !isInside(file, SOURCE_DIRECTORIES_WITH_OWN_CHANNEL);
}

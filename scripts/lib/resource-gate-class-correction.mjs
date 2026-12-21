// Agents sometimes wrap unit tests or self-gated scripts in the `preview` class. That class also waits for the
// resident desktop session, so such a run stalls for hours. Correct only the commands whose class is certain.

const UNIT_TEST_SCRIPTS = new Set(['test:files', 'test:sqlite:electron']);
const SELF_GATED_SCRIPTS = new Set(['test:e2e:desktop:native:hidden', 'test:e2e:desktop:rc-golden-journey']);
const UNIT_TEST_FILES = ['scripts/test-files.mjs'];
const SELF_GATED_FILES = ['scripts/quality/task-related-tests.mjs', 'scripts/desktop/playwright-desktop-native-hidden.mjs'];

const baseName = (token) => token.replaceAll('\\', '/').split('/').pop();
const endsWithAny = (token, suffixes) => suffixes.some((suffix) => token.replaceAll('\\', '/').endsWith(suffix));

function stripPrefix(command) {
  let index = 0;
  while (index < command.length && (command[index] === 'env' || /^[A-Za-z_][A-Za-z0-9_]*=/u.test(command[index]))) {
    index += 1;
  }
  return command.slice(index);
}

function npmScript(words) {
  const runIndex = words.findIndex((word) => word === 'run' || word === 'run-script');
  if (runIndex === -1) return null;
  return words.slice(runIndex + 1).find((word) => !word.startsWith('-')) ?? null;
}

function classify(command) {
  const words = stripPrefix(command);
  const bin = baseName(words[0] ?? '').replace(/\.(?:exe|cmd)$/u, '').toLowerCase();
  if (bin === 'vitest' || (['npx', 'pnpm', 'yarn', 'bunx'].includes(bin) && words[1] === 'vitest')) return 'unit';
  if (bin === 'npm') {
    const script = npmScript(words);
    if (UNIT_TEST_SCRIPTS.has(script)) return 'unit';
    if (SELF_GATED_SCRIPTS.has(script)) return 'self-gated';
    return null;
  }
  if (bin === 'node' || bin === 'electron') {
    const entry = words.slice(1).find((word) => !word.startsWith('-')) ?? '';
    if (endsWithAny(entry, SELF_GATED_FILES)) return 'self-gated';
    if (endsWithAny(entry, UNIT_TEST_FILES) || entry.replaceAll('\\', '/').includes('/vitest/')) return 'unit';
  }
  return null;
}

export function correctGateClass(className, command) {
  const unchanged = { className, note: null, passthrough: false };
  if (className !== 'preview') return unchanged;
  const kind = classify(command);
  if (kind === 'unit') {
    return { className: 'node-heavy', note: 'class corrected preview -> node-heavy for a unit test command', passthrough: false };
  }
  if (kind === 'self-gated') {
    return { className, note: 'class corrected preview -> none; the command takes the gate itself', passthrough: true };
  }
  return unchanged;
}

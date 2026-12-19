// Desktop, mobile and native tests run in no unit runner. They break when a label, key, class or method
// they look for is renamed or removed, so list the ones that still name something the change dropped.

const SPEC_FILE = /^(?:tests\/(?:desktop|e2e)\/.+\.ts|android\/.*Test.*\.(?:java|kt)|ios\/.*Tests.*\.swift)$/u;
const PRODUCT_FILE = /^(?:(?:src|electron|lib)\/.+\.(?:tsx?|css)|(?:android|ios)\/.+\.(?:java|kt|swift))$/u;
const TEST_CODE = /\.test\.|Tests?[./]|^src\/test\//u;
const QUOTED = /(['"`])((?:(?!\1)[^\\\n]){5,80})\1/gu;
const DECLARED = /\b(?:func|void|fun|class)\s+([A-Za-z_]\w{5,})/gu;
const CSS_CLASS = /\.([a-z][\w-]{5,})(?=[^{}]*[{,])/gu;
// A name that many tests mention says nothing about which of them the change reaches.
const COMMON_NAME_FILES = 10;

export function isSpecFile(file) {
  return SPEC_FILE.test(file);
}

function namesIn(line, file) {
  const patterns = [QUOTED, DECLARED, ...(file.endsWith('.css') ? [CSS_CLASS] : [])];
  return patterns.flatMap((pattern) => [...line.matchAll(pattern)].map((match) => match.at(-1)))
    // A test names a templated id by its fixed prefix.
    .map((name) => name.split('${')[0])
    .filter((name) => name.length >= 5)
    // Import paths and plain lowercase words are not names a test selects by.
    .filter((name) => !/^[.@]|\//u.test(name) && !/^[a-z]+$/u.test(name));
}

export function droppedNames(diff) {
  const removed = new Set();
  const added = new Set();
  let file = '';
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git')) file = line.split(' b/').at(-1);
    else if (/^(?:\+\+\+|---) /u.test(line)) continue;
    else if (!PRODUCT_FILE.test(file) || TEST_CODE.test(file)) continue;
    else if (line.startsWith('-')) namesIn(line.slice(1), file).forEach((name) => removed.add(name));
    else if (line.startsWith('+')) namesIn(line.slice(1), file).forEach((name) => added.add(name));
  }
  return [...removed].filter((name) => !added.has(name));
}

export function affectedSpecs(names, specFiles, readText) {
  const specs = specFiles.map((file) => ({ file, text: readText(file) }));
  const found = new Map();
  for (const name of names) {
    const hits = specs.filter(({ text }) => text.includes(name));
    if (hits.length > COMMON_NAME_FILES) continue;
    for (const { file } of hits) found.set(file, [...(found.get(file) ?? []), name]);
  }
  return [...found].sort(([left], [right]) => left.localeCompare(right));
}

import { folioleMarkdownParser } from './folioleMarkdownParser';

export type MarkdownProjectionTree = ReturnType<typeof folioleMarkdownParser.parse>;
let activeProjection: { source: string; tree: MarkdownProjectionTree | null } | null = null;

let builtTrees: Map<string, MarkdownProjectionTree> | null = null;

// Keep the parse of each declared source until one synchronous editor build ends,
// so passes that run after the line plans can reuse it.
export function withMarkdownProjectionCache<T>(build: () => T): T {
  const previous = builtTrees;
  builtTrees = new Map();
  try { return build(); }
  finally { builtTrees = previous; }
}

// Share one complete-string parse only while a synchronous projection is being built.
export function withMarkdownProjectionParse<T>(source: string, build: () => T): T {
  const previous = activeProjection;
  activeProjection = { source, tree: null };
  try { return build(); }
  finally { activeProjection = previous; }
}

export function parseMarkdownProjectionText(source: string): MarkdownProjectionTree {
  const built = builtTrees?.get(source);
  if (built) return built;
  if (activeProjection?.source !== source) return folioleMarkdownParser.parse(source);
  activeProjection.tree ??= folioleMarkdownParser.parse(source);
  builtTrees?.set(source, activeProjection.tree);
  return activeProjection.tree;
}

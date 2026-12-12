export const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx']);

export const TEST_FILE_PATTERN = /(?:^|\.)(?:test|spec)\.[cm]?[jt]sx?$/;

export const TOPOLOGY_UNITS = [
  {
    id: 'core',
    tier: 'core',
    host: 'shared',
    paths: ['lib/core/', 'lib/clipboard/'],
    role: 'Shared business core; no renderer runtime or host API dependencies.'
  },
  {
    id: 'platform-contract',
    tier: 'platform-contract',
    host: 'shared',
    paths: ['lib/platform/'],
    role: 'Native command ids, payload types, and cross-host contracts.'
  },
  {
    id: 'runtime-adapter',
    tier: 'runtime-adapter',
    host: 'shared',
    paths: ['src/shared/platform/'],
    role: 'Renderer-side runtime adapter facade; not a business truth layer.'
  },
  {
    id: 'desktop-renderer',
    tier: 'renderer-shell',
    host: 'desktop',
    paths: ['src/app/'],
    role: 'Desktop renderer shell and desktop-only renderer composition.'
  },
  {
    id: 'companion-renderer',
    tier: 'renderer-shell',
    host: 'companion',
    paths: ['src/companion/'],
    role: 'Shared Android and iOS companion renderer shell, routing, touch interaction, and mobile density.'
  },
  {
    id: 'demo-renderer',
    tier: 'renderer-shell',
    host: 'demo',
    paths: ['src/demo/'],
    role: 'Demo Web experience host; reuses desktop renderer UI with a thin browser-safe adapter.'
  },
  {
    id: 'renderer-business',
    tier: 'renderer-business',
    host: 'shared',
    paths: ['src/features/', 'src/store/', 'src/shared/'],
    // Demo and settings hydration share the startup theme helper.
    module: /^src\/startupSkeletonDom(?:\.[jt]sx?)?$/,
    role: 'Shared renderer consumers, including UI, helpers and diagnostics.'
  },
  {
    id: 'surface-renderer',
    tier: 'renderer-shell',
    host: 'shared',
    paths: ['src/surfaces/'],
    role: 'Renderer composition for additional application surfaces.'
  },
  {
    id: 'renderer-bootstrap',
    tier: 'renderer-shell',
    host: 'desktop',
    paths: ['src/'],
    role: 'Top-level renderer startup and surface selection.'
  },
  {
    id: 'electron-host',
    tier: 'host-adapter',
    host: 'electron',
    paths: ['electron/'],
    role: 'Electron main, preload, IPC, lifecycle, and desktop runtime glue.'
  },
  {
    id: 'android-host',
    tier: 'host-adapter',
    host: 'android',
    paths: ['android/'],
    role: 'Android native host project and platform resources.'
  },
  {
    id: 'ios-host',
    tier: 'host-adapter',
    host: 'ios',
    paths: ['ios/'],
    role: 'iOS native host project and platform resources.'
  }
];

// A specialized unit can live inside another scan root (e.g. shared/platform).
const unitPaths = TOPOLOGY_UNITS.flatMap((unit) => unit.paths);
export const PRODUCTION_SCAN_DIRS = unitPaths
  .filter((dir) => !unitPaths.some((parent) => parent !== dir && dir.startsWith(parent)))
  .map((dir) => dir.slice(0, -1));

export const HOST_ISOLATION_RULES = [
  {
    from: ['renderer-business', 'runtime-adapter', 'core', 'platform-contract'],
    forbiddenTier: 'renderer-shell',
    kind: 'renderer-shell-import'
  },
  {
    from: [
      'renderer-bootstrap',
      'surface-renderer',
      'desktop-renderer',
      'companion-renderer',
      'demo-renderer',
      'renderer-business',
      'runtime-adapter',
      'core',
      'platform-contract'
    ],
    forbiddenPrefixes: ['electron/', 'android/', 'ios/'],
    kind: 'host-adapter-import'
  },
  {
    from: ['electron-host'],
    forbiddenTier: 'renderer-shell',
    forbiddenPrefixes: ['android/', 'ios/', 'src/features/', 'src/store/'],
    kind: 'host-isolation-import'
  },
  {
    from: ['android-host'],
    forbiddenTier: 'renderer-shell',
    forbiddenPrefixes: ['electron/', 'ios/', 'src/features/', 'src/store/'],
    kind: 'host-isolation-import'
  },
  {
    from: ['ios-host'],
    forbiddenTier: 'renderer-shell',
    forbiddenPrefixes: ['electron/', 'android/', 'src/features/', 'src/store/'],
    kind: 'host-isolation-import'
  }
];

export function resolveTopologyUnit(relativeFile) {
  const normalizedFile = relativeFile.replace(/\\/g, '/');
  if (normalizedFile.startsWith('src/shared/testing/')) return null;
  // Parity fixtures read native and renderer sources from disk for tests only.
  if (/^src\/shared\/parity\/[^/]+\.testSupport\.ts$/.test(normalizedFile)) return null;
  // More specific units (shared/platform) precede their parent (shared).
  // Only direct children of src are startup files. Test helpers and unknown
  // directories must not inherit the desktop bootstrap role.
  return TOPOLOGY_UNITS.find((unit) =>
    unit.module?.test(normalizedFile) || unit.paths.some((prefix) => prefix === 'src/'
      ? /^src\/[^/]+$/.test(normalizedFile)
      : normalizedFile.startsWith(prefix))
  ) ?? null;
}

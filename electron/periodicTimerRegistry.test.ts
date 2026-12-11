// @vitest-environment node

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { expect, it } from 'vitest';

/*
 * Fixed-period timers are only for work no event or known instant can announce. A new one must be listed
 * here with its reason; prefer an event or a one-shot alarm. Self-rescheduling timeouts and native shells
 * are outside what this scan can see.
 */
const REGISTERED: Record<string, { count: number; reason: string; pendingRemoval?: true }> = {
  'electron/externalFolderWatch.ts': { count: 1, reason: 'an unmounted or returning disk and a renamed parent raise no event; reads only each watched root' },
  'electron/externalSearchBackgroundSchedule.ts': { count: 1, reason: 'departed devices expire by the clock' },
  'electron/foregroundTimeRuntime.ts': { count: 1, reason: 'elapsed time has no event; runs only while focused' },
  'src/shared/platform/companion/runtime/companionForegroundTime.ts': { count: 1, reason: 'elapsed time has no event; runs only while active' },
  'src/app/components/WorkspaceRightSidebarPerformancePanel.tsx': { count: 2, reason: 'live metrics while the panel is open' },
  'src/app/components/WorkspaceUpdateAction.tsx': { count: 1, reason: 'visible interface animation' },
  'src/app/components/feed/FeedOpmlSection.tsx': { count: 1, reason: 'visible OPML import progress refresh while importing' },
  'src/companion/CompanionSyncSetupStates.tsx': { count: 1, reason: 'visible approval countdown' },
  'src/features/settings/components/sections/SettingsLogRow.tsx': { count: 1, reason: 'visible recording clock' },
  'src/shared/supportLog/SupportLogPanel.tsx': { count: 1, reason: 'visible recording clock' },
  'src/shared/platform/supportLog/androidFlowMainThread.ts': { count: 1, reason: 'sampling only during a diagnostic recording' },
  'src/shared/platform/supportLog/androidReaderVisibility.ts': { count: 1, reason: 'sampling only during a diagnostic recording' }
};

// Calls, injected defaults and Node's stat polling; type positions (`typeof setInterval`) do not match.
const PERIODIC = /(?<!typeof )\b(?:setInterval|scheduleInterval|watchFile)\s*\(|\?\?\s*globalThis\.setInterval\b/gu;
const SOURCE = /\.(?:ts|tsx|cjs|mjs)$/u;
const NOT_PRODUCT = /\.(?:test|spec)\.|testSupport|\.fixture\.|\/fixtures\/|\.d\.ts$/u;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(file);
    return SOURCE.test(entry.name) && !NOT_PRODUCT.test(file) ? [file] : [];
  });
}

function periodicUses() {
  const root = path.resolve(__dirname, '..');
  return new Map(['electron', 'lib', 'src'].flatMap((top) => sourceFiles(path.join(root, top)))
    .map((file) => [
      path.relative(root, file).split(path.sep).join('/'),
      readFileSync(file, 'utf8').match(PERIODIC)?.length ?? 0
    ] as const)
    .filter(([, count]) => count > 0));
}

it('keeps every fixed-period timer registered with a reason', () => {
  const uses = periodicUses();
  const unregistered = [...uses].filter(([file, count]) => count > (REGISTERED[file]?.count ?? 0));
  const stale = Object.entries(REGISTERED)
    .filter(([file, entry]) => !entry.pendingRemoval && (uses.get(file) ?? 0) < entry.count)
    .map(([file]) => file);
  expect({ unregistered, stale }).toEqual({ unregistered: [], stale: [] });
});

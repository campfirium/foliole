import type { NATIVE_CHANGELOG_COMMANDS } from './nativeChangelogCommands.js';

export interface ChangelogRelease {
  /** Markdown, as the website shows it. */
  content: string;
  publishedAt: string | null;
  summary: string | null;
  version: string;
}

export interface NativeChangelogCommandMap {
  /** The website's changelog, newest first: the saved copy, or a fresh one that replaces it. Null when there is none. */
  [NATIVE_CHANGELOG_COMMANDS.loadChangelog]: {
    args: { locale: string; source: 'network' | 'saved' };
    result: ChangelogRelease[] | null;
  };
}

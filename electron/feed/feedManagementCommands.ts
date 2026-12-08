import { writeFile } from 'node:fs/promises';

import { BrowserWindow, dialog } from 'electron';

import { requestFeedHandoff } from '../../lib/core/feed/feedHandoff.js';
import { listFeedRemoteSources } from '../../lib/core/feed/feedRemoteSources.js';
import { listFeedSubscriptions, removeFeedSubscription, type FeedSubscriptionPatch, updateFeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';
import { buildOpml, type OpmlFeedEntry } from '../../lib/core/feed/opml.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { asString, asStringArray } from '../ipc/commandParsers.js';

import { refreshAllFeedSubscriptions, refreshFeedSubscriptions } from './feedFetcher.js';
import { importFeedSubscriptions } from './feedImport.js';
import {
  createFeedFetcherDeps,
  loadFeedFetchSettings,
  openFeedDatabase,
  queueAutoFullText,
  rescheduleFeedFetching,
  runFeedFetchExclusive,
  saveFeedFetchSettings
} from './feedRuntime.js';

const MANAGEMENT_COMMANDS = new Set<string>([
  NATIVE_COMMANDS.exportFeedSubscriptions,
  NATIVE_COMMANDS.listFeedRemoteSources,
  NATIVE_COMMANDS.requestFeedHandoff,
  NATIVE_COMMANDS.importFeedSubscriptions,
  NATIVE_COMMANDS.loadFeedFetchSettings,
  NATIVE_COMMANDS.refreshFeedSubscriptions,
  NATIVE_COMMANDS.removeFeedSubscription,
  NATIVE_COMMANDS.saveFeedFetchSettings,
  NATIVE_COMMANDS.updateFeedSubscription
]);

export function isFeedManagementCommand(command: string) {
  return MANAGEMENT_COMMANDS.has(command);
}

function optionalString(value: unknown, field: string) {
  if (value === undefined || value === null) return null;
  return asString(value, field);
}

function parseEntries(value: unknown): OpmlFeedEntry[] {
  if (!Array.isArray(value)) throw new Error('entries must be an array.');
  return value.map((raw, index) => {
    const entry = (raw ?? {}) as Record<string, unknown>;
    return {
      feedUrl: asString(entry.feedUrl, `entries[${index}].feedUrl`),
      groupName: optionalString(entry.groupName, `entries[${index}].groupName`),
      siteUrl: optionalString(entry.siteUrl, `entries[${index}].siteUrl`),
      title: optionalString(entry.title, `entries[${index}].title`) ?? ''
    };
  });
}

function parsePatch(value: unknown): FeedSubscriptionPatch {
  const raw = (value ?? {}) as Record<string, unknown>;
  const patch: FeedSubscriptionPatch = {};
  if (raw.title !== undefined) patch.title = asString(raw.title, 'patch.title');
  if (raw.groupName !== undefined) patch.groupName = optionalString(raw.groupName, 'patch.groupName');
  if (raw.allowPrivateNetwork !== undefined) patch.allowPrivateNetwork = raw.allowPrivateNetwork === true;
  if (raw.autoFullText !== undefined) patch.autoFullText = raw.autoFullText === true;
  if (raw.refreshIntervalMinutes !== undefined) {
    const minutes = raw.refreshIntervalMinutes;
    if (minutes !== null && typeof minutes !== 'number') throw new Error('patch.refreshIntervalMinutes must be a number or null.');
    patch.refreshIntervalMinutes = minutes;
  }
  return patch;
}

async function exportSubscriptions() {
  const subscriptions = await runWithDatabaseConnectionOwner(() => listFeedSubscriptions(openFeedDatabase()));
  const window = BrowserWindow.getFocusedWindow();
  const options = { defaultPath: 'Foliole subscriptions.opml', filters: [{ extensions: ['opml', 'xml'], name: 'OPML' }] };
  const selection = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
  if (selection.canceled || !selection.filePath) return null;
  await writeFile(selection.filePath, buildOpml(subscriptions), 'utf8');
  return { count: subscriptions.length, filePath: selection.filePath };
}

/** Subscription management on the fetcher: refresh, OPML, per-source settings and fetch settings. */
export function handleFeedManagementCommand(command: string, args: Record<string, unknown>) {
  switch (command) {
    case NATIVE_COMMANDS.refreshFeedSubscriptions: {
      const deps = createFeedFetcherDeps();
      const sourceIds = args.sourceIds === undefined ? null : asStringArray(args.sourceIds, 'sourceIds');
      return runFeedFetchExclusive(() => sourceIds ? refreshFeedSubscriptions(deps, sourceIds) : refreshAllFeedSubscriptions(deps));
    }
    case NATIVE_COMMANDS.importFeedSubscriptions: {
      const entries = parseEntries(args.entries);
      return runFeedFetchExclusive(() => importFeedSubscriptions(createFeedFetcherDeps(), entries))
        .finally(rescheduleFeedFetching);
    }
    case NATIVE_COMMANDS.exportFeedSubscriptions:
      return exportSubscriptions();
    case NATIVE_COMMANDS.updateFeedSubscription: {
      const patch = parsePatch(args.patch);
      const updated = updateFeedSubscription(openFeedDatabase(), asString(args.id, 'id'), patch);
      rescheduleFeedFetching();
      // Turned on: the newest summary-only posts it already has get their full text too.
      if (patch.autoFullText === true) void queueAutoFullText(updated.id);
      return updated;
    }
    case NATIVE_COMMANDS.removeFeedSubscription:
      removeFeedSubscription(openFeedDatabase(), asString(args.id, 'id'));
      rescheduleFeedFetching();
      return null;
    case NATIVE_COMMANDS.loadFeedFetchSettings:
      return loadFeedFetchSettings();
    case NATIVE_COMMANDS.listFeedRemoteSources:
      return listFeedRemoteSources(openFeedDatabase());
    case NATIVE_COMMANDS.requestFeedHandoff:
      requestFeedHandoff(openFeedDatabase(), asString(args.sourceId, 'sourceId'));
      return null;
    default:
      return saveFeedFetchSettings(args);
  }
}

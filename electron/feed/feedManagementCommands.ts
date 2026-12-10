import { writeFile } from 'node:fs/promises';

import { BrowserWindow, dialog, type WebContents } from 'electron';

import { dismissFeedGaps } from '../../lib/core/feed/feedGaps.js';
import { requestFeedHandoff, requestFeedHandoffAll } from '../../lib/core/feed/feedHandoff.js';
import { listFeedRemoteSources } from '../../lib/core/feed/feedRemoteSources.js';
import { listFeedSubscriptions, removeFeedSubscription, type FeedSubscriptionPatch, updateFeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';
import { buildOpml, type OpmlFeedEntry } from '../../lib/core/feed/opml.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { asString, asStringArray } from '../ipc/commandParsers.js';

import { handleFeedBufferCloudCommand, hasActiveFeedBufferCloudDeploy } from './feedBufferCloudCommands.js';
import { loadFeedBufferSettingsView, saveFeedBufferSettings } from './feedBufferRuntime.js';
import { importFeedSubscriptions } from './feedImport.js';
import {
  assertFeedEnabled,
  createFeedFetcherDeps,
  loadFeedFetchSettings,
  openFeedDatabase,
  queueAutoFullText,
  refreshFeedsWithBuffer,
  rescheduleFeedFetching,
  runFeedFetchExclusive,
  saveFeedFetchSettings,
  syncFeedBufferNow
} from './feedRuntime.js';

const MANAGEMENT_COMMANDS = new Set<string>([
  NATIVE_COMMANDS.exportFeedSubscriptions,
  NATIVE_COMMANDS.listFeedRemoteSources,
  NATIVE_COMMANDS.requestFeedHandoff,
  NATIVE_COMMANDS.importFeedSubscriptions,
  NATIVE_COMMANDS.loadFeedFetchSettings,
  NATIVE_COMMANDS.refreshFeedSubscriptions,
  NATIVE_COMMANDS.removeFeedSubscription,
  NATIVE_COMMANDS.dismissFeedGaps,
  NATIVE_COMMANDS.saveFeedFetchSettings,
  NATIVE_COMMANDS.updateFeedSubscription,
  NATIVE_COMMANDS.loadFeedBufferSettings,
  NATIVE_COMMANDS.saveFeedBufferSettings,
  NATIVE_COMMANDS.startFeedBufferCloudDeploy,
  NATIVE_COMMANDS.respondFeedBufferCloudDeploy,
  NATIVE_COMMANDS.cancelFeedBufferCloudDeploy,
  NATIVE_COMMANDS.syncFeedBuffer
]);

const FETCHING_COMMANDS = new Set<string>([
  NATIVE_COMMANDS.refreshFeedSubscriptions,
  NATIVE_COMMANDS.importFeedSubscriptions,
  NATIVE_COMMANDS.syncFeedBuffer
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
  if (raw.autoFullText !== undefined) patch.autoFullText = raw.autoFullText === true;
  if (raw.localOnly !== undefined) patch.localOnly = raw.localOnly === true;
  if (raw.refreshIntervalMinutes !== undefined) {
    const minutes = raw.refreshIntervalMinutes;
    if (minutes !== null && typeof minutes !== 'number') throw new Error('patch.refreshIntervalMinutes must be a number or null.');
    patch.refreshIntervalMinutes = minutes;
  }
  return patch;
}

function parseBufferSettings(args: Record<string, unknown>) {
  const token = optionalString(args.token, 'token');
  return { enabled: args.enabled === true, url: optionalString(args.url, 'url') ?? '', ...(token === null ? {} : { token }) };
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
export function handleFeedManagementCommand(command: string, args: Record<string, unknown>, owner?: WebContents) {
  if (FETCHING_COMMANDS.has(command)) assertFeedEnabled();
  switch (command) {
    case NATIVE_COMMANDS.refreshFeedSubscriptions: {
      const deps = createFeedFetcherDeps();
      const sourceIds = args.sourceIds === undefined ? null : asStringArray(args.sourceIds, 'sourceIds');
      // A single subscription's "Refresh now" collects from the buffer first too.
      return runFeedFetchExclusive(() => refreshFeedsWithBuffer(deps, sourceIds));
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
    case NATIVE_COMMANDS.dismissFeedGaps:
      dismissFeedGaps(openFeedDatabase(), asString(args.id, 'id'));
      return null;
    case NATIVE_COMMANDS.loadFeedFetchSettings:
      return loadFeedFetchSettings();
    case NATIVE_COMMANDS.listFeedRemoteSources:
      return listFeedRemoteSources(openFeedDatabase());
    case NATIVE_COMMANDS.loadFeedBufferSettings:
      return loadFeedBufferSettingsView();
    case NATIVE_COMMANDS.startFeedBufferCloudDeploy:
    case NATIVE_COMMANDS.respondFeedBufferCloudDeploy:
    case NATIVE_COMMANDS.cancelFeedBufferCloudDeploy:
      return handleFeedBufferCloudCommand(command, args, owner);
    case NATIVE_COMMANDS.saveFeedBufferSettings:
      if (hasActiveFeedBufferCloudDeploy()) throw new Error('A Cloud Fetching operation is in progress.');
      return saveFeedBufferSettings(parseBufferSettings(args), createFeedFetcherDeps().fetch);
    case NATIVE_COMMANDS.syncFeedBuffer:
      return syncFeedBufferNow();
    case NATIVE_COMMANDS.requestFeedHandoff: {
      if (args.all === true) {
        const fetcherDeviceKey = optionalString(args.fetcherDeviceKey, 'fetcherDeviceKey');
        return requestFeedHandoffAll(openFeedDatabase(), fetcherDeviceKey ? { fetcherDeviceKey } : {});
      }
      requestFeedHandoff(openFeedDatabase(), asString(args.sourceId, 'sourceId'));
      return null;
    }
    default:
      return saveFeedFetchSettings(args);
  }
}

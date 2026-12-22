// @vitest-environment node
// Seeded random sync between two computers, a phone and a second phone that starts outside the group. A failure prints its seed and steps; replay it with
// FOLIOLE_SYNC_SIM_SEED. See electron/sync/README-sync-tests.md.
import path from 'node:path';

import { it, vi } from 'vitest';

const ids = vi.hoisted(() => ({ next: null as (() => string) | null }));
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  const randomUUID = () => ids.next?.() ?? actual.randomUUID();
  return { ...actual, default: { ...actual, randomUUID }, randomUUID };
});
vi.mock('../ipc/paths.js', async () => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { resolveAppPaths: () => ({
    app_cache_dir: path.join(desktopRuntime.appRoot, 'cache'), app_config_dir: path.join(desktopRuntime.appRoot, 'config'),
    app_data_dir: path.join(desktopRuntime.appRoot, 'app-data'), app_log_dir: path.join(desktopRuntime.appRoot, 'logs'),
    documents_dir: path.join(desktopRuntime.appRoot, 'Documents')
  }) };
});
vi.mock('./companionLanPayloads.js', async (importOriginal) => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { ...(await importOriginal<typeof import('./companionLanPayloads.js')>()),
    resolveDesktopHostName: () => desktopRuntime.hostName, resolveDesktopPlatformLabel: () => 'desktop' };
});
vi.mock('../../src/shared/platform/companion/runtime/iosCompanionDatabaseBootstrap.js', async () => {
  const { phoneRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  const { createCompanionEditHistorySession } = await import(
    '../../src/shared/platform/companion/editing/companionEditHistorySession.js');
  // One owner per phone library, as one app has: writes check it did not change under them.
  const owners = new Map<string, object>();
  return { getIosCompanionDatabaseOwner: () => {
    const { db, databasePath } = phoneRuntime;
    if (!owners.has(databasePath)) {
      const session = createCompanionEditHistorySession(db as never);
      const run = (task: (db: unknown) => unknown) => task(session);
      // Reads stay outside the writer session, so they cannot join a transaction another task opened.
      const read = (task: (db: unknown) => unknown) => task(db);
      owners.set(databasePath, { databasePath, read, runWriter: run });
    }
    return owners.get(databasePath);
  } };
});
vi.mock('../deviceAnchorStore.js', async (importOriginal) => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { ...(await importOriginal<typeof import('../deviceAnchorStore.js')>()),
    loadDesktopDeviceIdentity: () => Promise.resolve({ anchor_file: '', identity: desktopRuntime.identity }) };
});
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: vi.fn(() => ({})) }));

import { persistCompanionSelectionAnnotation } from '../../src/companion/companionSelectionAnnotationActions.js';

import {
  highlightMadeOnTheOldTextReachesTheComputers, mergedHighlightReachesAStampedPhone, phoneThatMovedAHighlightTakesItsMerge
} from './syncSimulatorAnchorScenarios.testSupport.js';
import {
  cycleAfterThePreviousFolderWasTrashed, foldersMovedIntoEachOther, phoneAndComputerMoveIntoEachOther, threeFoldersMovedInACycle
} from './syncSimulatorCycleScenarios.testSupport.js';
import {
  collectedDeletionsStayDeleted, deletionOutlivesTheMemberThatMadeIt, deviceMergesBackAfterTheGroupCollected,
  mergeRecordsAreCollected,
  phonePurgeOfOldTrashReachesEveryDevice
} from './syncSimulatorHistoryScenarios.testSupport.js';
import {
  expiredPhoneComesBack, fastPhoneHearsItsProviderLeave, overwriteAfterAMergeReachesTheMergedPhone, phoneOverwritesTheGroup, phoneRejoinsByOverwrite,
  phoneRejoinsByOverwriteOnASlowerClock,
  phoneWaitsForAComputerReceivingTheGroup,
  rejoiningPhoneLeavesADepartedComputerOut, rejoinByOverwriteOutlivesAnEarlierDeparture,
  rejoinByOverwriteAfterARemovalAPhoneStillHolds, removedComputerMergesBack,
  secondComputerHearsOfThePhoneThroughTheFirst, phoneHoldingTheLastMembershipLeavesADepartedComputerOut
} from './syncSimulatorMemberScenarios.testSupport.js';
import {
  computerCopyKeepsItsPendingBody, computerKeepsTheLosingBodyOfATrashedResult, itemEditedInAFolderTrashedApartStaysVisible,
  mergeAfterAnEarlierOverwriteKeepsOwnContent,
  noteInAFolderTrashedApartStaysVisible, phoneCopyKeepsItsPendingBody, phoneKeepsTheLosingBodyOfATrashedResult,
  trashOnOneSideKeepsLiveContent
} from './syncSimulatorMergeKeepScenarios.testSupport.js';
import { runMergeSeed } from './syncSimulatorMergeRun.testSupport.js';
import { sourceRemovedBeforeMergingBack } from './syncSimulatorMergeScenario.testSupport.js';
import {
  halfReceivedRestoreOfARemovedComputerIsFilledIn, phoneWaitingForARemovedComputerMergesInstead,
  removingARestoringComputerMergesInstead, restoringComputerThatLeavesIsNotWaitedFor
} from './syncSimulatorRestoreScenarios.testSupport.js';
import { runSeed, selectedSeeds, withWorld } from './syncSimulatorRun.testSupport.js';
import {
  movedIntoPermanentlyDeletedFolder, refusedRecordBesideGoodOnes, slowClockUndoAgainstDeletion
} from './syncSimulatorScenarios.testSupport.js';
import {
  diveFollowsTheKeptCopy, groupReadwiseSetupWinsAMerge, joiningReadwiseSetupFillsAnEmptyGroup, mergeKeepsBothSynonymLists,
  retentionChangeKeepsDueDatesTogether, takingTheGroupDataDropsOwnDailyCounts
} from './syncSimulatorStateScenarios.testSupport.js';

const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
/** A few seeds on a developer's Mac; remote quality runs them all. */
const SEEDS = selectedSeeds(process.env, range(process.env.CI ? 30 : 2));
const STEPS = Number(process.env.FOLIOLE_SYNC_SIM_STEPS ?? 40);

it.each(SEEDS)('keeps computers and phone whole through random sync, seed %i',
  { meta: { calibratedMs: 5_000 }, timeout: 300_000 },
  async seed => { await runSeed(seed, STEPS, next => { ids.next = next; }); });

it.each(SEEDS)('only adds content when a device merges back after random work apart, seed %i',
  { meta: { calibratedMs: 5_000 }, timeout: 300_000 },
  async seed => { await runMergeSeed(seed, next => { ids.next = next; }); });

const SCENARIO = { meta: { calibratedMs: 3_000 }, timeout: 120_000 };
const scenario = (body: Parameters<typeof withWorld>[2]) => () => withWorld(0, next => { ids.next = next; }, body);

it('reclaims deletions the group is past without bringing them back', SCENARIO,
  scenario(collectedDeletionsStayDeleted));
it('merges a device back after the group collected what it still holds', SCENARIO,
  scenario(deviceMergesBackAfterTheGroupCollected));
it('drops merge records once the group is past the merge', SCENARIO, scenario(mergeRecordsAreCollected));
it('keeps an undo made on a slow clock over a later deletion', SCENARIO, scenario(slowClockUndoAgainstDeletion));
it('delivers the rest of a batch around a refused record', SCENARIO, scenario(refusedRecordBesideGoodOnes));
it('keeps a source record a computer removed before merging back', SCENARIO, scenario(sourceRemovedBeforeMergingBack));
it('keeps a phone note moved into a deleted folder syncing from Inbox', SCENARIO, scenario(movedIntoPermanentlyDeletedFolder));
it('undoes the earlier of two moves of folders into each other', SCENARIO, scenario(foldersMovedIntoEachOther));
it('converges folders a phone and a computer moved into each other', SCENARIO, scenario(phoneAndComputerMoveIntoEachOther));
it('undoes one move of a three-folder cycle', SCENARIO, scenario(threeFoldersMovedInACycle));
it('puts the undone folder into Inbox when its old folder is in Trash', SCENARIO,
  scenario(cycleAfterThePreviousFolderWasTrashed));
it('merges a phone that joins by replacing the group, since nothing can fetch from it', SCENARIO,
  scenario(phoneOverwritesTheGroup));
it('lets a computer that only heard of a new phone through another carry on', SCENARIO,
  scenario(secondComputerHearsOfThePhoneThroughTheFirst));
it('takes back what a removed computer wrote when it merges again', SCENARIO, scenario(removedComputerMergesBack));
it('lets an expired phone back only by replacing its library', SCENARIO, scenario(expiredPhoneComesBack));
it('lets a phone that left rejoin by overwrite', SCENARIO, scenario(phoneRejoinsByOverwrite));
it('lets a phone whose clock fell back rejoin by overwrite again', SCENARIO,
  scenario(phoneRejoinsByOverwriteOnASlowerClock));
it('merges instead of waiting when a restoring computer is removed first', SCENARIO,
  scenario(removingARestoringComputerMergesInstead));
it('merges instead of waiting when a restoring computer leaves first', SCENARIO,
  scenario(restoringComputerThatLeavesIsNotWaitedFor));
it('lets a phone merge instead of waiting for a removed computer', SCENARIO,
  scenario(phoneWaitingForARemovedComputerMergesInstead));
it('fills in a half received restore whose computer is removed', SCENARIO,
  scenario(halfReceivedRestoreOfARemovedComputerIsFilledIn));
it('keeps a computer that rejoins by overwrite after another member heard it leave', SCENARIO,
  scenario(rejoinByOverwriteOutlivesAnEarlierDeparture));
it('lets a removed computer rejoin by overwrite when a phone still holds the removal', SCENARIO,
  scenario(rejoinByOverwriteAfterARemovalAPhoneStillHolds));
it('keeps a departed computer out when a phone with an old member list rejoins', SCENARIO,
  scenario(rejoiningPhoneLeavesADepartedComputerOut));
it('keeps a departed computer out when a phone saw the membership it left', SCENARIO,
  scenario(phoneHoldingTheLastMembershipLeavesADepartedComputerOut));
it('has a phone wait for a computer that is receiving the group', SCENARIO,
  scenario(phoneWaitsForAComputerReceivingTheGroup));
it('keeps both synonym lists when a computer merges back', SCENARIO, scenario(mergeKeepsBothSynonymLists));
it('keeps the group Readwise account over a newer one merging back', SCENARIO, scenario(groupReadwiseSetupWinsAMerge));
it('takes a merging computer Readwise account when the group has none', SCENARIO,
  scenario(joiningReadwiseSetupFillsAnEmptyGroup));
it('points a Dive at the copy a merge keeps of a deleted note', SCENARIO, scenario(diveFollowsTheKeptCopy));
it('keeps due dates together when retention changes before a review arrives', SCENARIO,
  scenario(retentionChangeKeepsDueDatesTogether));
it('drops a computer\'s own Topic counts when it takes the group data', SCENARIO,
  scenario(takingTheGroupDataDropsOwnDailyCounts));
it('keeps content one side trashed or permanently deleted before a merge', SCENARIO,
  scenario(trashOnOneSideKeepsLiveContent));
it('keeps the losing body of a result a merging computer finds trashed', SCENARIO,
  scenario(computerKeepsTheLosingBodyOfATrashedResult));
it('keeps the losing body of a result a merging phone finds trashed', SCENARIO,
  scenario(phoneKeepsTheLosingBodyOfATrashedResult));
it('moves a pending body to the copy of a topic the group deleted, on a computer', SCENARIO,
  scenario(computerCopyKeepsItsPendingBody));
it('moves a pending body to the copy of a topic the group deleted, on a phone', SCENARIO,
  scenario(phoneCopyKeepsItsPendingBody));
it('keeps a phone content when it merges after the group was overwritten', SCENARIO,
  scenario(mergeAfterAnEarlierOverwriteKeepsOwnContent));
it('keeps a new note visible when its folder was trashed apart before a merge', SCENARIO,
  scenario(noteInAFolderTrashedApartStaysVisible));
it('keeps an edited item visible when its folder was trashed apart before a merge', SCENARIO,
  scenario(itemEditedInAFolderTrashedApartStaysVisible));
it.each([true, false])('brings a merged highlight to a stamped phone, phone edits first %s', SCENARIO,
  phoneFirst => withWorld(0, next => { ids.next = next; },
    world => mergedHighlightReachesAStampedPhone(world, phoneFirst)));
it('brings a merged highlight to a phone that moved it', SCENARIO,
  scenario(phoneThatMovedAHighlightTakesItsMerge));
it('places a highlight made on the old text of its topic on every device', SCENARIO,
  scenario(world => highlightMadeOnTheOldTextReachesTheComputers(world, persistCompanionSelectionAnnotation)));
it.each([[true, 0], [false, 0], [true, 5 * 60_000], [true, -5 * 60_000]])(
  'brings a merged phone along with an overwrite soon after, synced first %s, clock off %i ms', SCENARIO,
  (syncedFirst, skewMs) => withWorld(0, next => { ids.next = next; },
    world => overwriteAfterAMergeReachesTheMergedPhone(world, { syncedFirst, skewMs })));
it('keeps a phone\'s permanent deletion of old trash until every device has it', SCENARIO,
  scenario(phonePurgeOfOldTrashReachesEveryDevice));
// A phone that leaves tells no one and stays listed, so only its removal lets the group line move on.
it.each([['computer', 'leaves'], ['computer', 'is removed'], ['phone', 'is removed']] as const)(
  'keeps a permanent deletion only one device received when the %s that made it %s', SCENARIO,
  (goneIs, how) => withWorld(0, next => { ids.next = next; },
    world => deletionOutlivesTheMemberThatMadeIt(world, { goneIs, how })));
it('tells a phone with a fast clock that the computer it joined through left', SCENARIO,
  scenario(fastPhoneHearsItsProviderLeave));

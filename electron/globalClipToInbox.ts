import { electronClipboardAccess, type ClipboardEvidenceAccess } from './clipboardAccess.js';
import { waitForDatabaseReady } from './database/databaseReadiness.js';
import { appendMainProcessDiagnosticLog } from './diagnostics/mainProcessDiagnostics.js';
import {
  prepareGlobalCapturePanelWindow,
  raiseGlobalCapturePanelWindow,
  showGlobalCapturePanel,
  type GlobalCapturePanelResult
} from './globalCapturePanel.js';
import {
  createClipboardRestoreContext,
  hasClipboardChanged,
  readClipboardSnapshot,
  readRestorableClipboardSnapshot
} from './globalClipClipboardEvidence.js';
import { prepareGlobalClipDesktopToastWindow, showGlobalClipDesktopToast } from './globalClipDesktopToast.js';
import type { GlobalClipDesktopToast, GlobalClipToastStatus } from './globalClipDesktopToastState.js';
import { handleGlobalCapturePanelResult, importWithGlobalClipToast } from './globalClipImportRunner.js';
import {
  presentGlobalClipIssue,
  reportGlobalClipCopyIssue,
  type GlobalClipIssueStatus
} from './globalClipIssueDialog.js';
import { runClipboardImport } from './ipc/importClipboard.js';
import { runMacosGlobalClipCopy } from './macosGlobalClipCopy.js';
import { runWindowsGlobalClipCopy } from './windowsGlobalClipCopy.js';

export interface GlobalClipToInboxDeps {
  clipboardRef?: ClipboardEvidenceAccess;
  log?: typeof appendMainProcessDiagnosticLog;
  platform?: NodeJS.Platform;
  runImport?: typeof runClipboardImport;
  runMacosCopy?: typeof runMacosGlobalClipCopy;
  runWindowsCopy?: typeof runWindowsGlobalClipCopy;
  prepareCapturePanel?: () => void;
  raiseCapturePanel?: () => boolean;
  prepareDesktopToast?: () => void;
  showCapturePanel?: (draft?: string) => Promise<GlobalCapturePanelResult>;
  showDesktopToast?: (status: GlobalClipToastStatus) => GlobalClipDesktopToast;
  presentIssue?: (status: GlobalClipIssueStatus) => Promise<boolean>;
  waitForReady?: typeof waitForDatabaseReady;
}

let globalCaptureInFlight = false;

async function runCopyAttempt(args: {
  platform: NodeJS.Platform;
  runMacosCopy: typeof runMacosGlobalClipCopy;
  runWindowsCopy: typeof runWindowsGlobalClipCopy;
}) {
  if (args.platform === 'darwin') return args.runMacosCopy();
  return {
    copyWritten: args.platform === 'win32' && await args.runWindowsCopy(),
    permission: 'granted' as const
  };
}

export async function runGlobalClipToInbox(deps: GlobalClipToInboxDeps = {}, source: 'selection' | 'panel' = 'selection') {
  const clipboardRef = deps.clipboardRef ?? electronClipboardAccess;
  const log = deps.log ?? appendMainProcessDiagnosticLog;
  const runImport = deps.runImport ?? runClipboardImport;
  const platform = deps.platform ?? (deps.runWindowsCopy ? 'win32' : process.platform);
  const showCapturePanel = deps.showCapturePanel ?? showGlobalCapturePanel;
  const waitForReady = deps.waitForReady ?? waitForDatabaseReady;
  const showDesktopToast = deps.showDesktopToast ?? showGlobalClipDesktopToast;
  const presentIssue = deps.presentIssue ?? presentGlobalClipIssue;
  if (globalCaptureInFlight) {
    (deps.raiseCapturePanel ?? raiseGlobalCapturePanelWindow)();
    log('global_clip_capture_in_flight', {}, 'info');
    return null;
  }
  globalCaptureInFlight = true;
  try {
    if (source === 'panel') {
      return await captureFromPanel({ log, presentIssue, runImport, showCapturePanel, showDesktopToast, waitForReady });
    }
    return await runGlobalClipToInboxOnce({
      clipboardRef,
      log,
      runImport,
      runMacosCopy: deps.runMacosCopy ?? runMacosGlobalClipCopy,
      runWindowsCopy: deps.runWindowsCopy ?? runWindowsGlobalClipCopy,
      platform,
      showCapturePanel,
      showDesktopToast,
      presentIssue,
      waitForReady
    });
  } finally {
    globalCaptureInFlight = false;
  }
}

async function runGlobalClipToInboxOnce(args: {
  clipboardRef: NonNullable<GlobalClipToInboxDeps['clipboardRef']>;
  log: NonNullable<GlobalClipToInboxDeps['log']>;
  runImport: typeof runClipboardImport;
  runMacosCopy: typeof runMacosGlobalClipCopy;
  runWindowsCopy: typeof runWindowsGlobalClipCopy;
  platform: NodeJS.Platform;
  showCapturePanel: NonNullable<GlobalClipToInboxDeps['showCapturePanel']>;
  showDesktopToast: NonNullable<GlobalClipToInboxDeps['showDesktopToast']>;
  presentIssue: NonNullable<GlobalClipToInboxDeps['presentIssue']>;
  waitForReady: typeof waitForDatabaseReady;
}) {
  let before: Awaited<ReturnType<typeof readRestorableClipboardSnapshot>>;
  let copyResult;
  try {
    before = await readRestorableClipboardSnapshot(args.clipboardRef);
    copyResult = await runCopyAttempt({
      platform: args.platform,
      runMacosCopy: args.runMacosCopy,
      runWindowsCopy: args.runWindowsCopy
    });
  } catch (error) {
    args.log('global_clip_copy_adapter_failed', { error });
    await args.presentIssue('copyFailed');
    return null;
  }
  if (await reportGlobalClipCopyIssue(copyResult.permission, args.log, args.presentIssue)) return null;
  const after = await readClipboardSnapshot(args.clipboardRef);
  if (copyResult.copyWritten || hasClipboardChanged(before.snapshot, after)) {
    const toast = args.showDesktopToast('pending');
    return importWithGlobalClipToast({
      clipboardRestore: {
        clipboardRef: args.clipboardRef,
        context: createClipboardRestoreContext(before, after)
      },
      log: args.log,
      run: args.runImport,
      presentIssue: args.presentIssue,
      toast,
      waitForReady: args.waitForReady
    });
  }
  return captureFromPanel(args);
}

async function captureFromPanel(
  args: Omit<Parameters<typeof handleGlobalCapturePanelResult>[0], 'panelResult'> & {
    showCapturePanel: (draft?: string) => Promise<GlobalCapturePanelResult>;
  }
) {
  args.log('global_clip_opening_capture_panel', {}, 'info');
  let panelResult = await args.showCapturePanel();
  for (;;) {
    const result = await handleGlobalCapturePanelResult({ ...args, panelResult });
    if (result || panelResult.type !== 'text') return result;
    // Typed text exists nowhere else, so a failed save hands it back until it is stored or dismissed.
    args.log('global_clip_reopening_unsaved_text', {}, 'warn');
    panelResult = await args.showCapturePanel(panelResult.text);
  }
}

export function prepareGlobalClipToInboxWindows(deps: GlobalClipToInboxDeps = {}) {
  if ((deps.platform ?? process.platform) !== 'win32') return false;
  (deps.prepareCapturePanel ?? prepareGlobalCapturePanelWindow)();
  (deps.prepareDesktopToast ?? prepareGlobalClipDesktopToastWindow)();
  return true;
}

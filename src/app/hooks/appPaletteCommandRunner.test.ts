import { afterEach, describe, expect, it, vi } from 'vitest';

import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { installDemoRuntimeController } from '../../shared/platform/runtime/demoRuntime';
import { closeFeedView, isFeedViewOpen, openFeedView } from '../components/feed/feedViewStore';

const demoNoticeMocks = vi.hoisted(() => ({ showDemoOperationNotice: vi.fn() }));
vi.mock('../../shared/ui/DemoOperationNotice', () => demoNoticeMocks);

import { createPaletteCommandRunner } from './appPaletteCommandRunner';

type RunnerArgs = Parameters<typeof createPaletteCommandRunner>[0];

function installDemoRuntime(isDemo: boolean) {
  const state = {
    clearError: null, importError: null, importedTopicCount: 0,
    isDemo, manualAdvanceDays: 0, previewDay: 0, startedAt: null
  };
  installDemoRuntimeController({
    clearLocalData: () => Promise.resolve(false),
    continueToNextPreviewDay: () => undefined,
    getNowIso: (date) => date.toISOString(),
    getState: () => state,
    importMarkdown: () => Promise.resolve({ ignoredCount: 0, importedTopicCount: 0 }),
    subscribe: () => () => undefined
  });
}

afterEach(() => {
  installDemoRuntime(false);
  demoNoticeMocks.showDemoOperationNotice.mockReset();
});

function createRunner(overrides: Partial<Parameters<typeof createPaletteCommandRunner>[0]> = {}) {
  const args = {
    paletteItems: [],
    recordRecentCommand: vi.fn(),
    redoWorkspaceAction: vi.fn(() => false),
    setCommandPaletteOpen: vi.fn(),
    undoWorkspaceAction: vi.fn(() => false),
    ...overrides
  } as RunnerArgs;
  return { args, run: createPaletteCommandRunner(args) };
}

describe('createPaletteCommandRunner', () => {
  it('keeps non-demonstrable Demo commands visible but intercepts their execution', () => {
    installDemoRuntime(true);
    const openLocalFile = vi.fn();
    const demoOperationTranslate = vi.fn((key: string) => key);
    const { args, run } = createRunner({
      demoOperationTranslate,
      openLocalFile,
      paletteItems: [{ enabled: true, id: APP_COMMAND_IDS.openLocalFile, title: 'Open File' }]
    });

    run(APP_COMMAND_IDS.openLocalFile);

    expect(openLocalFile).not.toHaveBeenCalled();
    expect(demoNoticeMocks.showDemoOperationNotice).toHaveBeenCalledWith(demoOperationTranslate);
    expect(args.setCommandPaletteOpen).toHaveBeenCalledWith(false);
  });

  it('runs the contextual source update command outside the command palette catalog', () => {
    const reviewSourceUpdate = vi.fn();
    const { args, run } = createRunner({ reviewSourceUpdate });

    run(APP_COMMAND_IDS.reviewSourceUpdate);

    expect(reviewSourceUpdate).toHaveBeenCalledTimes(1);
    expect(args.recordRecentCommand).toHaveBeenCalledWith(APP_COMMAND_IDS.reviewSourceUpdate);
  });

  it('reruns app undo against fresh workspace state even when the palette item snapshot is disabled', () => {
    const undoWorkspaceAction = vi.fn(() => true);
    const { args, run } = createRunner({
      paletteItems: [{ enabled: false, id: APP_COMMAND_IDS.undo, title: 'Undo' }],
      undoWorkspaceAction
    });

    run(APP_COMMAND_IDS.undo);

    expect(undoWorkspaceAction).toHaveBeenCalledTimes(1);
    expect(args.recordRecentCommand).toHaveBeenCalledWith(APP_COMMAND_IDS.undo);
  });

  it('rechecks document scrolling at execution time when the palette snapshot is stale', () => {
    const scrollDocumentBottom = vi.fn(() => true);
    const { args, run } = createRunner({
      paletteItems: [{ enabled: false, id: APP_COMMAND_IDS.scrollDocumentBottom, title: 'Scroll down' }],
      scrollDocumentBottom
    });

    run(APP_COMMAND_IDS.scrollDocumentBottom);

    expect(scrollDocumentBottom).toHaveBeenCalledTimes(1);
    expect(args.recordRecentCommand).toHaveBeenCalledWith(APP_COMMAND_IDS.scrollDocumentBottom);
  });

  it('rechecks navigation at execution time when the palette snapshot is stale', () => {
    const goBack = vi.fn();
    const { args, run } = createRunner({
      goBack,
      paletteItems: [{ enabled: false, id: APP_COMMAND_IDS.goBack, title: 'Go back' }]
    });

    run(APP_COMMAND_IDS.goBack);

    expect(goBack).toHaveBeenCalledTimes(1);
    expect(args.recordRecentCommand).toHaveBeenCalledWith(APP_COMMAND_IDS.goBack);
  });
});

describe('createPaletteCommandRunner in Feed', () => {
  it('keeps Feed open for global tools and leaves it only for commands that show library content', () => {
    const onOpenWorkspaceSearch = vi.fn();
    const onOpenCommandPalette = vi.fn();
    const openMaterialHistory = vi.fn();
    const onToggleImmersiveMode = vi.fn();
    const { run } = createRunner({
      onOpenCommandPalette,
      onOpenWorkspaceSearch,
      onToggleImmersiveMode,
      openMaterialHistory,
      paletteItems: [
        { enabled: true, id: APP_COMMAND_IDS.openWorkspaceSearch, title: 'Search' },
        { enabled: true, id: APP_COMMAND_IDS.openCommandPalette, title: 'Commands' },
        { enabled: true, id: APP_COMMAND_IDS.openMaterialHistory, title: 'History' },
        { enabled: true, id: APP_COMMAND_IDS.toggleImmersiveMode, title: 'Reading mode' }
      ]
    });
    openFeedView();

    run(APP_COMMAND_IDS.openWorkspaceSearch);
    run(APP_COMMAND_IDS.openCommandPalette);
    run(APP_COMMAND_IDS.openMaterialHistory);

    expect(onOpenWorkspaceSearch).toHaveBeenCalledTimes(1);
    expect(onOpenCommandPalette).toHaveBeenCalledTimes(1);
    expect(openMaterialHistory).toHaveBeenCalledTimes(1);
    expect(isFeedViewOpen()).toBe(true);

    run(APP_COMMAND_IDS.toggleImmersiveMode);

    expect(onToggleImmersiveMode).toHaveBeenCalledTimes(1);
    expect(isFeedViewOpen()).toBe(false);
    closeFeedView();
  });
});

it('blocks hidden Main fresh-state and contextual commands while Feed is open', () => {
  const undoWorkspaceAction = vi.fn(() => true);
  const redoWorkspaceAction = vi.fn(() => true);
  const goBack = vi.fn();
  const goForward = vi.fn();
  const goParent = vi.fn();
  const goToLastChild = vi.fn();
  const reviewSourceUpdate = vi.fn();
  const { run } = createRunner({
    goBack,
    goForward,
    goParent,
    goToLastChild,
    redoWorkspaceAction,
    reviewSourceUpdate,
    undoWorkspaceAction
  });
  openFeedView();

  for (const id of [
    APP_COMMAND_IDS.undo,
    APP_COMMAND_IDS.redo,
    APP_COMMAND_IDS.goBack,
    APP_COMMAND_IDS.goForward,
    APP_COMMAND_IDS.goParent,
    APP_COMMAND_IDS.goToLastChild,
    APP_COMMAND_IDS.reviewSourceUpdate
  ]) {
    run(id);
  }

  expect(undoWorkspaceAction).not.toHaveBeenCalled();
  expect(redoWorkspaceAction).not.toHaveBeenCalled();
  expect(goBack).not.toHaveBeenCalled();
  expect(goForward).not.toHaveBeenCalled();
  expect(goParent).not.toHaveBeenCalled();
  expect(goToLastChild).not.toHaveBeenCalled();
  expect(reviewSourceUpdate).not.toHaveBeenCalled();
  closeFeedView();
});

describe('createPaletteCommandRunner go-to commands', () => {
  const goToItems = [
    { enabled: true, id: APP_COMMAND_IDS.goToFlow, title: 'Go to Flow' },
    { enabled: true, id: APP_COMMAND_IDS.goToFeed, title: 'Go to Feed' },
    { enabled: true, id: APP_COMMAND_IDS.goToMain, title: 'Go to Main' }
  ];

  it('lands on Feed and Main and stays there when pressed again', () => {
    const { run } = createRunner({ isReviewMode: false, paletteItems: goToItems });

    run(APP_COMMAND_IDS.goToFeed);
    run(APP_COMMAND_IDS.goToFeed);
    expect(isFeedViewOpen()).toBe(true);

    run(APP_COMMAND_IDS.goToMain);
    run(APP_COMMAND_IDS.goToMain);
    expect(isFeedViewOpen()).toBe(false);
  });

  it('leaves Flow before going to Feed or Main', () => {
    const exitReviewSession = vi.fn();
    const exitStudyMode = vi.fn();
    const { run } = createRunner({ exitReviewSession, exitStudyMode, isReviewMode: true, paletteItems: goToItems });

    run(APP_COMMAND_IDS.goToFeed);
    expect(exitReviewSession).toHaveBeenCalledTimes(1);
    expect(exitStudyMode).toHaveBeenCalledTimes(1);
    expect(isFeedViewOpen()).toBe(true);

    run(APP_COMMAND_IDS.goToMain);
    expect(exitStudyMode).toHaveBeenCalledTimes(2);
    expect(isFeedViewOpen()).toBe(false);
  });

  it('enters Flow from Feed and does nothing when already in Flow', () => {
    const startReviewSession = vi.fn(() => true);
    const startStudyMode = vi.fn();
    const openNotesView = vi.fn();
    const exitStudyMode = vi.fn();
    const idle = createRunner({ exitStudyMode, isReviewMode: false, openNotesView, paletteItems: goToItems, startReviewSession, startStudyMode });
    openFeedView();

    idle.run(APP_COMMAND_IDS.goToFlow);
    expect(isFeedViewOpen()).toBe(false);
    expect(startStudyMode).toHaveBeenCalledWith({ force: true });

    const inFlow = createRunner({ exitStudyMode, isReviewMode: true, paletteItems: goToItems, startReviewSession, startStudyMode });
    inFlow.run(APP_COMMAND_IDS.goToFlow);
    expect(startReviewSession).toHaveBeenCalledTimes(1);
    expect(exitStudyMode).not.toHaveBeenCalled();
  });

  it('leaves Flow when toggling Feed open from the rail or palette', () => {
    const exitReviewSession = vi.fn();
    const exitStudyMode = vi.fn();
    const { run } = createRunner({
      exitReviewSession,
      exitStudyMode,
      isReviewMode: true,
      paletteItems: [{ enabled: true, id: APP_COMMAND_IDS.toggleFeedView, title: 'Open Feed' }]
    });

    run(APP_COMMAND_IDS.toggleFeedView);
    expect(exitReviewSession).toHaveBeenCalledTimes(1);
    expect(exitStudyMode).toHaveBeenCalledTimes(1);
    expect(isFeedViewOpen()).toBe(true);

    run(APP_COMMAND_IDS.toggleFeedView);
    expect(isFeedViewOpen()).toBe(false);
  });
});

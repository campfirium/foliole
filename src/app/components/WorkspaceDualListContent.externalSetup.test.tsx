import { fireEvent, screen } from '@testing-library/react';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { openAllFolderSections } from '../../features/nodes/components/folderSectionOpenState.testSupport';
import { APP_LANGUAGE_STORAGE_KEY } from '../../shared/localization/appLanguage';
import { preloadTranslationCatalog } from '../../shared/localization/translations';

import { renderWorkspaceContent } from './WorkspaceDualListContent.testUtils';

beforeAll(async () => {
  await Promise.all([
    preloadTranslationCatalog('en'),
    preloadTranslationCatalog('zh-Hans')
  ]);
});

beforeEach(() => {
  window.localStorage.clear();
  openAllFolderSections();
});

it('opens External folder settings from the Connect folder row', () => {
  const onOpenExternalLibrarySettings = vi.fn();
  const onOpenExternalSelection = vi.fn();

  renderWorkspaceContent({
    isExternalViewOpen: true,
    onOpenExternalLibrarySettings,
    onOpenExternalSelection
  });

  const setupRow = screen.getByRole('treeitem', { name: 'Connect folder' });
  expect(screen.getByRole('treeitem', { name: 'External' })).toHaveAttribute('aria-selected', 'true');
  expect(setupRow).toHaveAttribute('aria-selected', 'false');

  fireEvent.click(setupRow);
  expect(onOpenExternalSelection).toHaveBeenCalledWith({ kind: 'root' });
  expect(onOpenExternalLibrarySettings).toHaveBeenCalledTimes(1);
});

it('shows the localized reference section and setup action in Chinese', () => {
  window.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'zh-Hans');

  renderWorkspaceContent({
    isExternalViewOpen: true
  });

  expect(screen.getByRole('treeitem', { name: '参考' })).toBeInTheDocument();
  expect(screen.getByRole('treeitem', { name: '连接文件夹' })).toBeVisible();
  expect(screen.queryByRole('treeitem', { name: '参考文件夹' })).toBeNull();
});

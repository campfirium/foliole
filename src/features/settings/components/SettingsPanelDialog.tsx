import type { ReactNode, Ref } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { isDesktopRuntime } from '../../../shared/platform/runtime';
import { AppDialog, AppDialogContent, AppDialogOverlay, AppDialogPortal, AppDialogTitle, settingsDialogSurfaceClassName } from '../../../shared/ui';
import { settingsDialogGrid, settingsDialogPane, settingsDialogPaneBody, settingsDialogPaneHeader } from '../../../shared/ui/settingsDialogBounds';
import { useHotkeySettings } from '../context/HotkeySettingsProvider';
import type { SettingsCategoryId } from '../model/settingsPanelOptions';
import type { SettingsSearchResult } from '../model/settingsSearch';

import { SettingsExternalFoldersWindowsNote } from './SettingsExternalFoldersWindowsNote';
import {
  SettingsCategoryContent,
  type SettingsCategoryContentProps
} from './SettingsPanelSections';
import { SettingsSearchBox } from './SettingsSearchBox';
import { SettingsSidebar } from './SettingsSidebar';
import { useSettingsPanelDrag } from './useSettingsPanelDrag';

import { definedProps } from '@/shared/lib/definedProps';

function resolveSettingsOverlayClassName(args: {
  isBackdropTransparent: boolean;
  isPreviewActive: boolean;
}) {
  return args.isPreviewActive || args.isBackdropTransparent ? 'bg-transparent' : undefined;
}

export type SettingsPanelCategoryProps = Omit<
  SettingsCategoryContentProps,
  'hotkeyItems' | 'onHotkeyReset' | 'onHotkeyResetAll' | 'onHotkeyUpdate' |
  'onRequestedCommandConsumed' | 'requestedCommandId'
>;

type SettingsPanelDialogProps = {
  activeCategory: SettingsCategoryId;
  activeResultIndex: number;
  categoryProps: SettingsPanelCategoryProps;
  contentNotice?: ReactNode;
  description: string;
  headerNotice?: ReactNode;
  hiddenCategoryIds?: SettingsCategoryId[];
  hotkeys: ReturnType<typeof useHotkeySettings>;
  headerActions?: ReactNode;
  isBackdropTransparent: boolean;
  isPreviewActive: boolean;
  onActiveResultIndexChange: (index: number) => void;
  onClose: () => void;
  onSearchQueryChange: (query: string) => void;
  onSearchResultSelect: (result: SettingsSearchResult) => void;
  scrollContainerRef: Ref<HTMLDivElement>;
  searchQuery: string;
  searchResults: SettingsSearchResult[];
  setActiveCategory: (category: SettingsCategoryId) => void;
  title: string;
};

function SettingsPanelDialogBody(props: SettingsPanelDialogProps & {
  dragHandle: ReturnType<typeof useSettingsPanelDrag>['handle'] | undefined;
}) {
  const t = useTranslation();
  return (
    <>
      <SettingsSidebar
        activeCategory={props.activeCategory}
        {...definedProps({ brandBadge: props.categoryProps.previewDesktopSettings ? 'Demo' : undefined })}
        {...definedProps({ hiddenCategoryIds: props.hiddenCategoryIds })}
        setActiveCategory={props.setActiveCategory}
      />
      <div className={settingsDialogPane}>
        <div className={`${settingsDialogPaneHeader} justify-end`}>
          {props.headerNotice ? (
            <div className="min-w-0 flex-1 px-5">{props.headerNotice}</div>
          ) : (
            <>
              {props.dragHandle ? (
                <div aria-hidden="true" className="h-full flex-1 cursor-grab touch-none select-none active:cursor-grabbing" {...props.dragHandle} />
              ) : null}
              <SettingsSearchBox
                activeResultIndex={props.activeResultIndex}
                onActiveResultIndexChange={props.onActiveResultIndexChange}
                onQueryChange={props.onSearchQueryChange}
                onSelectResult={props.onSearchResultSelect}
                placeholder={t('settings.search.placeholder')}
                query={props.searchQuery}
                results={props.searchResults}
                showActionTips={!props.categoryProps.previewDesktopSettings && isDesktopRuntime()}
              />
            </>
          )}
        </div>
        <div className={settingsDialogPaneBody} ref={props.scrollContainerRef}>
          {props.contentNotice ? <div className="mb-6 px-settings-panel-x">{props.contentNotice}</div> : null}
          <div className="mb-7 px-5 pb-6">
            <div className="flex items-center gap-3">
              <AppDialogTitle>{props.title}</AppDialogTitle>
              {props.headerActions ? (
                <div
                  className={
                    props.activeCategory === 'mouse-gestures' ? 'ml-auto shrink-0' : 'shrink-0'
                  }
                >
                  {props.headerActions}
                </div>
              ) : null}
            </div>
            {props.description ? <p className="mt-1 max-w-[760px] text-sm leading-6 text-muted-foreground">{props.description}</p> : null}
            {props.activeCategory === 'external-search' ? <SettingsExternalFoldersWindowsNote /> : null}
          </div>
          <SettingsCategoryContent {...props.categoryProps} {...props.hotkeys} />
        </div>
      </div>
    </>
  );
}

export function SettingsPanelDialog(props: SettingsPanelDialogProps) {
  const t = useTranslation();
  const drag = useSettingsPanelDrag();
  const canDrag = !props.categoryProps.previewDesktopSettings;
  return (
    <AppDialog modal open onOpenChange={(open) => !open && props.onClose()}>
      <AppDialogPortal>
        <AppDialogOverlay aria-label={t('settings.overlay.aria')} className={resolveSettingsOverlayClassName(props)} onClick={props.isPreviewActive ? undefined : props.onClose} role="presentation" />
        {props.isPreviewActive ? <div className="fixed inset-0 z-modal-overlay" /> : null}
        <AppDialogContent
          aria-label={t('settings.dialog.aria')}
          aria-describedby={undefined}
          className={settingsDialogSurfaceClassName(`${settingsDialogGrid} ${canDrag ? '[-webkit-app-region:no-drag]' : ''} ${props.isPreviewActive ? 'pointer-events-none opacity-0' : ''}`)}
          data-settings-root-dialog="true"
          inert={props.isPreviewActive}
          ref={drag.panelRef}
          onEscapeKeyDown={(event) => {
            if (props.searchQuery.trim().length > 0) {
              event.preventDefault();
            }
          }}
        >
          <SettingsPanelDialogBody {...props} dragHandle={canDrag ? drag.handle : undefined} />
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

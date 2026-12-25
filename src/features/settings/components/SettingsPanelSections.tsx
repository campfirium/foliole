import type { ReactNode } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../../shared/localization/translations';
import type {
  ExternalSourceSettingsFolder,
  ExternalSourceSettingsFolderPatch
} from '../../../shared/platform/externalSourceSettingsRepository';
import type { HotkeySettingItem, HotkeyUpdateResult } from '../model/hotkeySettings';
import type { SettingsDesktopAdapters } from '../model/settingsDesktopAdapters';
import {
  type SettingsCategoryId
} from '../model/settingsPanelOptions';
import type { WorkspaceSurfaceTarget } from '../model/workspaceSurfaceScope';

import { HotkeySettingsSection } from './HotkeySettingsSection';
import { SettingsAboutSection } from './sections/SettingsAboutSection';
import { SettingsAppearanceSection } from './sections/SettingsAppearanceSection';
import { SettingsBackupsSection } from './sections/SettingsBackupsSection';
import { SettingsCompanionSyncSection } from './sections/SettingsCompanionSyncSection';
import { SettingsDocumentMenuSection } from './sections/SettingsDocumentMenuSection';
import { SettingsEditorSection } from './sections/SettingsEditorSection';
import { SettingsExternalSearchSection } from './sections/SettingsExternalSearchSection';
import { SettingsGeneralSection } from './sections/SettingsGeneralSection';
import { SettingsImportPageSection } from './sections/SettingsImportPageSection';
import { SettingsImportSection } from './sections/SettingsImportSection';
import { SettingsMouseGesturesSection } from './sections/SettingsMouseGesturesSection';
import { SettingsPublishingSection } from './sections/SettingsPublishingSection';
import { SettingsRailSection } from './sections/SettingsRailSection';
import { SettingsRemindersSection } from './sections/SettingsRemindersSection';
import { SettingsReviewSection } from './sections/SettingsReviewSection';
import { SettingsTypographySection } from './sections/SettingsTypographySection';
import { SettingsWebDavSyncSection } from './sections/SettingsWebDavSyncSection';
import { SettingsWebLookupSection } from './sections/SettingsWebLookupSection';

import { definedProps } from '@/shared/lib/definedProps';

export interface SettingsCategoryContentProps {
  activeCategory: SettingsCategoryId;
  desktopAdapters?: SettingsDesktopAdapters;
  assetsPath: string;
  errorByLocation: Record<'assets_dir' | 'inbox' | 'library_home' | 'mirror', string | null>;
  externalSearchError: string | null;
  externalSearchFeedback: string | null;
  externalSearchFolders: ExternalSourceSettingsFolder[];
  hotkeyItems: HotkeySettingItem[];
  inboxPath: string;
  isDesktopRuntime: boolean;
  isLoadingLibraryPaths: boolean;
  isRebuildingMirrorLinks: boolean;
  isRebuildingMirrorOutput: boolean;
  isLoadingExternalSearchFolders: boolean;
  isSavingExternalSearchFolders: boolean;
  libraryHomePath: string;
  mirrorLinkRebuildError: string | null;
  mirrorLinkRebuildFeedback: string | null;
  mirrorOutputRebuildError: string | null;
  mirrorOutputRebuildFeedback: string | null;
  mirrorPath: string;
  watchedFoldersContent?: ReactNode;
  webPageRulesContent?: ReactNode;
  onChangeLocation: (location: 'assets_dir' | 'inbox' | 'library_home' | 'mirror') => void;
  onAddExternalSearchFolder: () => void;
  onChooseExternalAttachmentRoot: (folderId: string) => void;
  onChooseExternalSearchFolder: (folderId: string) => void;
  onDisconnectExternalSearchFolder: (folderId: string) => void;
  onReconnectExternalSearchFolder: (folderId: string) => void;
  onRebuildExternalSearchIndex: (folderId?: string) => void;
  onRemoveExternalSearchFolder: (folderId: string) => void;
  onRetryLoadExternalSearchFolders: () => void;
  onRebuildMirrorLinks: () => void;
  onRebuildMirrorOutput: () => void;
  onRestoreDefault: (location: 'assets_dir' | 'inbox' | 'library_home' | 'mirror') => void;
  onUpdateExternalSearchFolder: (folderId: string, patch: ExternalSourceSettingsFolderPatch) => void;
  pendingLocation: 'assets_dir' | 'inbox' | 'library_home' | 'mirror' | null;
  previewDesktopSettings?: boolean;
  readwiseReaderCategoryContent?: ReactNode;
  onHotkeyReset: (commandId: string) => void;
  onHotkeyResetAll: () => void;
  onHotkeyUpdate: (commandId: string, slot: 'primary' | 'secondary', nextLabel: string) => HotkeyUpdateResult;
  onRequestedCommandConsumed: () => void;
  onRunSupportCommand?: ((commandId: string) => void) | undefined;
  onEnterPreview: (target?: WorkspaceSurfaceTarget) => void;
  onCloseSettings?: () => void;
  onOpenFeedAppearance?: () => void;
  onRequestedSurfaceTargetConsumed?: () => void;
  onSettingsBackdropTransparentChange: (value: boolean) => void;
  requestedSurfaceTarget?: WorkspaceSurfaceTarget | null;
  requestedCommandId: string | null;
}

function ReviewSettingsContent() {
  return <SettingsReviewSection />;
}

function libraryPathProps(props: SettingsCategoryContentProps) {
  return {
    assetsPath: props.assetsPath,
    errorByLocation: props.errorByLocation,
    inboxPath: props.inboxPath,
    isDesktopRuntime: props.isDesktopRuntime,
    isLoadingLibraryPaths: props.isLoadingLibraryPaths,
    isRebuildingMirrorLinks: props.isRebuildingMirrorLinks,
    isRebuildingMirrorOutput: props.isRebuildingMirrorOutput,
    libraryHomePath: props.libraryHomePath,
    mirrorLinkRebuildError: props.mirrorLinkRebuildError,
    mirrorLinkRebuildFeedback: props.mirrorLinkRebuildFeedback,
    mirrorOutputRebuildError: props.mirrorOutputRebuildError,
    mirrorOutputRebuildFeedback: props.mirrorOutputRebuildFeedback,
    mirrorPath: props.mirrorPath,
    onChangeLocation: props.onChangeLocation,
    onRebuildMirrorLinks: props.onRebuildMirrorLinks,
    onRebuildMirrorOutput: props.onRebuildMirrorOutput,
    onRestoreDefault: props.onRestoreDefault,
    pendingLocation: props.pendingLocation,
  };
}

function renderLibraryCategory(props: SettingsCategoryContentProps) {
  return <SettingsImportSection {...libraryPathProps(props)} />;
}

function renderImportCategory(props: SettingsCategoryContentProps) {
  return (
    <SettingsImportPageSection
      {...libraryPathProps(props)}
      {...definedProps({ previewDesktopSettings: props.previewDesktopSettings, webPageRulesContent: props.webPageRulesContent })}
    />
  );
}

function renderExternalSearchCategory(props: SettingsCategoryContentProps) {
  return (
    <SettingsExternalSearchSection
      error={props.externalSearchError}
      feedback={props.externalSearchFeedback}
      folders={props.externalSearchFolders}
      isDesktopRuntime={props.isDesktopRuntime}
      {...definedProps({ previewDesktopSettings: props.previewDesktopSettings })}
      isLoading={props.isLoadingExternalSearchFolders}
      isSaving={props.isSavingExternalSearchFolders}
      onAddFolder={props.onAddExternalSearchFolder}
      onChooseAttachmentRoot={props.onChooseExternalAttachmentRoot}
      onChooseFolder={props.onChooseExternalSearchFolder}
      onDisconnectFolder={props.onDisconnectExternalSearchFolder}
      onReconnectFolder={props.onReconnectExternalSearchFolder}
      onRebuildIndex={props.onRebuildExternalSearchIndex}
      onRemoveFolder={props.onRemoveExternalSearchFolder}
      onRetryLoad={props.onRetryLoadExternalSearchFolders}
      onUpdateFolder={props.onUpdateExternalSearchFolder}
    />
  );
}

type LocalizedSettingsCategoryContentProps = SettingsCategoryContentProps & {
  t: (key: TranslationKey) => string;
};

function renderFallbackCategory(props: LocalizedSettingsCategoryContentProps) {
  const t = props.t;
  if (props.activeCategory === 'watched-folders') {
    return props.watchedFoldersContent ?? <p className="text-sm text-foreground/65">{t('settings.fallback.import')}</p>;
  }
  if (props.activeCategory === 'readwise-reader') {
    return props.readwiseReaderCategoryContent ?? (
      <p className="text-sm text-foreground/65">{t('settings.fallback.readwiseReader')}</p>
    );
  }
  if (props.activeCategory === 'review') {
    return <ReviewSettingsContent />;
  }
  if (props.activeCategory === 'backups') {
    return <SettingsBackupsSection />;
  }
  if (props.activeCategory === 'about') {
    return (
      <SettingsAboutSection
        onRunSupportCommand={props.onRunSupportCommand}
        {...definedProps({ previewDesktopSettings: props.previewDesktopSettings })}
      />
    );
  }
  if (props.activeCategory === 'webdav-sync') {
    return <SettingsWebDavSyncSection />;
  }
  if (props.activeCategory === 'companion-sync') {
    return <SettingsCompanionSyncSection />;
  }
  return (
    <HotkeySettingsSection
      items={props.hotkeyItems}
      onRequestedCommandConsumed={props.onRequestedCommandConsumed}
      onReset={props.onHotkeyReset}
      onResetAll={props.onHotkeyResetAll}
      onUpdate={props.onHotkeyUpdate}
      requestedCommandId={props.requestedCommandId}
    />
  );
}

function renderFeedCategory(props: SettingsCategoryContentProps) {
  return props.desktopAdapters?.renderFeedSettings?.() ?? null;
}

export function SettingsCategoryContent(props: SettingsCategoryContentProps) {
  const t = useTranslation();
  const localizedProps = { ...props, t };
  switch (props.activeCategory) {
    case 'reminders':
      return <SettingsRemindersSection />;
    case 'editor':
      return <SettingsEditorSection />;
    case 'general':
      return (
        <SettingsGeneralSection
          {...definedProps({
            previewDesktopSettings: props.previewDesktopSettings
          })}
        />
      );
    case 'web-lookup':
      return <SettingsWebLookupSection actionItems={props.hotkeyItems} {...definedProps({ resolveDocumentMenuLabel: props.desktopAdapters?.resolveDocumentMenuLabel })} />;
    case 'publishing':
      return (
        <SettingsPublishingSection
          {...definedProps({ previewDesktopSettings: props.previewDesktopSettings })}
        />
      );
    case 'appearance':
      return (
        <SettingsAppearanceSection
          onEnterPreview={props.onEnterPreview}
          {...definedProps({
            onRequestedSurfaceTargetConsumed: props.onRequestedSurfaceTargetConsumed,
            requestedSurfaceTarget: props.requestedSurfaceTarget
          })}
          onSettingsBackdropTransparentChange={props.onSettingsBackdropTransparentChange}
        />
      );
    case 'typography':
      return <SettingsTypographySection onEnterPreview={props.onEnterPreview} />;
    case 'rail':
      return props.desktopAdapters
        ? <SettingsRailSection actionItems={props.hotkeyItems} renderRailItemIcon={props.desktopAdapters.renderRailItemIcon} />
        : null;
    case 'document-menu':
      return props.desktopAdapters
        ? <SettingsDocumentMenuSection actionItems={props.hotkeyItems} resolveDocumentMenuLabel={props.desktopAdapters.resolveDocumentMenuLabel} />
        : null;
    case 'mouse-gestures':
      return <SettingsMouseGesturesSection />;
    case 'import':
      return renderImportCategory(props);
    case 'library':
      return renderLibraryCategory(props);
    case 'external-search':
      return renderExternalSearchCategory(props);
    case 'feed':
      return renderFeedCategory(props);
    default:
      return renderFallbackCategory(localizedProps);
  }
}

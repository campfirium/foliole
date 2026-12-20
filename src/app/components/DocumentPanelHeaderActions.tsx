import { RefreshCw } from 'lucide-react';
import { Fragment, useContext, type ReactNode } from 'react';

import type { BacklinkItem } from '../../features/nodes/model/internalLinks';
import type { Node } from '../../features/nodes/model/nodeTypes';
import type { useAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { useDocumentHeaderMenuSettings } from '../../features/settings/context/DocumentHeaderMenuSettingsProvider';
import { useReviewSchedulerSettings } from '../../features/settings/context/ReviewSchedulerSettingsProvider';
import type { DocumentHeaderMenuItemConfig } from '../../features/settings/model/documentHeaderMenuSettings';
import { APP_COMMAND_IDS } from '../../shared/commands/ids';
import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import { setWhitelistedLocalStorageItem } from '../../shared/platform/storage';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuExplainedItem,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
  AppIconButton,
  ToolbarActionGroup
} from '../../shared/ui';
import { FlowExitHereContext } from '../../shared/ui/FlowExitHereContext';
import { APP_PALETTE_COMMANDS } from '../hooks/appPaletteCommandList';
import { localizePaletteCommandTitle } from '../hooks/appPaletteCommandLocalization';
import type { SplitTopicUnavailableReason } from '../splitTopicAvailability';

import { DemoReviewPreviewMenuItem } from './DemoReviewPreviewMenuItem';
import { DocumentPanelHeaderBacklinksMenu } from './DocumentPanelHeaderBacklinksMenu';
import { MoreOptionsIcon } from './DocumentPanelHeaderIcons';
import { DocumentPriorityControl } from './DocumentPriorityControl';
import { TopicWebPageRepairMenuItem } from './WebPageRepairMenu';

const PUBLISH_COMMAND_IDS = new Set<string>([
  APP_COMMAND_IDS.publishToFoliole,
  APP_COMMAND_IDS.publishToWordPress,
  APP_COMMAND_IDS.publishToDiscourse
]);

function SourceUpdateAction({
  isOpen,
  count,
  onRunCommand,
  t,
  visible
}: {
  isOpen: boolean;
  count: number;
  onRunCommand?: (commandId: string) => void;
  t: Translate;
  visible: boolean;
}) {
  if (!visible) {
    return null;
  }
  return (
    <AppIconButton
      aria-pressed={isOpen}
      className="text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground data-[active=true]:bg-foreground/[0.06] data-[active=true]:text-foreground"
      data-active={isOpen}
      data-command-id={APP_COMMAND_IDS.reviewSourceUpdate}
      icon={<span className="relative"><RefreshCw aria-hidden="true" size={16} strokeWidth={1.8} />
        {count ? <span className="absolute -right-2 -top-2 text-ui-xs tabular-nums">{count}</span> : null}
      </span>}
      label={count ? t('desktop.sourceUpdate.alternative.selector', { count }) : t('desktop.command.reviewSourceUpdate')}
      onClick={() => onRunCommand?.(APP_COMMAND_IDS.reviewSourceUpdate)}
    />
  );
}

export function DefaultDocumentHeaderRightSlot(args: {
  activeNodeId: string | null;
  backlinks: BacklinkItem[];
  editableNodeId: string | null;
  nodesById: Record<string, Node>;
  onNodePriorityChange: (nodeId: string, priority: number | null) => void;
  onSelectBacklinkNode: (nodeId: string) => void;
  priorityQuickSetShortcutLabel: string;
}) {
  const { reviewSchedulerSettings } = useReviewSchedulerSettings();
  return (
    <>
      <DocumentPanelHeaderBacklinksMenu backlinks={args.backlinks} onSelectNode={args.onSelectBacklinkNode} />
      <DocumentPriorityControl
        activeNodeId={args.activeNodeId}
        defaultPriority={reviewSchedulerSettings.pushQueue.defaultPriority}
        editableNodeId={args.editableNodeId}
        nodesById={args.nodesById}
        onPriorityChange={args.onNodePriorityChange}
        shortcutLabel={args.priorityQuickSetShortcutLabel}
      />
    </>
  );
}

interface DocumentHeaderActionsProps {
  activeNodeId?: string | null;
  canOpenComparisonView: boolean;
  editorDisplayMode: ReturnType<typeof useAppearanceSettings>['editorDisplayMode'];
  isFolderListView: boolean;
  isSourceUpdatePanelOpen: boolean;
  onToggleSourceUpdatePanel: () => void;
  onRunDocumentCommand?: ((commandId: string) => void) | undefined;
  textAlternativeCount?: number;
  showSourceUpdateAction: boolean;
  showDocumentControls: boolean;
  showPublishActions: boolean;
  splitTopicUnavailableReason?: SplitTopicUnavailableReason | null | undefined;
  toggleEditorDisplayMode: () => void;
  t: Translate;
}

function isMenuItemAvailable(item: DocumentHeaderMenuItemConfig, args: DocumentHeaderActionsProps) {
  if (!item.visible) return false;
  if (PUBLISH_COMMAND_IDS.has(item.commandId)) return args.showPublishActions;
  if (item.commandId === APP_COMMAND_IDS.toggleComparisonView) return args.canOpenComparisonView;
  return true;
}

function getMenuItemLabel(item: DocumentHeaderMenuItemConfig, args: DocumentHeaderActionsProps) {
  if (item.commandId === APP_COMMAND_IDS.toggleEditorDisplayMode) {
    return args.editorDisplayMode === 'preview'
      ? args.t('desktop.document.switchToSource')
      : args.t('desktop.document.switchToLivePreview');
  }
  const command = APP_PALETTE_COMMANDS.find((candidate) => candidate.id === item.commandId);
  return item.labelOverride ?? localizePaletteCommandTitle(item.commandId, command?.title ?? item.commandId, args.t);
}

function runMenuItemCommand(item: DocumentHeaderMenuItemConfig, args: DocumentHeaderActionsProps) {
  if (item.commandId === APP_COMMAND_IDS.toggleEditorDisplayMode) {
    args.toggleEditorDisplayMode();
    return;
  }
  if (item.commandId === APP_COMMAND_IDS.customizeDocumentMenu) {
    openDocumentMenuSettings(args);
    return;
  }
  args.onRunDocumentCommand?.(item.commandId);
}

function shouldRenderMenuSeparatorAfter(items: DocumentHeaderMenuItemConfig[], visibleItems: DocumentHeaderMenuItemConfig[], index: number) {
  const currentItem = visibleItems[index];
  const nextItem = visibleItems[index + 1];
  if (!currentItem || !nextItem) return false;
  const currentIndex = items.findIndex((item) => item.id === currentItem.id);
  const nextIndex = items.findIndex((item) => item.id === nextItem.id);
  if (currentIndex < 0 || nextIndex <= currentIndex) return false;
  return items.slice(currentIndex + 1, nextIndex + 1).some((item) => item.separatorBefore === true);
}

function openDocumentMenuSettings(args: DocumentHeaderActionsProps) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.settingsActiveCategory, 'document-menu');
  args.onRunDocumentCommand?.(APP_COMMAND_IDS.openSettings);
}

function getVisibleMenuItems(items: DocumentHeaderMenuItemConfig[], args: DocumentHeaderActionsProps) {
  const visibleItems = items.filter((item) => isMenuItemAvailable(item, args));
  if (visibleItems.length > 0) return visibleItems;
  // Hiding every command, Customize included, would leave an empty menu with no way back to the setting.
  const customizeItem = items.find((item) => item.commandId === APP_COMMAND_IDS.customizeDocumentMenu);
  return customizeItem ? [customizeItem] : [];
}

function renderDocumentMenuItems(items: DocumentHeaderMenuItemConfig[], args: DocumentHeaderActionsProps) {
  const visibleItems = getVisibleMenuItems(items, args);
  return (
    <>
      {visibleItems.map((item, index) => {
        const label = getMenuItemLabel(item, args);
        const reason = item.commandId === APP_COMMAND_IDS.splitTopic && args.splitTopicUnavailableReason
          ? args.t(args.splitTopicUnavailableReason) : undefined;
        return (
          <Fragment key={item.id}>
            {reason
              ? <AppDropdownMenuExplainedItem label={label} reason={reason} />
              : <AppDropdownMenuItem onSelect={() => runMenuItemCommand(item, args)}>{label}</AppDropdownMenuItem>}
            {shouldRenderMenuSeparatorAfter(items, visibleItems, index) ? <AppDropdownMenuSeparator /> : null}
          </Fragment>
        );
      })}
    </>
  );
}

function DocumentHeaderActions(args: DocumentHeaderActionsProps): ReactNode {
  const menu = useDocumentHeaderMenuSettings();
  const exitHere = useContext(FlowExitHereContext);
  if (args.isFolderListView || !args.showDocumentControls) {
    return null;
  }

  return (
    <ToolbarActionGroup ariaLabel={args.t('desktop.document.editorActions')} className="justify-end">
      <SourceUpdateAction
        count={args.textAlternativeCount ?? 0}
        isOpen={args.isSourceUpdatePanelOpen}
        {...(args.onRunDocumentCommand ? { onRunCommand: args.onRunDocumentCommand } : {})}
        t={args.t}
        visible={args.showSourceUpdateAction}
      />
      <AppDropdownMenu>
        <AppDropdownMenuTrigger asChild>
          <AppIconButton
            className="text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground"
            icon={<MoreOptionsIcon />}
            label={args.t('desktop.document.moreEditorOptions')}
          />
        </AppDropdownMenuTrigger>
        <AppDropdownMenuContent align="end" sideOffset={6}>
          {exitHere ? <AppDropdownMenuItem onSelect={exitHere}>{args.t('desktop.workspace.leaveFlowHere')}</AppDropdownMenuItem> : null}
          {args.activeNodeId ? <DemoReviewPreviewMenuItem nodeId={args.activeNodeId} /> : null}
          {renderDocumentMenuItems(menu.items, args)}
          {args.activeNodeId ? <TopicWebPageRepairMenuItem nodeId={args.activeNodeId} /> : null}
        </AppDropdownMenuContent>
      </AppDropdownMenu>
    </ToolbarActionGroup>
  );
}

export function renderDocumentHeaderActions(args: DocumentHeaderActionsProps): ReactNode {
  return <DocumentHeaderActions {...args} />;
}

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import type { TrashRestorePlacement } from '../features/nodes/model/trashRestorePlan';

import { CompanionDocumentSearchSheet } from './CompanionDocumentSearchSheet';
import type { CompanionEditHistoryActionsProps } from './CompanionEditHistoryActions';
import { CompanionNodeTextAlternativeSheet } from './CompanionNodeTextAlternativeSheet';
import type { CompanionReadingPageChrome } from './companionReadableArticleProps';
import { ReadingActionsLayer } from './CompanionReadingActionsLayer';
import type { CompanionReadingActivity } from './companionReadingActivity';
import { ReadingChrome } from './CompanionReadingChrome';
import {
  OutlineSheet,
  ReadingFontSheet
} from './CompanionReadingSheets';
import type { CompanionReadingTypographySettings } from './companionReadingTypographySettings';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';
import type { CompanionReadingNavigationControls } from './useCompanionReadingNavigation';

import type { EditorAdapter } from '@/features/editor/adapters/EditorAdapter';
import { definedProps } from '@/shared/lib/definedProps';

type ReadableArticle = NonNullable<ReturnType<typeof useCompanionArticleSurface>['readableArticle']>;
type TextAlternativeState = {
  alternative: import('../shared/platform/companion/runtime/companionNodeTextAlternativeRepository').CompanionNodeTextAlternative | null;
  busy: boolean;
  dismiss(): void;
  error: boolean;
  open: boolean;
  setAsBody(): void;
  selectAlternative?: (id: string) => void;
  setOpen(open: boolean): void;
};

interface ImmersiveChromeLayerProps {
  editHistory?: CompanionEditHistoryActionsProps;
  /** Replaces the library reader's bars and actions menu. */
  pageChrome?: CompanionReadingPageChrome;
  activity?: CompanionReadingActivity | undefined;
  onOpenBacklinkNode?: ((nodeId: string) => void) | undefined;
  onOpenOutlineNode?: ((nodeId: string) => void) | undefined;
  actionsOpen: boolean;
  canEditContent?: boolean;
  actionsAtTop?: boolean;
  isReviewItem?: boolean;
  navigation?: CompanionReadingNavigationControls | undefined;
  editor: EditorAdapter | null;
  isChromeVisible: boolean;
  isContentEditing: boolean;
  onExit(): void;
  onFindInDocument(): void;
  onOpenActions(open: boolean): void;
  onOpenOutline(open: boolean): void;
  onOpenReadingSheet(sheet: 'font' | null): void;
  onOpenSearchSheet(open: boolean): void;
  onReadingTypographySettingsChange(settings: CompanionReadingTypographySettings): void;
  onOpenClozeRemoval?: () => void;
  onRestoreFromTrash?: (nodeId: string, placement?: TrashRestorePlacement) => Promise<void> | void;
  onSelectOutlineItem(item: { from: number; to: number }): void;
  onCancelContentEditing(): void;
  onToggleContentEditing(): void;
  openReadingSheet: 'font' | null;
  outlineOpen: boolean;
  readableArticle: ReadableArticle;
  readingTypographySettings: CompanionReadingTypographySettings;
  readingTypographySaveError?: boolean | undefined;
  readingTypographyFontLoadError?: boolean | undefined;
  searchOpen: boolean;
  snapshot?: WorkspaceSnapshot | null;
  textAlternative?: TextAlternativeState;
}

function ReadingChromeControls(props: {
  canEditContent?: boolean;
  actionsAtTop?: boolean;
  isReviewItem?: boolean;
  navigation?: CompanionReadingNavigationControls | undefined;
  isChromeVisible: boolean;
  isContentEditing: boolean;
  onExit(): void;
  onOpenActions(open: boolean): void;
  onOpenAlternative?: () => void;
  onOpenOutline(open: boolean): void;
  onCancelContentEditing(): void;
  onToggleContentEditing(): void;
  readableArticle: ReadableArticle;
}) {
  return (
    <ReadingChrome
      navigation={props.navigation}
      actionsAtTop={props.actionsAtTop === true}
      isReviewItem={props.isReviewItem === true}
      canEditContent={props.canEditContent === true}
      isContentEditing={props.isContentEditing}
      visible={props.isChromeVisible}
      onExit={props.onExit}
      onOpenActions={() => props.onOpenActions(true)}
      {...definedProps({ onOpenAlternative: props.onOpenAlternative })}
      onOpenOutline={() => props.onOpenOutline(true)}
      onCancelContentEditing={props.onCancelContentEditing}
      onToggleContentEditing={props.onToggleContentEditing}
      title={props.readableArticle.title}
    />
  );
}

type ReadingSheetsLayerProps = Pick<ImmersiveChromeLayerProps,
  'activity' | 'onOpenOutlineNode' | 'editor' | 'onOpenReadingSheet' | 'onOpenSearchSheet' | 'onOpenOutline' | 'onReadingTypographySettingsChange'
  | 'onSelectOutlineItem' | 'openReadingSheet' | 'readingTypographySettings' | 'readingTypographySaveError'
  | 'snapshot' | 'readingTypographyFontLoadError' | 'searchOpen' | 'outlineOpen' | 'readableArticle' | 'textAlternative'>;

function ReadingSheetsLayer(props: ReadingSheetsLayerProps) {
  return (
    <>
      <OutlineSheet
        key={props.readableArticle.nodeId}
        content={props.readableArticle.content}
        nodeId={props.readableArticle.nodeId}
        snapshot={props.snapshot}
        activity={props.activity}
        onOpenNode={props.onOpenOutlineNode}
        textAnchorDecorations={props.readableArticle.textAnchorDecorations}
        onOpenChange={props.onOpenOutline}
        onSelect={props.onSelectOutlineItem}
        open={props.outlineOpen}
      />
      <ReadingFontSheet
        onChange={props.onReadingTypographySettingsChange}
        onOpenChange={(open) => props.onOpenReadingSheet(open ? 'font' : null)}
        open={props.openReadingSheet === 'font'}
        settings={props.readingTypographySettings}
        saveError={props.readingTypographySaveError}
        fontLoadError={props.readingTypographyFontLoadError}
      />
      <CompanionDocumentSearchSheet
        content={props.readableArticle.content}
        editor={props.editor}
        onOpenChange={props.onOpenSearchSheet}
        onKeepMatch={props.readableArticle.pdfTextReading ? props.onSelectOutlineItem : undefined}
        open={props.searchOpen}
      />
      <TextAlternativeLayer currentBody={props.readableArticle.content} state={props.textAlternative} />
    </>
  );
}

function TextAlternativeLayer(props: { currentBody: string; state: TextAlternativeState | undefined }) {
  if (!props.state) return null;
  return (
    <CompanionNodeTextAlternativeSheet
      alternative={props.state.alternative}
      busy={props.state.busy}
      currentBody={props.currentBody}
      error={props.state.error}
      {...(props.state.selectAlternative ? { onSelectAlternative: props.state.selectAlternative } : {})}
      onDismiss={props.state.dismiss}
      onOpenChange={props.state.setOpen}
      onSetAsBody={props.state.setAsBody}
      open={props.state.open}
    />
  );
}

function LibraryReaderChrome(props: ImmersiveChromeLayerProps) {
  return (
    <>
      <ReadingChromeControls
        {...definedProps({ canEditContent: props.canEditContent })}
        navigation={props.navigation}
        actionsAtTop={props.actionsAtTop === true}
        isReviewItem={props.isReviewItem === true}
        isChromeVisible={props.isChromeVisible}
        isContentEditing={props.isContentEditing}
        onExit={props.onExit}
        onOpenActions={props.onOpenActions}
        {...definedProps({
          onOpenAlternative: props.textAlternative?.alternative
            ? () => props.textAlternative?.setOpen(true)
            : undefined
        })}
        onOpenOutline={props.onOpenOutline}
        onCancelContentEditing={props.onCancelContentEditing}
        onToggleContentEditing={props.onToggleContentEditing}
        readableArticle={props.readableArticle}
      />
      <ReadingActionsLayer
        {...definedProps({ onOpenOutline: props.isReviewItem ? () => props.onOpenOutline(true) : undefined })}
        {...definedProps({ editHistory: props.editHistory })}
        editor={props.editor}
        actionsOpen={props.actionsOpen}
        handoffContext={props}
        onFindInDocument={props.onFindInDocument}
        onOpenActions={props.onOpenActions}
        onOpenReadingSheet={props.onOpenReadingSheet}
        readableArticle={props.readableArticle}
        {...definedProps({ onRestoreFromTrash: props.onRestoreFromTrash, onOpenClozeRemoval: props.onOpenClozeRemoval })}
        {...definedProps({ onOpenBacklinkNode: props.onOpenBacklinkNode })}
      />
    </>
  );
}

export function ImmersiveChromeLayer(props: ImmersiveChromeLayerProps) {
  return (
    <>
      {props.pageChrome ? props.pageChrome.render({
        visible: props.isChromeVisible,
        openAppearance: () => props.onOpenReadingSheet('font'),
        openSearch: props.onFindInDocument
      }) : <LibraryReaderChrome {...props} />}
      <ReadingSheetsLayer
        activity={props.activity}
        onOpenOutlineNode={props.onOpenOutlineNode}
        {...definedProps({ snapshot: props.snapshot })}
        editor={props.editor}
        onOpenOutline={props.onOpenOutline}
        onOpenReadingSheet={props.onOpenReadingSheet}
        onOpenSearchSheet={props.onOpenSearchSheet}
        onReadingTypographySettingsChange={props.onReadingTypographySettingsChange}
        onSelectOutlineItem={props.onSelectOutlineItem}
        openReadingSheet={props.openReadingSheet}
        readingTypographySettings={props.readingTypographySettings}
        readingTypographySaveError={props.readingTypographySaveError}
        readingTypographyFontLoadError={props.readingTypographyFontLoadError}
        searchOpen={props.searchOpen}
        outlineOpen={props.outlineOpen}
        readableArticle={props.readableArticle}
        {...definedProps({ textAlternative: props.textAlternative })}
      />
    </>
  );
}

import type { ReactNode } from 'react';

import type { FolderListSortDirection, FolderListSortKey } from '../../features/nodes/model/folderListOrdering';
import { definedProps } from '../../shared/lib/definedProps';
import type { Translate } from '../../shared/localization/LocalizationProvider';

import { FolderListHeaderSearchGroup } from './FolderListHeaderSearchGroup';
import { FolderListSortControls } from './FolderListSortControls';

interface FolderListHeaderProps {
  currentViewActions?: ReactNode;
  folderTitle: string;
  headerNotice?: ReactNode;
  itemCountLabel: string;
  t: Translate;
  titleLeadingControl?: ReactNode;
  searchQuery: string;
  searchAction?: ReactNode;
  searchAriaLabel?: string | undefined;
  searchDescription?: string | undefined;
  searchPlaceholder?: string | undefined;
  searchReadOnly?: boolean;
  searchResultLabel: string | null;
  showCountAndTitle: boolean;
  /** Sits in the margin left of the header. */
  marginControl?: ReactNode;
  /** Replaces the plain sort menu, for lists that can be shown in different views. */
  viewControls?: ReactNode;
  sortDirection: FolderListSortDirection;
  sortKey: FolderListSortKey;
  sortOptions?: { key: FolderListSortKey; label: string }[] | undefined;
  onChangeSearchQuery: (value: string) => void;
  onChangeSortDirection: (sortDirection: FolderListSortDirection) => void;
  onChangeSortKey: (sortKey: FolderListSortKey) => void;
}

function FolderListHeader(props: FolderListHeaderProps) {
  return (
    <div className="folder-list-header relative flex flex-wrap items-center gap-3 border-b border-transparent pb-3">
      {props.marginControl}
      {props.showCountAndTitle ? (
        <FolderListHeaderSummary
          currentViewActions={props.currentViewActions}
          folderTitle={props.folderTitle}
          itemCountLabel={props.itemCountLabel}
          t={props.t}
          titleLeadingControl={props.titleLeadingControl}
        />
      ) : null}
      {props.headerNotice}
      <div className="ml-auto flex min-w-0 flex-1 flex-nowrap items-center gap-3" data-testid="folder-list-header-controls">
        <FolderListHeaderSearchGroup
          onChangeSearchQuery={props.onChangeSearchQuery}
          {...definedProps({
            searchAction: props.searchAction,
            searchAriaLabel: props.searchAriaLabel,
            searchDescription: props.searchDescription,
            searchPlaceholder: props.searchPlaceholder,
            searchReadOnly: props.searchReadOnly
          })}
          searchQuery={props.searchQuery}
          searchResultLabel={props.searchResultLabel}
        />
        <div className="flex shrink-0 items-center gap-4">
          {props.viewControls ?? (
            <FolderListSortControls
              onChangeSortDirection={props.onChangeSortDirection}
              onChangeSortKey={props.onChangeSortKey}
              {...definedProps({ options: props.sortOptions })}
              sortDirection={props.sortDirection}
              sortKey={props.sortKey}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function FolderListHeaderSummary({
  currentViewActions,
  folderTitle,
  itemCountLabel,
  t,
  titleLeadingControl
}: {
  currentViewActions?: ReactNode;
  folderTitle: string;
  itemCountLabel: string;
  t: Translate;
  titleLeadingControl?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      {titleLeadingControl}
      <h2 className="truncate text-[13px] font-medium text-foreground">{folderTitle}</h2>
      {currentViewActions ?? (
        <span
          aria-hidden="true"
          className="size-6 shrink-0"
          data-testid="folder-list-action-placeholder"
        />
      )}
      <p
        aria-label={t('desktop.folderList.resultCount', { label: itemCountLabel })}
        className="shrink-0 text-sm font-medium text-foreground/58"
        data-testid="folder-list-count"
      >
        {itemCountLabel}
      </p>
    </div>
  );
}

function FolderListSurface({
  children
}: {
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-0 w-full flex-1">
      {children}
    </div>
  );
}

function renderFolderListHeader(props: Parameters<typeof FolderListViewLayout>[0]) {
  if (props.headerMode === 'hidden') {
    return null;
  }
  if (props.headerOverride) {
    return props.headerOverride;
  }
  return (
    <FolderListHeader
      currentViewActions={props.currentViewActions}
      folderTitle={props.folderTitle}
      headerNotice={props.headerNotice}
      itemCountLabel={props.itemCountLabel}
      onChangeSearchQuery={props.onChangeSearchQuery}
      onChangeSortDirection={props.onChangeSortDirection}
      onChangeSortKey={props.onChangeSortKey}
      {...definedProps({
        searchAction: props.searchAction,
        searchAriaLabel: props.searchAriaLabel,
        searchDescription: props.searchDescription,
        searchPlaceholder: props.searchPlaceholder,
        searchReadOnly: props.searchReadOnly
      })}
      searchQuery={props.searchQuery}
      searchResultLabel={props.searchResultLabel}
      showCountAndTitle={props.headerMode === 'full'}
      sortDirection={props.sortDirection}
      sortKey={props.sortKey}
      sortOptions={props.sortOptions}
      t={props.t}
      titleLeadingControl={props.titleLeadingControl}
      marginControl={props.marginControl}
      viewControls={props.viewControls}
    />
  );
}

export function FolderListViewLayout(props: {
  children: ReactNode;
  headerNotice?: ReactNode;
  headerOverride?: ReactNode;
  marginControl?: ReactNode;
  titleLeadingControl?: ReactNode;
  viewControls?: ReactNode;
  /** Tables may be wider than a column of text. */
  wide?: boolean;
  currentViewActions?: ReactNode;
  folderTitle: string;
  itemCountLabel: string;
  t: Translate;
  navigationOverlay?: ReactNode;
  searchResultLabel: string | null;
  searchAction?: ReactNode;
  searchAriaLabel?: string | undefined;
  searchDescription?: string | undefined;
  searchPlaceholder?: string | undefined;
  searchReadOnly?: boolean;
  onChangeSearchQuery: (value: string) => void;
  onChangeSortDirection: (sortDirection: FolderListSortDirection) => void;
  onChangeSortKey: (sortKey: FolderListSortKey) => void;
  searchQuery: string;
  headerMode: 'full' | 'search-only' | 'hidden';
  sortDirection: FolderListSortDirection;
  sortKey: FolderListSortKey;
  sortOptions?: { key: FolderListSortKey; label: string }[] | undefined;
}) {
  return (
    <FolderListSurface>
      <section
        aria-label={props.t('desktop.folderList.body')}
        className={`relative mx-auto flex w-full flex-col ${props.wide ? 'max-w-[max(1280px,var(--document-max-width))]' : 'max-w-[var(--document-max-width)]'}`}
      >
        {props.navigationOverlay}
        {renderFolderListHeader(props)}
        {props.children}
      </section>
    </FolderListSurface>
  );
}

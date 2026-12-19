import type { FolderListLayout } from '../../../lib/platform/folderListViewLook';

const CHEVRON_PATH = 'm4.5 6.5 3.5 3.5 3.5-3.5';
const LAYOUT_PATHS: Record<FolderListLayout, string> = {
  cards: 'M2.5 2.5h4.4v4.4H2.5zM9.1 2.5h4.4v4.4H9.1zM2.5 9.1h4.4v4.4H2.5zM9.1 9.1h4.4v4.4H9.1z',
  list: 'M5.5 4H14M5.5 8H14M5.5 12H14M2.2 4h.1M2.2 8h.1M2.2 12h.1',
  table: 'M2.2 3h11.6v10H2.2zM2.2 6.3h11.6M6.6 6.3V13'
};
const SORT_PATH = 'M5 3v10M2.8 5.1 5 2.9l2.2 2.2M11 13V3M8.8 10.9l2.2 2.2 2.2-2.2';
const FILTER_PATH = 'M2.5 3.5h11l-4.2 5v4l-2.6-1.3V8.5z';
const IMAGE_PATH = 'M2.5 3.5h11v9h-11zM5.8 6.8a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8zM3 11.2l3.2-3 2.3 2.1 1.7-1.5 2.8 2.4';

function Icon({ className = 'h-4 w-4', path }: { className?: string; path: string }) {
  return (
    <svg aria-hidden="true" className={`${className} shrink-0 text-current`} viewBox="0 0 16 16">
      <path d={path} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.2" />
    </svg>
  );
}

export const FolderListChevronIcon = () => <Icon path={CHEVRON_PATH} />;
export const FolderListSortIcon = () => <Icon path={SORT_PATH} />;
export const FolderListFilterIcon = ({ className = 'h-4 w-4' }: { className?: string }) => <Icon className={className} path={FILTER_PATH} />;
export const FolderListLayoutIcon = ({ layout }: { layout: FolderListLayout }) => <Icon path={LAYOUT_PATHS[layout]} />;
export const FolderListImagePlaceholderIcon = () => <Icon path={IMAGE_PATH} />;
export const FolderListPickIcon = () => <Icon path="m2 4.2 1.2 1.2L5.4 3M2 11.2l1.2 1.2L5.4 10M8 4.2h6M8 11.2h6" />;

/** Two horizontal lines with two circles: opens the uniform field-style popover on any field chip. */
export function FolderListSlidersIcon() {
  return (
    <svg aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-current" viewBox="0 0 16 16">
      <path d="M2.5 5h11M2.5 11h11" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.35" />
      <circle cx="6" cy="5" fill="var(--role-content-bg, currentColor)" r="1.6" stroke="currentColor" strokeWidth="1.35" />
      <circle cx="10.5" cy="11" fill="var(--role-content-bg, currentColor)" r="1.6" stroke="currentColor" strokeWidth="1.35" />
    </svg>
  );
}

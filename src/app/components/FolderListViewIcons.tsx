import type { FolderListLayout } from '../../../lib/platform/folderListViewLook';

const CHEVRON_PATH = 'm4.5 6.5 3.5 3.5 3.5-3.5';
const LAYOUT_PATHS: Record<FolderListLayout, string> = {
  cards: 'M2.5 2.5h4.4v4.4H2.5zM9.1 2.5h4.4v4.4H9.1zM2.5 9.1h4.4v4.4H2.5zM9.1 9.1h4.4v4.4H9.1z',
  list: 'M5.5 4H14M5.5 8H14M5.5 12H14M2.2 4h.1M2.2 8h.1M2.2 12h.1',
  table: 'M2.2 3h11.6v10H2.2zM2.2 6.3h11.6M6.6 6.3V13'
};
const SORT_PATH = 'M5 3v10M2.8 5.1 5 2.9l2.2 2.2M11 13V3M8.8 10.9l2.2 2.2 2.2-2.2';

function Icon({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-current" viewBox="0 0 16 16">
      <path d={path} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.1" />
    </svg>
  );
}

export const FolderListChevronIcon = () => <Icon path={CHEVRON_PATH} />;
export const FolderListSortIcon = () => <Icon path={SORT_PATH} />;
export const FolderListLayoutIcon = ({ layout }: { layout: FolderListLayout }) => <Icon path={LAYOUT_PATHS[layout]} />;
export const FolderListPickIcon = () => <Icon path="m2 4.2 1.2 1.2L5.4 3M2 11.2l1.2 1.2L5.4 10M8 4.2h6M8 11.2h6" />;

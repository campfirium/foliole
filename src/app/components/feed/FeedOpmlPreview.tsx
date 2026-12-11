import { Info } from 'lucide-react';
import { useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton } from '../../../shared/ui';
import { FeedSourceAvatar } from '../../../shared/ui/feed/FeedSourceAvatar';

import { FeedCheckbox } from './FeedCheckbox';
import type { OpmlImportRow } from './feedManagementModel';
import { FEED_UNGROUPED_COLLAPSE_KEY, groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedGroupHeader } from './FeedSubscriptionTable';

const COLUMNS = 'grid-cols-[1.5rem_minmax(0,1fr)]';

function selectableUrls(rows: OpmlImportRow[]) {
  return rows.filter((row) => !row.existing).map((row) => row.entry.feedUrl);
}

function FeedOpmlRow({ checked, onToggle, row }: { checked: boolean; onToggle: () => void; row: OpmlImportRow }) {
  const { t } = useLocalization();
  const { feedUrl, title } = row.entry;
  return (
    <div className={`grid h-10 w-full items-center gap-3 border-b border-foreground/[0.06] px-2 text-ui-md hover:bg-foreground/[0.03] ${COLUMNS}`} data-feed-opml-row={feedUrl}>
      <FeedCheckbox ariaLabel={t('desktop.feed.manage.selectRow', { title })} checked={checked} disabled={row.existing} onChange={onToggle} />
      <button className="flex h-full min-w-0 items-center gap-2.5 text-left" disabled={row.existing} onClick={onToggle} type="button">
        <span className="flex size-5 shrink-0 items-center justify-center rounded bg-foreground/[0.06]">
          <FeedSourceAvatar feedUrl={feedUrl} iconData={null} title={title} />
        </span>
        <span className={`min-w-0 truncate ${row.existing ? 'text-foreground/50' : ''}`}>{title}</span>
        <span aria-label={feedUrl} className="shrink-0 text-foreground/30 hover:text-foreground/70" role="img" title={feedUrl}>
          <Info aria-hidden="true" size={14} strokeWidth={1.8} />
        </span>
        {row.existing ? <span className="ml-auto shrink-0 text-ui-sm text-foreground/50">{t('desktop.feed.opml.alreadySubscribed')}</span> : null}
      </button>
    </div>
  );
}

function opmlCheckState(members: OpmlImportRow[], selected: Set<string>) {
  const urls = selectableUrls(members);
  const count = urls.filter((url) => selected.has(url)).length;
  return { all: urls.length > 0 && count === urls.length, none: urls.length === 0, some: count > 0, urls };
}

/** Stays in view while the list scrolls: what the file holds, and the confirmation. */
function FeedOpmlConfirmBar({ fileName, onCancel, onImport, selectedCount, total }: {
  fileName: string;
  onCancel: () => void;
  onImport: () => void;
  selectedCount: number;
  total: number;
}) {
  const { t } = useLocalization();
  return (
    <div className="sticky top-0 z-10 bg-canvas pb-2">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-foreground/[0.1] bg-foreground/[0.025] px-3 py-1.5 text-ui-sm">
        <span className="min-w-0 flex-1 truncate font-medium">{t('desktop.feed.opml.previewTitle', { count: total, name: fileName })}</span>
        <div className="flex items-center gap-1.5">
          <AppButton onClick={onCancel} size="sm" variant="ghost">{t('desktop.feed.opml.cancel')}</AppButton>
          <AppButton disabled={selectedCount === 0} onClick={onImport} size="sm" variant="emphasis">{t('desktop.feed.opml.importSelected', { count: selectedCount })}</AppButton>
        </div>
      </div>
    </div>
  );
}

function FeedOpmlGroup({ members, name, onToggle, selected }: {
  members: OpmlImportRow[];
  name: string | null;
  onToggle: (urls: string[]) => void;
  selected: Set<string>;
}) {
  const [open, setOpen] = useState(true);
  const state = opmlCheckState(members, selected);
  return (
    <div>
      {name === null ? null : (
        <FeedGroupHeader
          allSelected={state.all}
          count={members.length}
          disabled={state.none}
          name={name}
          onToggle={() => setOpen((current) => !current)}
          onToggleSelect={() => onToggle(state.urls)}
          open={open}
          selectionActive
          someSelected={state.some}
        />
      )}
      {open ? members.map((row) => (
        <FeedOpmlRow
          checked={!row.existing && selected.has(row.entry.feedUrl)}
          key={row.entry.feedUrl}
          onToggle={() => onToggle([row.entry.feedUrl])}
          row={row}
        />
      )) : null}
    </div>
  );
}

/** The feeds in an OPML file, laid out like the management table, to choose from before anything is subscribed. */
export function FeedOpmlPreview({ fileName, onCancel, onChange, onImport, query, rows, selected }: {
  fileName: string;
  onCancel: () => void;
  onChange: (selected: Set<string>) => void;
  onImport: () => void;
  query: string;
  rows: OpmlImportRow[];
  selected: Set<string>;
}) {
  const { t } = useLocalization();
  const needle = query.trim().toLowerCase();
  const visible = rows.filter(({ entry }) => !needle || [entry.title, entry.groupName ?? '', entry.feedUrl].some((text) => text.toLowerCase().includes(needle)));
  const { groups, ungrouped } = groupFeedSubscriptions(visible.map((row) => ({ groupName: row.entry.groupName, row })));
  const sections = [
    ...groups.map((group) => ({ key: group.name, members: group.subscriptions.map((member) => member.row), name: group.name })),
    ...(ungrouped.length > 0 ? [{ key: FEED_UNGROUPED_COLLAPSE_KEY, members: ungrouped.map((member) => member.row), name: groups.length > 0 ? t('desktop.feed.ungrouped') : null }] : [])
  ];
  const toggle = (urls: string[]) => {
    const next = new Set(selected);
    const allChecked = urls.every((url) => next.has(url));
    for (const url of urls) {
      if (allChecked) next.delete(url);
      else next.add(url);
    }
    onChange(next);
  };
  const total = opmlCheckState(visible, selected);
  return (
    <div data-testid="feed-opml-preview">
      <FeedOpmlConfirmBar fileName={fileName} onCancel={onCancel} onImport={onImport} selectedCount={selected.size} total={rows.length} />
      <div className={`grid items-center gap-3 border-b border-foreground/[0.08] px-2 py-2 text-ui-xs text-foreground/45 ${COLUMNS}`}>
        <FeedCheckbox
          ariaLabel={t('desktop.feed.manage.selectAll')}
          checked={total.all}
          dataTestId="feed-opml-select-all"
          disabled={total.none}
          indeterminate={total.some && !total.all}
          onChange={() => toggle(total.urls)}
        />
        <span>{t('desktop.feed.manage.column.name')}</span>
      </div>
      {sections.map((section) => <FeedOpmlGroup key={section.key} members={section.members} name={section.name} onToggle={toggle} selected={selected} />)}
    </div>
  );
}

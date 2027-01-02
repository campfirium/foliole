import { ChevronLeft } from 'lucide-react';

import { getNodeListRowSpacing } from '../../../features/nodes/components/nodeListRowSpacingSettings';
import { getNodeListScrollContainerClassName } from '../../../features/nodes/components/nodeListTreeContentLayout';
import { NodeTreeRow } from '../../../features/nodes/components/NodeTreeRow';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton, AppToolbar } from '../../../shared/ui';
import { closeFeedView } from '../feed/feedViewStore';
import { WorkspaceCollectionSurface } from '../WorkspaceCollectionSurface';

import { WhatsNewReader } from './WhatsNewReader';
import {
  formatWhatsNewDate,
  listWhatsNewSeries,
  loadWhatsNew,
  selectCurrentWhatsNewRelease,
  selectWhatsNewReleases,
  showWhatsNewSeries,
  showWhatsNewVersion,
  useWhatsNewSession,
  useWhatsNewStore
} from './whatsNewStore';

const HEADER_CLASS_NAME = 'relative min-h-[var(--workspace-top-toolbar-height)] justify-between gap-2 overflow-hidden px-3';

function WhatsNewSeriesColumn() {
  const { t } = useLocalization();
  const { releases, series } = useWhatsNewStore();
  const rows = [
    { count: releases.length, label: t('desktop.whatsNew.allVersions'), series: null },
    ...listWhatsNewSeries(releases).map((entry) => ({ ...entry, label: entry.series }))
  ];
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <AppToolbar as="header" className={HEADER_CLASS_NAME}>
        <button
          aria-label={t('desktop.linkPanels.back')}
          className="inline-flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 font-medium text-foreground/90 [font-size:var(--navigation-title-font-size)] [line-height:var(--navigation-title-line-height)] transition-colors hover:bg-foreground/[0.04] hover:text-foreground"
          data-testid="whats-new-back-button"
          onClick={closeFeedView}
          type="button"
        >
          <ChevronLeft aria-hidden="true" className="shrink-0 text-foreground/60" size={15} strokeWidth={1.9} />
          <span className="truncate">{t('desktop.workspace.whatsNew')}</span>
        </button>
      </AppToolbar>
      <div className="min-h-0 flex-1">
        <div className={getNodeListScrollContainerClassName(false)}>
          {releases.length === 0 ? null : rows.map((row) => (
            <NodeTreeRow
              depth={0}
              descendantCount={row.count}
              hasChildren={false}
              isActive={series === row.series}
              isCollapsed={false}
              isDragDisabled
              isSelected={series === row.series}
              key={row.label}
              label={row.label}
              nodeId={`whats-new-${row.series ?? 'all'}`}
              onSelect={() => showWhatsNewSeries(row.series)}
              onToggleCollapse={() => undefined}
              rowSpacing={getNodeListRowSpacing()}
              showIcon={false}
              showLeafChevronPlaceholder={false}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function WhatsNewVersionColumn() {
  const { locale, t } = useLocalization();
  const state = useWhatsNewStore();
  const current = selectCurrentWhatsNewRelease(state);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <AppToolbar as="header" className={HEADER_CLASS_NAME}>
        <h2 className="sr-only">{t('desktop.workspace.whatsNew')}</h2>
      </AppToolbar>
      <div className="app-scrollbar workspace-region-main-topic min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-1.5 pb-4 pt-0.5" role="list">
        {selectWhatsNewReleases(state).map((release) => (
          <div key={release.version} role="listitem">
            <button
              aria-current={release === current ? 'true' : undefined}
              className={`flex w-full flex-col gap-1 rounded-[7px] px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_1.5px_var(--role-accent)] ${
                release === current ? 'bg-[rgb(var(--role-ink-rgb)/0.08)]' : 'hover:bg-[var(--app-control-bg-hover-color)]'
              }`}
              onClick={() => showWhatsNewVersion(release.version)}
              type="button"
            >
              <span className="flex items-baseline justify-between gap-3 text-ui-md text-foreground">
                <span>{release.version}</span>
                {release.publishedAt ? <span className="shrink-0 text-ui-sm tabular-nums text-foreground/48">{formatWhatsNewDate(release.publishedAt, locale)}</span> : null}
              </span>
              {release.summary ? <span className="line-clamp-2 text-ui-sm leading-6 text-foreground/60">{release.summary}</span> : null}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** What's New over the library's list columns: version lines, then the versions, newest first. */
export function WhatsNewListColumns() {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden text-foreground" data-testid="whats-new-view">
      <WorkspaceCollectionSurface contentColumn={<WhatsNewVersionColumn />} folderColumn={<WhatsNewSeriesColumn />} />
    </div>
  );
}

/** The open version's changes, in the same reader as a Feed post. */
export function WhatsNewDocumentColumn() {
  const { locale, t } = useLocalization();
  useWhatsNewSession();
  const release = useWhatsNewStore(selectCurrentWhatsNewRelease);
  const status = useWhatsNewStore((state) => state.status);
  return (
    <section aria-label={t('desktop.workspace.whatsNew')} className="workspace-region-main-document relative flex min-h-0 min-w-0 flex-1 flex-col" data-whats-new-version={release?.version}>
      {release ? <WhatsNewReader release={release} /> : status === 'failed' ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-ui-md text-foreground/60" role="status">
          <p>{t('desktop.whatsNew.loadFailed')}</p>
          <AppButton onClick={() => void loadWhatsNew(locale)} variant="default">{t('desktop.nodeList.retry')}</AppButton>
        </div>
      ) : null}
    </section>
  );
}

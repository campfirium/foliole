import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { useLocalization, useTranslation } from '../shared/localization/LocalizationProvider';
import { resolveCompanionBrowseSnapshot } from '../shared/platform/companion/browse/companionBrowseSnapshot';
import { resolveCompanionDirectoryCounts, type CompanionMaterialCount } from '../shared/platform/companion/browse/companionDirectoryCounts';
import { applyCompanionRecentTopicFocus } from '../shared/platform/companion/browse/companionTopicFocus';
import type { CompanionRecentArticle } from '../shared/platform/companionReadableArticle';
import { useDismissedTopicVisibility } from '../shared/platform/runtime/useDismissedTopicVisibility';
import { AppEmptyState } from '../shared/ui';

import { CompanionListViewport } from './CompanionListViewport';
import { CompanionMaterialCounts, hasMaterialCounts } from './CompanionMaterialCounts';
import { CompanionTopicListMenu, useTopicListMenuWorkspace } from './CompanionTopicListMenu';
import { useCompanionFolderMenuGesture } from './useCompanionFolderMenuGesture';

const RECENT_ARTICLE_TEXT_LINE_BUDGET = 4;

export function resolveRecentArticlePreviewLineClamp(titleLineCount: number, hasPreview: boolean) {
  if (!hasPreview) return 0;
  const titleLines = Math.min(2, Math.max(1, Math.ceil(titleLineCount)));
  return Math.max(0, RECENT_ARTICLE_TEXT_LINE_BUDGET - titleLines);
}

function getPreviewClampClass(lineClamp: number) {
  if (lineClamp === 1) return 'line-clamp-1';
  if (lineClamp === 2) return 'line-clamp-2';
  return 'line-clamp-3';
}

function measureElementLineCount(element: HTMLElement) {
  const lineHeight = Number.parseFloat(window.getComputedStyle(element).lineHeight);
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) return 1;
  return Math.max(1, Math.round(element.getBoundingClientRect().height / lineHeight));
}

function useMeasuredTitleLineCount(title: string) {
  const ref = useRef<HTMLHeadingElement | null>(null);
  const [lineCount, setLineCount] = useState(1);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => setLineCount((current) => {
      const next = measureElementLineCount(element);
      return current === next ? current : next;
    });
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [title]);

  return { lineCount, ref };
}

function renderBodyStatus(status: CompanionRecentArticle['bodyStatus'], t: ReturnType<typeof useTranslation>) {
  if (status === 'failed') {
    return t('desktop.nodeBrowse.bodyUnavailable');
  }
  if (status === 'empty') {
    return t('desktop.nodeBrowse.emptyTopic');
  }
  return null;
}

function RecentArticlePreview(props: { lineClamp: number; preview: string | null }) {
  if (!props.preview || props.lineClamp <= 0) {
    return null;
  }
  return (
    <p className={`${getPreviewClampClass(props.lineClamp)} companion-topic-preview break-words [overflow-wrap:anywhere]`}>
      {props.preview}
    </p>
  );
}

export function formatCompanionTopicDate(value: string, locale: string, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
  }).format(date);
}

export function RecentArticleRow(props: {
  directDiveId?: string | undefined;
  first?: boolean;
  hideMenu?: boolean;
  checked?: boolean | undefined;
  article: CompanionRecentArticle;
  currentArticleId: string | null;
  materialCounts?: CompanionMaterialCount | undefined;
  onSelectArticle(nodeId: string): void;
  testId?: string;
}) {
  const { locale, t } = useLocalization();
  const { lineCount, ref: titleRef } = useMeasuredTitleLineCount(props.article.title);
  const previewLineClamp = resolveRecentArticlePreviewLineClamp(lineCount, Boolean(props.article.preview));
  const meta = [props.article.folderLabel, formatCompanionTopicDate(props.article.updatedAt, locale)].filter(Boolean).join(' · ');
  const countsId = useId();
  const counts = hasMaterialCounts(props.materialCounts) ? props.materialCounts : null;
  const open = () => props.onSelectArticle(props.article.nodeId);
  const status = renderBodyStatus(props.article.bodyStatus, t);
  const menuWorkspace = useTopicListMenuWorkspace(props.hideMenu ? undefined : props.article.nodeId, props.directDiveId);
  const [menuOpen, setMenuOpen] = useState(false);
  const gesture = useCompanionFolderMenuGesture(menuWorkspace ? () => setMenuOpen(true) : null);
  return (
    <div className={`companion-topic-row ${props.first ? 'companion-topic-row-first' : ''}`}>
      <button aria-label={t(props.hideMenu ? 'companion.batch.selectRow' : 'desktop.nodeBrowse.openTopic', { title: props.article.title })}
        {...gesture} aria-keyshortcuts={menuWorkspace ? 'Shift+F10' : undefined}
        aria-describedby={counts ? countsId : undefined}
        aria-pressed={props.checked} className="companion-topic-open select-none [-webkit-touch-callout:none]" data-testid={props.testId} onClick={open} type="button">
        <h2 ref={titleRef} className="companion-topic-title line-clamp-2 break-words [overflow-wrap:anywhere]">{props.article.title}</h2>
        <RecentArticlePreview lineClamp={previewLineClamp} preview={props.article.preview} />
        {status ? <p className="companion-topic-preview">{status}</p> : null}
        <p className="companion-topic-meta flex items-center">
          <span className="min-w-0 truncate">{meta}</span>
          {counts && <>
            {meta && <span aria-hidden="true" className="shrink-0 whitespace-pre"> · </span>}
            <CompanionMaterialCounts counts={counts} id={countsId} />
          </>}
        </p>
      </button>
      {menuWorkspace && <CompanionTopicListMenu rowMenu={{ open: menuOpen, onOpenChange: setMenuOpen }}
        nodeId={props.article.nodeId} title={props.article.title} directDiveId={props.directDiveId} />}
    </div>
  );
}

export function RecentArticleList(props: {
  currentArticleId: string | null;
  header?: ReactNode;
  onSelectArticle(nodeId: string): void;
  recentArticles: CompanionRecentArticle[];
  snapshot?: WorkspaceSnapshot | null;
}) {
  const t = useTranslation();
  const { viewHideDismissedTopics } = useDismissedTopicVisibility();
  const snapshot = resolveCompanionBrowseSnapshot(props.snapshot ?? null);
  const articles = useMemo(() => viewHideDismissedTopics
    ? applyCompanionRecentTopicFocus(snapshot, props.recentArticles) : props.recentArticles,
  [props.recentArticles, snapshot, viewHideDismissedTopics]);
  if (articles.length === 0) {
    return (
      <section className={props.header ? 'companion-page-start' : 'border-t border-companion-divider py-6'}>
        {props.header}
        <AppEmptyState
          className="min-h-0 items-start py-6 text-left text-companion-text-secondary"
          description={t('companion.recent.empty.description')}
          title={t('companion.recent.empty.title')}
        />
      </section>
    );
  }

  return (
    <section className={props.header ? 'companion-page-start' : undefined}>
      {props.header}
      <CompanionListViewport viewKey="recent" items={articles}
        getItemKey={(article) => article.nodeId} estimateSize={() => 124}
        renderItem={(article) => <RecentArticleRow first={article === articles[0]} article={article}
          currentArticleId={props.currentArticleId} onSelectArticle={props.onSelectArticle}
          materialCounts={snapshot ? resolveCompanionDirectoryCounts(snapshot).countMaterial(article.nodeId) : undefined} />} />
    </section>
  );
}

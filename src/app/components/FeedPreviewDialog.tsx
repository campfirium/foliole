import { Plus, RefreshCw } from 'lucide-react';
import type { FormEvent } from 'react';

import type { FeedItem, FeedItemSummary } from '../../../lib/core/feed/feedStore';
import { MarkdownEditor } from '../../features/editor/components/MarkdownEditor';
import { useAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { useLocalization } from '../../shared/localization/LocalizationProvider';
import {
  AppDialog,
  AppDialogContent,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle,
  AppIconButton,
  appFloatingWorkspaceClassName,
  appFloatingWorkspaceFormClassName,
  appFloatingWorkspaceHeaderClassName,
  appFloatingWorkspaceInputClassName,
  appFloatingWorkspaceItemClassName,
  appFloatingWorkspaceItemMetaClassName,
  appFloatingWorkspaceItemSummaryClassName,
  appFloatingWorkspaceItemTitleClassName,
  appFloatingWorkspaceListClassName,
  appFloatingWorkspacePreviewClassName,
  appFloatingWorkspaceSidebarClassName,
  appFloatingWorkspaceStateClassName,
  appFloatingWorkspaceTitleClassName
} from '../../shared/ui';

export interface FeedPreviewDialogState {
  allowPrivateNetwork: boolean;
  busy: boolean;
  current: FeedItem | null;
  items: FeedItemSummary[];
  message: string;
  url: string;
}

/** Temporary hidden Feed reader (DEV and Internal only) until the formal Feed view lands. */
export function FeedPreviewDialog(props: {
  onAllowPrivateNetworkChange: (allow: boolean) => void;
  onClose: () => void;
  onRefresh: () => void;
  onSelect: (itemId: string) => void;
  onSubmit: () => void;
  onUrlChange: (url: string) => void;
  open: boolean;
  state: FeedPreviewDialogState;
}) {
  const { t } = useLocalization();
  const { editorAppearanceKey } = useAppearanceSettings();
  const { current, items } = props.state;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!props.state.busy && props.state.url.trim()) props.onSubmit();
  };
  return (
    <AppDialog open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} className={appFloatingWorkspaceClassName()} layout="bare">
          <AppDialogTitle className="sr-only">{t('desktop.feed.preview.title')}</AppDialogTitle>
          <section className={appFloatingWorkspaceSidebarClassName()} data-testid="feed-preview-sidebar">
            <div className={appFloatingWorkspaceHeaderClassName()}>
              <h2 className={appFloatingWorkspaceTitleClassName()}>{t('desktop.feed.preview.title')}</h2>
              <form className={appFloatingWorkspaceFormClassName()} onSubmit={submit}>
                <label className="sr-only" htmlFor="feed-preview-url">{t('desktop.feed.preview.urlLabel')}</label>
                <input autoFocus className={appFloatingWorkspaceInputClassName()} disabled={props.state.busy} id="feed-preview-url" onChange={(event) => props.onUrlChange(event.target.value)} placeholder="https://example.com/feed" value={props.state.url} />
                <AppIconButton disabled={props.state.busy || !props.state.url.trim()} icon={<Plus aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.preview.add')} type="submit" />
                <AppIconButton disabled={props.state.busy} icon={<RefreshCw aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.preview.refresh')} onClick={props.onRefresh} type="button" />
              </form>
              <label className="flex items-center gap-2 px-1 text-xs text-foreground/60">
                <input checked={props.state.allowPrivateNetwork} onChange={(event) => props.onAllowPrivateNetworkChange(event.target.checked)} type="checkbox" />
                {t('desktop.feed.preview.allowLocal')}
              </label>
            </div>
            <FeedPreviewItemList currentId={current?.id ?? null} items={items} message={props.state.message} onSelect={props.onSelect} />
          </section>
          <section className={appFloatingWorkspacePreviewClassName()}>
            {current ? (
              <MarkdownEditor className="h-full" key={`feed-preview-${editorAppearanceKey}-${current.id}`} nodeId={null} onChange={() => undefined} readOnly value={`# ${current.title}\n\n${current.content}`} />
            ) : null}
          </section>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

function FeedPreviewItemList(props: {
  currentId: string | null;
  items: FeedItemSummary[];
  message: string;
  onSelect: (itemId: string) => void;
}) {
  const { locale, t } = useLocalization();
  return (
    <div className={appFloatingWorkspaceListClassName()}>
      {props.items.map((item) => (
        <button aria-current={item.id === props.currentId ? 'true' : undefined} className={appFloatingWorkspaceItemClassName()} data-active={item.id === props.currentId} key={item.id} onClick={() => props.onSelect(item.id)} type="button">
          <span className={appFloatingWorkspaceItemMetaClassName()}>
            <span>{[item.siteName, formatFeedTime(item.publishedAt ?? item.fetchedAt, locale)].filter(Boolean).join(' · ')}</span>
          </span>
          <span className={appFloatingWorkspaceItemTitleClassName()}>{item.title}</span>
          {item.summary ? <span className={appFloatingWorkspaceItemSummaryClassName()}>{item.summary}</span> : null}
        </button>
      ))}
      {props.message || props.items.length === 0
        ? <p className={appFloatingWorkspaceStateClassName()} role="status">{props.message || t('desktop.feed.preview.empty')}</p>
        : null}
    </div>
  );
}

function formatFeedTime(value: string, locale: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

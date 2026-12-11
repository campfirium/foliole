import { Bookmark, ChevronDown, ChevronLeft, ChevronUp, type LucideIcon, MoreHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';

import type { FeedItem } from '../../lib/core/feed/feedStore';
import { useLocalization, useTranslation } from '../shared/localization/LocalizationProvider';
import { openExternalUrl } from '../shared/platform/runtimeExternalNavigation';

import { CompanionBottomBar } from './CompanionBottomBar';
import { CompanionMenuRow, CompanionMenuSheet } from './CompanionMenuSheet';
import type { CompanionPageChromeControls } from './companionReadableArticleProps';
import { useCompanionReadingDisplay } from './companionReadingDisplay';
import { CompanionTopActionButton } from './CompanionTopActionButton';

/** Where the reader is in one post, held above the reader so saving the post does not move the page. */
export type CompanionFeedReadingPosition = { top: number };

const CARRY_FRAMES = 60;

/**
 * Saving swaps the post's reader for the library Topic's, which starts at the top. The header sits inside the
 * scroll surface, so it remembers the position and puts the new surface back there once it is tall enough.
 */
function useCarriedFeedPosition(ref: RefObject<HTMLElement | null>, position: CompanionFeedReadingPosition) {
  useEffect(() => {
    const surface = ref.current?.closest<HTMLElement>('[data-companion-reading-surface]');
    if (!surface) return;
    const target = position.top;
    let frame: number | null = null;
    let frames = 0;
    let carrying = target > 0;
    const stop = () => {
      carrying = false;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    };
    const align = () => {
      frame = null;
      surface.scrollTop = target;
      frames += 1;
      if (Math.abs(surface.scrollTop - target) > 1 && frames < CARRY_FRAMES) frame = requestAnimationFrame(align);
      else carrying = false;
    };
    const record = () => { if (!carrying) position.top = surface.scrollTop; };
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    inputs.forEach((type) => surface.addEventListener(type, stop, { capture: true, passive: true }));
    surface.addEventListener('scroll', record);
    if (carrying) frame = requestAnimationFrame(align);
    return () => {
      stop();
      inputs.forEach((type) => surface.removeEventListener(type, stop, { capture: true }));
      surface.removeEventListener('scroll', record);
    };
  }, [position, ref]);
}

export function CompanionFeedArticleHeader(props: {
  item: FeedItem;
  position: CompanionFeedReadingPosition;
  sourceTitle: string | undefined;
}) {
  const { locale } = useLocalization();
  const { item } = props;
  const ref = useRef<HTMLElement>(null);
  useCarriedFeedPosition(ref, props.position);
  const published = item.publishedAt ? new Date(item.publishedAt) : null;
  const time = published && !Number.isNaN(published.getTime())
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(published) : null;
  const source = item.siteName ?? props.sourceTitle;
  const meta = [source, item.author === source ? null : item.author, time].filter(Boolean).join(' · ');
  return <header ref={ref} className="mx-auto w-full max-w-[760px] shrink-0 pb-3 pt-1" data-testid="companion-feed-article-header">
    <h1 className="text-[22px] font-semibold leading-7 text-foreground [overflow-wrap:anywhere]">{item.title}</h1>
    {meta ? <p className="mt-2 text-[13px] leading-[18px] text-companion-text-tertiary">{meta}</p> : null}
    {item.tags?.length ? <p className="mt-1 text-[13px] leading-[18px] text-companion-text-tertiary">
      {item.tags.map((tag) => `#${tag}`).join('  ')}
    </p> : null}
  </header>;
}

export function CompanionFeedReaderTopBar(props: {
  controls: CompanionPageChromeControls;
  item: FeedItem;
  onExit(): void;
  onToggleRead(): void;
}) {
  const t = useTranslation();
  const { overlayToolbars } = useCompanionReadingDisplay();
  const [menuOpen, setMenuOpen] = useState(false);
  const { controls, item } = props;
  const choose = (action: () => void) => { setMenuOpen(false); action(); };
  if (overlayToolbars && !controls.visible && !menuOpen) return null;
  return <div className="companion-reading-top-chrome fixed inset-x-0 top-0 z-workspace-overlay bg-companion-base px-1">
    <div className="mx-auto flex h-12 max-w-[760px] items-center justify-between">
      {controls.visible ? <>
        <CompanionTopActionButton icon={ChevronLeft} label={t('companion.reading.exit')} onClick={props.onExit} testId="companion-reading-exit" />
        <CompanionTopActionButton icon={MoreHorizontal} label={t('companion.reading.more')} onClick={() => setMenuOpen(true)} />
      </> : null}
    </div>
    <CompanionMenuSheet title={item.title} open={menuOpen} onOpenChange={setMenuOpen}>
      <CompanionMenuRow label={t(item.isRead ? 'desktop.feed.markUnread' : 'desktop.feed.markRead')}
        onSelect={() => choose(props.onToggleRead)} />
      {item.url ? <CompanionMenuRow label={t('desktop.feed.openOriginal')}
        onSelect={() => choose(() => void openExternalUrl(item.url ?? ''))} /> : null}
      <CompanionMenuRow label={t('companion.reading.fontFeed')} onSelect={() => choose(controls.openAppearance)} />
      <CompanionMenuRow label={t('companion.reading.find')} onSelect={() => choose(controls.openSearch)} />
    </CompanionMenuSheet>
  </div>;
}

/** Icons only: next sits at both ends, in reach of either thumb; previous and save share the middle. */
export function CompanionFeedReaderBar(props: {
  item: FeedItem;
  saving: boolean;
  status: string | null;
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  onExit(): void;
  onOpenInLibrary(): void;
  onSave(): void;
}) {
  const t = useTranslation();
  const saved = props.item.libraryState === 'saved';
  const next = {
    icon: ChevronDown, label: t(props.onNext ? 'desktop.feed.reader.next' : 'desktop.feed.reader.backToList'),
    onClick: props.onNext ?? props.onExit
  };
  return <CompanionBottomBar className="companion-review-footer" testId="companion-feed-actions">
    <FeedBarButton wide {...next} />
    <FeedBarButton icon={ChevronUp} label={t('desktop.feed.reader.previous')} disabled={!props.onPrevious}
      onClick={() => props.onPrevious?.()} />
    <FeedBarButton icon={Bookmark} disabled={props.saving} onClick={saved ? props.onOpenInLibrary : props.onSave}
      iconClassName={saved ? 'fill-current text-companion-accent' : ''}
      label={t(saved ? 'desktop.feed.openInLibrary' : props.item.libraryState === 'trash' ? 'desktop.feed.restore' : 'desktop.feed.reader.save')} />
    <FeedBarButton wide {...next} />
    {props.status ? <div role="status" className="absolute inset-x-0 bottom-full border-b border-companion-divider bg-companion-base px-4 py-2 text-[13px] text-companion-text-secondary">
      {props.status}
    </div> : null}
  </CompanionBottomBar>;
}

function FeedBarButton(props: {
  disabled?: boolean;
  icon: LucideIcon;
  iconClassName?: string;
  label: string;
  onClick(): void;
  wide?: boolean;
}) {
  const Icon = props.icon;
  return <button type="button" aria-label={props.label} disabled={props.disabled} onClick={props.onClick}
    className={`flex h-12 min-w-0 items-center justify-center rounded-lg text-foreground active:bg-foreground/5 disabled:text-companion-text-tertiary ${props.wide ? 'flex-[3]' : 'flex-[2]'}`}>
    <Icon aria-hidden="true" className={`size-5 ${props.iconClassName ?? ''}`} />
  </button>;
}

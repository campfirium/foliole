import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, BookmarkCheck, BookOpenText, Check, Globe, Minus, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';

import { useLocalization } from '../../shared/localization/LocalizationProvider';
import { resolveSystemEntryDisplayName } from '../../shared/localization/systemEntryNames';
import { AppDropdownMenuItem, AppDropdownMenuSeparator } from '../../shared/ui';

import { LINK_PANEL_ZOOM } from './linkPanelView';
import type { LinkPanelActions } from './useLinkPanelActions';

const ICON = { 'aria-hidden': true, size: 16, strokeWidth: 1.8 } as const;

export function useLinkPanelSaveLabel(actions: LinkPanelActions) {
  const { locale, t } = useLocalization();
  return actions.inLibrary
    ? t('desktop.linkPanels.saved')
    : t('desktop.linkPanels.save', { inbox: resolveSystemEntryDisplayName(locale, 'inbox') });
}

export function LinkPanelSaveIcon({ inLibrary }: { inLibrary: boolean }) {
  return inLibrary ? <BookmarkCheck {...ICON} /> : <Bookmark {...ICON} />;
}

/** Both name and picture what a click brings, so the two states never look alike. */
export function useLinkPanelViewLabel(actions: LinkPanelActions) {
  const { t } = useLocalization();
  return t(actions.showsText ? 'desktop.linkPanels.originalView' : 'desktop.linkPanels.readerView');
}

export function LinkPanelViewIcon({ showsText }: { showsText: boolean }) {
  return showsText ? <Globe {...ICON} /> : <BookOpenText {...ICON} />;
}

function Item(props: { checked?: boolean; disabled?: boolean; hint?: string; icon?: ReactNode; label: string; onSelect: () => void }) {
  return (
    <AppDropdownMenuItem
      {...(props.checked === undefined ? {} : { 'aria-checked': props.checked, role: 'menuitemcheckbox' })}
      disabled={props.disabled ?? false}
      onSelect={props.onSelect}
    >
      <span className="flex w-4 shrink-0 justify-center">{props.icon}</span>
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.checked ? <Check {...ICON} /> : null}
      {props.hint ? <span className="text-ui-sm text-foreground/45">{props.hint}</span> : null}
    </AppDropdownMenuItem>
  );
}

function ZoomRow({ actions }: { actions: LinkPanelActions }) {
  const { t } = useLocalization();
  // The menu stays open, so the size can be tried step by step.
  const step = (direction: -1 | 1) => (event: Event) => {
    event.preventDefault();
    actions.zoomBy(direction);
  };
  return (
    <div className="flex items-center justify-between">
      <AppDropdownMenuItem aria-label={t('desktop.linkPanels.zoomOut')} disabled={actions.zoom <= LINK_PANEL_ZOOM.min} onSelect={step(-1)}>
        <Minus {...ICON} />
      </AppDropdownMenuItem>
      <output className="text-ui-base tabular-nums text-foreground/78">{`${actions.zoom}%`}</output>
      <AppDropdownMenuItem aria-label={t('desktop.linkPanels.zoomIn')} disabled={actions.zoom >= LINK_PANEL_ZOOM.max} onSelect={step(1)}>
        <Plus {...ICON} />
      </AppDropdownMenuItem>
    </div>
  );
}

/** What the toolbar row shows as buttons. */
function ToolbarItems({ actions }: { actions: LinkPanelActions }) {
  const { t } = useLocalization();
  const saveLabel = useLinkPanelSaveLabel(actions);
  const viewLabel = useLinkPanelViewLabel(actions);
  return (
    <>
      <Item disabled={!actions.canGoBack} icon={<ArrowLeft {...ICON} />} label={t('desktop.linkPanels.back')} onSelect={actions.goBack} />
      <Item disabled={!actions.canGoForward} icon={<ArrowRight {...ICON} />} label={t('desktop.linkPanels.forward')} onSelect={actions.goForward} />
      {actions.hasText ? (
        <Item icon={<LinkPanelViewIcon showsText={actions.showsText} />} label={viewLabel} onSelect={actions.toggleText} />
      ) : null}
      <Item disabled={actions.isSaving} icon={<LinkPanelSaveIcon inLibrary={actions.inLibrary} />} label={saveLabel} onSelect={actions.save} />
      <Item icon={<ArrowUpRight {...ICON} />} label={t('desktop.linkPanels.openInBrowser')} onSelect={actions.openInBrowser} />
    </>
  );
}

export function LinkPanelMenuItems({ actions, full }: { actions: LinkPanelActions; full: boolean }) {
  const { t } = useLocalization();
  return (
    <>
      <ZoomRow actions={actions} />
      <AppDropdownMenuSeparator />
      {full ? <ToolbarItems actions={actions} /> : null}
      {full ? <AppDropdownMenuSeparator /> : null}
      <Item checked={actions.compact} label={t('desktop.linkPanels.compact')} onSelect={actions.toggleCompact} />
      <Item hint="Esc" icon={<X {...ICON} />} label={t('desktop.linkPanels.close')} onSelect={actions.close} />
    </>
  );
}

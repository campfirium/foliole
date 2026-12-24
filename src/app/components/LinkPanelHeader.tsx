import { BookOpenText, Globe } from 'lucide-react';
import { useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppDropdownMenu, AppDropdownMenuContent, AppDropdownMenuTrigger, AppIconButton } from '../../shared/ui';

import { ArrowLeftIcon, ArrowRightIcon, MoreOptionsIcon } from './DocumentPanelHeaderIcons';
import { LinkPanelMenuItems, LinkPanelSaveIcon, useLinkPanelSaveLabel } from './LinkPanelMenu';
import type { LinkPanelRecord } from './linkPanelState';
import type { LinkPanelActions } from './useLinkPanelActions';

const BUTTON_CLASS_NAME = 'text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground';
const HOVER_BUTTON_CLASS_NAME = 'absolute right-4 top-1 size-7 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 data-[state=open]:opacity-100';

type OnMenuOpenChange = (isOpen: boolean) => void;

function getSiteName(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function MoreMenu(props: { actions: LinkPanelActions; className?: string; full: boolean; onOpenChange: OnMenuOpenChange }) {
  const label = useTranslation()('desktop.linkPanels.more');
  return (
    <AppDropdownMenu onOpenChange={props.onOpenChange}>
      <AppDropdownMenuTrigger asChild>
        <AppIconButton className={`${BUTTON_CLASS_NAME} ${props.className ?? ''}`} icon={<MoreOptionsIcon />} label={label} title={label} />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end">
        <LinkPanelMenuItems actions={props.actions} full={props.full} />
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

/** The same menu, opened by a right click where the pointer is. */
function TitleBarContextMenu(props: { actions: LinkPanelActions; onOpenChange: OnMenuOpenChange; point: { x: number; y: number } }) {
  return (
    <AppDropdownMenu onOpenChange={props.onOpenChange} open>
      <AppDropdownMenuTrigger asChild>
        <button aria-hidden="true" className="pointer-events-none fixed size-0" style={{ left: props.point.x, top: props.point.y }} tabIndex={-1} type="button" />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="start" sideOffset={0}>
        <LinkPanelMenuItems actions={props.actions} full />
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

export function LinkPanelTitleBar(props: {
  actions: LinkPanelActions;
  onDragStart: (event: ReactPointerEvent<HTMLElement>) => void;
  onMenuOpenChange: OnMenuOpenChange;
  panel: LinkPanelRecord;
}) {
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const title = props.panel.title || props.panel.currentUrl;
  const openMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    setPoint({ x: event.clientX, y: event.clientY });
    props.onMenuOpenChange(true);
  };
  return (
    <div className="group relative shrink-0">
      <header
        className="flex h-9 cursor-move select-none items-center justify-center border-b border-[var(--app-floating-divider-color)] bg-canvas px-12"
        onContextMenu={openMenu}
        onPointerDown={props.onDragStart}
        title={title === props.panel.currentUrl ? title : `${title}\n${props.panel.currentUrl}`}
      >
        <span className="truncate text-ui-sm text-foreground/50">{title}</span>
      </header>
      {/* Beside the header, not in it: a press in the menu would otherwise start moving the window. */}
      {props.actions.compact ? (
        <MoreMenu actions={props.actions} className={HOVER_BUTTON_CLASS_NAME} full onOpenChange={props.onMenuOpenChange} />
      ) : null}
      {point ? (
        <TitleBarContextMenu
          actions={props.actions}
          key={`${point.x}-${point.y}`}
          onOpenChange={(isOpen) => {
            if (!isOpen) setPoint(null);
            props.onMenuOpenChange(isOpen);
          }}
          point={point}
        />
      ) : null}
    </div>
  );
}

/** Belongs to the text below it, as in the document area: no line between them and the same side margins. */
export function LinkPanelToolbar(props: { actions: LinkPanelActions; onMenuOpenChange: OnMenuOpenChange; url: string }) {
  const { actions } = props;
  const t = useTranslation();
  const saveLabel = useLinkPanelSaveLabel(actions);
  const pressedClassName = (isOn: boolean) => `${BUTTON_CLASS_NAME} ${isOn ? 'text-[var(--role-accent)] hover:text-[var(--role-accent)]' : ''}`;
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 bg-canvas px-4 pt-1">
      <AppIconButton className={BUTTON_CLASS_NAME} disabled={!actions.canGoBack} icon={<ArrowLeftIcon />} label={t('desktop.linkPanels.back')} onClick={actions.goBack} title={t('desktop.linkPanels.back')} />
      <AppIconButton className={BUTTON_CLASS_NAME} disabled={!actions.canGoForward} icon={<ArrowRightIcon />} label={t('desktop.linkPanels.forward')} onClick={actions.goForward} title={t('desktop.linkPanels.forward')} />
      <div className="flex min-w-0 flex-1">
        <button
          className="app-focus-control min-w-0 truncate rounded-md px-1 text-ui-base text-foreground/50 hover:text-foreground focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          onClick={actions.copyAddress}
          title={`${t('desktop.linkPanels.copyAddress')}\n${props.url}`}
          type="button"
        >
          {getSiteName(props.url)}
        </button>
      </div>
      {actions.hasText ? (
        <AppIconButton
          aria-pressed={actions.showsText}
          className={pressedClassName(actions.showsText)}
          icon={<BookOpenText aria-hidden="true" size={16} strokeWidth={1.8} />}
          label={t('desktop.linkPanels.textOnly')}
          onClick={actions.toggleText}
          title={t('desktop.linkPanels.textOnly')}
        />
      ) : null}
      <AppIconButton
        className={pressedClassName(actions.inLibrary)}
        disabled={actions.isSaving}
        icon={<LinkPanelSaveIcon inLibrary={actions.inLibrary} />}
        label={saveLabel}
        onClick={actions.save}
        title={saveLabel}
      />
      <AppIconButton
        className={BUTTON_CLASS_NAME}
        icon={<Globe aria-hidden="true" size={16} strokeWidth={1.8} />}
        label={t('desktop.linkPanels.openInBrowser')}
        onClick={actions.openInBrowser}
        title={t('desktop.linkPanels.openInBrowser')}
      />
      <MoreMenu actions={actions} full={false} onOpenChange={props.onMenuOpenChange} />
    </div>
  );
}

import { X } from 'lucide-react';
import { useRef, type ReactNode, type MutableRefObject } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';
import {
  AppDialog,
  AppDialogClose,
  AppDialogContent,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle
} from '../shared/ui';

import { companionMobileRailClassName } from './companionCssCompatibility';
import { useCompanionSheetDragDismiss } from './useCompanionSheetDragDismiss';

import './companionBottomSheet.css';

export function CompanionBottomSheet(props: {
  children: ReactNode;
  hideCloseButton?: boolean;
  /** The title names user content: keep a fixed two-line header so its length never moves the rows. */
  objectTitle?: boolean;
  scrollElementRef?: MutableRefObject<HTMLDivElement | null> | undefined;
  leadingAction?: ReactNode;
  /** A quiet note after the title, such as "Experimental". */
  titleNote?: ReactNode;
  /** A control for the whole sheet, placed at the top right before the close button. */
  trailingAction?: ReactNode;
  retainReadingToolbar?: boolean;
  showScrollIndicator?: boolean;
  onCloseAutoFocus?: (event: Event) => void;
  onOpenChange(open: boolean): void;
  open: boolean;
  title: string;
}) {
  const t = useTranslation();
  const opener = useRef<HTMLElement | null>(null);
  const sheetRef = useCompanionSheetDragDismiss(() => props.onOpenChange(false));

  return (
    <AppDialog onOpenChange={props.onOpenChange} open={props.open}>
      <AppDialogPortal>
        <AppDialogOverlay className="companion-sheet-overlay"
          onPointerDown={event => event.stopPropagation()}
          onPointerUp={event => event.stopPropagation()}
          onClick={event => { event.stopPropagation(); props.onOpenChange(false); }} />
        <AppDialogContent placement="bottom" ref={sheetRef}
          onOpenAutoFocus={() => { opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
          onCloseAutoFocus={event => {
            props.onCloseAutoFocus?.(event);
            if (event.defaultPrevented || !opener.current?.isConnected) return;
            event.preventDefault();
            opener.current.focus({ preventScroll: true });
          }}
          className={`companion-sheet ${props.retainReadingToolbar ? 'companion-reading-sheet' : ''} bottom-0 left-0 top-auto flex w-full translate-x-0 translate-y-0 flex-col overflow-hidden [transform:translate(0,0)] rounded-b-none rounded-t-xl border-x-0 border-b-0 ${companionMobileRailClassName} pt-3 pb-6 supports-[padding-bottom:max(0px)]:pb-[max(env(safe-area-inset-bottom),24px)]`}>
          <div aria-hidden="true" className="mx-auto mb-3 h-1 w-9 shrink-0 rounded-full bg-companion-divider-strong" />
          <div className={`mx-auto flex min-h-0 w-full max-w-[760px] flex-col ${props.retainReadingToolbar ? 'flex-1' : ''}`}>
            <div className={`mb-3 flex shrink-0 items-center ${props.hideCloseButton ? 'justify-start gap-3' : 'justify-between'}`}>
              {props.leadingAction}
              {props.objectTitle
                ? <div className="companion-sheet-object-title"><AppDialogTitle className="line-clamp-2 [overflow-wrap:anywhere]">{props.title}</AppDialogTitle></div>
                : <div className="flex min-w-0 items-baseline gap-2">
                  <AppDialogTitle className="min-w-0 [overflow-wrap:anywhere]">{props.title}</AppDialogTitle>
                  {props.titleNote && <span className="shrink-0 text-sm text-companion-text-secondary">{props.titleNote}</span>}
                </div>}
              {props.trailingAction && <div className="ml-auto flex shrink-0 items-center">{props.trailingAction}</div>}
              {!props.hideCloseButton && <AppDialogClose aria-label={t('shared.close')} className="flex h-11 w-11 items-center justify-center rounded-md text-companion-text-secondary transition hover:bg-companion-subtle">
                <X aria-hidden="true" className="h-5 w-5" />
              </AppDialogClose>}
            </div>
            <div className={`app-scrollbar min-h-0 overflow-y-auto overscroll-contain ${props.retainReadingToolbar ? 'flex-1' : ''} ${props.showScrollIndicator ? 'companion-sheet-scroll-indicator' : ''}`} ref={props.scrollElementRef}>{props.children}</div>
            {props.hideCloseButton && <AppDialogClose className="sr-only" tabIndex={-1}>{t('shared.close')}</AppDialogClose>}
          </div>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

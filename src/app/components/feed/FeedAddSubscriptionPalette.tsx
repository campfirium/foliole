import './FeedAddSubscriptionPalette.css';

import { FileUp, type LucideIcon, Plus, Rss, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { appFloatingItemClassName, AppSwitch } from '../../../shared/ui';
import { floatingResultListClassName } from '../../../shared/ui/FloatingSurface';
import { FloatingPaletteInput } from '../FloatingPaletteInput';
import { useFloatingDialogFocusTrap } from '../useFloatingDialogFocusTrap';
import { useFloatingPaletteEscape } from '../useFloatingPaletteEscape';
import { WorkspacePaletteFrame, workspacePaletteOverlayClassName } from '../WorkspacePaletteFrame';
import { WorkspaceResultHeader, workspaceResultInputClassName } from '../WorkspaceResultPalette';

interface PaletteRow {
  description?: string;
  disabled?: boolean;
  icon: LucideIcon;
  id: string;
  run: () => void;
  title: string;
}

const ICON_CLASS_NAME = 'mt-0.5 shrink-0 text-[color:var(--role-floating-text-muted)] opacity-65';

function PaletteRowButton({ active, row }: { active: boolean; row: PaletteRow }) {
  const Icon = row.icon;
  return (
    <li className={appFloatingItemClassName('flex items-stretch p-0 text-sm')} data-active={active} data-disabled={row.disabled}>
      <button className="flex min-w-0 flex-1 items-start gap-2.5 px-3 py-2 text-left" disabled={row.disabled} onClick={row.run} type="button">
        <Icon aria-hidden="true" className={ICON_CLASS_NAME} size={15} strokeWidth={1.5} />
        <span className="min-w-0">
          <span className="block truncate font-medium text-[color:var(--role-floating-text-primary)]">{row.title}</span>
          {row.description ? <span className="mt-0.5 block truncate text-xs text-[color:var(--role-floating-text-muted)]">{row.description}</span> : null}
        </span>
      </button>
    </li>
  );
}

/**
 * The centered add-subscription palette opened by the Feed tree's +: paste an address and press Return;
 * below it, OPML import and Feed settings. Same shell and rows as the command palette.
 */
export function FeedAddSubscriptionPalette({ busy, onAdd, onClose, onImportOpml, onOpenSettings }: {
  busy: boolean;
  onAdd: (url: string, allowPrivateNetwork: boolean) => void;
  onClose: () => void;
  onImportOpml: () => void;
  onOpenSettings: () => void;
}) {
  const { t } = useLocalization();
  const focusTrap = useFloatingDialogFocusTrap(true);
  useFloatingPaletteEscape(true, onClose);
  const [url, setUrl] = useState('');
  const [allowPrivateNetwork, setAllowPrivateNetwork] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const address = url.trim();
  const rows: PaletteRow[] = [
    ...(address ? [{ description: address, disabled: busy, icon: Plus, id: 'add', run: () => onAdd(address, allowPrivateNetwork), title: t('desktop.feed.addSubmit') }] : []),
    { icon: FileUp, id: 'opml', run: onImportOpml, title: t('desktop.feed.opml.import') },
    { icon: Settings2, id: 'settings', run: onOpenSettings, title: t('desktop.feed.settingsEntry') }
  ];
  const active = Math.min(activeIndex, rows.length - 1);
  // Portaled like the other floating palettes: inside the Feed layer it would sit under the document column.
  return createPortal(
    <div aria-label={t('desktop.feed.add')} aria-modal="true" className={workspacePaletteOverlayClassName} data-feed-add-palette="" data-testid="feed-add-palette" onClick={onClose} role="dialog">
      <WorkspacePaletteFrame onClick={(event) => event.stopPropagation()} onKeyDown={focusTrap.handleKeyDown} ref={focusTrap.containerRef}>
        <WorkspaceResultHeader icon={Rss}>
          <FloatingPaletteInput
            className={workspaceResultInputClassName}
            inputLabel={t('desktop.feed.urlLabel')}
            onClose={onClose}
            onQueryChange={(value) => { setUrl(value); setActiveIndex(0); }}
            onRunActive={(event) => { if (!event.nativeEvent.isComposing && !rows[active]?.disabled) rows[active]?.run(); }}
            onSetActiveIndex={setActiveIndex}
            placeholder={t('desktop.feed.addPlaceholder')}
            query={url}
            totalItems={rows.length}
          />
        </WorkspaceResultHeader>
        <ul className={floatingResultListClassName}>
          {rows.map((row, index) => <PaletteRowButton active={index === active} key={row.id} row={row} />)}
        </ul>
        <label className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--app-floating-divider-color)] px-6 py-2.5 text-xs text-[color:var(--role-floating-text-muted)]">
          {t('desktop.feed.allowLocal')}
          <AppSwitch aria-label={t('desktop.feed.allowLocal')} checked={allowPrivateNetwork} onCheckedChange={setAllowPrivateNetwork} />
        </label>
      </WorkspacePaletteFrame>
    </div>,
    document.body
  );
}

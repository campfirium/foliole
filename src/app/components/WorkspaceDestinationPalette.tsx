import './WorkspaceFloatingPlacement.css';

import { useEffect, useRef, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  appFloatingEmptyStateClassName,
  appFloatingItemClassName,
  appFloatingListClassName,
  appFloatingOverlayClassName,
  appFloatingSurfaceClassName,
  VirtualListSurface
} from '../../shared/ui';

import { FloatingPaletteInput } from './FloatingPaletteInput';
import { useFloatingDialogFocusTrap } from './useFloatingDialogFocusTrap';
import { useFloatingPaletteEscape } from './useFloatingPaletteEscape';
import { WorkspaceResultHeader, workspaceResultInputClassName } from './WorkspaceResultPalette';
import { WorkspaceResultShortcutsFooter } from './WorkspaceResultShortcutsFooter';

interface Destination {
  id: string;
  title: string;
}

const DESTINATION_ROW_HEIGHT_PX = 40;
const getDestinationKey = (destination: Destination) => destination.id;
const estimateDestinationSize = () => DESTINATION_ROW_HEIGHT_PX;

interface DestinationPaletteProps {
  action: string;
  dialogLabel: string;
  emptyLabel: string;
  findDestinations: (query: string) => readonly Destination[];
  noResultsLabel: string;
  onClose: () => void;
  onSelect: (id: string) => void;
  placeholder: string;
}

export function WorkspaceDestinationPalette(props: DestinationPaletteProps) {
  const t = useTranslation();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const focusTrap = useFloatingDialogFocusTrap(true);
  useFloatingPaletteEscape(true, props.onClose);

  const results = props.findDestinations(query);
  const activeIndex = Math.max(0, Math.min(index, results.length - 1));
  const active = results[activeIndex];
  useEffect(() => {
    list.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [active?.id]);

  return (
    <div aria-label={props.dialogLabel} aria-modal="true" role="dialog"
      className={appFloatingOverlayClassName('pt-0')} onClick={props.onClose}>
      <div className={appFloatingSurfaceClassName('panel', 'workspace-destination-placement flex flex-col overflow-hidden')}
        ref={focusTrap.containerRef} onKeyDown={focusTrap.handleKeyDown} onClick={(event) => event.stopPropagation()}>
        <WorkspaceResultHeader icon={null}>
          <FloatingPaletteInput className={workspaceResultInputClassName}
            inputLabel={props.placeholder} onClose={props.onClose} onQueryChange={(value) => {
              setQuery(value);
              setIndex(0);
              if (list.current) list.current.scrollTop = 0;
            }}
            onRunActive={() => { if (active) props.onSelect(active.id); }}
            onSetActiveIndex={setIndex} placeholder={props.placeholder} query={query} totalItems={results.length} />
        </WorkspaceResultHeader>
        <DestinationResults scrollRef={list} results={results} activeIndex={activeIndex} onSelect={props.onSelect}
          emptyLabel={query.trim() ? props.noResultsLabel : props.emptyLabel} />
        <WorkspaceResultShortcutsFooter
          showLabel={t('desktop.palette.destination.showShortcuts')}
          collapseLabel={t('desktop.palette.destination.hideShortcuts')}
          hints={[
            { keys: ['↑', '↓'], label: t('desktop.palette.destination.navigate') },
            { keys: ['↵'], label: props.action },
            { keys: ['Esc'], label: t('desktop.webLookup.cancel') }
          ]} />
      </div>
    </div>
  );
}

function DestinationResults(props: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  results: readonly Destination[];
  activeIndex: number;
  onSelect: (id: string) => void;
  emptyLabel: string;
}) {
  return (
    <div className={appFloatingListClassName('min-h-0 max-h-[44vh]')} ref={props.scrollRef} role="list">
      {props.results.length === 0 ? <div className={appFloatingEmptyStateClassName()} role="listitem">{props.emptyLabel}</div> :
        <VirtualListSurface accountForOffset autoScroll={false} estimateSize={estimateDestinationSize}
          getItemKey={getDestinationKey} items={props.results}
          pinnedItemKey={props.results[props.activeIndex]?.id ?? null} scrollElementRef={props.scrollRef}
          renderItem={(result, meta) => (
            <div aria-posinset={meta.ariaPosInSet} aria-setsize={meta.ariaSetSize} role="listitem">
              <button type="button" className={appFloatingItemClassName('block h-10 truncate leading-6')}
                data-active={meta.index === props.activeIndex} onClick={() => props.onSelect(result.id)}>
                {result.title}
              </button>
            </div>
          )} />}
    </div>
  );
}

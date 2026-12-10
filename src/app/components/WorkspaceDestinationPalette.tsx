import './WorkspaceFloatingPlacement.css';

import { useEffect, useMemo, useRef, useState } from 'react';

import {
  appFloatingEmptyStateClassName,
  appFloatingItemClassName,
  appFloatingListClassName,
  appFloatingOverlayClassName,
  appFloatingSurfaceClassName,
  VirtualListSurface
} from '../../shared/ui';
import type { WorkspaceMoveNavigation } from '../../store/workspaceMoveNodes';

import { FloatingPaletteInput } from './FloatingPaletteInput';
import { useFloatingDialogFocusTrap } from './useFloatingDialogFocusTrap';
import { useFloatingPaletteEscape } from './useFloatingPaletteEscape';
import { WorkspaceResultHeader, workspaceResultInputClassName } from './WorkspaceResultPalette';

interface Destination {
  id: string;
  title: string;
  section?: string | undefined;
}

const DESTINATION_ROW_HEIGHT_PX = 40;
const getDestinationKey = (destination: Destination) => destination.id;
const DESTINATION_SECTION_HEIGHT_PX = 26;

interface DestinationPaletteProps {
  action: string;
  goAction: string;
  dialogLabel: string;
  emptyLabel: string;
  findDestinations: (query: string) => readonly Destination[];
  noResultsLabel: string;
  onClose: () => void;
  onSelect: (id: string, navigation: WorkspaceMoveNavigation) => void;
  placeholder: string;
}

export function WorkspaceDestinationPalette(props: DestinationPaletteProps) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const focusTrap = useFloatingDialogFocusTrap(true);
  useFloatingPaletteEscape(true, props.onClose);

  const results = useMemo(() => props.findDestinations(query), [props.findDestinations, query]);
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
          <span className="shrink-0 text-sm font-medium">{props.dialogLabel}</span>
          <FloatingPaletteInput className={workspaceResultInputClassName}
            inputLabel={props.placeholder} onClose={props.onClose} onQueryChange={(value) => {
              setQuery(value);
              setIndex(0);
              if (list.current) list.current.scrollTop = 0;
            }}
            onRunActive={(event) => { if (active) props.onSelect(active.id, event.shiftKey ? 'go' : 'stay'); }}
            onSetActiveIndex={setIndex} placeholder={props.placeholder} query={query} totalItems={results.length} />
        </WorkspaceResultHeader>
        <DestinationResults scrollRef={list} results={results} activeIndex={activeIndex} onSelect={props.onSelect}
          emptyLabel={query.trim() ? props.noResultsLabel : props.emptyLabel} />
        <footer className="flex min-h-12 shrink-0 items-center justify-end gap-4 border-t border-[var(--app-floating-divider-color)] px-4 text-xs">
          <button type="button" aria-keyshortcuts="Shift+Enter" disabled={!active}
            className="rounded-md px-2 py-1.5 hover:bg-foreground/10 disabled:opacity-50"
            onClick={() => { if (active) props.onSelect(active.id, 'go'); }}>
            <kbd aria-hidden="true" className="mr-1">⇧ ↵</kbd>{props.goAction}
          </button>
          <span className="text-[color:var(--role-floating-text-muted)]"><kbd className="mr-1">↵</kbd>{props.action}</span>
        </footer>
      </div>
    </div>
  );
}

function DestinationResults(props: {
  scrollRef: React.RefObject<HTMLDivElement | null>;
  results: readonly Destination[];
  activeIndex: number;
  onSelect: DestinationPaletteProps['onSelect'];
  emptyLabel: string;
}) {
  return (
    <div className={appFloatingListClassName('min-h-0 max-h-[44vh]')} ref={props.scrollRef} role="list">
      {props.results.length === 0 ? <div className={appFloatingEmptyStateClassName()} role="listitem">{props.emptyLabel}</div> :
        <VirtualListSurface accountForOffset autoScroll={false} measureItems
          estimateSize={(index) => DESTINATION_ROW_HEIGHT_PX + (props.results[index]?.section ? DESTINATION_SECTION_HEIGHT_PX : 0)}
          getItemKey={getDestinationKey} items={props.results}
          pinnedItemKey={props.results[props.activeIndex]?.id ?? null} scrollElementRef={props.scrollRef}
          renderItem={(result, meta) => (
            <div aria-posinset={meta.ariaPosInSet} aria-setsize={meta.ariaSetSize} role="listitem">
              {result.section && <div className="flex h-[26px] items-center px-2 text-xs text-muted-foreground">{result.section}</div>}
              <button type="button" className={appFloatingItemClassName('block h-10 truncate leading-6')}
                data-active={meta.index === props.activeIndex} onClick={() => props.onSelect(result.id, 'stay')}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || !event.shiftKey) return;
                  event.preventDefault();
                  props.onSelect(result.id, 'go');
                }}>
                {result.title}
              </button>
            </div>
          )} />}
    </div>
  );
}
